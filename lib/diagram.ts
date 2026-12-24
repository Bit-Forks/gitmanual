import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { createHash } from "node:crypto";
import { z } from "zod";
import { checkArchitecture, type Architecture } from "./architecture";
import { BudgetError, release, reserve, settle, usageCost, type ChatModel } from "./budget";
import { getCached, getDiagram, getInspection, repoKey, saveDiagram } from "./db";
import { getTree, type RepoRef } from "./github";
import { excerpts, fileList } from "./inspection/ai";

// The free "How it fits together" on every manual. A repo's diagram comes from, in order: its saved Deep Inspection
// (no new call), a saved free diagram, or a new one drawn by Claude (Haiku) the first time someone asks for it,
// saved for everyone after that. Drawing reads the file list (one GitHub call) and the key files the manual already
// saved; every path it names is checked to exist (lib/architecture.ts), so a part can't point at a made-up file.

export const DIAGRAM_MODEL: ChatModel = "claude-haiku-5-5";
const MAX_OUTPUT = 3_000;
// What one drawing can cost at most, held before Claude is called (millionths of a dollar): excerpts are capped at
// ~75K characters and the file list at ~400 paths, together well under 40K tokens.
const worst = (model: ChatModel) => usageCost(model, { input_tokens: 40_000, output_tokens: MAX_OUTPUT });

const SYSTEM = `You explain how an open source repository fits together, for people about to install or use it, including people who don't write code. You get its file list and excerpts of key files.

Return:
- summary: one or two plain sentences on what it is and how people use it, such as "An app you run on your own computer to make images. You start it once, then use it in your browser." No jargon.
- parts: up to 8 main parts that run or hold data when the project is used. For each:
  - name: 1-3 words, as a person would say it ("Web page", "Background jobs", "Database").
  - kind: app (what people open or click: a web page, desktop or mobile app, browser extension), cli (commands people type, or the script that starts it), server (backend, API, core engine), worker (background jobs, queues, schedules), data (database, file storage, cache, model files), outside (a service someone else runs, such as OpenAI, S3 or Stripe).
  - role: what it does for the person using it, in under 10 plain words ("Turns your prompt into an image"). No library names or jargon.
  - paths: 1-3 real paths from the file list (folders are fine).
- links: how the parts talk. "from" and "to" are part names exactly as you wrote them; "label" is 1-3 words such as "REST API", "SQL", "jobs".
- steps: 2-5 steps of what happens when someone uses it, in order. Each moves along one link ("from" and "to" are part names) and its text is one short plain sentence about what the person does or what happens ("You type a prompt in the web page, and it goes to the image engine."). Step 1 is someone using it (opening the page, running a command, calling the API), never installing, building, configuring or starting it: the setup manual covers those. A step inside one part (the command reads your files) leaves "to" empty.

Only parts, links and steps the files show; no guessing. A part is something that runs on its own (its own process, app or service) or a separate store of data; folders, modules or stages inside one program are not parts. A part is never docs, tests, examples, CI, or build and release scripts. Name outside services only when the files use them, with the path that configures them; "your program" or "your code" is never a part.

Return empty parts, links and steps for: a library or package other code imports, a single program that runs as one process (a command-line tool, a desktop app with no server), a list of links, or anything else with fewer than two parts that run separately.`;

const Out = z.object({
  summary: z.string(),
  parts: z.array(z.object({ name: z.string(), kind: z.enum(["app", "cli", "server", "worker", "data", "outside"]), role: z.string(), paths: z.array(z.string()) })),
  links: z.array(z.object({ from: z.string(), to: z.string(), label: z.string() })),
  steps: z.array(z.object({ from: z.string(), to: z.string(), text: z.string() })),
});

// stale: drawn before part kinds and steps existed (or by the Deep Inspection, which has neither). It still shows,
// and the page asks for a new drawing in the background, which replaces it.
export type Diagram = { architecture: Architecture | null; source: "inspection" | "free"; stale: boolean } | null;
export const isStale = (a: Architecture | null) => Boolean(a && !a.parts.some((p) => p.kind));

// The saved diagram, if any: a free one (written for everyone) first, then the Deep Inspection's. Never calls Claude.
// null: nothing saved yet. { architecture: null }: drawn before, with no separate parts to show.
export async function savedDiagram(ref: RepoRef): Promise<Diagram> {
  const key = repoKey(ref.owner, ref.repo);
  const [insp, free] = await Promise.all([getInspection(key), getDiagram(key)]);
  const fromInspection = (insp?.data as { architecture?: Architecture | null } | undefined)?.architecture;
  if (free?.architecture) return { architecture: free.architecture, source: "free", stale: isStale(free.architecture) };
  // The Deep Inspection's drawing is redrawn the new way only once: after that, the free row's answer stands (even
  // "nothing to draw"), so a library with an inspection isn't redrawn on every visit.
  if (fromInspection && fromInspection.parts.length >= 2) return { architecture: fromInspection, source: "inspection", stale: !free && isStale(fromInspection) };
  if (free) return { architecture: null, source: "free", stale: false };
  return null;
}

export class DiagramError extends Error {
  constructor(
    message: string,
    public status: number,
    public retryAfter?: number,
  ) {
    super(message);
  }
}

export const canDraw = () => process.env.DIAGRAMS !== "off" && Boolean(process.env.ANTHROPIC_API_KEY);

type Manual = { meta?: { fullName?: string; branch?: string; description?: string | null }; files?: Record<string, string> };

function ask(client: Anthropic, model: ChatModel, ref: RepoRef, manual: Manual, paths: string[], truncated: boolean) {
  const meta = manual.meta ?? {};
  return client.messages.parse({
    model,
    max_tokens: MAX_OUTPUT,
    output_config: { effort: "low", format: zodOutputFormat(Out) },
    system: SYSTEM,
    messages: [
      {
        role: "user",
        content: `<repo>${meta.fullName ?? `${ref.owner}/${ref.repo}`}</repo>\n<description>${meta.description ?? ""}</description>\n<file_list${truncated ? ' truncated="true"' : ""}>\n${fileList(paths)}\n</file_list>\n<files>\n${excerpts(manual.files ?? {})}\n</files>`,
      },
    ],
  });
}

// A drawing that isn't saved or counted against the budget: for comparing models and prompts from a script.
export async function previewDiagram(ref: RepoRef, model: ChatModel, client = new Anthropic()) {
  const manual = (await getCached(repoKey(ref.owner, ref.repo)))?.data as Manual | undefined;
  if (!manual?.meta?.branch) throw new DiagramError("No saved manual for this repo.", 404);
  const { entries, truncated } = await getTree(ref, manual.meta.branch);
  const paths = entries.map((e) => e.path);
  const res = await ask(client, model, ref, manual, paths, truncated);
  return { architecture: res.parsed_output ? checkArchitecture(res.parsed_output, paths) : null, usd: usageCost(model, res.usage) / 1e6, stop: res.stop_reason };
}

// Draws, checks and saves a new diagram. The repo's manual must already be saved (its key files are the input).
// opts.model: another model for comparing drawings (scripts only); the site always uses DIAGRAM_MODEL.
export async function drawDiagram(ref: RepoRef, opts: { client?: Anthropic; model?: ChatModel } = {}): Promise<Diagram> {
  const model = opts.model ?? DIAGRAM_MODEL;
  const key = repoKey(ref.owner, ref.repo);
  const manual = (await getCached(key))?.data as Manual | undefined;
  if (!manual?.meta?.branch) throw new DiagramError("Open this repo's manual first, then draw its diagram.", 404);
  const { entries, truncated } = await getTree(ref, manual.meta.branch);
  const paths = entries.map((e) => e.path);
  if (!paths.length) throw new DiagramError("This repo has no files to draw from.", 422);

  // One drawing per repo a day for the whole site: a second click while it's drawing is turned away as a duplicate.
  // "v2" (part kinds and steps): a repo drawn the old way today can still be redrawn the new way.
  const day = new Date().toISOString().slice(0, 10);
  const requestId = `dg-${createHash("sha256").update(`${key}|${day}|v2`).digest("hex").slice(0, 32)}`;
  let reservation;
  try {
    reservation = await reserve({ pool: "diagram", account: "site", requestId, model, repo: key, amount: worst(model) });
  } catch (e) {
    if (e instanceof BudgetError)
      throw new DiagramError(
        e.reason === "site" ? "New diagrams are paused for today. Saved ones still show; try again tomorrow." : "Diagrams are busy right now. Try again in a minute.",
        429,
        e.retryAfter,
      );
    throw e;
  }
  if (reservation.duplicate) {
    // Already drawn (or being drawn) today: hand back what's saved, if it's there yet.
    const s = await savedDiagram(ref);
    if (s) return s;
    if (reservation.status === "settled") throw new DiagramError("The diagram couldn't be drawn today. Try again tomorrow.", 502);
    throw new DiagramError("This diagram is being drawn. Try again in a few seconds.", 409, 10);
  }

  let spent = false;
  try {
    const res = await ask(opts.client ?? new Anthropic(), model, ref, manual, paths, truncated);
    spent = true;
    await settle(reservation.key, model, [res.usage]);
    const out = res.parsed_output;
    if (!out || res.stop_reason !== "end_turn") throw new DiagramError("The diagram couldn't be drawn this time. Try again later.", 502);
    const architecture = checkArchitecture(out, paths);
    const kept = architecture && architecture.parts.length >= 2 ? architecture : null;
    await saveDiagram(key, kept, model);
    return { architecture: kept, source: "free", stale: false };
  } finally {
    // Nothing was spent (the call failed before Claude answered): free the hold, so it can be tried again today.
    if (!spent) await release(reservation.key);
  }
}

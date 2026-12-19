import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { createHash } from "node:crypto";
import { z } from "zod";
import { checkArchitecture, type Architecture } from "./architecture";
import { BudgetError, release, reserve, settle, usageCost } from "./budget";
import { getCached, getDiagram, getInspection, repoKey, saveDiagram } from "./db";
import { getTree, type RepoRef } from "./github";
import { excerpts, fileList } from "./inspection/ai";

// The free "How it fits together" on every manual. A repo's diagram comes from, in order: its saved Deep Inspection
// (no new call), a saved free diagram, or a new one drawn by Claude (Haiku) the first time someone asks for it,
// saved for everyone after that. Drawing reads the file list (one GitHub call) and the key files the manual already
// saved; every path it names is checked to exist (lib/architecture.ts), so a part can't point at a made-up file.

export const DIAGRAM_MODEL = "claude-haiku-5-5" as const;
const MAX_OUTPUT = 2_500;
// What one drawing can cost at most, held before Claude is called (millionths of a dollar): excerpts are capped at
// ~75K characters and the file list at ~400 paths, together well under 40K tokens.
const WORST = usageCost(DIAGRAM_MODEL, { input_tokens: 40_000, output_tokens: MAX_OUTPUT });

const SYSTEM = `You draw how an open source repository fits together, for people about to install it. You get its file list and excerpts of key files.

Return a one-sentence summary and up to 8 main parts (frontend, backend, database, queue, storage, workers, CLI, browser extension, mobile app, external services...) with a short role (under 12 words) and 1-3 real paths from the file list (folders are fine), plus the links between them: "from" and "to" are part names exactly as you wrote them, "label" is 1-3 words such as "REST API", "SQL", "jobs", "webhooks". Only parts and links the files show; no guessing. Name outside services (a database server, OpenAI, S3) only when the files use them, and give them the path that configures them.

For a library, a list of links, or a project with no separate parts, return an empty parts list.`;

const Out = z.object({
  summary: z.string(),
  parts: z.array(z.object({ name: z.string(), role: z.string(), paths: z.array(z.string()) })),
  links: z.array(z.object({ from: z.string(), to: z.string(), label: z.string() })),
});

export type Diagram = { architecture: Architecture | null; source: "inspection" | "free" } | null;

// The saved diagram, if any: the Deep Inspection's first, then a free one. Never calls Claude.
// null: nothing saved yet. { architecture: null }: drawn before, with no separate parts to show.
export async function savedDiagram(ref: RepoRef): Promise<Diagram> {
  const key = repoKey(ref.owner, ref.repo);
  const [insp, free] = await Promise.all([getInspection(key), getDiagram(key)]);
  const fromInspection = (insp?.data as { architecture?: Architecture | null } | undefined)?.architecture;
  if (fromInspection && fromInspection.parts.length >= 2) return { architecture: fromInspection, source: "inspection" };
  if (free) return { architecture: free.architecture, source: "free" };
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

// Draws, checks and saves a new diagram. The repo's manual must already be saved (its key files are the input).
export async function drawDiagram(ref: RepoRef, opts: { client?: Anthropic } = {}): Promise<Diagram> {
  const key = repoKey(ref.owner, ref.repo);
  const manual = (await getCached(key))?.data as Manual | undefined;
  if (!manual?.meta?.branch) throw new DiagramError("Open this repo's manual first, then draw its diagram.", 404);
  const { entries, truncated } = await getTree(ref, manual.meta.branch);
  const paths = entries.map((e) => e.path);
  if (!paths.length) throw new DiagramError("This repo has no files to draw from.", 422);

  // One drawing per repo a day for the whole site: a second click while it's drawing is turned away as a duplicate.
  const day = new Date().toISOString().slice(0, 10);
  const requestId = `dg-${createHash("sha256").update(`${key}|${day}`).digest("hex").slice(0, 32)}`;
  let reservation;
  try {
    reservation = await reserve({ pool: "diagram", account: "site", requestId, model: DIAGRAM_MODEL, repo: key, amount: WORST });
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
    const client = opts.client ?? new Anthropic();
    const res = await client.messages.parse({
      model: DIAGRAM_MODEL,
      max_tokens: MAX_OUTPUT,
      output_config: { effort: "low", format: zodOutputFormat(Out) },
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: `<repo>${manual.meta.fullName ?? `${ref.owner}/${ref.repo}`}</repo>\n<description>${manual.meta.description ?? ""}</description>\n<file_list${truncated ? ' truncated="true"' : ""}>\n${fileList(paths)}\n</file_list>\n<files>\n${excerpts(manual.files ?? {})}\n</files>`,
        },
      ],
    });
    spent = true;
    await settle(reservation.key, DIAGRAM_MODEL, [res.usage]);
    const out = res.parsed_output;
    if (!out || res.stop_reason !== "end_turn") throw new DiagramError("The diagram couldn't be drawn this time. Try again later.", 502);
    const architecture = checkArchitecture(out, paths);
    const kept = architecture && architecture.parts.length >= 2 ? architecture : null;
    await saveDiagram(key, kept, DIAGRAM_MODEL);
    return { architecture: kept, source: "free" };
  } finally {
    // Nothing was spent (the call failed before Claude answered): free the hold, so it can be tried again today.
    if (!spent) await release(reservation.key);
  }
}

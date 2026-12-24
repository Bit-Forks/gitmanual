import { NextResponse } from "next/server";
import { repoHidden, repoKey } from "@/lib/db";
import { canDraw, DiagramError, drawDiagram, savedDiagram } from "@/lib/diagram";
import { GitHubError, parseRepoUrl } from "@/lib/github";
import { limit, LimitError, limitHeaders, visitor } from "@/lib/limit";
import { REMOVED } from "@/lib/pipeline";

// The free "How it fits together" on manuals (lib/diagram.ts).
//   GET  ?repo=owner/name → { diagram | null, canDraw } (what's saved; never calls Claude). Shared by everyone, so the
//        CDN keeps it for a minute.
//   POST { repo } → { diagram } (draws one when nothing is saved, or when the saved one is stale: drawn before part
//        kinds and steps; a current one is returned as it is). People only: bots and scripts get a 403, and each
//        visitor and the whole site have an hourly limit.
export const maxDuration = 60;

const BOT = /bot|crawl|spider|slurp|preview|fetch|curl|wget|python|headless|facebookexternalhit|embedly|monitor|lighthouse/i;
const noStore = { "Cache-Control": "private, no-store" };

function repoFrom(input: string | null | undefined) {
  const ref = input ? parseRepoUrl(input) : null;
  return ref ? { owner: ref.owner, repo: ref.repo } : null; // the main branch's diagram, also on a branch's manual
}

export async function GET(req: Request) {
  const ref = repoFrom(new URL(req.url).searchParams.get("repo"));
  if (!ref) return NextResponse.json({ error: "Expected ?repo=owner/name" }, { status: 400, headers: noStore });
  if (await repoHidden(repoKey(ref.owner, ref.repo))) return NextResponse.json({ error: REMOVED }, { status: 404, headers: noStore });
  const diagram = await savedDiagram(ref);
  return NextResponse.json({ diagram, canDraw: canDraw() }, { headers: { "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=300" } });
}

export async function POST(req: Request) {
  const ua = req.headers.get("user-agent") ?? "";
  if (!ua || BOT.test(ua)) return NextResponse.json({ error: "Diagrams are drawn for people opening a manual." }, { status: 403, headers: noStore });
  const { repo } = (await req.json().catch(() => ({}))) as { repo?: string };
  const ref = repoFrom(repo);
  if (!ref) return NextResponse.json({ error: "Expected { repo }" }, { status: 400, headers: noStore });
  if (await repoHidden(repoKey(ref.owner, ref.repo))) return NextResponse.json({ error: REMOVED }, { status: 404, headers: noStore });
  const saved = await savedDiagram(ref);
  if (saved && !saved.stale) return NextResponse.json({ diagram: saved }, { headers: noStore });
  if (!canDraw()) return saved ? NextResponse.json({ diagram: saved }, { headers: noStore }) : NextResponse.json({ error: "Diagrams aren't available right now." }, { status: 503, headers: noStore });
  try {
    await limit("diagram", visitor(req.headers));
    return NextResponse.json({ diagram: await drawDiagram(ref) }, { headers: noStore });
  } catch (e) {
    if (e instanceof LimitError) return NextResponse.json({ error: e.message }, { status: 429, headers: { ...noStore, ...limitHeaders(e) } });
    if (e instanceof DiagramError)
      return NextResponse.json({ error: e.message }, { status: e.status, headers: { ...noStore, ...(e.retryAfter ? { "Retry-After": String(e.retryAfter) } : {}) } });
    if (e instanceof GitHubError) return NextResponse.json({ error: "GitHub didn't answer. Try again in a minute." }, { status: 502, headers: noStore });
    console.error("gitmanual diagram:", e);
    return NextResponse.json({ error: "The diagram couldn't be drawn this time. Try again later." }, { status: 500, headers: noStore });
  }
}

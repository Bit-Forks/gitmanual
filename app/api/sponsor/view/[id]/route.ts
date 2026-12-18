import { sponsorView } from "@/lib/db";

// A sponsor's ad seen: at least half of it on screen for a second (app/carbon.tsx sends it with sendBeacon, after
// the page is up, so it never slows a page). Bots aren't counted. No cookies, nothing about the visitor is kept:
// only the total. Always answers 204 at once, whatever happened.
const BOT = /bot|crawl|spider|slurp|preview|fetch|curl|wget|python|headless|facebookexternalhit|embedly|monitor|lighthouse/i;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const ua = req.headers.get("user-agent") ?? "";
  if (Number.isInteger(id) && id > 0 && ua && !BOT.test(ua)) await sponsorView(id);
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}

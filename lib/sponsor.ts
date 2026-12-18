// Direct-sold ads (sponsors), shown in the ad slot instead of the ad networks while a booking runs (app/carbon.tsx).
// Safe in the browser; the database side is in lib/db.ts.

export const SPONSOR_LIMITS = { name: 60, text: 110, url: 500, imageBytes: 300_000 };
export const SPONSOR_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];

// What the site gets from /api/sponsor: enough to draw the ad, nothing else.
// share: the % of page views it gets (100 for exclusive); the rest go to the ad networks.
export type PublicSponsor = { id: number; name: string; text: string; image: string | null; href: string; package: "shared" | "exclusive"; share: number };

// A shared booking's share of page views: 50 unless set, between 10 and 90 so both sides always get some.
export const SHARE_DEFAULT = 50;
export const SHARE_MIN = 10;
export const SHARE_MAX = 90;
export const cleanShare = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && v !== null && v !== "" ? Math.round(Math.min(SHARE_MAX, Math.max(SHARE_MIN, n))) : SHARE_DEFAULT;
};

// Today as YYYY-MM-DD in UTC: bookings start and end on whole UTC days.
export const today = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);

const DAY = /^\d{4}-\d{2}-\d{2}$/;

// Checks a booking from /admin/sponsors. Returns the clean booking, or what's wrong.
export function checkSponsor(b: Record<string, unknown>):
  | { name: string; text: string; url: string; package: "shared" | "exclusive"; share: number; startsOn: string; endsOn: string }
  | string {
  const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const name = str(b.name, SPONSOR_LIMITS.name);
  const text = str(b.text, SPONSOR_LIMITS.text);
  const url = str(b.url, SPONSOR_LIMITS.url);
  const startsOn = str(b.startsOn, 10);
  const endsOn = str(b.endsOn, 10);
  if (!name) return "Add the sponsor's name.";
  if (!text) return "Add the line of text.";
  try {
    if (new URL(url).protocol !== "https:") return "The link has to start with https://.";
  } catch {
    return "The link isn't a web address.";
  }
  if (!DAY.test(startsOn) || !DAY.test(endsOn) || isNaN(Date.parse(startsOn)) || isNaN(Date.parse(endsOn))) return "Pick a start and an end date.";
  if (endsOn < startsOn) return "The end date is before the start date.";
  const pkg = b.package === "exclusive" ? "exclusive" : "shared";
  return { name, text, url, package: pkg, share: pkg === "exclusive" ? 100 : cleanShare(b.share), startsOn, endsOn };
}

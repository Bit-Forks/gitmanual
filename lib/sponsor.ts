// Direct-sold ads (sponsors), shown in the ad slot instead of the ad networks while a booking runs (app/carbon.tsx).
// Safe in the browser; the database side is in lib/db.ts.

export const SPONSOR_LIMITS = { name: 60, text: 110, url: 500, imageBytes: 300_000, title: 40, subtitle: 70, button: 24 };
export const SPONSOR_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];

// Two kinds of ad. "template": the site draws it from the sponsor's logo, a title, a subtitle and a button, on a light
// or dark card (app/sponsor-ad.tsx), so it matches the page and reads at every size. "picture": the sponsor's own
// finished picture (3:2), with an optional line under it. The picture column holds the logo for a template.
export type SponsorKind = "template" | "picture";
export type SponsorTheme = "light" | "dark";
export type SponsorDesign = { kind: SponsorKind; title: string; subtitle: string; button: string; color: string; theme: SponsorTheme };

// What the site gets from /api/sponsor: enough to draw the ad, nothing else.
// share: the % of page views it gets (100 for exclusive); the rest go to the ad networks.
export type PublicSponsor = SponsorDesign & { id: number; name: string; text: string; image: string | null; href: string; package: "shared" | "exclusive"; share: number };

// The button: the sponsor's own words, or "Try <name>". Its colour: the one picked, or ink on light and white on dark.
export const buttonLabel = (s: { button: string; name: string }) => s.button.trim() || `Try ${s.name}`;
export const buttonColor = (s: { color: string; theme: SponsorTheme }) => (HEX.test(s.color) ? s.color : s.theme === "dark" ? "#ffffff" : "#15161a");
// Dark or light text on a button colour, whichever reads better (WCAG relative luminance).
export function textOn(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return (l + 0.05) / 0.05 > 1.05 / (l + 0.05) ? "#15161a" : "#ffffff";
}
const HEX = /^#[0-9a-f]{6}$/i;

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
  | (SponsorDesign & { name: string; text: string; url: string; package: "shared" | "exclusive"; share: number; startsOn: string; endsOn: string })
  | string {
  const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const name = str(b.name, SPONSOR_LIMITS.name);
  const text = str(b.text, SPONSOR_LIMITS.text);
  const url = str(b.url, SPONSOR_LIMITS.url);
  const startsOn = str(b.startsOn, 10);
  const endsOn = str(b.endsOn, 10);
  if (!name) return "Add the sponsor's name.";
  const kind: SponsorKind = b.kind === "template" ? "template" : "picture";
  const title = str(b.title, SPONSOR_LIMITS.title);
  const subtitle = str(b.subtitle, SPONSOR_LIMITS.subtitle);
  const button = str(b.button, SPONSOR_LIMITS.button);
  const color = HEX.test(str(b.color, 7)) ? str(b.color, 7).toLowerCase() : "";
  const theme: SponsorTheme = b.theme === "dark" ? "dark" : "light";
  if (kind === "template" && !title) return "Add the title.";
  // The line under the picture is optional: a picture alone is a whole ad (and a picture is required, in the route).
  try {
    if (new URL(url).protocol !== "https:") return "The link has to start with https://.";
  } catch {
    return "The link isn't a web address.";
  }
  if (!DAY.test(startsOn) || !DAY.test(endsOn) || isNaN(Date.parse(startsOn)) || isNaN(Date.parse(endsOn))) return "Pick a start and an end date.";
  if (endsOn < startsOn) return "The end date is before the start date.";
  const pkg = b.package === "exclusive" ? "exclusive" : "shared";
  return { name, text, url, package: pkg, share: pkg === "exclusive" ? 100 : cleanShare(b.share), startsOn, endsOn, kind, title, subtitle, button, color, theme };
}

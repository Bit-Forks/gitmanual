import type { Analysis } from "./detect";
import { fitCheck } from "./fit";
import type { InstallOptions } from "./install";
import { OS_LIST, type OS } from "./os";

// A repo's searchable facts as one space-separated string, stored next to it so lists and suggestions are a
// LIKE query instead of parsing every manual. " os:windows " = it runs on Windows (verdict yes),
// " dl:windows " = it has a ready-made Windows download, " t:self-hosted " = a GitHub topic.
// For search engines (app/sitemap.ts, the manual's metadata): " page:windows " = the Windows page says something the
// main manual doesn't, so it's worth its own place in search; " bait " = a repo that looks like bait (see BAIT).
// Bump FACETS_VERSION when the format changes; older rows are rebuilt from their stored manual.
export const FACETS_VERSION = "f3";

// A real app or binary for the system: a release file or the project's own download page.
// (install.platforms also counts package-manager installs like pip, which aren't a download.)
export const hasDownload = (install: InstallOptions, os: OS) =>
  Boolean(install.release?.assets.some((a) => a.os === os) || install.downloadPage?.platforms.includes(os));

type Data = { meta: { fullName?: string; description?: string | null; topics?: string[]; archived: boolean }; analysis: Analysis; install: InstallOptions };

// The main manual opens on macOS, so /owner/repo/macos is the same page and never needs its own place in search.
// Windows and Linux pages do when what they tell you differs from it: other commands, their own notes, a download
// for that system, or a different answer to "will it run?" (people search "<repo> windows" for exactly that).
const commands = (d: Data, os: OS) => JSON.stringify((d.analysis.steps?.[os] ?? []).map((s) => s.commands));
export function ownOsPage(d: Data, os: OS): boolean {
  if (os === "mac") return false;
  const fit = (o: OS) => fitCheck(d.analysis, d.install, o, null, d.meta.archived).status;
  return (
    commands(d, os) !== commands(d, "mac") ||
    (d.analysis.osNotes?.[os] ?? []).join("\n") !== (d.analysis.osNotes?.mac ?? []).join("\n") ||
    hasDownload(d.install, os) ||
    fit(os) !== fit("mac")
  );
}

// Repos built to bait clicks: scams and freebies ("2 years of Google AI Pro, zero cost"), cracks and cheats,
// adult and gambling. Their manuals stay up for whoever has the link but are kept out of search, so they don't
// pull down how search engines see the rest of the site. ("AirDrop" alone is Apple's: LocalSend is "an alternative to AirDrop".) Narrower than lib/github.ts BAIT (which keeps them off the shelf):
// "free" and "hack" alone are often honest here.
const BAIT = new RegExp(
  [
    String.raw`\b(crack(ed|s)?|keygen|cheats?|aimbot|wallhack|spoofer|injector|jailbreak|uncensored|giveaway)\b|\bairdrop[ _-]?(bot|farm\w*|hunt\w*|claim\w*)`,
    String.raw`zero[ _-]?cost|\b\d+[ _-]?(years?|months?)[ _-]?free\b|\bfree[ _-]?(robux|v-?bucks|netflix|premium|nitro|followers)\b`,
    String.raw`\b(ai|google|gemini|chatgpt|gpt|claude|spotify|netflix|youtube|discord)[ _-]?(pro|premium|plus|nitro)[ _-]?(helper|free|trial|auto|unlock\w*)`,
    String.raw`\b(nsfw|porn\w*|nude|nudes|hentai|onlyfans|casino|betting|gambl\w*)\b`,
  ].join("|"),
  "i",
);
export const isBait = (fullName: string, description: string | null | undefined) => BAIT.test(`${fullName.replace(/\//g, " ")} ${description ?? ""}`);

export function facetsOf(d: Data): string {
  const tokens = [FACETS_VERSION];
  for (const os of OS_LIST) {
    if (fitCheck(d.analysis, d.install, os, null, d.meta.archived).status === "yes") tokens.push(`os:${os}`);
    if (hasDownload(d.install, os)) tokens.push(`dl:${os}`);
    if (ownOsPage(d, os)) tokens.push(`page:${os}`);
  }
  if (d.meta.fullName && isBait(d.meta.fullName, d.meta.description)) tokens.push("bait");
  for (const t of d.meta.topics ?? []) if (/^[a-z0-9-]+$/i.test(t)) tokens.push(`t:${t.toLowerCase()}`);
  // Padded with spaces so every token can be matched as "% token %".
  return ` ${tokens.join(" ")} `;
}

// Topics too broad to say two repos do the same job: events, labels, languages and the systems themselves.
const BROAD = new Set(
  "hacktoberfest open-source opensource oss foss free awesome github cross-platform docker linux macos windows python javascript typescript go golang rust ruby php java kotlin swift c cpp csharp dotnet nodejs node react vue nextjs".split(" "),
);

// The topics worth matching on, as facet tokens ("t:self-hosted").
export const topicsOf = (facets: string) => facets.split(" ").filter((t) => t.startsWith("t:") && !BROAD.has(t.slice(2)) && !/^hacktoberfest/.test(t.slice(2)));

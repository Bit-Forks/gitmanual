import type { Architecture } from "./inspection/types";

// "How it fits together": shared by the Deep Inspection and the free diagram on every manual (lib/diagram.ts).
// Pure and client-safe: the layers the diagram draws, the checks on what Claude wrote, and the Mermaid copy.

export type { Architecture };

// Parts sorted into layers, left to right, by their name first and then their role.
export const LAYERS: { name: string; re: RegExp }[] = [
  { name: "What people use", re: /front|web ?(ui|app|client)|\bui\b|client|browser|mobile|desktop|cli\b|command|extension|dashboard|website|editor|app shell/i },
  { name: "What runs it", re: /api|backend|server|service|worker|queue|job|schedul|gateway|bot|engine|core|runtime|plugin|node|pipeline|realtime|streaming/i },
  { name: "Where data lives", re: /database|\bdb\b|postgres|mysql|sqlite|mongo|redis|cache|storage|s3|search|index|vector|file ?system|blob/i },
  { name: "Outside services", re: /external|third|provider|openai|anthropic|stripe|email|smtp|oauth|\bllm\b|ai model|cloud|webhook|github|google/i },
];

export function layerOf(p: { name: string; role: string }): number {
  const text = `${p.name} ${p.role}`;
  // The name decides first: "Web app" is something people use even when its role mentions the API it calls.
  for (const t of [p.name, text]) {
    const hit = [2, 3, 0, 1].find((i) => LAYERS[i].re.test(t));
    if (hit !== undefined) return hit;
  }
  return 1;
}

// What Claude returned, before the checks.
export type RawArchitecture = { summary: string; parts: { name: string; role: string; paths: string[] }[]; links?: { from: string; to: string; label: string }[] };

// Keeps only what the files back up: up to 8 parts, each with 1-3 paths that exist (a file or a folder), and links
// only between parts that are kept. Null when no part is left (a library, or nothing solid); the diagram itself needs 2.
export function checkArchitecture(raw: RawArchitecture | null | undefined, paths: string[]): Architecture | null {
  if (!raw || !raw.parts?.length) return null;
  const exists = new Set(paths);
  const dirs = new Set(paths.flatMap((p) => p.split("/").slice(0, -1).map((_, i, a) => a.slice(0, i + 1).join("/"))));
  const parts = raw.parts
    .slice(0, 8)
    .map((p) => ({
      name: p.name.trim().slice(0, 40),
      role: p.role.trim().slice(0, 200),
      paths: p.paths
        .slice(0, 3)
        .map((x) => x.trim().replace(/^\.?\//, "").replace(/\/$/, ""))
        .filter((x) => exists.has(x) || dirs.has(x)),
    }))
    .filter((p, i, all) => p.name && p.paths.length && all.findIndex((o) => o.name === p.name) === i);
  const names = new Set(parts.map((p) => p.name));
  const links = (raw.links ?? [])
    .map((l) => ({ from: l.from.trim().slice(0, 40), to: l.to.trim().slice(0, 40), label: l.label.trim().slice(0, 30) }))
    .filter((l, i, all) => names.has(l.from) && names.has(l.to) && l.from !== l.to && all.findIndex((o) => o.from === l.from && o.to === l.to) === i)
    .slice(0, 14);
  return parts.length ? { summary: raw.summary.trim().slice(0, 400), parts, links } : null;
}

// A part's first path on GitHub. GitHub sends a /blob/ link to a folder on to its /tree/ page, so one form does both.
export function partUrl(htmlUrl: string, ref: string, path: string): string {
  return `${htmlUrl.replace(/\/$/, "")}/blob/${encodeURIComponent(ref)}/${path.split("/").map(encodeURIComponent).join("/")}`;
}

// Mermaid text for "Copy as Mermaid": one box per part, grouped by layer, the links with their labels, and a click
// link to each part's code. GitHub draws it in a README or issue; mermaid.live opens it too.
export function toMermaid(a: Architecture, url?: (path: string) => string): string {
  const safe = (s: string) => s.replace(/"/g, "#quot;").replace(/[<>]/g, "").replace(/[\r\n]+/g, " ");
  const id = new Map(a.parts.map((p, i) => [p.name, `p${i + 1}`]));
  const lines = ["flowchart LR"];
  const used = [...new Set(a.parts.map(layerOf))].sort((x, y) => x - y);
  for (const l of used) {
    lines.push(`  subgraph L${l + 1}["${LAYERS[l].name}"]`);
    for (const p of a.parts.filter((x) => layerOf(x) === l)) lines.push(`    ${id.get(p.name)}["${safe(p.name)}"]`);
    lines.push("  end");
  }
  for (const k of a.links ?? []) {
    const [f, t] = [id.get(k.from), id.get(k.to)];
    if (f && t) lines.push(k.label ? `  ${f} -->|"${safe(k.label)}"| ${t}` : `  ${f} --> ${t}`);
  }
  if (url) for (const p of a.parts) if (p.paths[0]) lines.push(`  click ${id.get(p.name)} "${url(p.paths[0])}" _blank`);
  return lines.join("\n");
}

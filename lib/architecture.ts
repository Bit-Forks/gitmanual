import type { Architecture, PartKind } from "./inspection/types";

// "How it fits together": shared by the Deep Inspection and the free diagram on every manual (lib/diagram.ts).
// Pure and client-safe: the layers the diagram draws, the checks on what Claude wrote, and the Mermaid copy.

export type { Architecture, PartKind };

// Parts sorted into layers, left to right, by their name first and then their role.
export const LAYERS: { name: string; re: RegExp }[] = [
  { name: "What people use", re: /front|web ?(ui|app|client)|\bui\b|client|browser|mobile|desktop|cli\b|command|extension|dashboard|website|editor|app shell/i },
  { name: "What runs it", re: /api|backend|server|service|worker|queue|job|schedul|gateway|bot|engine|core|runtime|plugin|node|pipeline|realtime|streaming/i },
  { name: "Where data lives", re: /database|\bdb\b|postgres|mysql|sqlite|mongo|redis|cache|storage|s3|search|index|vector|file ?system|blob/i },
  { name: "Outside services", re: /external|third|provider|openai|anthropic|stripe|email|smtp|oauth|\bllm\b|ai model|cloud|webhook|github|google/i },
];

export const KINDS: PartKind[] = ["app", "cli", "server", "worker", "data", "outside"];
const KIND_LAYER: Record<PartKind, number> = { app: 0, cli: 0, server: 1, worker: 1, data: 2, outside: 3 };

// The kind Claude gave decides; older diagrams (no kind) go by the words.
export function layerOf(p: { name: string; role: string; kind?: PartKind }): number {
  if (p.kind) return KIND_LAYER[p.kind];
  const text = `${p.name} ${p.role}`;
  // The name decides first: "Web app" is something people use even when its role mentions the API it calls.
  for (const t of [p.name, text]) {
    const hit = [2, 3, 0, 1].find((i) => LAYERS[i].re.test(t));
    if (hit !== undefined) return hit;
  }
  return 1;
}

// What Claude returned, before the checks.
export type RawArchitecture = {
  summary: string;
  parts: { name: string; role: string; paths: string[]; kind?: string }[];
  links?: { from: string; to: string; label: string }[];
  steps?: { from: string; to: string; text: string }[];
};

// Keeps only what the files back up: up to 8 parts, each with 1-3 paths that exist (a file or a folder), links only
// between parts that are kept, and up to 5 steps between them (a step's path is always drawn, so it adds its link if
// missing). Null when no part is left (a library, or nothing solid); the diagram itself needs 2.
// "Your program" calling a library is the reader's own code, not a part of the repo.
const READERS_OWN = /^(your|the user's|user's)\s+(own\s+)?(program|code|app|application|project|script|tool)s?$/i;

export function checkArchitecture(raw: RawArchitecture | null | undefined, paths: string[]): Architecture | null {
  if (!raw || !raw.parts?.length) return null;
  const exists = new Set(paths);
  const dirs = new Set(paths.flatMap((p) => p.split("/").slice(0, -1).map((_, i, a) => a.slice(0, i + 1).join("/"))));
  const parts = raw.parts
    .slice(0, 8)
    .map((p) => ({
      name: p.name.trim().slice(0, 40),
      role: p.role.trim().slice(0, 200),
      ...(KINDS.includes(p.kind as PartKind) ? { kind: p.kind as PartKind } : {}),
      paths: p.paths
        .slice(0, 3)
        .map((x) => x.trim().replace(/^\.?\//, "").replace(/\/$/, ""))
        .filter((x) => exists.has(x) || dirs.has(x)),
    }))
    .filter((p, i, all) => p.name && !READERS_OWN.test(p.name) && p.paths.length && all.findIndex((o) => o.name === p.name) === i);
  const names = new Set(parts.map((p) => p.name));
  const links = (raw.links ?? [])
    .map((l) => ({ from: l.from.trim().slice(0, 40), to: l.to.trim().slice(0, 40), label: l.label.trim().slice(0, 30) }))
    .filter((l, i, all) => names.has(l.from) && names.has(l.to) && l.from !== l.to && all.findIndex((o) => o.from === l.from && o.to === l.to) === i)
    .slice(0, 14);
  const steps = (raw.steps ?? [])
    .map((s) => {
      const [from, to] = [s.from.trim().slice(0, 40), s.to.trim().slice(0, 40)];
      return { from, to: to === from ? "" : to, text: s.text.trim().slice(0, 160) };
    })
    .filter((s) => names.has(s.from) && (!s.to || names.has(s.to)) && s.text)
    .slice(0, 5);
  for (const s of steps) if (s.to && !links.some((l) => l.from === s.from && l.to === s.to)) links.push({ from: s.from, to: s.to, label: "" });
  if (parts.length < 2) return null; // one part alone is a library or a single program: nothing to draw
  return { summary: raw.summary.trim().slice(0, 400), parts, links, ...(steps.length ? { steps } : {}) };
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
  // A link a step travels along carries the step's number, as in the drawing.
  const stepNo = (k: { from: string; to: string }) => (a.steps ?? []).findIndex((s) => s.from === k.from && s.to === k.to) + 1;
  for (const k of a.links ?? []) {
    const [f, t] = [id.get(k.from), id.get(k.to)];
    const n = stepNo(k);
    const label = [n ? `${n}.` : "", k.label].filter(Boolean).join(" ");
    if (f && t) lines.push(label ? `  ${f} -->|"${safe(label)}"| ${t}` : `  ${f} --> ${t}`);
  }
  if (url) for (const p of a.parts) if (p.paths[0]) lines.push(`  click ${id.get(p.name)} "${url(p.paths[0])}" _blank`);
  return lines.join("\n");
}

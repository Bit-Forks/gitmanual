import assert from "node:assert/strict";
import { test } from "node:test";
import type { Architecture, PartKind } from "../lib/architecture.ts";
import { layoutDiagram, roundedPath, type Layout } from "../lib/diagram-layout.ts";

// lib/diagram-layout.ts: where "How it fits together" puts each part and how its lines run.
const part = (name: string, kind: PartKind) => ({ name, kind, role: "r", paths: ["x"] });
const link = (from: string, to: string) => ({ from, to, label: "" });
const draw = (a: Architecture, width = 722) => layoutDiagram(a, { width, cardH: 96 });
const box = (L: Layout, n: string) => L.boxes.find((b) => b.name === n)!;

// Everything that makes lines hard to follow: a line through a card, or two lines on (or right next to) one track.
function problems(L: Layout) {
  const out: string[] = [];
  const segs = L.lines.flatMap((l) => l.points.slice(1).map((p, i) => ({ l, a: l.points[i], b: p })));
  for (const s of segs)
    for (const b of L.boxes.filter((b) => b.name !== s.l.from && b.name !== s.l.to)) {
      const [[x1, y1], [x2, y2]] = [s.a, s.b];
      if (Math.max(x1, x2) > b.x && Math.min(x1, x2) < b.x + b.w && Math.max(y1, y2) > b.y && Math.min(y1, y2) < b.y + b.h) out.push(`${s.l.from} → ${s.l.to} crosses ${b.name}`);
    }
  for (let i = 0; i < segs.length; i++)
    for (let j = i + 1; j < segs.length; j++) {
      const [p, q] = [segs[i], segs[j]];
      if (p.l === q.l || (p.a[0] === p.b[0]) !== (q.a[0] === q.b[0])) continue;
      const [k, o] = p.a[0] === p.b[0] ? [0, 1] : [1, 0];
      const overlap = Math.min(Math.max(p.a[o], p.b[o]), Math.max(q.a[o], q.b[o])) - Math.max(Math.min(p.a[o], p.b[o]), Math.min(q.a[o], q.b[o]));
      if (Math.abs(p.a[k] - q.a[k]) < 10 && overlap > 1) out.push(`${p.l.from} → ${p.l.to} runs along ${q.l.from} → ${q.l.to}`);
    }
  // Step numbers (24px circles) never sit on top of each other.
  const nums = [...L.lines.filter((l) => l.badge).map((l) => ({ n: l.step, at: l.badge! })), ...L.marks.map((m) => ({ n: m.step, at: [m.x, m.y] as const }))];
  for (let i = 0; i < nums.length; i++)
    for (let j = i + 1; j < nums.length; j++)
      if (Math.hypot(nums[i].at[0] - nums[j].at[0], nums[i].at[1] - nums[j].at[1]) < 24) out.push(`step ${nums[i].n} touches step ${nums[j].n}`);
  return out;
}

// gitdiagram's drawing: a page, three things that run it, saved diagrams and two outside services.
const gitdiagram: Architecture = {
  summary: "s",
  parts: [part("Web page", "app"), part("Generation engine", "server"), part("AI agent access", "server"), part("Background jobs", "worker"), part("Saved diagrams", "data"), part("GitHub", "outside"), part("AI provider", "outside")],
  links: [link("Web page", "Generation engine"), link("Web page", "Background jobs"), link("AI agent access", "Saved diagrams"), link("Generation engine", "GitHub"), link("Generation engine", "AI provider"), link("Generation engine", "Saved diagrams"), link("Background jobs", "AI provider"), link("Web page", "Saved diagrams")],
  steps: [
    { from: "Web page", to: "Generation engine", text: "You paste a repo." },
    { from: "Generation engine", to: "GitHub", text: "It reads the files." },
    { from: "Generation engine", to: "AI provider", text: "It asks the AI." },
    { from: "Generation engine", to: "Saved diagrams", text: "It saves the diagram." },
    { from: "Web page", to: "Saved diagrams", text: "You open it." },
  ],
};

// stable-diffusion-webui's: a page and a launcher, the engine with add-ons, the model files.
const webui: Architecture = {
  summary: "s",
  parts: [part("Startup script", "cli"), part("Web page", "app"), part("Image engine", "server"), part("Model files", "data"), part("Extensions", "server")],
  links: [link("Startup script", "Web page"), link("Web page", "Image engine"), link("Image engine", "Model files"), link("Extensions", "Image engine"), link("Image engine", "Web page")],
  steps: [
    { from: "Startup script", to: "", text: "You run the script." },
    { from: "Web page", to: "Image engine", text: "You type a prompt." },
    { from: "Image engine", to: "Model files", text: "It loads the model." },
    { from: "Image engine", to: "Web page", text: "The image comes back." },
  ],
};

test("layout: what people use, what runs it, then data and outside services, left to right in named bands", () => {
  const L = draw(gitdiagram);
  assert.deepEqual(L.bands.map((b) => b.name), ["What people use", "What runs it", "Data and outside services"]);
  const [use, runs, data] = L.bands;
  for (const n of ["Web page"]) assert.ok(box(L, n).x > use.x && box(L, n).x + box(L, n).w < use.x + use.w, n);
  for (const n of ["Generation engine", "AI agent access", "Background jobs"]) assert.ok(box(L, n).x > runs.x && box(L, n).x + box(L, n).w < runs.x + runs.w, n);
  for (const n of ["Saved diagrams", "GitHub", "AI provider"]) assert.ok(box(L, n).x > data.x && box(L, n).x + box(L, n).w < data.x + data.w, n);
  assert.ok(use.x + use.w < runs.x && runs.x + runs.w < data.x, "bands don't touch");
});

test("layout: a chain inside a band gets its own columns", () => {
  const L = draw(webui);
  assert.ok(box(L, "Startup script").col < box(L, "Web page").col, "the script starts the page: a column before it");
  assert.ok(box(L, "Extensions").col < box(L, "Image engine").col, "add-ons plug into the engine: a column before it");
  assert.equal(box(L, "Web page").y, box(L, "Image engine").y, "the main flow is one straight row");
  assert.equal(box(L, "Image engine").y, box(L, "Model files").y);
});

test("layout: no line crosses a card or runs along another line", () => {
  for (const a of [gitdiagram, webui]) assert.deepEqual(problems(draw(a)), []);
  // Every line leaving one part gets its own spot on the edge.
  const L = draw(gitdiagram);
  const starts = L.lines.filter((l) => l.from === "Generation engine").map((l) => l.points[0].join(","));
  assert.equal(new Set(starts).size, starts.length);
});

test("layout: a there-and-back pair is two lines side by side, with their numbers apart", () => {
  const L = draw(webui);
  const go = L.lines.find((l) => l.from === "Web page" && l.to === "Image engine")!;
  const back = L.lines.find((l) => l.from === "Image engine" && l.to === "Web page")!;
  assert.notEqual(go.points[0][1], back.points.at(-1)![1]);
  assert.ok(Math.hypot(go.badge![0] - back.badge![0], go.badge![1] - back.badge![1]) >= 26);
});

test("layout: numbers go on the lines the steps travel, and on the part for a step inside one part", () => {
  const L = draw(webui);
  assert.deepEqual(L.lines.filter((l) => l.step).map((l) => [l.step, l.from, l.to]).sort(), [[2, "Web page", "Image engine"], [3, "Image engine", "Model files"], [4, "Image engine", "Web page"]]);
  assert.deepEqual(L.marks.map((m) => [m.step, m.part]), [[1, "Startup script"]]);
  assert.equal(L.lines.find((l) => !l.step)?.badge, null);
});

test("layout: every line ends at the edge of the part it goes to", () => {
  for (const a of [gitdiagram, webui]) {
    const L = draw(a);
    for (const l of L.lines) {
      const B = box(L, l.to);
      const [x, y] = l.points.at(-1)!;
      const onSide = (Math.abs(x - B.x) <= 2 || Math.abs(x - B.x - B.w) <= 2) && y >= B.y && y <= B.y + B.h;
      const onTop = (Math.abs(y - B.y) <= 2 || Math.abs(y - B.y - B.h) <= 2) && x >= B.x && x <= B.x + B.w;
      assert.ok(onSide || onTop, `${l.from} → ${l.to} ends at ${x},${y}`);
    }
  }
});

test("layout: a link that would cut through a part goes over the top, or out of the side when a part is above", () => {
  const L = draw(gitdiagram);
  const over = L.lines.find((l) => l.from === "Web page" && l.to === "Saved diagrams")!;
  const top = Math.min(...L.boxes.map((b) => b.y));
  assert.ok(over.points.some(([, y]) => y < top), "runs above the cards");
  assert.deepEqual(problems(L), []);
});

test("layout: gaps widen for the lines that run down them; cards keep a readable size and the drawing zooms", () => {
  const L = draw(gitdiagram);
  const xs = [...new Set(L.boxes.map((b) => b.x))].sort((a, b) => a - b);
  for (let i = 1; i < xs.length; i++) assert.ok(xs[i] - xs[i - 1] - L.boxes[0].w >= 96);
  const narrow = draw(webui, 360);
  assert.ok(narrow.boxes[0].w >= 196);
  assert.ok(narrow.width > 360, "wider than the space: the component scales it to fit");
});

test("layout: corners are rounded, but never more than half a short segment, and the ends stay straight", () => {
  assert.equal(roundedPath([[0, 0], [100, 0], [100, 50]]), "M0 0 L90 0 Q100 0 100 10 L100 50");
  // A 6px jog: each bend gets at most 3px, so the two bends don't overlap.
  assert.equal(roundedPath([[0, 0], [50, 0], [50, 6], [100, 6]]), "M0 0 L47 0 Q50 0 50 3 L50 3 Q50 6 53 6 L100 6");
  assert.equal(roundedPath([[0, 0], [40, 0], [80, 0]]), "M0 0 L40 0 L80 0", "no bend, no curve");
  // Every drawn line still starts and ends where the layout put it.
  for (const l of draw(gitdiagram).lines) {
    const d = roundedPath(l.points);
    const [[x0, y0], [x1, y1]] = [l.points[0], l.points[l.points.length - 1]];
    assert.ok(d.startsWith(`M${+x0.toFixed(1)} ${+y0.toFixed(1)}`) && d.endsWith(`L${+x1.toFixed(1)} ${+y1.toFixed(1)}`));
  }
});

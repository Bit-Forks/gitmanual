import { LAYERS, layerOf, type Architecture } from "./architecture";

// Where "How it fits together" puts each part and how each line runs. Pure (no DOM), so it's tested on its own
// (tests/diagram-layout.test.mts) and the component only draws what it returns.
//
// Left to right in three bands: what people use, what runs it, and where data lives (with outside services). A band
// with a chain inside it (a server handing work to a worker) gets a column per link of the chain. Within a column, a
// part sits level with the parts it's linked to when it can.
//
// Lines never share a track: each one leaves and enters its parts at its own spot along the edge, and runs through
// the gaps between columns on its own lane, in the order that crosses the fewest other lines. A link that would
// cut through a part goes over the top instead. With at most 8 parts this stays small enough to do by hand.

export type Point = [number, number];
export type Box = { name: string; x: number; y: number; w: number; h: number; col: number };
export type Line = { from: string; to: string; label: string; step: number; points: Point[]; badge: Point | null };
export type Mark = { step: number; part: string; x: number; y: number };
export type Band = { name: string; x: number; y: number; w: number; h: number };
export type Layout = { boxes: Box[]; lines: Line[]; marks: Mark[]; bands: Band[]; width: number; height: number };

const GAP_X = 96; // the narrowest gap between columns; more lines through it make it wider
const GAP_Y = 40;
const LANE_X = 22; // between lines running side by side down a gap
const LANE_Y = 22; // between lines running side by side over the top
const BAND = 16; // a band's edge to its cards
const PAD = 8; // the drawing's edge to the bands
const LABEL_H = 30; // the band's name, under its cards
const TOP = -1e9; // "up out of the gap": a line going over the top

type Side = "L" | "R" | "T" | "B";
type Spec = {
  from: string;
  to: string;
  label: string;
  step: number;
  shape: "h" | "v" | "loop" | "over";
  out: Side;
  in: Side;
  gapOut?: number; // the gap its first bend runs down (gap g lies between columns g and g + 1)
  gapIn?: number; // the gap its last bend runs down (over the top, into the side of a part)
};
// One line's run down a gap: where it comes in and where it goes out, and from which edge of the gap.
type Run = { spec: Spec; y1: number; s1: "L" | "R" | "T"; y2: number; s2: "L" | "R" | "T"; at: "out" | "in" };

export function layoutDiagram(a: Architecture, o: { width: number; cardH: number; minW?: number; maxW?: number }): Layout {
  const names = a.parts.map((p) => p.name);
  const partOf = new Map(a.parts.map((p) => [p.name, p]));
  const links = (a.links ?? [])
    .filter((l) => partOf.has(l.from) && partOf.has(l.to) && l.from !== l.to)
    .filter((l, i, all) => all.findIndex((k) => k.from === l.from && k.to === l.to) === i);
  const steps = a.steps ?? [];
  const stepOf = (from: string, to: string) => steps.findIndex((s) => s.from === from && s.to === to) + 1;

  // 1. Columns: the bands left to right, then the chains inside each band.
  const bandOf = (n: string) => Math.min(2, layerOf(partOf.get(n)!));
  const order = [...new Set([...steps.flatMap((s) => [s.from, s.to]), ...names])].filter((n) => partOf.has(n));
  const col = new Map<string, number>();
  const bandCols: { band: number; first: number; last: number }[] = [];
  let cols = 0;
  for (const b of [...new Set(names.map(bandOf))].sort((x, y) => x - y)) {
    const here = order.filter((n) => bandOf(n) === b);
    const chain = forwardOnly(
      here,
      links.filter((l) => bandOf(l.from) === b && bandOf(l.to) === b),
    );
    const sub = new Map(here.map((n) => [n, 0]));
    for (let i = 0; i < here.length; i++) for (const l of chain) sub.set(l.to, Math.max(sub.get(l.to)!, sub.get(l.from)! + 1));
    const width = Math.max(...sub.values()) + 1;
    for (const n of here) col.set(n, cols + sub.get(n)!);
    bandCols.push({ band: b, first: cols, last: cols + width - 1 });
    cols += width;
  }

  // 2. Rows: each part as close as it can get to the parts it's linked to in other columns. Three sweeps (left to
  // right, again, then right to left) so a column sees its neighbours on both sides.
  const row = new Map<string, number>();
  const inFlow = new Set(steps.flatMap((s) => [s.from, s.to]));
  const near = (n: string) => links.flatMap((l) => (l.from === n ? [l.to] : l.to === n ? [l.from] : []));
  const place = (c: number) => {
    const here = names.filter((n) => col.get(n) === c);
    for (const n of here) row.delete(n);
    const placed = (n: string) => near(n).filter((m) => col.get(m) !== c && row.has(m));
    here.sort((x, y) => Number(inFlow.has(y)) - Number(inFlow.has(x)) || placed(y).length - placed(x).length);
    // A row a step runs straight across (its two ends level, on either side of this column) stays clear of parts
    // the steps don't use, so the step's line doesn't have to go round them.
    const through = new Set(
      steps
        .filter((s) => s.to && row.has(s.from) && row.has(s.to) && row.get(s.from) === row.get(s.to))
        .filter((s) => Math.min(col.get(s.from)!, col.get(s.to)!) < c && Math.max(col.get(s.from)!, col.get(s.to)!) > c)
        .map((s) => row.get(s.from)!),
    );
    const taken = new Set<number>();
    for (const n of here) {
      const free = (r: number) => !taken.has(r) && (inFlow.has(n) || !through.has(r));
      const m = placed(n);
      const want = m.length ? Math.round(m.reduce((s, k) => s + row.get(k)!, 0) / m.length) : 0;
      for (let d = 0; ; d++) {
        const r = [want - d, want + d].find(free);
        if (r === undefined) continue;
        row.set(n, r);
        taken.add(r);
        break;
      }
    }
  };
  for (const c of [...range(cols), ...range(cols), ...range(cols).reverse()]) place(c);
  const top = Math.min(...row.values());
  for (const n of names) row.set(n, row.get(n)! - top);
  const rows = Math.max(...row.values()) + 1;

  // 3. How each link runs.
  const between = (c1: number, c2: number, r: number) => names.some((n) => col.get(n)! > Math.min(c1, c2) && col.get(n)! < Math.max(c1, c2) && row.get(n) === r);
  const stacked = (c: number, r1: number, r2: number) => names.some((n) => col.get(n) === c && row.get(n)! > Math.min(r1, r2) && row.get(n)! < Math.max(r1, r2));
  const covered = (n: string) => names.some((m) => col.get(m) === col.get(n) && row.get(m)! < row.get(n)!);
  const specs: Spec[] = links.map((l) => {
    const [cf, ct, rf, rt] = [col.get(l.from)!, col.get(l.to)!, row.get(l.from)!, row.get(l.to)!];
    const base = { from: l.from, to: l.to, label: l.label, step: stepOf(l.from, l.to) };
    const fwd = ct > cf;
    if (cf === ct)
      return stacked(cf, rf, rt)
        ? { ...base, shape: "loop", out: "R", in: "R", gapOut: cf } // round the right-hand side of what's between
        : { ...base, shape: "v", out: rt > rf ? "B" : "T", in: rt > rf ? "T" : "B" };
    if (Math.abs(cf - ct) === 1 || (rf === rt && !between(cf, ct, rf))) return { ...base, shape: "h", out: fwd ? "R" : "L", in: fwd ? "L" : "R", gapOut: fwd ? cf : cf - 1 };
    // Over the top: up from the top of each end, or out of its side when another part sits above it.
    const [upOut, upIn] = [!covered(l.from), !covered(l.to)];
    return {
      ...base,
      shape: "over",
      out: upOut ? "T" : fwd ? "R" : "L",
      in: upIn ? "T" : fwd ? "L" : "R",
      gapOut: upOut ? undefined : fwd ? cf : cf - 1,
      gapIn: upIn ? undefined : fwd ? ct - 1 : ct,
    };
  });

  // 4. Sizes. Cards share the width the panel has, between their narrowest and widest; the component zooms the
  // drawing to fit, so nothing is squeezed past readable.
  const H = o.cardH;
  const W = Math.floor(Math.min(o.maxW ?? 230, Math.max(o.minW ?? 196, (o.width - 2 * (PAD + BAND) - (cols - 1) * GAP_X) / cols)));
  const overs = specs.filter((s) => s.shape === "over");
  const y0 = PAD + (overs.length ? overs.length * LANE_Y + 8 : 0);
  const cardsTop = y0 + BAND;
  const boxY = (n: string) => cardsTop + row.get(n)! * (H + GAP_Y);

  // 5. Spots on the left and right edges: each line its own, spread along the edge, in the order of where the lines
  // go (so they don't cross on the way out); lines going over the top take the highest spots. Two parts facing each
  // other across a gap (or a row's empty slots) share out their spots together, so no two lines leave and enter at
  // the same height and run on top of each other; a straight line between them keeps one height on both sides.
  const sidePorts = new Map<string, number>(); // `${part}|${side}|${spec index}|${out or in}` → y
  const ends = specs.flatMap((s, i) => [
    { part: s.from, side: s.out, other: s.to, i, at: "out" as const, up: s.shape === "over" },
    { part: s.to, side: s.in, other: s.from, i, at: "in" as const, up: s.shape === "over" },
  ]);
  // The part it faces: the nearest one to its right in the same row (anything between would be in that row too).
  const facing = (n: string) =>
    names.filter((m) => row.get(m) === row.get(n) && col.get(m)! > col.get(n)!).sort((x, y) => col.get(x)! - col.get(y)!)[0];
  const done = new Set<string>();
  for (const n of names)
    for (const side of ["R", "L"] as const) {
      if (done.has(`${n}|${side}`)) continue;
      const partner = side === "R" ? facing(n) : undefined;
      if (partner) done.add(`${partner}|L`);
      const here = ends.filter((e) => (e.part === n && e.side === side) || (partner && e.part === partner && e.side === "L"));
      here.sort((x, y) => (x.up ? TOP : boxY(x.other)) - (y.up ? TOP : boxY(y.other)) || x.i - y.i);
      // One spot per line: a line straight across between the pair counts once.
      const slots = [...new Set(here.map((e) => e.i))];
      here.forEach((e) => sidePorts.set(`${e.part}|${e.side}|${e.i}|${e.at}`, Math.round(boxY(n) + (H * (slots.indexOf(e.i) + 1)) / (slots.length + 1))));
    }
  const portY = (s: Spec, at: "out" | "in") => {
    const i = specs.indexOf(s);
    return at === "out" ? sidePorts.get(`${s.from}|${s.out}|${i}|out`)! : sidePorts.get(`${s.to}|${s.in}|${i}|in`)!;
  };

  // 6. Runs down the gaps, and how wide each gap needs to be for them.
  const runs: Run[] = [];
  for (const s of specs) {
    const fwd = col.get(s.to)! > col.get(s.from)!;
    const [near, far] = fwd ? (["L", "R"] as const) : (["R", "L"] as const);
    if (s.shape === "h" && portY(s, "out") !== portY(s, "in")) runs.push({ spec: s, y1: portY(s, "out"), s1: near, y2: portY(s, "in"), s2: far, at: "out" });
    if (s.shape === "loop") runs.push({ spec: s, y1: portY(s, "out"), s1: "L", y2: portY(s, "in"), s2: "L", at: "out" });
    if (s.shape === "over" && s.gapOut !== undefined) runs.push({ spec: s, y1: portY(s, "out"), s1: near, y2: TOP, s2: "T", at: "out" });
    if (s.shape === "over" && s.gapIn !== undefined) runs.push({ spec: s, y1: TOP, s1: "T", y2: portY(s, "in"), s2: far, at: "in" });
  }
  const gapOf = (r: Run) => (r.at === "out" ? r.spec.gapOut! : r.spec.gapIn!);
  const gapW = range(cols).map((g) => {
    const n = runs.filter((r) => gapOf(r) === g).length;
    return g === cols - 1 ? (n ? (n + 1) * LANE_X : 0) : Math.max(GAP_X, (n + 1) * LANE_X);
  });
  const colX = range(cols).map((c) => PAD + BAND + range(c).reduce((s, k) => s + W + gapW[k], 0));
  const boxes: Box[] = names.map((n) => ({ name: n, col: col.get(n)!, x: colX[col.get(n)!], y: boxY(n), w: W, h: H }));
  const at = (n: string) => boxes.find((b) => b.name === n)!;

  // 7. Lanes: spread evenly across each gap, in the order that crosses the fewest lines.
  const laneX = new Map<Run, number>();
  for (const g of range(cols)) {
    const here = runs.filter((r) => gapOf(r) === g);
    if (!here.length) continue;
    fewestCrossings(here).forEach((r, k) => laneX.set(r, Math.round(colX[g] + W + (gapW[g] * (k + 1)) / (here.length + 1))));
  }
  const lane = (s: Spec, which: "out" | "in") => laneX.get(runs.find((r) => r.spec === s && r.at === which)!)!;

  // 8. Spots on the top and bottom edges, in the order of where the lines go.
  const topPorts = new Map<string, number>();
  for (const n of names)
    for (const side of ["T", "B"] as const) {
      const here = ends.filter((e) => e.part === n && e.side === side);
      here.sort((x, y) => col.get(x.other)! - col.get(y.other)! || x.i - y.i);
      here.forEach((e, k) => topPorts.set(`${n}|${side}|${e.i}|${e.at}`, Math.round(at(n).x + (W * (k + 1)) / (here.length + 1))));
    }
  const portX = (s: Spec, which: "out" | "in") => {
    const i = specs.indexOf(s);
    return which === "out" ? topPorts.get(`${s.from}|${s.out}|${i}|out`)! : topPorts.get(`${s.to}|${s.in}|${i}|in`)!;
  };
  // The x where a line leaves (or, 2px short for the arrowhead, enters) a left or right edge.
  const edge = (b: Box, side: Side, into: boolean) => (side === "R" ? b.x + W + (into ? 2 : 0) : b.x - (into ? 2 : 0));

  // Over the top: the longest line on the highest lane, so shorter ones nest under it without crossing.
  const startX = (s: Spec) => (s.out === "T" ? portX(s, "out") : lane(s, "out"));
  const endX = (s: Spec) => (s.in === "T" ? portX(s, "in") : lane(s, "in"));
  const laneY = new Map([...overs].sort((x, y) => Math.abs(endX(y) - startX(y)) - Math.abs(endX(x) - startX(x))).map((s, k) => [s, PAD + k * LANE_Y]));

  // 9. Lines.
  const lines: Line[] = specs.map((s) => {
    const [A, B] = [at(s.from), at(s.to)];
    let points: Point[];
    let badge: Point;
    if (s.shape === "h") {
      const [y1, y2] = [portY(s, "out"), portY(s, "in")];
      const [x1, x2] = [edge(A, s.out, false), edge(B, s.in, true)];
      if (y1 === y2) {
        points = [[x1, y1], [x2, y2]];
        // In the middle of the gap (or of the line), a little left going right and right coming back, so a
        // there-and-back pair's numbers sit apart.
        const g = s.gapOut!;
        const mid = Math.abs(col.get(s.to)! - col.get(s.from)!) === 1 ? colX[g] + W + gapW[g] / 2 : (x1 + x2) / 2;
        badge = [mid + (x2 > x1 ? -16 : 16), y1];
      } else {
        const x = lane(s, "out");
        points = [[x1, y1], [x, y1], [x, y2], [x2, y2]];
        badge = [x, (y1 + y2) / 2];
      }
    } else if (s.shape === "v") {
      const down = s.out === "B";
      const [x1, x2] = [portX(s, "out"), portX(s, "in")];
      const [y1, y2] = down ? [A.y + H, B.y - 2] : [A.y, B.y + H + 2];
      const my = (y1 + y2) / 2;
      points = x1 === x2 ? [[x1, y1], [x2, y2]] : [[x1, y1], [x1, my], [x2, my], [x2, y2]];
      badge = [(x1 + x2) / 2, my];
    } else if (s.shape === "loop") {
      const [y1, y2, x] = [portY(s, "out"), portY(s, "in"), lane(s, "out")];
      points = [[A.x + W, y1], [x, y1], [x, y2], [B.x + W + 2, y2]];
      badge = [x, (y1 + y2) / 2];
    } else {
      const ly = laneY.get(s)!;
      const start: Point[] = s.out === "T" ? [[portX(s, "out"), A.y], [portX(s, "out"), ly]] : [[edge(A, s.out, false), portY(s, "out")], [lane(s, "out"), portY(s, "out")], [lane(s, "out"), ly]];
      const end: Point[] = s.in === "T" ? [[portX(s, "in"), ly], [portX(s, "in"), B.y - 2]] : [[lane(s, "in"), ly], [lane(s, "in"), portY(s, "in")], [edge(B, s.in, true), portY(s, "in")]];
      points = [...start, ...end];
      badge = [(start.at(-1)![0] + end[0][0]) / 2, ly];
    }
    return { from: s.from, to: s.to, label: s.label, step: s.step, points, badge: s.step ? badge : null };
  });

  // Steps inside one part (the command reads your files): the number on the part's corner.
  const marks: Mark[] = steps.flatMap((s, i) => ((!s.to || s.to === s.from) && partOf.has(s.from) ? [{ step: i + 1, part: s.from, x: at(s.from).x, y: at(s.from).y }] : []));

  // A step's number that would touch another one slides along its own line to the first free spot.
  const taken: Point[] = marks.map((m) => [m.x, m.y]);
  const clear = (p: Point) => taken.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) >= 28);
  for (const l of [...lines].filter((l) => l.badge).sort((x, y) => x.step - y.step)) {
    const along = l.points.slice(1).flatMap((p, i) => {
      const q = l.points[i];
      return Math.hypot(p[0] - q[0], p[1] - q[1]) < 40 ? [] : [0.5, 0.25, 0.75].map((t): Point => [q[0] + (p[0] - q[0]) * t, q[1] + (p[1] - q[1]) * t]);
    });
    l.badge = [l.badge!, ...along].find(clear) ?? l.badge;
    taken.push(l.badge!);
  }

  // The bands behind the cards, each named under its cards.
  const cardsBottom = cardsTop + rows * H + (rows - 1) * GAP_Y;
  const bands: Band[] = bandCols.map(({ band, first, last }) => {
    const layers = new Set(names.filter((n) => bandOf(n) === band).map((n) => layerOf(partOf.get(n)!)));
    const name = band < 2 ? LAYERS[band].name : layers.has(2) && layers.has(3) ? "Data and outside services" : LAYERS[layers.has(3) ? 3 : 2].name;
    const x = colX[first] - BAND;
    return { name, x, y: y0, w: colX[last] + W + BAND - x, h: cardsBottom + LABEL_H - y0 };
  });

  return {
    boxes,
    lines,
    marks,
    bands,
    width: Math.max(colX[cols - 1] + W + BAND, colX[cols - 1] + W + gapW[cols - 1]) + PAD,
    height: cardsBottom + LABEL_H + PAD,
  };
}

const range = (n: number) => Array.from({ length: Math.max(0, n) }, (_, i) => i);

// The links that keep a chain going forward: a loop back (the image returning to the page) doesn't add a column.
function forwardOnly(nodes: string[], edges: { from: string; to: string }[]) {
  const keep: { from: string; to: string }[] = [];
  const seen = new Set<string>();
  const path = new Set<string>();
  const visit = (n: string) => {
    seen.add(n);
    path.add(n);
    for (const e of edges.filter((e) => e.from === n)) {
      if (path.has(e.to)) continue;
      keep.push(e);
      if (!seen.has(e.to)) visit(e.to);
    }
    path.delete(n);
  };
  for (const n of nodes) if (!seen.has(n)) visit(n);
  return keep;
}

// The order of lanes across a gap that crosses the fewest lines: every order up to 7 lines, by height past that.
// A line crosses another where one's short stub to the gap's edge passes the other's run down the gap.
function fewestCrossings(runs: Run[]): Run[] {
  const span = (r: Run) => [Math.min(r.y1, r.y2), Math.max(r.y1, r.y2)];
  const inside = (y: number, r: Run) => y !== TOP && y > span(r)[0] && y < span(r)[1];
  const cost = (order: Run[]) => {
    let n = 0;
    for (let i = 0; i < order.length; i++)
      for (let j = i + 1; j < order.length; j++) {
        const [left, right] = [order[i], order[j]];
        // The left line's stubs that reach right cross the right line's run, and the other way round.
        for (const [y, s] of [[left.y1, left.s1], [left.y2, left.s2]] as const) if (s === "R" && inside(y, right)) n++;
        for (const [y, s] of [[right.y1, right.s1], [right.y2, right.s2]] as const) if (s === "L" && inside(y, left)) n++;
      }
    return n;
  };
  if (runs.length > 7) return [...runs].sort((x, y) => span(x)[0] - span(y)[0]);
  let best = runs;
  let bestCost = Infinity;
  const permute = (rest: Run[], done: Run[]) => {
    if (!rest.length) {
      const c = cost(done);
      if (c < bestCost) [best, bestCost] = [done, c];
      return;
    }
    for (let i = 0; i < rest.length && bestCost > 0; i++) permute([...rest.slice(0, i), ...rest.slice(i + 1)], [...done, rest[i]]);
  };
  permute(runs, []);
  return best;
}

// A line as an SVG path with its corners rounded: each bend is a quarter curve of radius r, smaller when a segment is
// short (never more than half of either side, so two bends close together don't overlap). r stays under half the
// gap between tracks (LANE_X, LANE_Y), so lines side by side never touch at their bends. The ends stay straight, so
// the arrowhead still points into the card.
export function roundedPath(points: Point[], r = 10): string {
  if (points.length < 2) return "";
  const f = (n: number) => +n.toFixed(1);
  let d = `M${f(points[0][0])} ${f(points[0][1])}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [px, py] = points[i - 1], [x, y] = points[i], [nx, ny] = points[i + 1];
    const a = Math.hypot(x - px, y - py), b = Math.hypot(nx - x, ny - y);
    const turn = Math.abs((x - px) * (ny - y) - (y - py) * (nx - x)) > 1e-6;
    const k = Math.min(r, a / 2, b / 2);
    if (!turn || k < 0.5) {
      d += ` L${f(x)} ${f(y)}`;
      continue;
    }
    const sx = x - ((x - px) / a) * k, sy = y - ((y - py) / a) * k;
    const ex = x + ((nx - x) / b) * k, ey = y + ((ny - y) / b) * k;
    d += ` L${f(sx)} ${f(sy)} Q${f(x)} ${f(y)} ${f(ex)} ${f(ey)}`;
  }
  const [lx, ly] = points[points.length - 1];
  return d + ` L${f(lx)} ${f(ly)}`;
}

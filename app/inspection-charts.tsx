"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { layerOf, type Architecture, type PartKind } from "@/lib/architecture";
import { layoutDiagram, type Box } from "@/lib/diagram-layout";

// Zoom from a little below "fit" (or 40%, whichever is smaller) up to 200%.
const clampZoom = (z: number, fit: number) => Math.min(2, Math.max(Math.min(0.4, fit * 0.8), z));
import type { Inspection } from "@/lib/inspection/types";

// Deep Inspection's charts, drawn from data the report already holds. Each one answers a question in the report and
// says so in its title; every mark has a hover tip, and the numbers behind it are in the text beside it.

const DAY = 86_400_000;
// Coordinates to a tenth of a pixel: the server and the browser can differ in the last digits of a float.
const r1 = (v: number) => Math.round(v * 10) / 10;
const fmtDate = (ms: number) => new Date(ms).toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const span = (days: number) =>
  days < 1 / 24 ? "minutes" : days < 1 ? `${Math.round(days * 24)} hour${Math.round(days * 24) === 1 ? "" : "s"}` : days < 14 ? `${Math.round(days)} day${Math.round(days) === 1 ? "" : "s"}` : days < 60 ? `${Math.round(days / 7)} weeks` : days < 365 ? `${Math.round(days / 30)} months` : `${(days / 365).toFixed(1).replace(/\.0$/, "")} years`;

// A shared hover tip: marks report what they are, the tip follows them.
// It also measures the chart's box, so charts draw at their real width and text stays its real size.
function useTip(fallback = 640) {
  const box = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<{ x: number; y: number; below: boolean; text: ReactNode } | null>(null);
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // Above the mark, or below it when there isn't room above (roomAbove: how tall the tip may be, in pixels).
  const show = (e: { currentTarget: Element }, text: ReactNode, roomAbove = 0) => {
    const r = e.currentTarget.getBoundingClientRect();
    const b = box.current?.getBoundingClientRect();
    if (!b) return;
    const below = r.top - b.top < roomAbove;
    // Kept inside the chart's box: the tip is at most 280px wide, centred on x.
    const x = Math.min(Math.max(r.left + r.width / 2 - b.left, 140), Math.max(140, b.width - 140));
    setTip({ x, y: (below ? r.bottom : r.top) - b.top, below, text });
  };
  const hide = () => setTip(null);
  const node = tip ? (
    <div className={`ich-tip${tip.below ? " below" : ""}`} style={{ left: tip.x, top: tip.y }} role="status">
      {tip.text}
    </div>
  ) : null;
  return { box, show, hide, node, width };
}

// ── How it fits together: the parts, laid out along what happens when you use it ─────────────────────────────────
// lib/diagram-layout.ts decides where everything goes; this draws it. Each part opens its first path on GitHub when
// fileUrl is given (a new tab); hover or focus lights up what it talks to. Numbered steps run along the lines and are
// written out underneath; a diagram without steps (older ones, Deep Inspection) lists how the parts talk instead.

const KIND_OF_LAYER: PartKind[] = ["app", "server", "data", "outside"];
const ICONS: Record<PartKind, ReactNode> = {
  app: (
    <>
      <rect x="1.5" y="3" width="17" height="14" rx="2.5" />
      <path d="M1.5 7.5h17M4.5 5.2h.01M7 5.2h.01" />
    </>
  ),
  cli: (
    <>
      <rect x="1.5" y="2.5" width="17" height="15" rx="2.5" />
      <path d="M5 7.5l3 2.5-3 2.5M10 13h5" />
    </>
  ),
  server: (
    <>
      <circle cx="10" cy="10" r="3" />
      <path d="M10 2v2.5M10 15.5V18M2 10h2.5M15.5 10H18M4.3 4.3l1.8 1.8M13.9 13.9l1.8 1.8M4.3 15.7l1.8-1.8M13.9 6.1l1.8-1.8" />
    </>
  ),
  worker: (
    <>
      <path d="M16.5 10a6.5 6.5 0 1 1-1.9-4.6" />
      <path d="M16.8 2.8v3.4h-3.4M10 6.5V10l2.5 1.5" />
    </>
  ),
  data: (
    <>
      <ellipse cx="10" cy="4.5" rx="7" ry="2.6" />
      <path d="M3 4.5v11c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6v-11M3 10c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6" />
    </>
  ),
  outside: <path d="M5.5 15.5h9a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.6-1.2A4.1 4.1 0 0 0 5.5 15.5z" />,
};
const CARD_H = 96;
const TIP_ROOM = 120; // the tip goes below a part with less room than this above it
const ZOOM_MAX = 2;

export function ArchitectureDiagram({ architecture: a, fileUrl }: { architecture: Architecture; fileUrl?: (path: string) => string }) {
  const tip = useTip(900);
  const [active, setActive] = useState<string | null>(null);
  // null: fit the panel. A number: the reader zoomed in or out.
  const [zoom, setZoom] = useState<number | null>(null);
  // Full screen: the diagram over the whole page (not the browser's fullscreen, which iPhones don't allow for part
  // of a page). Esc closes it, and the page behind doesn't scroll.
  const [full, setFull] = useState(false);
  const [screenH, setScreenH] = useState(800);
  useEffect(() => {
    if (!full) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && setFull(false);
    const size = () => setScreenH(window.innerHeight);
    size();
    setZoom(null);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", key);
    window.addEventListener("resize", size);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", key);
      window.removeEventListener("resize", size);
      setZoom(null);
    };
  }, [full]);
  const view = useRef<HTMLDivElement>(null);
  const fitRef = useRef(1);
  const drag = useRef<{ x: number; y: number; left: number; top: number; moved: boolean } | null>(null);
  // Ctrl or ⌘ + scroll (and a trackpad pinch, which browsers send the same way) zooms the drawing, not the page.
  useEffect(() => {
    const el = view.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setZoom((z) => clampZoom((z ?? fitRef.current) * Math.exp(-e.deltaY / 300), fitRef.current));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);
  if (a.parts.length < 2) return null;
  // Drawn at a readable size; a bigger drawing is scaled down to fit the panel rather than squeezed.
  const L = layoutDiagram(a, { width: tip.width, cardH: CARD_H });
  // Fit the panel's width; full screen fits the whole screen, and may draw a small diagram a little bigger.
  const fit = full ? Math.min(1.5, tip.width / L.width, (screenH - 120) / L.height) : Math.min(1, tip.width / L.width);
  fitRef.current = fit;
  // Full screen on a narrow screen (a phone held upright): start readable and swipe sideways; Fit shows it all.
  const start = full && fit < 0.6 ? Math.max(fit, Math.min(0.6, (screenH - 120) / L.height)) : fit;
  const scale = zoom ?? start;
  const parts = new Map(a.parts.map((p) => [p.name, p]));
  const steps = a.steps ?? [];
  const links = a.links ?? [];
  // Hovering a part lights up its lines and the parts it talks to; the rest fades back.
  const touches = (l: { from: string; to: string }, n: string) => l.from === n || l.to === n;
  const near = (n: string) => !active || n === active || links.some((l) => touches(l, active) && touches(l, n));
  const label = (k: { from: string; to: string; label: string }) => `${k.from} → ${k.to}${k.label ? ` (${k.label})` : ""}`;
  const by = (f: number) => setZoom(clampZoom(scale * f, fit));
  // Zoomed in, the drawing can be dragged around; a drag that moved doesn't count as a click on a part.
  const down = (e: ReactPointerEvent) => {
    const el = view.current;
    if (!el || e.pointerType !== "mouse" || e.button !== 0) return;
    drag.current = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop, moved: false };
  };
  const move = (e: ReactPointerEvent) => {
    const d = drag.current;
    const el = view.current;
    if (!d || !el) return;
    const [dx, dy] = [e.clientX - d.x, e.clientY - d.y];
    if (Math.abs(dx) + Math.abs(dy) > 4) d.moved = true;
    el.scrollLeft = d.left - dx;
    el.scrollTop = d.top - dy;
  };
  const up = () => setTimeout(() => (drag.current = null));
  const pannable = L.width * scale > tip.width + 1 || L.height * scale > (full ? screenH - 120 : 560);

  const card = (b: Box) => {
    const p = parts.get(b.name)!;
    const layer = layerOf(p);
    const href = fileUrl && p.paths[0] ? fileUrl(p.paths[0]) : null;
    const enter = (e: { currentTarget: Element }) => {
      setActive(p.name);
      const out = links.filter((l) => l.from === p.name).map((l) => `${l.to}${l.label ? ` (${l.label})` : ""}`);
      tip.show(e, <><b>{p.name}</b> {p.role}{out.length ? <><br />Talks to {out.join(", ")}</> : null}</>, TIP_ROOM);
    };
    const leave = () => {
      setActive(null);
      tip.hide();
    };
    const body = (
      <>
        <svg className="dg-icon" viewBox="0 0 20 20" aria-hidden="true">
          {ICONS[p.kind ?? KIND_OF_LAYER[layer]]}
        </svg>
        <span>
          <b>{p.name}</b>
          <span className="dg-role">{p.role}</span>
        </span>
      </>
    );
    const props = {
      className: `dg-card dg-l${layer}${near(p.name) ? "" : " dim"}${active === p.name ? " on" : ""}`,
      style: { left: b.x, top: b.y, width: b.w, height: b.h },
      onMouseEnter: enter,
      onMouseLeave: leave,
      onFocus: enter,
      onBlur: leave,
    };
    return href ? (
      <a key={b.name} {...props} href={href} target="_blank" rel="noreferrer" aria-label={`${p.name}: ${p.role}. Open ${p.paths[0]} on GitHub`} onClick={(e) => drag.current?.moved && e.preventDefault()} draggable={false}>
        {body}
      </a>
    ) : (
      <div key={b.name} {...props} tabIndex={0}>
        {body}
      </div>
    );
  };

  return (
    <div className={`dg${full ? " full" : ""}`} ref={tip.box} role={full ? "dialog" : undefined} aria-modal={full || undefined} aria-label={full ? "How it fits together, full screen" : undefined}>
      <div className="dg-tools">
        {full && <p className="dg-full-h">How it fits together</p>}
        <div className="dg-zoom" role="group" aria-label="Zoom the diagram">
          <button type="button" onClick={() => by(1 / 1.25)} disabled={scale <= clampZoom(0, fit) + 0.001} aria-label="Zoom out">
            −
          </button>
          <span className="dg-pct" aria-live="polite">
            {Math.round(scale * 100)}%
          </span>
          <button type="button" onClick={() => by(1.25)} disabled={scale >= ZOOM_MAX - 0.001} aria-label="Zoom in">
            +
          </button>
        </div>
        <button type="button" className="dg-tool" onClick={() => setZoom(start === fit ? null : fit)} disabled={Math.abs(scale - fit) < 0.005}>
          Fit
        </button>
        <button type="button" className="dg-tool" onClick={() => setFull(!full)} aria-pressed={full}>
          {full ? "Close full screen" : "Full screen"}
        </button>
      </div>
      <div
        className={`dg-view${pannable ? " pan" : ""}`}
        ref={view}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerLeave={up}
      >
        <div style={{ width: L.width * scale, height: L.height * scale }}>
          <div className="dg-canvas" style={{ width: L.width, height: L.height, transform: `scale(${scale})` }} role="img" aria-label={`${a.parts.length} parts: ${a.parts.map((p) => `${p.name}, ${p.role}`).join("; ")}`}>
            {L.bands.map((b) => (
              <div key={b.name} className="dg-band" style={{ left: b.x, top: b.y, width: b.w, height: b.h }} aria-hidden="true">
                <span>{b.name}</span>
              </div>
            ))}
            <svg width={L.width} height={L.height} aria-hidden="true">
              <defs>
                <marker id="dg-head" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                  <path d="M0 0 L10 5 L0 10 z" fill="context-stroke" />
                </marker>
              </defs>
              {L.lines.map((l) => {
                const hot = active && touches(l, active);
                return (
                  <path
                    key={`${l.from}>${l.to}`}
                    d={l.points.map(([x, y], i) => `${i ? "L" : "M"}${x} ${y}`).join(" ")}
                    className={`dg-line${l.step ? " dg-flow" : ""}${active && !hot ? " dim" : ""}${hot ? " hot" : ""}`}
                    markerEnd="url(#dg-head)"
                  />
                );
              })}
            </svg>
            {L.boxes.map(card)}
            {L.lines
              .filter((l) => l.badge)
              .map((l) => (
                <b key={`n${l.step}`} className={`dg-num dg-on-line${active && !touches(l, active) ? " dim" : ""}`} style={{ left: l.badge![0], top: l.badge![1] }} aria-hidden="true">
                  {l.step}
                </b>
              ))}
            {L.marks.map((m) => (
              <b key={`m${m.step}`} className="dg-num dg-on-line" style={{ left: m.x, top: m.y }} aria-hidden="true">
                {m.step}
              </b>
            ))}
          </div>
        </div>
      </div>
      {fit < 0.75 && zoom === null && !full && <p className="dg-more">Zoomed out to fit. Use + or Full screen to read the parts, then drag to move around.</p>}
      {steps.length ? (
        <>
          <h3 className="dg-h">What happens when you use it</h3>
          <ol className="dg-steps">
            {steps.map((s, i) => (
              <li key={i} onMouseEnter={() => setActive(s.from)} onMouseLeave={() => setActive(null)}>
                <b className="dg-num">{i + 1}</b>
                <span>{s.text}</span>
              </li>
            ))}
          </ol>
        </>
      ) : links.length ? (
        <>
          <h3 className="dg-h">How the parts talk</h3>
          <ul className="dg-talks">
            {links.slice(0, 10).map((k) => (
              <li key={`${k.from}>${k.to}`}>{label(k)}</li>
            ))}
          </ul>
        </>
      ) : null}
      {tip.node}
    </div>
  );
}

// ── Who answers issues: one dot per issue, by how long until the first reply ───────────────────────────────────────
export function RepliesChart({ report }: { report: Inspection }) {
  const tip = useTip();
  const now = report.scannedAt;
  const issues = (report.facts.threads?.issues ?? []).filter((t) => !t.bot && now - Date.parse(t.createdAt) >= 2 * DAY);
  if (issues.length < 5) return null;
  const known = issues.some((t) => t.maintainerReply !== undefined);
  const rows = [
    { key: "m", label: "A maintainer replied", fill: "var(--ink)" },
    { key: "u", label: "Only other users", fill: "var(--steel)" },
    { key: "n", label: "No reply yet", fill: "var(--no)" },
  ] as const;
  const dots = issues.map((t) => {
    const created = Date.parse(t.createdAt);
    const maint = t.maintainerReply ?? (t.firstReply?.maintainer ? t.firstReply.at : null);
    const row = maint ? "m" : t.firstReply ? "u" : "n";
    const at = maint ?? t.firstReply?.at ?? null;
    const days = at ? Math.max(1 / 48, (Date.parse(at) - created) / DAY) : (now - created) / DAY;
    return { row, days, created, closed: Boolean(t.closedAt) };
  });
  // Log scale from 30 minutes to 6 months: replies cluster in hours, the slow ones stretch out.
  const MIN = 1 / 48;
  const MAX = 180;
  const W = tip.width;
  const narrow = W < 560;
  const L = narrow ? 140 : 170;
  const RH = 44;
  const x = (d: number) => r1(L + 14 + ((Math.log(Math.min(Math.max(d, MIN), MAX)) - Math.log(MIN)) / (Math.log(MAX) - Math.log(MIN))) * (W - L - 26));
  const ticks: [number, string][] = [[1 / 24, "1h"], [1, "1d"], [7, "1w"], [30, "1mo"], [180, "6mo"]];
  const median = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] : null);
  const height = rows.length * RH + 30;
  return (
    <section className="insp-card insp-wide" aria-labelledby="ich-replies">
      <h2 id="ich-replies">Who answers issues, and how fast</h2>
      <div className="ich-box" ref={tip.box}>
        <svg viewBox={`0 0 ${W} ${height}`} width={W} height={height} role="img" aria-label={rows.map((r) => `${dots.filter((d) => d.row === r.key).length} ${r.label.toLowerCase()}`).join(", ")}>
          {ticks.map(([d, label]) => (
            <g key={label}>
              <line x1={x(d)} x2={x(d)} y1={4} y2={rows.length * RH + 4} stroke="var(--line)" />
              <text x={x(d)} y={rows.length * RH + 20} textAnchor="middle" className="ich-axis">
                {label}
              </text>
            </g>
          ))}
          {rows.map((r, ri) => {
            const mine = dots.filter((d) => d.row === r.key);
            const m = median(mine.map((d) => d.days));
            return (
              <g key={r.key}>
                <text x={0} y={ri * RH + RH / 2 + 2} className="ich-row-label">
                  {r.label}
                </text>
                <text x={0} y={ri * RH + RH / 2 + 15} className="ich-row-sub">
                  {mine.length}
                  {narrow ? "" : ` ${mine.length === 1 ? "issue" : "issues"}`}
                  {m !== null && r.key !== "n" ? ` · median ${span(m)}` : r.key === "n" && mine.length ? (narrow ? "" : " · open this long") : ""}
                </text>
                {mine.map((d, i) => (
                  <circle
                    key={i}
                    cx={x(d.days)}
                    cy={ri * RH + RH / 2 + ((i % 3) - 1) * 6}
                    r={5}
                    fill={r.key === "n" ? "var(--sheet)" : r.fill}
                    stroke={r.key === "n" ? r.fill : "var(--sheet)"}
                    strokeWidth={2}
                    onMouseEnter={(e) => tip.show(e, `Opened ${fmtDate(d.created)} · ${r.key === "n" ? `no reply after ${span(d.days)}${d.closed ? " (closed)" : ""}` : `first reply after ${span(d.days)}`}`)}
                    onMouseLeave={tip.hide}
                  />
                ))}
              </g>
            );
          })}
        </svg>
        {tip.node}
      </div>
      <p className="note">
        The latest {issues.length} issues, opened since {fmtDate(Math.min(...dots.map((d) => d.created)))}; time to the first reply from someone other than the author, bots left out.
        {known ? " Maintainers are owners, members and collaborators; GitHub hides some memberships, so this can undercount them." : ""}
      </p>
    </section>
  );
}

// ── Releases over time, and the gap since the last one ───────────────────────────────────────────────────────────
export function ReleaseTimeline({ report }: { report: Inspection }) {
  const tip = useTip();
  const rel = (report.facts.releases ?? []).map((r) => ({ ...r, t: Date.parse(r.date) })).filter((r) => !Number.isNaN(r.t));
  if (rel.length < 2) return null;
  const now = report.scannedAt;
  const first = Math.min(...rel.map((r) => r.t));
  const W = tip.width;
  const x = (t: number) => r1(8 + ((t - first) / Math.max(1, now - first)) * (W - 16));
  const stable = rel.filter((r) => !r.prerelease).sort((a, b) => b.t - a.t);
  const last = stable[0] ?? rel[0];
  const gap = (now - last.t) / DAY;
  // Year ticks for long histories, quarter ticks for short ones.
  const years: { t: number; label: string }[] = [];
  const short = now - first < 2 * 365 * DAY;
  for (let d = new Date(Date.UTC(new Date(first).getUTCFullYear(), 0, 1)); d.getTime() <= now; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + (short ? 3 : 12), 1)))
    if (d.getTime() > first) years.push({ t: d.getTime(), label: short ? d.toLocaleDateString("en-US", { month: "short", year: d.getUTCMonth() === 0 ? "numeric" : undefined, timeZone: "UTC" }) : String(d.getUTCFullYear()) });
  return (
    <section className="insp-card insp-wide" aria-labelledby="ich-rel">
      <h2 id="ich-rel">Releases over time</h2>
      <div className="ich-box" ref={tip.box}>
        <svg viewBox={`0 0 ${W} 86`} width={W} height={86} role="img" aria-label={`${rel.length} releases from ${fmtDate(first)}; the latest stable release ${span(gap)} ago`}>
          <line x1={8} x2={W - 8} y1={40} y2={40} stroke="var(--line-strong)" />
          {years.map((y) => (
            <g key={y.t}>
              <line x1={x(y.t)} x2={x(y.t)} y1={34} y2={46} stroke="var(--line-strong)" />
              <text x={x(y.t)} y={64} textAnchor="middle" className="ich-axis">
                {y.label}
              </text>
            </g>
          ))}
          {gap > 90 && (
            <g>
              <rect x={x(last.t)} y={30} width={Math.max(2, x(now) - x(last.t))} height={20} fill="color-mix(in srgb, var(--maybe) 30%, transparent)" rx={4} />
              <text x={(x(last.t) + x(now)) / 2} y={22} textAnchor="middle" className="ich-gap">
                {span(gap)} since the last release
              </text>
            </g>
          )}
          {rel.map((r) => (
            <circle
              key={r.tag}
              cx={x(r.t)}
              cy={40}
              r={4}
              fill={r.prerelease ? "var(--sheet)" : "var(--ink)"}
              stroke={r.prerelease ? "var(--ink)" : "var(--sheet)"}
              strokeWidth={2}
              onMouseEnter={(e) => tip.show(e, `${r.tag} · ${fmtDate(r.t)}${r.prerelease ? " · pre-release" : ""}`)}
              onMouseLeave={tip.hide}
            />
          ))}
          <text x={W - 8} y={64} textAnchor="end" className="ich-axis">
            today
          </text>
        </svg>
        {tip.node}
      </div>
      <p className="note">
        {rel.length} latest releases ({stable.length} stable, filled; {rel.length - stable.length} pre-releases, hollow). Latest stable: {last.tag}, {fmtDate(last.t)}.
      </p>
    </section>
  );
}

// ── Continuity: the top contributor's share of all commits against the latest 100 ─────────────────────────────────
export function ContinuityBars({ report }: { report: Inspection }) {
  const people = (report.facts.contributors ?? []).filter((c) => c.commits > 0);
  const recent = (report.facts.recentCommits ?? []).filter((c) => c.login && !/\[bot\]$/.test(c.login));
  if (!people.length || recent.length < 20) return null;
  const top = people[0];
  const total = people.reduce((s, c) => s + c.commits, 0);
  const allShare = Math.round((top.commits / total) * 100);
  const recentShare = Math.round((recent.filter((c) => c.login === top.login).length / recent.length) * 100);
  const others = new Set(recent.map((c) => c.login)).size - (recent.some((c) => c.login === top.login) ? 1 : 0);
  const Bar = ({ label, share }: { label: string; share: number }) => (
    <li>
      <span className="ich-cont-label">{label}</span>
      <span className="ich-cont-bar" role="img" aria-label={`@${top.login} ${share}%, everyone else ${100 - share}%`}>
        {share > 0 && <i className="top" style={{ width: `${share}%` }} />}
        {share < 100 && <i className="rest" style={{ width: `${100 - share}%` }} />}
      </span>
      <b className="num">{share}%</b>
    </li>
  );
  return (
    <div className="ich-cont">
      <p className="ich-cont-key">
        <i className="top" /> @{top.login} <i className="rest" /> everyone else
      </p>
      <ul>
        <Bar label="All commits" share={allShare} />
        <Bar label={`Latest ${recent.length}`} share={recentShare} />
      </ul>
      <p className="note">
        {others} other {others === 1 ? "person" : "people"} wrote commits among the latest {recent.length}.
      </p>
    </div>
  );
}

// ── Stars over time: the total, how fast it grows, and the milestones on the way ──────────────────────────────────
type Range = "all" | "2y" | "1y" | "6m";
const RANGES: { id: Range; label: string; days: number }[] = [
  { id: "all", label: "All", days: Infinity },
  { id: "2y", label: "2 years", days: 730 },
  { id: "1y", label: "1 year", days: 365 },
  { id: "6m", label: "6 months", days: 182 },
];
const compact = (n: number) => (n >= 1_000_000 ? `${+(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${+(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}K` : String(n));
const month = (t: number) => new Date(t).toLocaleDateString("en-US", { month: "short", year: "2-digit", timeZone: "UTC" }).replace(" ", " '");

export function StarHistory({ report }: { report: Inspection }) {
  const tip = useTip();
  const [range, setRange] = useState<Range>("all");
  const [hover, setHover] = useState<number | null>(null);
  const h = report.facts.starHistory;
  const total = report.facts.repo.stars;
  // Weeks from GitHub's weekly counts, scaled so the running total ends at today's count (unstars aren't in them).
  const weeks = (() => {
    if (h?.weekly?.gains.length) {
      const t0 = Date.parse(h.weekly.start);
      const sum = h.weekly.gains.reduce((a, b) => a + b, 0) || 1;
      let run = 0;
      return h.weekly.gains.map((g, i) => ({ t: t0 + i * 7 * DAY, gain: g, total: Math.round(((run += g) * total) / sum) }));
    }
    // Older reports: the sampled points, each step one "week".
    const pts = (h?.points ?? []).map((p) => ({ t: Date.parse(p.date), total: p.stars }));
    return pts.map((p, i) => ({ ...p, gain: i ? Math.max(0, p.total - pts[i - 1].total) : p.total }));
  })();
  if (weeks.length < 3) return null;
  const now = report.scannedAt;
  const days = RANGES.find((r) => r.id === range)!.days;
  const view = weeks.filter((w) => now - w.t <= days * DAY);
  const shown = view.length >= 3 ? view : weeks;
  // Per week for short spans, per month for long ones, so the bars stay readable.
  const monthly = shown.length > 110;
  const bars: { t: number; gain: number }[] = [];
  for (const w of shown) {
    const key = monthly ? Date.UTC(new Date(w.t).getUTCFullYear(), new Date(w.t).getUTCMonth(), 1) : w.t;
    const last = bars[bars.length - 1];
    if (last && last.t === key) last.gain += w.gain;
    else bars.push({ t: key, gain: w.gain });
  }
  const recent = weeks.filter((w) => now - w.t <= 30 * DAY).reduce((a, w) => a + w.gain, 0);
  const best = weeks.reduce((a, w) => (w.gain > a.gain ? w : a), weeks[0]);

  const W = tip.width;
  const L = 46;
  const TOP = 18;
  const LINE_H = 150;
  const BAR_TOP = TOP + LINE_H + 26;
  const BAR_H = 54;
  const HT = BAR_TOP + BAR_H + 22;
  const [t0, t1] = [shown[0].t, Math.max(shown[shown.length - 1].t, now - 3 * DAY)];
  const x = (t: number) => r1(L + ((t - t0) / Math.max(1, t1 - t0)) * (W - L - 10));
  const lo = range === "all" ? 0 : shown[0].total;
  const hi = Math.max(lo + 1, shown[shown.length - 1].total);
  const step = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10_000, 20_000, 50_000, 100_000, 200_000].find((s) => (hi - lo) / s <= 4) ?? 500_000;
  const yMin = Math.floor(lo / step) * step;
  const yMax = Math.ceil(hi / step) * step;
  const y = (v: number) => r1(TOP + LINE_H - ((v - yMin) / Math.max(1, yMax - yMin)) * LINE_H);
  const line = shown.map((w, i) => `${i ? "L" : "M"}${x(w.t)} ${y(w.total)}`).join(" ");
  const maxBar = Math.max(1, ...bars.map((b) => b.gain));
  const bw = Math.max(1.5, Math.min(14, (W - L - 10) / bars.length - 2));
  // Milestones crossed in view, kept apart so their labels never collide.
  const marks: { t: number; v: number }[] = [];
  for (const m of [100, 500, 1000, 5000, 10_000, 25_000, 50_000, 100_000, 250_000, 500_000]) {
    const at = shown.find((w) => w.total >= m);
    if (at && m > yMin + (yMax - yMin) * 0.05 && (!marks.length || x(at.t) - x(marks[marks.length - 1].t) > 64)) marks.push({ t: at.t, v: m });
  }
  const years: number[] = [];
  for (let yr = new Date(t0).getUTCFullYear() + 1; yr <= new Date(t1).getUTCFullYear(); yr++) years.push(Date.UTC(yr, 0, 1));
  const ticks = years.length >= 2 ? years.map((t) => ({ t, label: String(new Date(t).getUTCFullYear()) })) : [0.25, 0.5, 0.75].map((f) => ({ t: t0 + (t1 - t0) * f, label: month(t0 + (t1 - t0) * f) }));
  const hw = hover !== null ? shown[hover] : null;
  const move = (e: React.PointerEvent<SVGRectElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const t = t0 + ((e.clientX - box.left) / box.width) * (t1 - t0);
    let best = 0;
    shown.forEach((w, i) => {
      if (Math.abs(w.t - t) < Math.abs(shown[best].t - t)) best = i;
    });
    setHover(best);
  };
  return (
    <section className="insp-card insp-wide ich-stars" aria-labelledby="ich-stars">
      <div className="ich-stars-head">
        <h2 id="ich-stars">Stars over time</h2>
        <div className="seg ich-range" role="radiogroup" aria-label="Time range">
          {RANGES.filter((r) => r.id === "all" || weeks.some((w) => now - w.t > r.days * DAY)).map((r) => (
            <button key={r.id} type="button" role="radio" aria-checked={range === r.id} className={range === r.id ? "on" : ""} onClick={() => setRange(r.id)}>
              {r.label}
            </button>
          ))}
        </div>
      </div>
      <ul className="ich-stats">
        <li>
          <b className="num">{total.toLocaleString("en-US")}</b>
          <span>stars today</span>
        </li>
        <li>
          <b className="num">+{recent.toLocaleString("en-US")}</b>
          <span>in the last 30 days</span>
        </li>
        <li>
          <b className="num">+{best.gain.toLocaleString("en-US")}</b>
          <span>best week, {month(best.t)}</span>
        </li>
        <li>
          <b className="num">{month(weeks[0].t)}</b>
          <span>first stars</span>
        </li>
      </ul>
      <div className="ich-box" ref={tip.box}>
        <svg viewBox={`0 0 ${W} ${HT}`} width={W} height={HT} role="img" aria-label={`${total.toLocaleString("en-US")} stars; ${recent.toLocaleString("en-US")} in the last 30 days; best week ${best.gain.toLocaleString("en-US")} stars in ${month(best.t)}`}>
          {[yMin, (yMin + yMax) / 2, yMax].map((v) => (
            <g key={v}>
              <line x1={L} x2={W - 10} y1={y(v)} y2={y(v)} stroke="var(--line)" />
              <text x={L - 8} y={y(v) + 4} textAnchor="end" className="ich-axis">
                {compact(v)}
              </text>
            </g>
          ))}
          <path d={`${line} L${x(shown[shown.length - 1].t)} ${y(yMin)} L${x(t0)} ${y(yMin)} Z`} className="ich-stars-area" />
          <path d={line} className="ich-stars-line" />
          {marks.map((m) => (
            <g key={m.v} className="ich-mark">
              <line x1={x(m.t)} x2={x(m.t)} y1={y(m.v)} y2={y(m.v) - 22} />
              <circle cx={x(m.t)} cy={y(m.v)} r={4} />
              <text x={x(m.t) + 5} y={y(m.v) - 14}>{compact(m.v)}</text>
              <text x={x(m.t) + 5} y={y(m.v) - 3} className="sub">
                {month(m.t)}
              </text>
            </g>
          ))}
          <circle cx={x(shown[shown.length - 1].t)} cy={y(shown[shown.length - 1].total)} r={4.5} className="ich-stars-end" />
          <text x={L} y={BAR_TOP - 8} className="ich-axis">
            NEW STARS PER {monthly ? "MONTH" : "WEEK"}
          </text>
          {bars.map((b) => {
            const bh = Math.max(b.gain ? 1.5 : 0, (b.gain / maxBar) * BAR_H);
            return <rect key={b.t} x={x(b.t) - bw / 2} y={BAR_TOP + BAR_H - bh} width={bw} height={bh} rx={Math.min(2, bw / 2)} className={hw && (monthly ? new Date(hw.t).getUTCMonth() === new Date(b.t).getUTCMonth() && new Date(hw.t).getUTCFullYear() === new Date(b.t).getUTCFullYear() : hw.t === b.t) ? "ich-bar on" : "ich-bar"} />;
          })}
          <line x1={L} x2={W - 10} y1={BAR_TOP + BAR_H} y2={BAR_TOP + BAR_H} stroke="var(--line-strong)" />
          {ticks.map((tk) => (
            <text key={tk.t} x={x(tk.t)} y={HT - 4} textAnchor="middle" className="ich-axis">
              {tk.label}
            </text>
          ))}
          {hw && (
            <g className="ich-cross">
              <line x1={x(hw.t)} x2={x(hw.t)} y1={TOP} y2={BAR_TOP + BAR_H} />
              <circle cx={x(hw.t)} cy={y(hw.total)} r={4.5} />
            </g>
          )}
          <rect
            x={L}
            y={0}
            width={W - L - 10}
            height={BAR_TOP + BAR_H}
            fill="transparent"
            onPointerMove={(e) => {
              move(e);
            }}
            onPointerLeave={() => setHover(null)}
          />
        </svg>
        {hw && (
          <div className="ich-tip" style={{ left: x(hw.t), top: y(hw.total) }}>
            <b>{hw.total.toLocaleString("en-US")} stars</b> · week of {fmtDate(hw.t)}, +{hw.gain.toLocaleString("en-US")}
          </div>
        )}
      </div>
      <p className="note">From GitHub&apos;s weekly star counts. Stars show interest, not use, and can be bought.</p>
    </section>
  );
}

"use client";

import { useEffect, useState } from "react";
import type { AdNetworks } from "@/lib/ad-networks";
import type { Sponsor } from "@/lib/db";
import { buttonColor, SHARE_DEFAULT, SHARE_MAX, SHARE_MIN, SPONSOR_IMAGE_TYPES, SPONSOR_LIMITS, today, type PublicSponsor, type SponsorDesign } from "@/lib/sponsor";
import { SponsorCard } from "../../sponsor-ad";

type Draft = SponsorDesign & { id: number | null; name: string; text: string; url: string; package: "shared" | "exclusive"; share: number; startsOn: string; endsOn: string; image?: string | null };
type SetUp = { carbon: boolean; ethical: boolean };

const plusDays = (day: string, n: number) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10);
// New bookings start as a template: logo, title, subtitle and button, drawn by the site (app/sponsor-ad.tsx).
const blank = (): Draft => ({
  id: null, name: "", text: "", url: "https://", package: "shared", share: SHARE_DEFAULT, startsOn: today(), endsOn: plusDays(today(), 29), image: undefined,
  kind: "template", title: "", subtitle: "", button: "", color: "", theme: "light",
});
const draftOf = (s: Sponsor): Draft => ({
  id: s.id, name: s.name, text: s.text, url: s.url, package: s.package, share: s.package === "exclusive" ? SHARE_DEFAULT : s.share, startsOn: s.startsOn, endsOn: s.endsOn, image: undefined,
  kind: s.kind, title: s.title, subtitle: s.subtitle, button: s.button, color: s.color, theme: s.theme,
});
const status = (s: Sponsor, day = today()) => (s.endsOn < day ? "Ended" : s.startsOn > day ? "Booked" : "Running");
const fmt = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// The draft as the ad slot would get it, for the preview. Placeholders stand in for what isn't typed yet.
const asPublic = (d: Draft, image: string | null | undefined): PublicSponsor => ({
  id: 0, name: d.name.trim() || "Sponsor", text: d.text, image: image ?? null, href: "#", package: d.package, share: d.share,
  kind: d.kind, title: d.title || "Their title goes here", subtitle: d.subtitle, button: d.button, color: d.color, theme: d.theme,
});

export function SponsorsAdmin() {
  const [list, setList] = useState<Sponsor[] | null>(null);
  const [error, setError] = useState<"denied" | string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [sure, setSure] = useState<number | null>(null); // the booking whose Delete was pressed once
  const [nets, setNets] = useState<{ networks: AdNetworks; setUp: SetUp } | null>(null);

  const load = () =>
    fetch("/api/admin/sponsors", { cache: "no-store" }).then(async (r) => {
      if (r.status === 403) return setError("denied");
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return setError(j.error ?? "Couldn't load.");
      setList(j.sponsors);
    });
  useEffect(() => {
    load();
    fetch("/api/admin/ad-networks", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => j && setNets(j))
      .catch(() => {});
  }, []);

  if (error === "denied")
    return (
      <p>
        Admins only. <a href="/api/github/connect?signin=1&back=/admin/sponsors">Sign in with GitHub</a> with an account listed in <code>ADMIN_GITHUB_LOGINS</code>.
      </p>
    );
  if (error) return <p role="alert">{error}</p>;
  if (!list) return <p>Loading…</p>;

  const pick = (file: File | undefined) => {
    if (!file || !draft) return;
    if (!SPONSOR_IMAGE_TYPES.includes(file.type)) return setProblem(`Use a PNG, JPEG or WebP ${draft.kind === "template" ? "logo" : "picture"}.`);
    if (file.size > SPONSOR_LIMITS.imageBytes) return setProblem(`That picture is ${Math.round(file.size / 1000)} KB: keep it under ${SPONSOR_LIMITS.imageBytes / 1000} KB.`);
    setProblem(null);
    const reader = new FileReader();
    reader.onload = () => setDraft((d) => d && { ...d, image: String(reader.result) });
    reader.readAsDataURL(file);
  };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!draft) return;
    setBusy(true);
    setProblem(null);
    const r = await fetch("/api/admin/sponsors", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setProblem(j.error ?? "Couldn't save.");
    setDraft(null);
    load();
  }

  async function remove(id: number) {
    if (sure !== id) return setSure(id);
    setSure(null);
    const r = await fetch(`/api/admin/sponsors?id=${id}`, { method: "DELETE" });
    if (!r.ok) setError("Couldn't delete it.");
    load();
  }

  const preview = draft?.image ?? (draft?.id ? list.find((s) => s.id === draft.id && s.hasImage) && `/api/sponsor/image/${draft.id}?v=${list.find((s) => s.id === draft.id)?.updatedAt}` : null);

  return (
    <>
      <RightNow running={list.find((s) => status(s) === "Running") ?? null} nets={nets} />

      <h2>Sponsors</h2>
      <p>
        While a booking runs, its ad shows in the ad slot on manual pages, the shelf, lists and developer pages. <b>Exclusive</b> replaces the ad networks;{" "}
        <b>Shared</b> gets its share of page views (50% unless you change it) and the networks get the rest. Dates are whole days in UTC; one
        booking runs at a time, and the ad networks come back by themselves when it ends. A view counts once half the ad has been on screen
        for a second. Views and clicks are counted without cookies; bots aren&apos;t counted.
      </p>

      {!draft && (
        <p>
          <button type="button" className="btn btn-go" onClick={() => setDraft(blank())}>
            Book a sponsor
          </button>
        </p>
      )}

      {draft && (
        <form className="sp-form" onSubmit={save}>
          <h2>{draft.id ? "Change the booking" : "New booking"}</h2>
          <div className="sp-grid">
            <label className="rp-field">
              <span>Sponsor</span>
              <input required maxLength={SPONSOR_LIMITS.name} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Acme" />
            </label>
            <label className="rp-field">
              <span>Package</span>
              <select value={draft.package} onChange={(e) => setDraft({ ...draft, package: e.target.value === "exclusive" ? "exclusive" : "shared" })}>
                <option value="shared">Shared: takes turns with the ad networks</option>
                <option value="exclusive">Exclusive: the only ad</option>
              </select>
            </label>
            {draft.package === "shared" && (
              <label className="rp-field">
                <span>
                  Share of page views <small>the ad networks get the rest</small>
                </span>
                <span className="sp-share">
                  <input type="number" min={SHARE_MIN} max={SHARE_MAX} step={5} required value={draft.share} onChange={(e) => setDraft({ ...draft, share: Number(e.target.value) })} />%
                </span>
              </label>
            )}
            <div className="rp-field sp-wide">
              <span>The ad</span>
              <span className="sp-kind" role="group" aria-label="Kind of ad">
                <button type="button" aria-pressed={draft.kind === "template"} onClick={() => setDraft({ ...draft, kind: "template", image: draft.kind === "template" ? draft.image : undefined })}>
                  Template: logo and text
                </button>
                <button type="button" aria-pressed={draft.kind === "picture"} onClick={() => setDraft({ ...draft, kind: "picture", image: draft.kind === "picture" ? draft.image : undefined })}>
                  Their own picture
                </button>
              </span>
            </div>
            {draft.kind === "template" ? (
              <>
                <label className="rp-field sp-wide">
                  <span>
                    Title <small>{draft.title.length}/{SPONSOR_LIMITS.title}</small>
                  </span>
                  <input required maxLength={SPONSOR_LIMITS.title} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="Proxies that don't get blocked." />
                </label>
                <label className="rp-field sp-wide">
                  <span>
                    Subtitle, optional <small>{draft.subtitle.length}/{SPONSOR_LIMITS.subtitle}</small>
                  </span>
                  <input maxLength={SPONSOR_LIMITS.subtitle} value={draft.subtitle} onChange={(e) => setDraft({ ...draft, subtitle: e.target.value })} placeholder="For scraping and AI agents." />
                </label>
                <label className="rp-field">
                  <span>
                    Button <small>empty: &ldquo;Try {draft.name.trim() || "their name"}&rdquo;</small>
                  </span>
                  <input maxLength={SPONSOR_LIMITS.button} value={draft.button} onChange={(e) => setDraft({ ...draft, button: e.target.value })} placeholder={`Try ${draft.name.trim() || "Acme"}`} />
                </label>
                <label className="rp-field">
                  <span>Card</span>
                  <select value={draft.theme} onChange={(e) => setDraft({ ...draft, theme: e.target.value === "dark" ? "dark" : "light" })}>
                    <option value="light">Light (works with most logos)</option>
                    <option value="dark">Dark (for a logo made for dark)</option>
                  </select>
                </label>
                <div className="rp-field">
                  <span>
                    Button colour <small>their brand colour</small>
                  </span>
                  <span className="sp-color">
                    <input type="color" aria-label="Button colour" value={buttonColor(draft)} onChange={(e) => setDraft({ ...draft, color: e.target.value })} />
                    {draft.color ? (
                      <button type="button" className="link" onClick={() => setDraft({ ...draft, color: "" })}>
                        Use the default
                      </button>
                    ) : (
                      <small>Default: {draft.theme === "dark" ? "white" : "ink"}</small>
                    )}
                  </span>
                </div>
              </>
            ) : (
              <label className="rp-field sp-wide">
                <span>
                  One line under the picture, optional <small>{draft.text.length}/{SPONSOR_LIMITS.text}</small>
                </span>
                <input maxLength={SPONSOR_LIMITS.text} value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} placeholder="Deploy any repo in one click. Free for open source." />
              </label>
            )}
            <label className="rp-field sp-wide">
              <span>
                Link <small>with their UTM tags</small>
              </span>
              <input required type="url" maxLength={SPONSOR_LIMITS.url} value={draft.url} onChange={(e) => setDraft({ ...draft, url: e.target.value })} spellCheck={false} />
            </label>
            <label className="rp-field">
              <span>First day</span>
              <input required type="date" value={draft.startsOn} onChange={(e) => setDraft({ ...draft, startsOn: e.target.value })} />
            </label>
            <label className="rp-field">
              <span>Last day</span>
              <input required type="date" value={draft.endsOn} min={draft.startsOn} onChange={(e) => setDraft({ ...draft, endsOn: e.target.value })} />
            </label>
            <div className="rp-field sp-wide">
              <span>
                {draft.kind === "template" ? "Logo" : "Picture"}{" "}
                <small>
                  PNG, JPEG or WebP, under {SPONSOR_LIMITS.imageBytes / 1000} KB,{" "}
                  {draft.kind === "template" ? "square, the mark on its own (e.g. 256×256, transparent)" : "landscape (about 3:2, e.g. 1200×800)"}
                </small>
              </span>
              <div className="sp-pic">
                {preview ? <img src={preview} alt="" className={draft.kind === "template" ? "sp-logo" : undefined} /> : <span className="sp-pic-none">No {draft.kind === "template" ? "logo" : "picture"} yet</span>}
                <input type="file" accept={SPONSOR_IMAGE_TYPES.join(",")} onChange={(e) => pick(e.target.files?.[0])} />
              </div>
            </div>
          </div>
          <div className="rp-field">
            <span>
              Preview <small>as visitors see it: the smallest box (shelf, lists, developers, phones) and a manual on a computer</small>
            </span>
            <div className="sp-previews">
              {[298, 408].map((w) => (
                <figure key={w} style={{ width: w + 32 }}>
                  <SponsorCard sponsor={asPublic(draft, preview)} className="sp-ad" preview />
                  <figcaption>{w}px wide</figcaption>
                </figure>
              ))}
            </div>
          </div>
          {problem && <p role="alert" className="sp-problem">{problem}</p>}
          <p className="sp-actions">
            <button type="submit" className="btn btn-go" disabled={busy}>
              {busy ? "Saving…" : draft.id ? "Save changes" : "Book it"}
            </button>
            <button type="button" className="btn" onClick={() => (setDraft(null), setProblem(null))}>
              Cancel
            </button>
          </p>
        </form>
      )}

      <h3>Bookings</h3>
      {list.length === 0 ? (
        <p>None yet: the ad slot shows the ad networks above.</p>
      ) : (
        <div className="doc-table-wrap">
          <table className="doc-table">
            <thead>
              <tr>
                <th scope="col">Sponsor</th>
                <th scope="col">Package</th>
                <th scope="col">Dates (UTC)</th>
                <th scope="col">State</th>
                <th scope="col">Views</th>
                <th scope="col">Clicks</th>
                <th scope="col">
                  <abbr title="Clicks per 100 views">CTR</abbr>
                </th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.map((s) => (
                <tr key={s.id}>
                  <th scope="row">
                    {s.name}
                    <small className="sp-line">{s.kind === "template" ? s.title : s.text || "Picture only"}</small>
                  </th>
                  <td>{s.package === "exclusive" ? "Exclusive" : `Shared · ${s.share}%`}</td>
                  <td>
                    {fmt(s.startsOn)} to {fmt(s.endsOn)}
                  </td>
                  <td>
                    <span className={`sp-state sp-${status(s).toLowerCase()}`}>{status(s)}</span>
                  </td>
                  <td className="num">{s.views.toLocaleString()}</td>
                  <td className="num">{s.clicks.toLocaleString()}</td>
                  <td className="num">{s.views ? `${((100 * s.clicks) / s.views).toFixed(2)}%` : "–"}</td>
                  <td className="sp-row-actions">
                    <button type="button" className="link" onClick={() => setDraft(draftOf(s))}>
                      Change
                    </button>
                    <button type="button" className="link" onClick={() => remove(s.id)} onBlur={() => setSure(null)}>
                      {sure === s.id ? "Sure? Delete" : "Delete"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {nets && <NetworksCard initial={nets} onSaved={(networks) => setNets({ ...nets, networks })} />}
    </>
  );
}

// Who gets today's page views in the ad slot: the running sponsor first (all of them for Exclusive, its share for
// Shared), then the ad networks by the slider in "Ad networks". The same order app/carbon.tsx follows.
function RightNow({ running, nets }: { running: Sponsor | null; nets: { networks: AdNetworks; setUp: SetUp } | null }) {
  if (!nets) return null;
  const { networks: n, setUp } = nets;
  const sp = running ? (running.package === "exclusive" ? 100 : running.share) : 0;
  const rest = 100 - sp;
  const carbon = n.carbon && setUp.carbon;
  const ethical = n.ethical && setUp.ethical;
  const parts = [
    running && { key: "sp", label: running.name, pct: sp },
    ethical && { key: "ea", label: carbon ? "EthicalAds first" : "EthicalAds", pct: carbon ? (rest * n.share) / 100 : rest },
    carbon && { key: "ca", label: ethical ? "Carbon first" : "Carbon", pct: ethical ? (rest * (100 - n.share)) / 100 : rest },
    !carbon && !ethical && { key: "none", label: "Support gitmanual card", pct: rest },
  ].filter((p): p is { key: string; label: string; pct: number } => Boolean(p) && (p as { pct: number }).pct > 0);
  return (
    <section className="an-now" aria-labelledby="an-now-h">
      <h2 id="an-now-h">Right now</h2>
      <div className="an-bar" role="img" aria-label={parts.map((p) => `${p.label} ${Math.round(p.pct)}%`).join(", ")}>
        {parts.map((p) => (
          <span key={p.key} className={`an-seg an-${p.key}`} style={{ flexGrow: p.pct }}>
            <b>{p.label}</b> {Math.round(p.pct)}%
          </span>
        ))}
      </div>
      <p className="an-help">
        Share of page views in the ad slot today. {carbon && ethical ? "When the network asked first has no ad, the other fills in. " : ""}
        With no ad, the slot asks readers to support gitmanual. Pro readers see no ads.
      </p>
    </section>
  );
}

// Which ad networks fill the slot when no sponsor does (lib/ad-networks.ts). Saved here, seen on the site within
// about 5 minutes (the slot's answer from /api/sponsor is cached that long). A network whose id isn't set in Vercel
// can be switched on, but says it won't show until it is.
function NetworksCard({ initial, onSaved }: { initial: { networks: AdNetworks; setUp: SetUp }; onSaved: (n: AdNetworks) => void }) {
  const [saved, setSaved] = useState<AdNetworks>(initial.networks);
  const [draft, setDraft] = useState<AdNetworks>(initial.networks);
  const setUp = initial.setUp;
  const [state, setState] = useState<"idle" | "saving" | "saved" | string>("idle");

  const changed = JSON.stringify(draft) !== JSON.stringify(saved);
  const both = draft.carbon && draft.ethical;
  async function save() {
    setState("saving");
    const r = await fetch("/api/admin/ad-networks", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return setState(j.error ?? "Couldn't save.");
    setSaved(j.networks);
    setDraft(j.networks);
    onSaved(j.networks);
    setState("saved");
  }
  const toggle = (k: "carbon" | "ethical", label: string, site: string) => (
    <label className="an-net">
      <input type="checkbox" checked={draft[k]} onChange={(e) => (setDraft({ ...draft, [k]: e.target.checked }), setState("idle"))} />
      <span>
        <b>{label}</b> <small>{site}</small>
        {!setUp[k] && <small className="an-missing">Its id isn&apos;t set in Vercel, so it won&apos;t show yet.</small>}
      </span>
    </label>
  );

  return (
    <section className="sp-form an-card" aria-labelledby="an-h">
      <h2 id="an-h">Ad networks</h2>
      <p className="an-help">
        Fill the page views no sponsor gets. Only one ad is ever on a page: with both on, one is asked first and the other fills in when it has no
        ad. Their views and earnings are in their own dashboards.
      </p>
      <div className="an-nets">
        {toggle("carbon", "Carbon", "carbonads.net")}
        {toggle("ethical", "EthicalAds", "ethicalads.io")}
        <label className="an-net">
          <input type="checkbox" checked={draft.home} onChange={(e) => (setDraft({ ...draft, home: e.target.checked }), setState("idle"))} />
          <span>
            <b>Homepage ad</b> <small>Carbon&apos;s small classic ad under the hero</small>
            {draft.home && !draft.carbon && <small className="an-missing">Carbon is off, so it won&apos;t show.</small>}
          </span>
        </label>
      </div>
      {both && (
        <label className="an-share">
          <span>
            Ask EthicalAds first on <b>{draft.share}%</b> of page views, Carbon first on <b>{100 - draft.share}%</b>
          </span>
          <input type="range" min={0} max={100} step={5} value={draft.share} onChange={(e) => (setDraft({ ...draft, share: Number(e.target.value) }), setState("idle"))} />
        </label>
      )}
      <p className="sp-actions">
        <button type="button" className="btn btn-go" disabled={!changed || state === "saving"} onClick={save}>
          {state === "saving" ? "Saving…" : "Save"}
        </button>
        {state === "saved" && <span className="an-note">Saved. The site picks it up within about 5 minutes.</span>}
        {state !== "idle" && state !== "saving" && state !== "saved" && <span role="alert" className="sp-problem">{state}</span>}
      </p>
    </section>
  );
}

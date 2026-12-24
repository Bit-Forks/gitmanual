"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AD_FREE_COOKIE, REPO_URL } from "@/lib/site";
import Link from "next/link";
import type { PublicSponsor } from "@/lib/sponsor";
import { AD_NETWORKS_DEFAULT, cleanAdNetworks, type AdNetworks } from "@/lib/ad-networks";
import { Logo } from "./ui";
import { SponsorCard } from "./sponsor-ad";

// One Carbon ad (cover format) where it's placed: manual pages of public repos, the shelf, lists and /developers.
// While a sponsor booked on /admin/sponsors runs, it shows instead: always for Exclusive, on its share of page views
// for Shared (50% unless set; the ad networks get the rest).
// Live only in production with NEXT_PUBLIC_CARBON_SERVE and NEXT_PUBLIC_CARBON_PLACEMENT set (so self-hosted copies
// don't serve gitmanual's ads); `next dev` shows a placeholder of the same size instead, so local views never count
// (add ?ad=blocked to the address to see the fallback on every page this tab opens, ?ad=sponsor to see a sample sponsor's ad, ?ad=on to go back). Carbon's tag goes inside a sized box so the ad doesn't shift
// the page, and is loaded again on each new page, since moving between pages here doesn't reload the browser.
// When the ad can't show (an ad blocker stopped the script, or no ad came back), the box asks for a sponsor instead.
// EthicalAds: see ETHICAL_PUBLISHER below.
// format="classic" (the homepage, under the hero): Carbon's small classic ad only, no sponsor, no EthicalAds and no
// fallback; when no ad comes back, or it's switched off on /admin/sponsors, the slot just disappears.
// Pro accounts see no ad at all: lib/adfree.ts sets a cookie, the layout marks the page before it paints (the CSS
// hides .ad), and the script isn't loaded. Once a day the browser asks /api/pro again, which renews the cookie
// after a renewal or removes it once Pro ends; a browser that had Pro before asks too, to pick it back up.

const valid = (v: string | undefined) => (v && /^[\w-]+$/.test(v) ? v : null);
const SERVE = valid(process.env.NEXT_PUBLIC_CARBON_SERVE);
const PLACEMENT = valid(process.env.NEXT_PUBLIC_CARBON_PLACEMENT);
const DEV = process.env.NODE_ENV === "development";
const CARBON = Boolean(!DEV && SERVE && PLACEMENT);
// EthicalAds (ethicalads.io) shares the box with Carbon. Which of them run, and the share of page views that ask
// EthicalAds first, are switched on /admin/sponsors (lib/ad-networks.ts) and come with the sponsor answer; the other
// fills in when the first has no ad. Never both on one page: both networks require theirs to be the only ad there.
// Their publisher id is public (it's in the page), so it's a NEXT_PUBLIC_ setting.
const ETHICAL_PUBLISHER = valid(process.env.NEXT_PUBLIC_ETHICALADS_PUBLISHER);
const ETHICAL = Boolean(!DEV && ETHICAL_PUBLISHER);
const LIVE = CARBON || ETHICAL;
const OWNER = REPO_URL?.match(/github\.com\/([\w-]+)\//)?.[1] ?? null;
const WAIT = 4000; // ms for the ad to appear once the script has loaded
const PREVIEW_KEY = "gitmanual-ad-preview";
const CHECKED_KEY = "gitmanual-pro-checked"; // when /api/pro was last asked, and whether it said Pro
const DAY = 24 * 60 * 60 * 1000;

const adFree = () => {
  try {
    return new RegExp(`(^|; )${AD_FREE_COOKIE}=`).test(document.cookie);
  } catch {
    return false;
  }
};

// For someone who has (or had) Pro in this browser: ask again at most once a day. Everyone else never asks.
function recheckPro() {
  let last: { at: number; pro: boolean } | null = null;
  try {
    last = JSON.parse(localStorage.getItem(CHECKED_KEY) ?? "null");
  } catch {}
  if (!adFree() && !last?.pro) return;
  if (last && Date.now() - last.at < DAY) return;
  fetch("/api/pro", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((j: { pro?: boolean } | null) => {
      if (!j) return;
      try {
        localStorage.setItem(CHECKED_KEY, JSON.stringify({ at: Date.now(), pro: Boolean(j.pro) }));
      } catch {}
      if (j.pro) document.documentElement.setAttribute("data-noads", "");
    })
    .catch(() => {});
}

// Read when this file first loads, before a page (the manual) can tidy the address; kept for the tab's later pages.
if (DEV && typeof window !== "undefined") {
  const ad = new URLSearchParams(location.search).get("ad");
  try {
    if (ad === "blocked" || ad === "sponsor") sessionStorage.setItem(PREVIEW_KEY, ad);
    if (ad === "on") sessionStorage.removeItem(PREVIEW_KEY);
  } catch {}
}

const preview = () => {
  try {
    return sessionStorage.getItem(PREVIEW_KEY);
  } catch {
    return null;
  }
};

// For ?ad=sponsor in `next dev` only: a made-up sponsor, never saved anywhere, so the look can be checked locally.
const SAMPLE_PICTURE = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 400"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5b8def"/><stop offset="1" stop-color="#2d5bd8"/></linearGradient></defs><rect width="600" height="400" fill="url(#g)"/><rect x="60" y="120" width="96" height="96" rx="22" fill="#fff"/><path d="M84 190l24-46 24 46z" fill="#2d5bd8"/><text x="180" y="188" font-family="Helvetica,Arial,sans-serif" font-size="58" font-weight="800" fill="#fff">Acme Cloud</text><text x="62" y="290" font-family="Helvetica,Arial,sans-serif" font-size="28" fill="#dbe6ff">Deploy any repo in one click</text></svg>',
)}`;
const SAMPLE_SPONSOR: PublicSponsor = {
  id: 0,
  name: "Acme Cloud",
  text: "Deploy any repo in one click. Free for open source.",
  image: SAMPLE_PICTURE,
  href: "/advertise",
  package: "exclusive",
  share: 100,
  kind: "picture",
  title: "",
  subtitle: "",
  button: "",
  color: "",
  theme: "light",
};

// What the slot shows today: the sponsor running, if any (lib/sponsor.ts), and the ad networks switched on. Asked
// once per tab and again after 5 minutes. If the answer doesn't come, no sponsor and the default networks.
type Plan = { sponsor: PublicSponsor | null; networks: AdNetworks };
let planAsk: { at: number; p: Promise<Plan> } | null = null;
function adPlan(): Promise<Plan> {
  if (DEV && preview() === "sponsor") return Promise.resolve({ sponsor: SAMPLE_SPONSOR, networks: AD_NETWORKS_DEFAULT });
  if (!planAsk || Date.now() - planAsk.at > 5 * 60 * 1000)
    planAsk = {
      at: Date.now(),
      p: fetch("/api/sponsor")
        .then((r) => (r.ok ? r.json() : null))
        .then((j: { sponsor?: PublicSponsor | null; networks?: unknown } | null) => ({ sponsor: j?.sponsor ?? null, networks: cleanAdNetworks(j?.networks) }))
        .catch(() => ({ sponsor: null, networks: AD_NETWORKS_DEFAULT })),
    };
  return planAsk.p;
}

type Format = "cover" | "classic";

export function CarbonAd({ className, format = "cover" }: { className?: string; format?: Format }) {
  const classic = format === "classic";
  const box = useRef<HTMLDivElement>(null);
  const page = usePathname();
  const [blocked, setBlocked] = useState(false);
  // undefined while deciding; a sponsor when this page shows one (Exclusive always, Shared about half the time).
  const [sponsor, setSponsor] = useState<PublicSponsor | null | undefined>(undefined);
  useEffect(() => {
    setBlocked(false);
    setSponsor(undefined);
    recheckPro();
    if (adFree()) return;
    let gone = false;
    let stop: (() => void) | undefined;
    adPlan().then(({ sponsor: s, networks }) => {
      if (gone) return;
      const show = !classic && s && (s.package === "exclusive" || Math.random() * 100 < (s.share ?? 50)) ? s : null;
      setSponsor(show);
      if (show) return;
      if (DEV) {
        try {
          if (preview() === "blocked") setBlocked(true);
        } catch {}
        return;
      }
      const el = box.current;
      if (!LIVE || !el) return;
      const nets = classic
        ? [CARBON && networks.carbon && networks.home && carbonAd("classic")].filter((n): n is Network => Boolean(n))
        : [ETHICAL && networks.ethical && ethicalAd, CARBON && networks.carbon && carbonAd("cover")].filter((n): n is Network => Boolean(n));
      if (!classic && Math.random() * 100 >= networks.share) nets.reverse();
      const signal = { gone: false };
      stop = () => {
        signal.gone = true;
        el.innerHTML = "";
      };
      (async () => {
        for (const net of nets) {
          if (await net(el, signal)) return;
          if (signal.gone) return;
          el.innerHTML = "";
        }
        setBlocked(true);
      })();
    });
    return () => {
      gone = true;
      stop?.();
    };
  }, [page, classic]);

  const cls = `ad${classic ? " ad-classic" : ""}${className ? ` ${className}` : ""}`;
  if (classic) {
    // The homepage slot: Carbon only, with a quiet "Advertise here" beside it; gone when no ad comes back.
    if (blocked || (!DEV && !LIVE)) return null;
    return (
      <div className="ad-row">
        {DEV ? (
          <div className={`${cls} ad-placeholder`} aria-hidden="true">
            <span>Ad (Carbon classic)</span>
            <small>Placeholder, only in local dev</small>
          </div>
        ) : (
          <div ref={box} className={cls} />
        )}
        <Link className="ad-row-link" href="/advertise">
          Advertise here
        </Link>
      </div>
    );
  }
  if (sponsor) return <SponsorAd sponsor={sponsor} className={cls} />;
  if (DEV)
    return blocked ? (
      <AdFallback className={cls} />
    ) : (
      <div className={`${cls} ad-placeholder`} aria-hidden="true">
        <span>Ad (Carbon or EthicalAds)</span>
        <small>Placeholder, only in local dev</small>
      </div>
    );
  if (!LIVE) return null;
  // The box stays in the page while the fallback shows, so the next page has somewhere to load its ad.
  return (
    <>
      {blocked && <AdFallback className={cls} />}
      <div ref={box} className={cls} hidden={blocked} />
    </>
  );
}

// One ad network: puts its ad in the box and says whether one showed within WAIT. The box is filled outside React
// (both scripts write into it themselves), and emptied before the next network or page.
type Network = (el: HTMLElement, signal: { gone: boolean }) => Promise<boolean>;

// Shown means something besides a script tag landed in the box and takes up room (blockers can also hide it).
const shownIn = (el: HTMLElement) => [...el.querySelectorAll("*")].some((c) => c.tagName !== "SCRIPT" && (c as HTMLElement).offsetHeight > 0);

// Waits up to WAIT for check() to be true, giving up early when the page has moved on.
const waitFor = (check: () => boolean, signal: { gone: boolean }) =>
  new Promise<boolean>((done) => {
    const start = Date.now();
    const tick = () => {
      if (signal.gone) return done(false);
      if (check()) return done(true);
      if (Date.now() - start > WAIT) return done(false);
      window.setTimeout(tick, 250);
    };
    tick();
  });

// Carbon's tag goes inside the box and loads its ad there; it's added again on each page.
const carbonAd =
  (format: Format): Network =>
  (el, signal) =>
  new Promise((done) => {
    const tag = document.createElement("script");
    tag.async = true;
    tag.id = "_carbonads_js";
    tag.src = `https://cdn.carbonads.com/carbon.js?serve=${SERVE}&placement=${PLACEMENT}&format=${format}`;
    tag.onerror = () => done(false);
    tag.onload = () => waitFor(() => shownIn(el), signal).then(done);
    el.appendChild(tag);
  });

// EthicalAds' script is loaded once per tab; each page then adds an empty placement and asks for an ad with
// ethicalads.load(), which fills placements it hasn't filled yet and marks them "loaded" (data-ea-manual stops the
// script loading it by itself on the first page, so there's one way it loads). No ad, or a blocked script, leaves
// the placement empty and unmarked.
type EthicalAds = { load: () => void };
let ethicalScript: Promise<EthicalAds | null> | null = null;
function ethicalClient(): Promise<EthicalAds | null> {
  const w = window as unknown as { ethicalads?: EthicalAds };
  if (w.ethicalads) return Promise.resolve(w.ethicalads);
  ethicalScript ??= new Promise((done) => {
    const tag = document.createElement("script");
    tag.async = true;
    tag.src = "https://media.ethicalads.io/media/client/ethicalads.min.js";
    tag.onload = () => done(w.ethicalads ?? null);
    tag.onerror = () => {
      ethicalScript = null; // a later page may try again (e.g. the network came back)
      done(null);
    };
    document.head.appendChild(tag);
  });
  return ethicalScript;
}

const ethicalAd: Network = async (el, signal) => {
  const client = await ethicalClient();
  if (!client || signal.gone || !ETHICAL_PUBLISHER) return false;
  const spot = document.createElement("div");
  spot.dataset.eaPublisher = ETHICAL_PUBLISHER;
  spot.dataset.eaType = "image";
  spot.dataset.eaManual = "true";
  spot.className = "ea-spot bordered";
  el.appendChild(spot);
  try {
    client.load();
  } catch {
    return false;
  }
  return waitFor(() => spot.classList.contains("loaded") && shownIn(spot), signal);
};

// A sponsor booked on /admin/sponsors, drawn by SponsorCard (app/sponsor-ad.tsx); its link counts the click
// (/api/sponsor/click) and goes on to them. Pictures and logos are served by gitmanual, so nothing loads from them.
function SponsorAd({ sponsor: s, className }: { sponsor: PublicSponsor; className: string }) {
  const seen = useSeen(s.id);
  return <SponsorCard sponsor={s} className={className} frameRef={seen} />;
}

// Counts a sponsor's ad as seen once at least half of it has been on screen for a second, once per page. Sent with
// sendBeacon, which the browser delivers in the background, so counting never holds up the page. Not in `next dev`
// or for the made-up sample sponsor.
const SEEN_MS = 1000;
function useSeen(id: number) {
  const ref = useRef<HTMLElement>(null);
  const page = usePathname();
  useEffect(() => {
    const el = ref.current;
    if (DEV || !id || !el || typeof IntersectionObserver === "undefined") return;
    let timer: number | undefined;
    const io = new IntersectionObserver(
      ([e]) => {
        window.clearTimeout(timer);
        if (!e.isIntersecting || e.intersectionRatio < 0.5) return;
        timer = window.setTimeout(() => {
          io.disconnect();
          navigator.sendBeacon?.(`/api/sponsor/view/${id}`);
        }, SEEN_MS);
      },
      { threshold: 0.5 },
    );
    io.observe(el);
    return () => {
      window.clearTimeout(timer);
      io.disconnect();
    };
  }, [id, page]);
  return ref;
}

// In-house, text links only (Carbon allows that), and only while no Carbon ad is showing. The box hops in once.
function AdFallback({ className }: { className: string }) {
  return (
    <aside className={`${className} ad-fallback`} aria-label="Support gitmanual">
      <span className="ad-fallback-tag">No ad today</span>
      <span className="ad-fallback-box">
        <Logo size={44} />
      </span>
      <p className="ad-fallback-h">gitmanual is free and open source</p>
      <p>No account, no paywall. If it saved you an evening, you can help keep it running.</p>
      <div className="ad-fallback-links">
        {OWNER && (
          <a className="btn btn-go btn-sm ad-sponsor" href={`https://github.com/sponsors/${OWNER}`} target="_blank" rel="noreferrer">
            Sponsor on GitHub <span className="ad-heart" aria-hidden="true">♥</span>
          </a>
        )}
        {REPO_URL && (
          <a className="btn btn-sm" href={REPO_URL} target="_blank" rel="noreferrer">
            <span aria-hidden="true">★</span> Star the repo
          </a>
        )}
      </div>
      <Link className="ad-advertise" href="/advertise">
        Advertise here →
      </Link>
    </aside>
  );
}

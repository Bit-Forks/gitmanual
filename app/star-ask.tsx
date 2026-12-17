"use client";

import { useEffect, useState } from "react";
import { REPO_URL } from "@/lib/site";
import { GitHubMark } from "./github-mark";

// Asking for a GitHub star, only at good moments and never as a condition for anything (GitHub's rules forbid
// trading stars for rewards): after "It works" on a manual (StarAsk), and once (StarNudge) on the first manual page someone
// opens (after a few seconds) or right after they copy or download a setup script, whichever comes first.
// The header's Star button is the third place. All three remember a click in this browser, so nobody is asked twice.
const KEY = "gitmanual-star"; // "starred" once they've clicked through, "shown" once the nudge has appeared
const SEEN = "gitmanual-manuals"; // how many manual pages this browser has opened
const NUDGE_ON = 1; // the nudge appears on the first
const NUDGE_DELAY_MS = 3_000; // and not while the page is still loading
const COPIED_DELAY_MS = 1_500; // after a setup script copy: once "Copied ✓" has shown
const ASK = "gitmanual:ask-star";

// Call when someone copies or downloads a setup script: the corner card shows then (if it hasn't before).
export const askForStar = () => window.dispatchEvent(new Event(ASK));

const read = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {}
};
export const markStarred = () => write(KEY, "starred");

function StarLink({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <a className={className} href={REPO_URL!} target="_blank" rel="noreferrer" onClick={markStarred}>
      <GitHubMark /> {children}
    </a>
  );
}

// Under "Nice, it's running 🎉".
export function StarAsk() {
  const [starred, setStarred] = useState(true);
  useEffect(() => setStarred(read(KEY) === "starred"), []);
  if (!REPO_URL || starred) return null;
  return (
    <p className="star-ask">
      Glad it worked! A ⭐ on GitHub helps other developers find gitmanual.{" "}
      <StarLink className="btn btn-sm star-btn">Star gitmanual</StarLink>
    </p>
  );
}

// A small card in the corner on the first manual page this browser opens, or after a setup script copy, once. Closing it or starring ends it for good.
export function StarNudge() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!REPO_URL || read(KEY)) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const show = (ms: number) => {
      clearTimeout(t);
      t = setTimeout(() => {
        if (read(KEY)) return; // starred or shown meanwhile (another tab, the header button)
        write(KEY, "shown");
        setOpen(true);
      }, ms);
    };
    const seen = (Number(read(SEEN)) || 0) + 1;
    write(SEEN, String(seen));
    if (seen >= NUDGE_ON) show(NUDGE_DELAY_MS);
    const onAsk = () => show(COPIED_DELAY_MS);
    window.addEventListener(ASK, onAsk);
    return () => {
      clearTimeout(t);
      window.removeEventListener(ASK, onAsk);
    };
  }, []);
  if (!open) return null;
  return (
    <aside className="star-nudge" aria-label="Star gitmanual on GitHub">
      <button type="button" className="star-nudge-x" aria-label="Close" onClick={() => setOpen(false)}>
        ×
      </button>
      <p>
        <b>Finding it useful? 👋</b> A ⭐ on GitHub helps other developers find gitmanual.
      </p>
      <StarLink className="btn btn-sm star-btn">Star on GitHub</StarLink>
    </aside>
  );
}

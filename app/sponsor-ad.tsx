import Link from "next/link";
import type { Ref } from "react";
import { buttonColor, buttonLabel, textOn, type PublicSponsor } from "@/lib/sponsor";

// A sponsor's ad in the ad slot (app/carbon.tsx), and its preview on /admin/sponsors: the same component, so the
// preview is what visitors see. "Ad" comes first, so it's read before the ad is; a light frame, not the ink-and-shadow
// of the manual's own cards, so it doesn't compete with them.
//
// template: drawn here from the logo, title, subtitle and button, on a light or dark card the shape of a picture (3:2).
// Its text is sized to the card's width (container units), so it reads the same at 298px wide (shelf, lists,
// developers, phones) as at 408px (a manual on a computer) or wider. Real text, so it's sharp and screen readers read it.
// picture: the sponsor's own finished picture, with an optional line under it.
export function SponsorCard({ sponsor: s, className = "ad", frameRef, preview }: { sponsor: PublicSponsor; className?: string; frameRef?: Ref<HTMLElement>; preview?: boolean }) {
  const color = buttonColor(s);
  return (
    <aside ref={frameRef} className={`${className} ad-sponsor${preview ? " ad-preview" : ""}`} aria-label={`Ad: ${s.name}`}>
      <span className="ad-sp-top">
        <span className="ad-sp-tag">Ad</span>
        {preview ? <span>Advertise here</span> : <Link href="/advertise">Advertise here</Link>}
      </span>
      <a className="ad-sp-link" href={s.href} target="_blank" rel="sponsored noopener" onClick={preview ? (e) => e.preventDefault() : undefined}>
        {s.kind === "template" ? (
          <span className={`ad-tpl ad-tpl-${s.theme}`}>
            <span className="ad-tpl-in">
            <span className="ad-tpl-brand">
              {s.image && <img src={s.image} alt="" width={40} height={40} />}
              {s.name}
            </span>
            <span className="ad-tpl-title">{s.title}</span>
            {s.subtitle && <span className="ad-tpl-sub">{s.subtitle}</span>}
            <span className="ad-tpl-btn" style={{ background: color, color: textOn(color) }}>
              {buttonLabel(s)} <span aria-hidden="true">→</span>
            </span>
            </span>
          </span>
        ) : (
          <>
            {s.image && <img className="ad-sp-img" src={s.image} alt={s.name} width={600} height={400} />}
            {s.text && (
              <span className="ad-sp-text">
                <b>{s.name}</b> {s.text}
              </span>
            )}
          </>
        )}
      </a>
    </aside>
  );
}

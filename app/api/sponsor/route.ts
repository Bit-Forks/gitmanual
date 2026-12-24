import { NextResponse } from "next/server";
import { adNetworks } from "@/lib/ad-networks-store";
import { activeSponsor } from "@/lib/db";
import { today, type PublicSponsor } from "@/lib/sponsor";

// The sponsor running today, for the ad slot (app/carbon.tsx): {sponsor: … | null, networks}, networks being the ad
// networks switched on in /admin/sponsors (lib/ad-networks.ts). Cached at the edge for a few minutes, so a new
// booking, its end or a network switched on or off shows within ~5 minutes and the database is asked rarely.
export async function GET() {
  const [s, networks] = await Promise.all([activeSponsor(today()), adNetworks()]);
  const sponsor: PublicSponsor | null = s && {
    id: s.id,
    name: s.name,
    text: s.text,
    image: s.hasImage ? `/api/sponsor/image/${s.id}?v=${s.updatedAt}` : null,
    href: `/api/sponsor/click/${s.id}`,
    package: s.package,
    share: s.share,
    kind: s.kind,
    title: s.title,
    subtitle: s.subtitle,
    button: s.button,
    color: s.color,
    theme: s.theme,
  };
  return NextResponse.json({ sponsor, networks }, { headers: { "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600" } });
}

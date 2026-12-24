// Which ad networks fill the ad slot (app/carbon.tsx), switched on /admin/sponsors without a redeploy.
// The Vercel settings say which networks the site *can* use (their ids); this says which it *does* use right now.
// share: the % of page views that ask EthicalAds first when both are on; the other network fills in when the first
// has no ad, and a page never shows both (both networks require theirs to be the only ad on the page).
// home: Carbon's classic ad on the homepage, under the hero (shows only while Carbon is on too).
export type AdNetworks = { carbon: boolean; ethical: boolean; share: number; home: boolean };

export const AD_NETWORKS_DEFAULT: AdNetworks = { carbon: true, ethical: true, share: 50, home: true };

export const cleanAdNetworks = (v: unknown): AdNetworks => {
  const o = (v ?? {}) as Partial<Record<keyof AdNetworks, unknown>>;
  const share = Number(o.share);
  return {
    carbon: typeof o.carbon === "boolean" ? o.carbon : AD_NETWORKS_DEFAULT.carbon,
    ethical: typeof o.ethical === "boolean" ? o.ethical : AD_NETWORKS_DEFAULT.ethical,
    home: typeof o.home === "boolean" ? o.home : AD_NETWORKS_DEFAULT.home,
    share: Number.isFinite(share) ? Math.round(Math.min(100, Math.max(0, share))) : AD_NETWORKS_DEFAULT.share,
  };
};

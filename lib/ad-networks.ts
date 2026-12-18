// Which ad networks fill the ad slot (app/carbon.tsx), switched on /admin/sponsors without a redeploy.
// The Vercel settings say which networks the site *can* use (their ids); this says which it *does* use right now.
// share: the % of page views that ask EthicalAds first when both are on; the other network fills in when the first
// has no ad, and a page never shows both (both networks require theirs to be the only ad on the page).
export type AdNetworks = { carbon: boolean; ethical: boolean; share: number };

export const AD_NETWORKS_DEFAULT: AdNetworks = { carbon: true, ethical: true, share: 50 };

export const cleanAdNetworks = (v: unknown): AdNetworks => {
  const o = (v ?? {}) as Partial<Record<keyof AdNetworks, unknown>>;
  const share = Number(o.share);
  return {
    carbon: typeof o.carbon === "boolean" ? o.carbon : AD_NETWORKS_DEFAULT.carbon,
    ethical: typeof o.ethical === "boolean" ? o.ethical : AD_NETWORKS_DEFAULT.ethical,
    share: Number.isFinite(share) ? Math.round(Math.min(100, Math.max(0, share))) : AD_NETWORKS_DEFAULT.share,
  };
};

import { cleanAdNetworks, type AdNetworks } from "./ad-networks";
import { getSetting, setSetting } from "./db";

// The ad networks switched on /admin/sponsors (lib/ad-networks.ts), in site_settings. Server only: the ad slot gets
// them from /api/sponsor.
const KEY = "ad-networks";

export const adNetworks = async (): Promise<AdNetworks> => cleanAdNetworks(await getSetting(KEY));

export async function saveAdNetworks(body: unknown): Promise<AdNetworks> {
  const n = cleanAdNetworks(body);
  await setSetting(KEY, n);
  return n;
}

// Which networks have their ids set (NEXT_PUBLIC_, so the same values the page uses), for the admin card.
const valid = (v: string | undefined) => Boolean(v && /^[\w-]+$/.test(v));
export const adNetworksSetUp = () => ({
  carbon: valid(process.env.NEXT_PUBLIC_CARBON_SERVE) && valid(process.env.NEXT_PUBLIC_CARBON_PLACEMENT),
  ethical: valid(process.env.NEXT_PUBLIC_ETHICALADS_PUBLISHER),
});

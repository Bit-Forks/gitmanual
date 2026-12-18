import assert from "node:assert/strict";
import { test } from "node:test";
import { AD_NETWORKS_DEFAULT, cleanAdNetworks } from "../lib/ad-networks.ts";

// The ad networks switched on /admin/sponsors (lib/ad-networks.ts): anything odd falls back to the defaults.
test("ad networks: nothing saved means both on at 50%", () => {
  assert.deepEqual(cleanAdNetworks(null), AD_NETWORKS_DEFAULT);
  assert.deepEqual(AD_NETWORKS_DEFAULT, { carbon: true, ethical: true, share: 50 });
});

test("ad networks: keeps real choices, clamps the share, ignores junk", () => {
  assert.deepEqual(cleanAdNetworks({ carbon: false, ethical: true, share: 100 }), { carbon: false, ethical: true, share: 100 });
  assert.equal(cleanAdNetworks({ share: 250 }).share, 100);
  assert.equal(cleanAdNetworks({ share: -5 }).share, 0);
  assert.equal(cleanAdNetworks({ share: "x" }).share, 50);
  assert.equal(cleanAdNetworks({ carbon: "no" }).carbon, true);
});

test("sponsor share: 50 unless set, kept between 10 and 90; exclusive is all", async () => {
  const { checkSponsor, cleanShare } = await import("../lib/sponsor.ts");
  assert.equal(cleanShare(undefined), 50);
  assert.equal(cleanShare(""), 50);
  assert.equal(cleanShare(65), 65);
  assert.equal(cleanShare(3), 10);
  assert.equal(cleanShare(100), 90);
  const base = { name: "Acme", text: "Line", url: "https://acme.example", startsOn: "2027-01-01", endsOn: "2027-01-31" };
  assert.equal((checkSponsor({ ...base, package: "shared", share: 70 }) as { share: number }).share, 70);
  assert.equal((checkSponsor({ ...base, package: "exclusive", share: 30 }) as { share: number }).share, 100);
});

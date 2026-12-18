import type { Metadata } from "next";
import { DocPage } from "../../doc";
import { AdminNav } from "../nav";
import { SponsorsAdmin } from "./view";

export const metadata: Metadata = { title: "Ads (admin)", robots: { index: false, follow: false } };

// The ad slot: who fills it today, direct-sold sponsors (book for dates, see views and clicks) and the ad networks. Only for ADMIN_GITHUB_LOGINS (checked by the API).
export default function AdminSponsors() {
  return (
    <DocPage eyebrow="Admin" title="Ads" wide>
      <AdminNav current="sponsors" />
      <SponsorsAdmin />
    </DocPage>
  );
}

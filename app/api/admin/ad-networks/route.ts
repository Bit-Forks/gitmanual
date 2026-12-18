import { NextResponse } from "next/server";
import { adNetworks, adNetworksSetUp, saveAdNetworks } from "@/lib/ad-networks-store";
import { isAdmin, viewer } from "@/lib/viewer";

// For site admins (ADMIN_GITHUB_LOGINS): which ad networks fill the ad slot (lib/ad-networks.ts), read and saved.
const NO_STORE = { "Cache-Control": "private, no-store" };

async function admin() {
  const { user } = await viewer();
  return user && isAdmin(user.login) ? user : null;
}

export async function GET() {
  if (!(await admin())) return NextResponse.json({ error: "Admins only." }, { status: 403, headers: NO_STORE });
  return NextResponse.json({ networks: await adNetworks(), setUp: adNetworksSetUp() }, { headers: NO_STORE });
}

export async function POST(req: Request) {
  if (!(await admin())) return NextResponse.json({ error: "Admins only." }, { status: 403, headers: NO_STORE });
  try {
    const networks = await saveAdNetworks(await req.json().catch(() => ({})));
    return NextResponse.json({ ok: true, networks, setUp: adNetworksSetUp() }, { headers: NO_STORE });
  } catch (e) {
    return NextResponse.json({ error: `Couldn't save: ${e instanceof Error ? e.message : String(e)}` }, { status: 500, headers: NO_STORE });
  }
}

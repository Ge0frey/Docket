import { ping } from "@/lib/server/coingecko";
import { health } from "@/lib/server/rpc";
import { storeHealth } from "@/lib/server/store";

export const dynamic = "force-dynamic";

async function check(fn: () => Promise<unknown>) {
  try {
    const detail = await fn();
    return { ok: true, detail };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "failed" };
  }
}

export async function GET() {
  const [coingecko, mainnet, devnet, storage] = await Promise.all([
    check(ping),
    check(() => health("mainnet")),
    check(() => health("devnet")),
    check(storeHealth),
  ]);
  const all = { coingecko, mainnet, devnet, storage };
  const ok = Object.values(all).every((c) => c.ok);
  return Response.json({ ok, ...all }, { status: ok ? 200 : 502 });
}

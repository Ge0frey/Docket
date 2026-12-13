// F5: payer check. How many distinct wallets the payer paid in 90 days, and whether this wallet
// ever sent funds to the payer in 180 days (so the "income" could be its own money coming back).
import { walletTransfers } from "./coingecko";
import { scanSol } from "./solana";

const DAY_MS = 86_400_000;
const RECIPIENT_PAGES = 5;
const TTL_MS = 10 * 60_000;

const recipientCache = new Map<string, { at: number; value: Promise<{ count: number; capped: boolean }> }>();
const outflowCache = new Map<string, { at: number; value: Promise<Set<string>> }>();

function cached<T>(map: Map<string, { at: number; value: Promise<T> }>, key: string, fresh: boolean, make: () => Promise<T>): Promise<T> {
  const hit = map.get(key);
  if (!fresh && hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const value = make();
  map.set(key, { at: Date.now(), value });
  value.catch(() => map.delete(key));
  return value;
}

export function distinctRecipients(payer: string, fresh = false) {
  return cached(recipientCache, payer, fresh, async () => {
    const now = Date.now();
    const { transfers, capped } = await walletTransfers({ wallet: payer, direction: "out", fromMs: now - 90 * DAY_MS, toMs: now, maxPages: RECIPIENT_PAGES });
    const to = new Set(transfers.map((t) => t.to).filter((a) => a && a !== payer));
    return { count: to.size, capped };
  });
}

/** Every address this wallet sent tokens (CoinGecko) or SOL (RPC scan) to in the last 180 days. */
export function walletOutflows(wallet: string, fresh = false) {
  return cached(outflowCache, wallet, fresh, async () => {
    const now = Date.now();
    const [spl, sol] = await Promise.all([
      walletTransfers({ wallet, direction: "out", fromMs: now - 180 * DAY_MS, toMs: now, maxPages: 12 }),
      scanSol(wallet),
    ]);
    const since = Math.floor((now - 180 * DAY_MS) / 1000);
    return new Set([
      ...spl.transfers.map((t) => t.to),
      ...sol.outgoing.filter((o) => o.time >= since).map((o) => o.to),
    ]);
  });
}

export async function payerFacts(payer: string, wallet: string, fresh = false) {
  const [rec, out] = await Promise.all([distinctRecipients(payer, fresh), walletOutflows(wallet, fresh)]);
  return { distinctRecipients: rec.count, recipientsCapped: rec.capped, fundedByWallet: out.has(payer) };
}

// F2: incoming USDC/USDT (CoinGecko wallet transfers) and native SOL (Solana RPC) for a period.
import { walletTransfers, SOLANA_TRANSFERS_FROM } from "./coingecko";
import { scanSol, SOL_SCAN_LIMIT } from "./solana";
import { UpstreamError, type Source } from "./upstream";
import { ConfigError } from "./env";
import { fromBaseUnits } from "../decimal";
import { ASSETS, normaliseAmount, type Asset, type RawReceipt } from "../statement";
import { periodBounds } from "../period";

export interface SourceError {
  source: Source;
  error: string;
}

export interface ReceiptsResult {
  receipts: RawReceipt[];
  coverage: { cgFrom: string | null; cgCapped: boolean; solScanned: number; solScanLimit: number; solOldest: string | null };
  errors: SourceError[];
  /** SOL destinations of the wallet's outgoing transfers in the last 180 days (funding check). */
  solOutgoing: string[];
}

const isoSec = (s: string) => new Date(s).toISOString().replace(/\.\d{3}Z$/, "Z");
const FUNDING_WINDOW_SEC = 180 * 86_400;

export function toSourceError(e: unknown, fallback: Source): SourceError {
  if (e instanceof UpstreamError) return { source: e.source, error: e.message };
  if (e instanceof ConfigError) return { source: fallback, error: `${fallback} is not configured` };
  return { source: fallback, error: e instanceof Error ? e.message : "failed" };
}

export async function splReceipts(wallet: string, fromMs: number, toMs: number): Promise<{ receipts: RawReceipt[]; capped: boolean }> {
  const out: RawReceipt[] = [];
  let anyCapped = false;
  for (const asset of ["USDC", "USDT"] as Asset[]) {
    const { transfers, capped } = await walletTransfers({ wallet, direction: "in", token: ASSETS[asset].mint, fromMs, toMs });
    anyCapped ||= capped;
    for (const t of transfers) {
      if (t.tokenAddress && t.tokenAddress !== ASSETS[asset].mint) continue;
      if (t.from === wallet) continue;
      out.push({
        txHash: t.txHash,
        asset,
        amount: normaliseAmount(fromBaseUnits(t.amountRaw, t.decimals), asset),
        from: t.from,
        blockTime: isoSec(t.blockTimestamp),
        source: "coingecko",
      });
    }
  }
  return { receipts: out, capped: anyCapped };
}

const cache = new Map<string, { at: number; value: ReceiptsResult }>();
const TTL_MS = 10 * 60_000;

export async function fetchReceipts(wallet: string, from: string, to: string): Promise<ReceiptsResult> {
  const key = `${wallet}|${from}|${to}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;

  const { fromMs, toMs } = periodBounds(from, to);
  const nowSec = Math.floor(Date.now() / 1000);
  const errors: SourceError[] = [];
  const [spl, sol] = await Promise.all([
    splReceipts(wallet, fromMs, toMs).catch((e) => {
      errors.push(toSourceError(e, "coingecko"));
      return null;
    }),
    scanSol(wallet).catch((e) => {
      errors.push(toSourceError(e, "solana-rpc"));
      return null;
    }),
  ]);
  const seen = new Set<string>();
  const solInPeriod = (sol?.incoming ?? []).filter((r) => {
    const t = Date.parse(r.blockTime);
    return t >= fromMs && t <= toMs;
  });
  const receipts = [...(spl?.receipts ?? []), ...solInPeriod]
    .filter((r) => {
      const k = `${r.txHash}|${r.asset}|${r.from}|${r.amount}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .sort((a, b) => b.blockTime.localeCompare(a.blockTime));
  const value: ReceiptsResult = {
    receipts,
    coverage: {
      // When the page cap was hit, the oldest receipt fetched is where token coverage really starts.
      cgFrom: !spl
        ? null
        : spl.capped && spl.receipts.length
          ? spl.receipts.reduce((m, r) => (r.blockTime < m ? r.blockTime : m), spl.receipts[0].blockTime).slice(0, 10)
          : from < SOLANA_TRANSFERS_FROM
            ? SOLANA_TRANSFERS_FROM
            : from,
      cgCapped: spl?.capped ?? false,
      solScanned: sol?.scanned ?? 0,
      solScanLimit: SOL_SCAN_LIMIT,
      solOldest: sol?.oldestScanned ?? null,
    },
    errors,
    solOutgoing: [...new Set((sol?.outgoing ?? []).filter((o) => o.time >= nowSec - FUNDING_WINDOW_SEC).map((o) => o.to))],
  };
  if (!errors.length) cache.set(key, { at: Date.now(), value });
  return value;
}

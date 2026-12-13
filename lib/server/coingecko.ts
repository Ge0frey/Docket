// CoinGecko Pro API adapter. The only module that talks to CoinGecko.
import { coingeckoKey } from "./env";
import { fetchJson, UpstreamError } from "./upstream";
import { TOKEN_HISTORY_FROM } from "../period";

const BASE = "https://pro-api.coingecko.com/api/v3";

const RETRIES = 3;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** GET with the API key; rate limits (429) and server errors (5xx) are retried with backoff. */
export async function cgGet(path: string, params: Record<string, string | number | undefined> = {}): Promise<unknown> {
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) if (v !== undefined) url.searchParams.set(k, String(v));
  for (let attempt = 0; ; attempt++) {
    try {
      return await fetchJson("coingecko", url.toString(), {
        headers: { accept: "application/json", "x-cg-pro-api-key": coingeckoKey() },
      });
    } catch (e) {
      const retryable = e instanceof UpstreamError && e.status !== undefined && (e.status === 429 || e.status >= 500);
      if (!retryable || attempt >= RETRIES) throw e;
      await wait(800 * 2 ** attempt);
    }
  }
}

export async function ping(): Promise<boolean> {
  const r = (await cgGet("/ping")) as { gecko_says?: string };
  return typeof r?.gecko_says === "string";
}

// ---------- Solana wallet token transfers ----------

export interface CgTransfer {
  txHash: string;
  direction: "in" | "out";
  tokenAddress: string;
  amountRaw: string;
  decimals: number;
  blockTimestamp: string;
  from: string;
  to: string;
}

interface CgTransferPage {
  data?: { attributes?: Record<string, unknown> }[];
  meta?: { next_cursor?: string | null };
}

/**
 * Earliest Solana transfer history the endpoint returns. Observed 2026-12-13: two unrelated busy
 * wallets both have their first transfers on 2026-10-13 (09:32 and 10:18 UTC) and none before.
 */
export const SOLANA_TRANSFERS_FROM = TOKEN_HISTORY_FROM;
const COVERAGE_MS = Date.parse(`${SOLANA_TRANSFERS_FROM}T00:00:00Z`);

const WINDOW_MS = 30 * 86_400_000 - 60_000; // the endpoint accepts windows of at most 30 days
const cgTime = (ms: number) => new Date(ms).toISOString().slice(0, 16); // YYYY-MM-DDTHH:MM

/** Splits [fromMs, toMs] into windows the transfers endpoint accepts, newest first. */
export function transferWindows(fromMs: number, toMs: number): [string, string][] {
  const out: [string, string][] = [];
  for (let end = toMs; end > fromMs; end -= WINDOW_MS + 60_000) {
    const start = Math.max(fromMs, end - WINDOW_MS);
    out.push([cgTime(start), cgTime(end)]);
  }
  return out;
}

function parseTransfer(a: Record<string, unknown>): CgTransfer | null {
  const txHash = a.tx_hash, raw = a.amount_raw, dec = a.decimals, ts = a.block_timestamp;
  if (typeof txHash !== "string" || typeof raw !== "string" || typeof dec !== "number" || typeof ts !== "string") return null;
  return {
    txHash,
    direction: a.direction === "out" ? "out" : "in",
    tokenAddress: String(a.token_address ?? ""),
    amountRaw: raw,
    decimals: dec,
    blockTimestamp: ts,
    from: String(a.from_address ?? ""),
    to: String(a.to_address ?? ""),
  };
}

export interface TransferQuery {
  wallet: string;
  direction: "in" | "out";
  token?: string;
  fromMs: number;
  toMs: number;
  /** Stop after this many pages in total. */
  maxPages?: number;
}

export async function walletTransfers(q: TransferQuery): Promise<{ transfers: CgTransfer[]; capped: boolean }> {
  const transfers: CgTransfer[] = [];
  let pages = 0;
  const maxPages = q.maxPages ?? 40;
  // The endpoint rejects times in the future.
  const toMs = Math.min(q.toMs, Date.now() - 60_000);
  const fromMs = Math.max(q.fromMs, COVERAGE_MS);
  if (fromMs >= toMs) return { transfers, capped: false };
  for (const [from, to] of transferWindows(fromMs, toMs)) {
    let cursor: string | undefined;
    do {
      if (pages >= maxPages) return { transfers, capped: true };
      const page = (await cgGet(`/onchain/networks/solana/wallets/${encodeURIComponent(q.wallet)}/transfers`, {
        direction: q.direction,
        token: q.token,
        from,
        to,
        per_page: 300,
        cursor,
      })) as CgTransferPage;
      pages++;
      for (const item of page.data ?? []) {
        const t = item.attributes ? parseTransfer(item.attributes) : null;
        if (t) transfers.push(t);
      }
      cursor = page.meta?.next_cursor ?? undefined;
    } while (cursor);
  }
  return { transfers, capped: false };
}

// ---------- historical prices ----------

export interface PricePoint {
  t: number;
  price: number;
}

/** Hourly prices of a coin in a fiat currency between two times (seconds). */
export async function hourlyPrices(coinId: string, vsCurrency: string, fromSec: number, toSec: number): Promise<PricePoint[]> {
  const r = (await cgGet(`/coins/${coinId}/market_chart/range`, {
    vs_currency: vsCurrency,
    from: fromSec,
    to: toSec,
    interval: "hourly",
    precision: "full",
  })) as { prices?: unknown };
  if (!Array.isArray(r.prices)) throw new Error("CoinGecko price response had no prices");
  return r.prices
    .filter((p): p is [number, number] => Array.isArray(p) && typeof p[0] === "number" && typeof p[1] === "number")
    .map(([t, price]) => ({ t, price }));
}

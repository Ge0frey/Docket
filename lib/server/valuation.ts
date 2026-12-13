// F4: each receipt valued in the chosen currency at the CoinGecko hourly price for when it arrived.
import { hourlyPrices, type PricePoint } from "./coingecko";
import { priceString } from "../decimal";
import { ASSETS, pickPrice, valueLine, type Asset, type Currency } from "../statement";

const CHUNK_SEC = 90 * 86_400; // hourly data is served for up to 100 days per request
const PAD_SEC = 3600;
const TTL_MS = 6 * 3600_000;

const cache = new Map<string, { at: number; value: Promise<PricePoint[]> }>();

function chunkPrices(asset: Asset, currency: Currency, chunkStart: number, fresh: boolean): Promise<PricePoint[]> {
  const key = `${asset}|${currency}|${chunkStart}`;
  const hit = cache.get(key);
  if (!fresh && hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const now = Math.floor(Date.now() / 1000);
  const value = hourlyPrices(ASSETS[asset].coingeckoId, currency, chunkStart - PAD_SEC, Math.min(chunkStart + CHUNK_SEC + PAD_SEC, now));
  cache.set(key, { at: Date.now(), value });
  value.catch(() => cache.delete(key));
  return value;
}

export interface Valuable {
  txHash: string;
  asset: Asset;
  amount: string;
  blockTime: string;
}

export interface Valued {
  priceAt: string;
  price: string;
  value: string;
}

const isoSec = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");

/** Returns one entry per receipt, in order: the valuation, or null when no price lies within the hour. */
export async function valueReceipts(receipts: Valuable[], currency: Currency, opts: { fresh?: boolean } = {}): Promise<(Valued | null)[]> {
  const chunks = new Map<string, Promise<PricePoint[]>>();
  const pointsFor = (asset: Asset, chunkStart: number) => {
    const k = `${asset}|${chunkStart}`;
    if (!chunks.has(k)) chunks.set(k, chunkPrices(asset, currency, chunkStart, !!opts.fresh));
    return chunks.get(k)!;
  };
  return Promise.all(
    receipts.map(async (r) => {
      const tMs = Date.parse(r.blockTime);
      const tSec = Math.floor(tMs / 1000);
      const start = Math.floor(tSec / CHUNK_SEC) * CHUNK_SEC;
      const points = await pointsFor(r.asset, start);
      const p = pickPrice(points, tMs);
      if (!p) return null;
      const price = priceString(p.price);
      return { priceAt: isoSec(p.t), price, value: valueLine(r.amount, price) };
    }),
  );
}

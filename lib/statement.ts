// The statement format and its rules (F4, F5, F6). Pure functions, shared by browser and server.
import { add, fixed, mul } from "./decimal";
import type { StatementRequest } from "./request";

export const STATEMENT_VERSION = "docket/1";
export const RATE_SOURCE = "CoinGecko market chart, hourly";
export const MEMO_PROGRAM_ID = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";

export type Asset = "USDC" | "USDT" | "SOL";

export const ASSETS: Record<Asset, { decimals: number; coingeckoId: string; mint?: string }> = {
  USDC: { decimals: 6, coingeckoId: "usd-coin", mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" },
  USDT: { decimals: 6, coingeckoId: "tether", mint: "Es9vMFrzaCERmJFrF4H2FHtQV4kM3qZQfJ7cJ8FRzWYb" },
  SOL: { decimals: 9, coingeckoId: "solana" },
};

export const CURRENCIES = {
  usd: { symbol: "$", name: "US dollar", locale: "en-US" },
  eur: { symbol: "€", name: "Euro", locale: "de-DE" },
  gbp: { symbol: "£", name: "Pound sterling", locale: "en-GB" },
  ngn: { symbol: "₦", name: "Nigerian naira", locale: "en-NG" },
  ars: { symbol: "AR$", name: "Argentine peso", locale: "es-AR" },
  php: { symbol: "₱", name: "Philippine peso", locale: "en-PH" },
  inr: { symbol: "₹", name: "Indian rupee", locale: "en-IN" },
} as const;
export type Currency = keyof typeof CURRENCIES;
export const CURRENCY_CODES = Object.keys(CURRENCIES) as Currency[];
export function isCurrency(c: string): c is Currency {
  return c in CURRENCIES;
}

/** Fiat values are held at 2 decimals; prices at 8. */
export const VALUE_SCALE = 2;
export const PRICE_SCALE = 8;

/** An incoming payment as found on Solana, before valuation. */
export interface RawReceipt {
  txHash: string;
  asset: Asset;
  amount: string; // fixed at the asset's decimals
  from: string;
  blockTime: string; // ISO-8601 UTC, seconds precision
  source: "coingecko" | "rpc";
}

export interface ReceiptLine {
  n: number;
  txHash: string;
  asset: Asset;
  amount: string;
  from: string;
  blockTime: string;
  priceAt: string;
  price: string;
  value: string;
}

export interface PayerCheck {
  address: string;
  label: string;
  distinctRecipients: number;
  recipientsCapped: boolean;
  paymentsToWallet: number;
  medianDaysBetween: number | null;
  fundedByWallet: boolean;
}

export interface Statement {
  version: typeof STATEMENT_VERSION;
  wallet: string;
  period: { from: string; to: string };
  currency: Currency;
  rateSource: string;
  issuedAt: string;
  receipts: ReceiptLine[];
  payers: PayerCheck[];
  totals: { value: string; count: number };
  anchorCluster: "devnet";
  /** Present only when the statement answers an income request (F16). Never null: absent keeps the hash. */
  request?: StatementRequest;
}

export interface Anchor {
  hash: string;
  signature: string;
  memoTx: string;
  cluster: "devnet";
  confirmedAt: string;
}

// ---------- canonical form and hash ----------

type Json = string | number | boolean | null | Json[] | { [k: string]: Json };

/** JSON with sorted keys and no whitespace. Decimals are already fixed-scale strings. */
export function canonical(value: unknown): string {
  const walk = (v: unknown): Json => {
    if (v === null || typeof v === "string" || typeof v === "boolean") return v;
    if (typeof v === "number") {
      if (!Number.isFinite(v)) throw new Error("non-finite number in statement");
      return v;
    }
    if (Array.isArray(v)) return v.map(walk);
    if (typeof v === "object") {
      const out: { [k: string]: Json } = {};
      for (const k of Object.keys(v as object).sort()) {
        const x = (v as Record<string, unknown>)[k];
        if (x !== undefined) out[k] = walk(x);
      }
      return out;
    }
    throw new Error(`unsupported value in statement: ${typeof v}`);
  };
  return JSON.stringify(walk(value));
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function statementHash(s: Statement): Promise<string> {
  return sha256Hex(canonical(s));
}

export function signedMessage(wallet: string, hash: string, issuedAt: string): string {
  return `Docket statement v1\nWallet: ${wallet}\nHash: ${hash}\nIssued: ${issuedAt}`;
}

export function memoText(hash: string): string {
  return `docket:v1:${hash}`;
}

export const HASH_RE = /^[0-9a-f]{64}$/;

// ---------- valuation (F4) ----------

export interface PricePoint {
  t: number; // ms since epoch
  price: number;
}

const HOUR = 3600_000;

/**
 * The price used for a receipt: the latest point at or before the receipt time within the hour
 * before it; failing that, the earliest point up to an hour after it; otherwise none.
 */
export function pickPrice(points: PricePoint[], blockTimeMs: number): PricePoint | null {
  let before: PricePoint | null = null;
  let after: PricePoint | null = null;
  for (const p of points) {
    if (p.t <= blockTimeMs && p.t >= blockTimeMs - HOUR) {
      if (!before || p.t > before.t) before = p;
    } else if (p.t > blockTimeMs && p.t - blockTimeMs <= HOUR) {
      if (!after || p.t < after.t) after = p;
    }
  }
  return before ?? after;
}

export function valueLine(amount: string, price: string): string {
  return mul(amount, price, VALUE_SCALE);
}

export function totalOf(lines: { value: string }[]): string {
  return add(lines.map((l) => l.value), VALUE_SCALE);
}

export function normaliseAmount(amount: string, asset: Asset): string {
  return fixed(amount, ASSETS[asset].decimals);
}

// ---------- cadence (F5) ----------

const DAY = 86_400_000;

export function medianDaysBetween(isoTimes: string[]): number | null {
  const t = isoTimes.map((x) => Date.parse(x)).sort((a, b) => a - b);
  if (t.length < 2) return null;
  const gaps = t.slice(1).map((v, i) => (v - t[i]) / DAY).sort((a, b) => a - b);
  const mid = Math.floor(gaps.length / 2);
  const m = gaps.length % 2 ? gaps[mid] : (gaps[mid - 1] + gaps[mid]) / 2;
  return Math.round(m);
}

/** The cadence phrase set in condensed caps, e.g. "Every 30 days" or "Once". */
export function cadencePhrase(payments: number, median: number | null): string {
  if (payments <= 1 || median === null) return "Once";
  if (median === 0) return "Same day";
  if (median === 1) return "Daily";
  if (median >= 6 && median <= 8) return "Every week";
  return `Every ${median} days`;
}

// ---------- building the statement ----------

export function buildStatement(input: {
  wallet: string;
  period: { from: string; to: string };
  currency: Currency;
  issuedAt: string;
  lines: Omit<ReceiptLine, "n">[];
  payers: PayerCheck[];
  request?: StatementRequest;
}): Statement {
  const sorted = [...input.lines].sort((a, b) => a.blockTime.localeCompare(b.blockTime) || a.txHash.localeCompare(b.txHash));
  const receipts = sorted.map((l, i) => ({ ...l, n: i + 1 }));
  const s: Statement = {
    version: STATEMENT_VERSION,
    wallet: input.wallet,
    period: input.period,
    currency: input.currency,
    rateSource: RATE_SOURCE,
    issuedAt: input.issuedAt,
    receipts,
    payers: [...input.payers].sort((a, b) => a.address.localeCompare(b.address)),
    totals: { value: totalOf(receipts), count: receipts.length },
    anchorCluster: "devnet",
  };
  if (input.request) s.request = { id: input.request.id, label: input.request.label, minMonthly: input.request.minMonthly, windowDays: input.request.windowDays };
  return s;
}

export const SOLANA_ADDRESS_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

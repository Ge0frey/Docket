// Structural checks on a statement received from a browser: shape, arithmetic and ordering.
// Pure, so the issue route and the tests share it.
import { fixed, add } from "./decimal";
import {
  ASSETS, HASH_RE, PRICE_SCALE, SOLANA_ADDRESS_RE, STATEMENT_VERSION, VALUE_SCALE, RATE_SOURCE,
  isCurrency, medianDaysBetween, valueLine, type Statement,
} from "./statement";
import { validPeriod, periodBounds } from "./period";
import { LABEL_MAX, REQUEST_ID_RE, cleanLabel, isWindow, periodDays } from "./request";

const ISO_SEC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const DEC = /^\d+\.\d+$/;

export type ShapeResult = { ok: true; statement: Statement } | { ok: false; error: string };

function isObj(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

export function checkStatementShape(input: unknown): ShapeResult {
  const bad = (error: string): ShapeResult => ({ ok: false, error });
  if (!isObj(input)) return bad("statement missing");
  const s = input;
  if (s.version !== STATEMENT_VERSION) return bad("unsupported version");
  if (typeof s.wallet !== "string" || !SOLANA_ADDRESS_RE.test(s.wallet)) return bad("invalid wallet");
  if (!isObj(s.period) || typeof s.period.from !== "string" || typeof s.period.to !== "string" || !validPeriod(s.period.from, s.period.to)) return bad("invalid period");
  if (typeof s.currency !== "string" || !isCurrency(s.currency)) return bad("unsupported currency");
  if (s.rateSource !== RATE_SOURCE) return bad("unexpected rate source");
  if (typeof s.issuedAt !== "string" || !ISO_SEC.test(s.issuedAt)) return bad("invalid issue time");
  if (s.anchorCluster !== "devnet") return bad("unsupported anchor cluster");
  if (!Array.isArray(s.receipts) || s.receipts.length < 1 || s.receipts.length > 500) return bad("receipts missing");
  if (!Array.isArray(s.payers)) return bad("payers missing");
  if (!isObj(s.totals)) return bad("totals missing");

  const { fromMs, toMs } = periodBounds(s.period.from, s.period.to);
  const payerAddrs = new Set<string>();
  let prev = "";
  for (let i = 0; i < s.receipts.length; i++) {
    const r = s.receipts[i] as Record<string, unknown>;
    const where = `receipt #${i + 1}`;
    if (!isObj(r) || r.n !== i + 1) return bad(`${where}: wrong number`);
    if (typeof r.txHash !== "string" || !/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(r.txHash)) return bad(`${where}: invalid transaction`);
    if (typeof r.asset !== "string" || !(r.asset in ASSETS)) return bad(`${where}: unsupported asset`);
    const asset = r.asset as keyof typeof ASSETS;
    if (typeof r.amount !== "string" || !DEC.test(r.amount) || fixed(r.amount, ASSETS[asset].decimals) !== r.amount) return bad(`${where}: amount not at the token's scale`);
    if (typeof r.from !== "string" || !SOLANA_ADDRESS_RE.test(r.from)) return bad(`${where}: invalid payer`);
    if (r.from === s.wallet) return bad(`${where}: paid by the wallet itself`);
    if (typeof r.blockTime !== "string" || !ISO_SEC.test(r.blockTime)) return bad(`${where}: invalid time`);
    const t = Date.parse(r.blockTime);
    if (t < fromMs || t > toMs) return bad(`${where}: outside the period`);
    const key = `${r.blockTime}|${r.txHash}`;
    if (key < prev) return bad(`${where}: out of order`);
    prev = key;
    if (typeof r.priceAt !== "string" || !ISO_SEC.test(r.priceAt) || Math.abs(Date.parse(r.priceAt) - t) > 3600_000) return bad(`${where}: price time not within the hour`);
    if (typeof r.price !== "string" || !DEC.test(r.price) || fixed(r.price, PRICE_SCALE) !== r.price) return bad(`${where}: price not at scale`);
    if (typeof r.value !== "string" || r.value !== valueLine(r.amount, r.price)) return bad(`${where}: value doesn't equal amount × price`);
    payerAddrs.add(r.from);
  }
  const seenTx = new Set<string>();
  for (const r of s.receipts as { txHash: string; asset: string; from: string; amount: string }[]) {
    const k = `${r.txHash}|${r.asset}|${r.from}|${r.amount}`;
    if (seenTx.has(k)) return bad("duplicate receipt");
    seenTx.add(k);
  }
  const values = (s.receipts as { value: string }[]).map((r) => r.value);
  if (s.totals.count !== s.receipts.length) return bad("receipt count doesn't match");
  if (s.totals.value !== add(values, VALUE_SCALE)) return bad("total doesn't add up");

  const listed = new Set<string>();
  for (const p of s.payers as Record<string, unknown>[]) {
    if (!isObj(p) || typeof p.address !== "string" || !payerAddrs.has(p.address) || listed.has(p.address)) return bad("payer list doesn't match the receipts");
    if (typeof p.label !== "string" || p.label.length > 60) return bad("invalid payer label");
    if (!Number.isInteger(p.distinctRecipients) || typeof p.recipientsCapped !== "boolean" || typeof p.fundedByWallet !== "boolean") return bad("invalid payer check");
    const times = (s.receipts as { from: string; blockTime: string }[]).filter((r) => r.from === p.address).map((r) => r.blockTime);
    if (p.paymentsToWallet !== times.length) return bad("payer payment count doesn't match");
    if (p.medianDaysBetween !== medianDaysBetween(times)) return bad("payer cadence doesn't match");
    listed.add(p.address);
  }
  if (listed.size !== payerAddrs.size) return bad("payer list doesn't match the receipts");

  if ("request" in s) {
    const q = s.request;
    if (!isObj(q)) return bad("invalid request");
    const keys = Object.keys(q).sort().join(",");
    if (keys !== "id,label,minMonthly,windowDays") return bad("invalid request");
    if (typeof q.id !== "string" || !REQUEST_ID_RE.test(q.id)) return bad("invalid request");
    if (typeof q.label !== "string" || q.label.length > LABEL_MAX || cleanLabel(q.label) !== q.label || !q.label) return bad("invalid request label");
    if (typeof q.minMonthly !== "string" || !DEC.test(q.minMonthly) || fixed(q.minMonthly, VALUE_SCALE) !== q.minMonthly) return bad("invalid request minimum");
    if (!isWindow(q.windowDays)) return bad("invalid request window");
    if (periodDays(s.period as { from: string; to: string }) !== q.windowDays) return bad("period doesn't match the request");
  }
  return { ok: true, statement: s as unknown as Statement };
}

export function isHash(id: string): boolean {
  return HASH_RE.test(id);
}

// F16: income requests. A reader asks for income over the last 30, 60 or 90 days with a monthly
// minimum; the earner's statement carries the request, so the hash binds it. "Meets" means the
// average per 30 days is at or above the minimum. Pure, shared by browser and server.
import { add, cmpDec, divInt, fixed } from "./decimal";
import { VALUE_SCALE, isCurrency, type Currency } from "./statement";
import { money } from "./format";

export const REQUEST_VERSION = "docket-request/1";
export const WINDOWS = [30, 60, 90] as const;
export type WindowDays = (typeof WINDOWS)[number];
export const BLOCK_DAYS = 30;
export const LABEL_MAX = 60;
/** 16 random bytes in base58. */
export const REQUEST_ID_RE = /^[1-9A-HJ-NP-Za-km-z]{20,24}$/;

/** A request as stored: who asked (a label), in which currency, how much, over how long. */
export interface IncomeRequest {
  version: typeof REQUEST_VERSION;
  id: string;
  createdAt: string;
  label: string;
  currency: Currency;
  minMonthly: string; // fixed at VALUE_SCALE
  windowDays: WindowDays;
}

/** The part of a request a statement carries (its currency is the statement's). */
export interface StatementRequest {
  id: string;
  label: string;
  minMonthly: string;
  windowDays: WindowDays;
}

export function isWindow(n: unknown): n is WindowDays {
  return (WINDOWS as readonly unknown[]).includes(n);
}

/** Control, zero-width and bidi-override characters, built from code points so the source stays plain ASCII. */
const INVISIBLE = new RegExp(
  "[" +
    [[0x00, 0x1f], [0x7f, 0x9f], [0x200b, 0x200f], [0x2028, 0x202e], [0x2066, 0x2069]]
      .map(([a, b]) => `${String.fromCharCode(a)}-${String.fromCharCode(b)}`)
      .join("") +
    "]",
  "g",
);

/** One line of plain text: no control characters, single spaces, at most LABEL_MAX characters. */
export function cleanLabel(s: string): string {
  return s.replace(INVISIBLE, " ").replace(/\s+/g, " ").trim().slice(0, LABEL_MAX);
}

const MONEY_IN = /^\d{1,13}(\.\d{1,2})?$/;

export type RequestInput = { label: string; currency: Currency; minMonthly: string; windowDays: WindowDays };

export function checkRequestInput(x: unknown): { ok: true; value: RequestInput } | { ok: false; error: string } {
  const v = (x ?? {}) as Record<string, unknown>;
  if (typeof v.label !== "string" || !cleanLabel(v.label)) return { ok: false, error: "Add a label, such as the flat or loan it's for" };
  if (v.label.length > LABEL_MAX * 2) return { ok: false, error: "The label is too long" };
  if (typeof v.currency !== "string" || !isCurrency(v.currency)) return { ok: false, error: "Unsupported currency" };
  const raw = typeof v.minMonthly === "string" ? v.minMonthly.replace(/[\s,]/g, "") : "";
  if (!MONEY_IN.test(raw) || cmpDec(raw, "0") <= 0) return { ok: false, error: "Enter the monthly minimum as a number above 0" };
  if (!isWindow(v.windowDays)) return { ok: false, error: "Choose 30, 60 or 90 days" };
  return { ok: true, value: { label: cleanLabel(v.label), currency: v.currency, minMonthly: fixed(raw, VALUE_SCALE), windowDays: v.windowDays } };
}

export function statementRequest(r: IncomeRequest): StatementRequest {
  return { id: r.id, label: r.label, minMonthly: r.minMonthly, windowDays: r.windowDays };
}

/** True when the statement's request says the same as the stored request. */
export function sameRequest(s: StatementRequest, currency: Currency, stored: IncomeRequest): boolean {
  return s.id === stored.id && s.label === stored.label && s.minMonthly === stored.minMonthly && s.windowDays === stored.windowDays && currency === stored.currency;
}

const DAY = 86_400_000;
const ymd = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const dayMs = (d: string) => Date.parse(`${d}T00:00:00Z`);

/** The last `windowDays` whole UTC days, ending today. */
export function requestPeriod(windowDays: WindowDays, now = new Date()): { from: string; to: string } {
  const to = now.toISOString().slice(0, 10);
  return { from: ymd(dayMs(to) - (windowDays - 1) * DAY), to };
}

export function periodDays(period: { from: string; to: string }): number {
  return Math.round((dayMs(period.to) - dayMs(period.from)) / DAY) + 1;
}

export interface Block {
  from: string;
  to: string;
  value: string;
  below: boolean;
}

export interface RequirementResult {
  min: string;
  average: string;
  total: string;
  meets: boolean;
  blocks: Block[]; // oldest first
}

/** The requirement against a statement's lines: 30-day blocks counted back from the period's end. */
export function requirementResult(
  period: { from: string; to: string },
  lines: { blockTime: string; value: string }[],
  request: Pick<StatementRequest, "minMonthly" | "windowDays">,
): RequirementResult {
  const n = request.windowDays / BLOCK_DAYS;
  const end = dayMs(period.to);
  const blocks: Block[] = [];
  for (let k = n - 1; k >= 0; k--) {
    const to = ymd(end - k * BLOCK_DAYS * DAY);
    const from = ymd(end - (k * BLOCK_DAYS + BLOCK_DAYS - 1) * DAY);
    const value = add(lines.filter((l) => l.blockTime.slice(0, 10) >= from && l.blockTime.slice(0, 10) <= to).map((l) => l.value), VALUE_SCALE);
    blocks.push({ from, to, value, below: cmpDec(value, request.minMonthly) < 0 });
  }
  const total = add(lines.map((l) => l.value), VALUE_SCALE);
  const average = divInt(total, n, VALUE_SCALE);
  return { min: request.minMonthly, average, total, meets: cmpDec(average, request.minMonthly) >= 0, blocks };
}

/** "at least ₦400,000.00 a month over the last 60 days" */
export function requirementPhrase(r: Pick<StatementRequest, "minMonthly" | "windowDays">, currency: Currency): string {
  return `at least ${money(r.minMonthly, currency)} a month over the last ${r.windowDays} days`;
}

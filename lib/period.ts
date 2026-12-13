// Statement periods are whole UTC days, inclusive.

/** CoinGecko's Solana wallet transfers (USDC/USDT receipts) start on this day. */
export const TOKEN_HISTORY_FROM = "2026-10-13";
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function periodBounds(from: string, to: string): { fromMs: number; toMs: number } {
  return { fromMs: Date.parse(`${from}T00:00:00Z`), toMs: Date.parse(`${to}T23:59:59Z`) };
}

export function validPeriod(from: string, to: string): boolean {
  if (!DATE_RE.test(from) || !DATE_RE.test(to)) return false;
  const { fromMs, toMs } = periodBounds(from, to);
  return Number.isFinite(fromMs) && Number.isFinite(toMs) && fromMs <= toMs && toMs - fromMs <= 366 * 86_400_000;
}

const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** The last N calendar months, counting the current one, to today (UTC): 6 in December → 1 Jul to today. */
export function lastMonths(n: number, now = new Date()): { from: string; to: string } {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (n - 1), 1));
  return { from: ymd(start), to: ymd(now) };
}

/** Calendar months touched by a period, as [year, monthIndex]. */
export function monthsIn(from: string, to: string): [number, number][] {
  const f = new Date(`${from}T00:00:00Z`);
  const t = new Date(`${to}T00:00:00Z`);
  const out: [number, number][] = [];
  for (let y = f.getUTCFullYear(), m = f.getUTCMonth(); y < t.getUTCFullYear() || (y === t.getUTCFullYear() && m <= t.getUTCMonth()); m === 11 ? (y++, (m = 0)) : m++) {
    out.push([y, m]);
  }
  return out;
}

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "1 Jun – 30 Nov 2026" */
export function periodLabel(from: string, to: string): string {
  const f = new Date(`${from}T00:00:00Z`);
  const t = new Date(`${to}T00:00:00Z`);
  const sameYear = f.getUTCFullYear() === t.getUTCFullYear();
  const fd = `${f.getUTCDate()} ${MONTHS[f.getUTCMonth()]}${sameYear ? "" : " " + f.getUTCFullYear()}`;
  return `${fd} – ${t.getUTCDate()} ${MONTHS[t.getUTCMonth()]} ${t.getUTCFullYear()}`;
}

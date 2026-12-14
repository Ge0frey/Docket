// Shared wording for payer checks, used on screen and in the PDF. The recipient count comes from
// CoinGecko's wallet transfers with no token filter, which list native SOL as well as SPL tokens,
// so the sentences say "(any token)".
import type { Statement } from "./statement";

export function shortAddress(a: string): string {
  return a.length > 12 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a;
}

export function payerName(p: { label: string; address: string }): string {
  return p.label.trim() || shortAddress(p.address);
}

const grouped = (n: number) => n.toLocaleString("en-US");

/** "paid 1,131+ other wallets (any token) in the last 90 days": the payer's outgoing transfers of any
 * token, SOL included, as CoinGecko lists them. */
export function recipientsText(n: number, capped: boolean): string {
  if (n === 0 && !capped) return "paid no other wallets in the last 90 days";
  return `paid ${grouped(n)}${capped ? "+" : ""} other wallet${n === 1 && !capped ? "" : "s"} (any token) in the last 90 days`;
}

/** "once", "3 times, about every 30 days", "2 times, less than a day apart" */
export function cadenceText(payments: number, median: number | null): string {
  if (payments <= 1) return "once";
  if (median === null) return `${payments} times`;
  if (median === 0) return `${payments} times, less than a day apart`;
  return `${payments} times, about every ${median === 1 ? "day" : `${median} days`}`;
}

export function payerSentence(p: Statement["payers"][number], reader: boolean): string {
  const who = reader ? "this wallet" : "you";
  const funded = p.fundedByWallet
    ? `${reader ? "This wallet has" : "You have"} sent funds to this payer.`
    : "No funds sent to this payer in the last 180 days.";
  return `${payerName(p)} ${recipientsText(p.distinctRecipients, p.recipientsCapped)} and paid ${who} ${cadenceText(p.paymentsToWallet, p.medianDaysBetween)}. ${funded}`;
}

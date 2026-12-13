import { MONTHS } from "../period";
// What the draft adds up to: ticked lines, payers with cadence, monthly subtotals, and the statement.
import { add } from "@/lib/decimal";
import { monthsIn } from "@/lib/period";
import { buildStatement, medianDaysBetween, VALUE_SCALE, type PayerCheck, type RawReceipt, type Statement } from "@/lib/statement";
import { receiptKey, type DraftState, type ValuedLine } from "./draft";
import type { SpamFlag } from "@/lib/spam";
import { statementRequest } from "@/lib/request";

export interface Row {
  key: string;
  receipt: RawReceipt;
  valued: ValuedLine | null | undefined; // undefined = not valued yet; null = no price for this hour
  ticked: boolean;
  /** set when the receipt looks like spam (F15) */
  flag: SpamFlag | null;
}

export interface PayerSummary {
  address: string;
  label: string;
  dates: string[];
  payments: number;
  median: number | null;
}

export function rowsOf(d: DraftState): Row[] {
  return (d.receipts ?? []).map((r) => {
    const key = receiptKey(r);
    const valued = key in d.values ? d.values[key] : undefined;
    return { key, receipt: r, valued, ticked: !!d.selected[key] && !!valued, flag: d.flags?.[key] ?? null };
  });
}

export function tickedRows(rows: Row[]): (Row & { valued: ValuedLine })[] {
  return rows.filter((r): r is Row & { valued: ValuedLine } => r.ticked && !!r.valued);
}

export function payersOf(rows: Row[], labels: Record<string, string>): PayerSummary[] {
  const by = new Map<string, string[]>();
  for (const r of tickedRows(rows)) by.set(r.receipt.from, [...(by.get(r.receipt.from) ?? []), r.receipt.blockTime]);
  return [...by.entries()]
    .map(([address, dates]) => ({ address, label: labels[address] ?? "", dates, payments: dates.length, median: medianDaysBetween(dates) }))
    .sort((a, b) => b.payments - a.payments || a.address.localeCompare(b.address));
}

export function totalOfRows(rows: Row[]): string {
  return add(tickedRows(rows).map((r) => r.valued.value), VALUE_SCALE);
}

export function monthlySubtotals(rows: Row[], from: string, to: string): { ym: string; label: string; value: string }[] {
  const t = tickedRows(rows);
  return monthsIn(from, to).map(([y, m]) => {
    const ym = `${y}-${String(m + 1).padStart(2, "0")}`;
    const value = add(t.filter((r) => r.receipt.blockTime.startsWith(ym)).map((r) => r.valued.value), VALUE_SCALE);
    return { ym, label: `${MONTHS[m]} ${y}`, value };
  });
}

/** The statement as it will be signed. Needs payer facts for every payer of a ticked receipt. */
export function statementFrom(d: DraftState, issuedAt: string): Statement | null {
  if (!d.address) return null;
  const rows = rowsOf(d);
  const ticked = tickedRows(rows);
  if (!ticked.length) return null;
  const payers: PayerCheck[] = [];
  for (const p of payersOf(rows, d.labels)) {
    const f = d.payerFacts[p.address];
    if (!f) return null;
    payers.push({
      address: p.address,
      label: p.label.trim(),
      distinctRecipients: f.distinctRecipients,
      recipientsCapped: f.recipientsCapped,
      paymentsToWallet: p.payments,
      medianDaysBetween: p.median,
      fundedByWallet: f.fundedByWallet,
    });
  }
  return buildStatement({
    wallet: d.address,
    period: d.period,
    currency: d.currency,
    issuedAt,
    lines: ticked.map((r) => ({
      txHash: r.receipt.txHash,
      asset: r.receipt.asset,
      amount: r.receipt.amount,
      from: r.receipt.from,
      blockTime: r.receipt.blockTime,
      priceAt: r.valued.priceAt,
      price: r.valued.price,
      value: r.valued.value,
    })),
    payers,
    // F16: only set when answering a request; never null, so other statements hash as before.
    request: d.request ? statementRequest(d.request) : undefined,
  });
}

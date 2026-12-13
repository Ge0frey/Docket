// F17: the reader's currency switch. A statement's lines re-priced in another currency, each at its
// own hour, from the valuation API's answer. Display only: the signed figures stay the record.
import { add } from "./decimal";
import { VALUE_SCALE } from "./statement";

export interface ConvertedView {
  /** receipt number → value in the chosen currency, or null when there's no price for that hour */
  values: Map<number, string | null>;
  /** sum of the lines that have a price */
  total: string;
  /** true when some lines had no price and are left out of the total */
  partial: boolean;
}

export function convertedView(
  receipts: { n: number }[],
  lines: { index: number; value: string }[],
  missing: number[],
): ConvertedView {
  const values = new Map<number, string | null>(receipts.map((r) => [r.n, null]));
  for (const l of lines) {
    const r = receipts[l.index];
    if (r) values.set(r.n, l.value);
  }
  const priced = [...values.values()].filter((v): v is string => v !== null);
  return { values, total: add(priced, VALUE_SCALE), partial: missing.length > 0 || priced.length < receipts.length };
}

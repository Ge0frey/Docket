// F5 payer check card: cadence line (signature 2) and facts, always labelled as Docket's analysis.
import { cadencePhrase } from "@/lib/statement";
import { MONTHS } from "@/lib/period";
import { cadenceText } from "@/lib/statement-text";

export interface PayerCardData {
  address: string;
  label: string;
  payments: number;
  median: number | null;
  dates: string[];
  distinctRecipients?: number;
  recipientsCapped?: boolean;
  fundedByWallet?: boolean;
}

function span(dates: string[]): string {
  const t = dates.map((d) => new Date(d)).sort((a, b) => +a - +b);
  if (!t.length) return "";
  const a = MONTHS[t[0].getUTCMonth()];
  const b = MONTHS[t[t.length - 1].getUTCMonth()];
  return a === b ? a : `${a} – ${b}`;
}

export function PayerFacts({ p, reader }: { p: PayerCardData; reader?: boolean }) {
  const you = reader ? "this wallet" : "you";
  const You = reader ? "This wallet" : "You";
  return (
    <ul className="facts">
      {p.distinctRecipients !== undefined && (
        <li>
          {p.distinctRecipients === 0 && !p.recipientsCapped ? (
            <span>Paid <b>no other wallets</b> in USDC or USDT in the last 90 days <small className="muted">(SOL payments aren&apos;t counted)</small></span>
          ) : (
            <span>
              Paid <b>{p.distinctRecipients.toLocaleString("en-US")}{p.recipientsCapped ? "+" : ""}</b> other wallet{p.distinctRecipients === 1 && !p.recipientsCapped ? "" : "s"} in USDC or USDT in the last 90 days
            </span>
          )}
        </li>
      )}
      <li>
        <span>
          Paid {you} <b>{cadenceText(p.payments, p.median)}</b>
        </span>
      </li>
      {p.fundedByWallet !== undefined &&
        (p.fundedByWallet ? (
          <li className="is-bad"><span className="dot dot--bad" aria-hidden="true" /><span>{You} {reader ? "has" : "have"} sent funds to this payer</span></li>
        ) : (
          <li><span className="dot" aria-hidden="true" /><span>No funds sent to this payer in the last 180 days</span></li>
        ))}
    </ul>
  );
}

export function Cadence({ p, reader }: { p: PayerCardData; reader?: boolean }) {
  return (
    <p className="cadence">
      {cadencePhrase(p.payments, p.median)}
      <small>
        {p.payments} payment{p.payments === 1 ? "" : "s"} to {reader ? "this wallet" : "you"} · {span(p.dates)}
      </small>
    </p>
  );
}

export { payerName } from "@/lib/statement-text";

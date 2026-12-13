// The statement exactly as the reader sees it (SC3; the PDF draws the same content).
import { CURRENCIES, type Statement } from "@/lib/statement";
import { periodLabel } from "@/lib/period";
import { dayMonth, group, payment, shortAddr } from "@/lib/format";
import { payerName, payerSentence } from "@/lib/statement-text";

export function StatementBlock({ s, reader = false }: { s: Statement; reader?: boolean }) {
  const [int, dec] = s.totals.value.split(".");
  const labels = new Map(s.payers.map((p) => [p.address, payerName(p)]));
  return (
    <article className="statement" aria-label="The statement as readers will see it">
      <header className="statement__head">
        <p className="statement__kind semi">Income statement</p>
        <p>Issued by the wallet owner <code className="mono">{s.wallet}</code></p>
        <p>{periodLabel(s.period.from, s.period.to)} · {CURRENCIES[s.currency].name} · CoinGecko market rate at the hour received</p>
      </header>
      <p className="statement__total cond footed">
        <span>{CURRENCIES[s.currency].symbol}</span>{group(int)}<span className="statement__dec">.{dec}</span>
      </p>
      <ol className="lines">
        {s.receipts.map((r) => (
          <li key={`${r.txHash}-${r.n}`}>
            <span>{r.n}</span>
            <span>{dayMonth(r.blockTime)} · {payment(r.amount, r.asset)} · {labels.get(r.from) ?? shortAddr(r.from)}</span>
            <span className="num">{group(r.value)}</span>
          </li>
        ))}
      </ol>
      <div className="statement__payers">
        {s.payers.map((p) => (
          <p key={p.address} className={p.fundedByWallet ? "inline-error" : undefined}>{payerSentence(p, reader)}</p>
        ))}
        <p className="label-analysis">Docket&apos;s analysis</p>
      </div>
    </article>
  );
}

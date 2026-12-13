// SC1 Home. When a sample statement is configured, the hero shows its real receipts: the wall,
// the total and a link to verify it. Nothing in the hero is invented.
import Link from "next/link";
import { HomeActions } from "@/components/HomeActions";
import { PaydayWall } from "@/components/PaydayWall";
import { SiteHeader } from "@/components/SiteHeader";
import { loadStatement } from "@/lib/server/issue";
import type { Statement } from "@/lib/statement";
import { add } from "@/lib/decimal";
import { money } from "@/lib/format";
import { MONTHS, periodLabel } from "@/lib/period";
import { isHash } from "@/lib/statement-check";

export const revalidate = 3600;

const SAMPLE_ID = process.env.NEXT_PUBLIC_SAMPLE_STATEMENT_ID?.trim();

async function sample(): Promise<Statement | null> {
  if (!SAMPLE_ID || !isHash(SAMPLE_ID)) return null;
  try {
    return (await loadStatement(SAMPLE_ID))?.statement ?? null;
  } catch {
    return null;
  }
}

function assetList(s: Statement): string {
  const a = [...new Set(s.receipts.map((r) => r.asset))];
  return a.length <= 1 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`;
}

export default async function Home() {
  const s = await sample();
  const monthTotals: Record<string, string> = {};
  if (s) {
    const byMonth = new Map<string, string[]>();
    for (const r of s.receipts) {
      const ym = r.blockTime.slice(0, 7);
      byMonth.set(ym, [...(byMonth.get(ym) ?? []), r.value]);
    }
    for (const [ym, vals] of byMonth) monthTotals[ym] = money(add(vals, 2), s.currency);
  }
  const months = s ? `${MONTHS[Number(s.period.from.slice(5, 7)) - 1]} to ${MONTHS[Number(s.period.to.slice(5, 7)) - 1]} ${s.period.to.slice(0, 4)}` : "";

  return (
    <>
      <SiteHeader nav />
      <main id="content">
        <section className={`hero band${s ? "" : " hero--solo"}`} aria-labelledby="home-h1">
          {s && (
            <div className="hero__figure">
              <p className="wl-total cond">{money(s.totals.value, s.currency)}</p>
              <p className="hero__cap">
                {periodLabel(s.period.from, s.period.to)} · {s.totals.count} payment{s.totals.count === 1 ? "" : "s"} in {assetList(s)} · valued in {s.currency.toUpperCase()} at the hour each arrived ·{" "}
                <Link href={`/v/${SAMPLE_ID}`}>a real issued statement, check it</Link>
              </p>
            </div>
          )}
          <div className="hero__copy">
            <h1 id="home-h1" className="hero__title semi">An income statement anyone can check</h1>
            <p className="hero__lead">
              Turn the USDC, USDT and SOL paid to your wallet into a statement in your currency that a landlord or lender can check by scanning one code.
            </p>
            <HomeActions />
            <p className="hero__aside">
              <Link className="act-quiet" href="/ask">Asking someone for proof of income? Create a request</Link>
              {SAMPLE_ID && !s && (
                <Link className="act-quiet" href={`/v/${SAMPLE_ID}`}>See a sample statement</Link>
              )}
            </p>
          </div>
          {s && (
            <div className="hero__wall">
              <PaydayWall
                from={s.period.from}
                to={s.period.to}
                days={s.receipts.map((r) => ({ date: r.blockTime.slice(0, 10), state: "paid" as const }))}
                variant="full"
                landing
                monthTotals={monthTotals}
                label={`Payments by day, ${months}, from a real issued statement`}
              />
              <p className="wall-legend">A payment found on Solana, paid to this wallet, on the day it landed</p>
            </div>
          )}
        </section>

        <section id="how" className="ed" aria-labelledby="how-h">
          <header className="ed__head">
            <h2 id="how-h" className="ed__title cond">How it works</h2>
            <p className="ed__intro">From the wallet you&apos;re paid to, to a statement a stranger can check, in four lines.</p>
          </header>
          <ol className="ed-lines">
            {HOW.map((h, i) => (
              <li key={h.title}>
                <span className="ed-lines__n" aria-hidden="true">{i + 1}</span>
                <h3 className="ed-lines__title cond">{h.title}</h3>
                <p className="ed-lines__body">{h.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="readers" className="ed ed--readers" aria-labelledby="readers-h">
          <header className="ed__head">
            <h2 id="readers-h" className="ed__title cond">Checked against the public record</h2>
            <div className="ed__aside">
              <p className="ed__intro">
                For the landlord or lender. Scanning the code opens the statement&apos;s check page. It re-reads every payment from Solana
                and every price from CoinGecko, live, before it gives a verdict. If a source is down there is no verdict, never a false green.
              </p>
              <div className="ed__actions">
                <Link className="btn btn--primary" href="/ask">Ask someone for proof of income</Link>
                {SAMPLE_ID && <Link className="btn btn--secondary" href={`/v/${SAMPLE_ID}`}>Check the sample</Link>}
              </div>
            </div>
          </header>
          <ul className="ed-checks" aria-label="What is checked">
            {CHECKS.map((c) => (
              <li key={c}><span className="dot" aria-hidden="true" />{c}</li>
            ))}
          </ul>
        </section>

        <ul className="verdict-bands" aria-label="The three verdicts a reader can see">
          <li className="verdict-band verdict--ok">
            <b className="verdict-band__word cond">Verified</b>
            <span className="verdict-band__line">Every payment, price and total matches the Solana record and CoinGecko.</span>
          </li>
          <li className="verdict-band verdict--notes">
            <b className="verdict-band__word cond">Verified with notes</b>
            <span className="verdict-band__line">CoinGecko updated a price since it was issued, within 0.5%.</span>
          </li>
          <li className="verdict-band verdict--bad">
            <b className="verdict-band__word cond">Not verified</b>
            <span className="verdict-band__line">Something doesn&apos;t match, and the page says what.</span>
          </li>
        </ul>
      </main>
      <footer className="site-footer">
        <p className="site-footer__line semi">Docket isn&apos;t a bank. It shows what the Solana record says, and anyone can check it.</p>
        <div className="site-footer__row">
          <nav className="site-footer__nav" aria-label="Footer">
            <a href="#how">How it works</a>
            <Link href="/ask">Ask for proof of income</Link>
            {SAMPLE_ID && <Link href={`/v/${SAMPLE_ID}`}>Sample statement</Link>}
          </nav>
          <p className="attribution">Data by CoinGecko API · Anchored on Solana devnet (MVP)</p>
        </div>
      </footer>
    </>
  );
}

const HOW = [
  {
    title: "Connect or preview",
    body: "Connect the wallet you're paid to. Or preview any Solana address first: nothing is signed or issued.",
  },
  {
    title: "Tick your income",
    body: "Docket lists the USDC, USDT and SOL that arrived and values each payment in your currency at the hour it landed. You choose which ones are income.",
  },
  {
    title: "Sign and issue",
    body: "Your wallet signs the statement and its fingerprint goes into a memo on Solana. You get a link, a QR code and a PDF.",
  },
  {
    title: "They check it",
    body: "The reader scans the code. Every payment, price and total is checked again before a verdict appears.",
  },
];

const CHECKS = [
  "Content matches the anchored fingerprint",
  "Signed by the wallet that was paid",
  "Each payment found on Solana, paid to this wallet",
  "Each value matches CoinGecko's price for its hour",
  "Totals re-added",
];

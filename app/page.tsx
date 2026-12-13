// SC1 Home. When a sample statement is configured, the hero shows its real receipts: the wall,
// the total and a link to verify it. Nothing in the hero is invented.
import Link from "next/link";
import { HomeActions } from "@/components/HomeActions";
import { PaydayWall } from "@/components/PaydayWall";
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
      <header className="wl-nav band">
        <Link className="wordmark" href="/">Docket</Link>
      </header>
      <main id="content">
        <section className="wl-hero band" aria-labelledby="home-h1">
          {s && (
            <>
              <div className="wall-block">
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
              <p className="wl-total cond">{money(s.totals.value, s.currency)}</p>
              <p className="wl-total__cap">
                {periodLabel(s.period.from, s.period.to)} · {s.totals.count} payment{s.totals.count === 1 ? "" : "s"} in {assetList(s)} · valued in {s.currency.toUpperCase()} at the hour each arrived ·{" "}
                <Link href={`/v/${SAMPLE_ID}`}>a real issued statement, check it</Link>
              </p>
            </>
          )}
          <div className="wl-hero__row">
            <div className="home">
              <h1 id="home-h1" className="home__lead semi">
                Turn the USDC, USDT and SOL paid to your wallet into a statement in your currency that a landlord or lender can check by scanning one code.
              </h1>
              <HomeActions />
              <Link className="act-quiet" href="/ask">Asking someone for proof of income? Create a request</Link>
              {SAMPLE_ID && (
                <Link className="act-quiet" href={`/v/${SAMPLE_ID}`}>See a sample statement</Link>
              )}
            </div>
          </div>
        </section>
      </main>
      <footer className="wl-close">
        <p className="wl-close__line semi">Docket isn&apos;t a bank. It shows what the Solana record says, and anyone can check it.</p>
        <p className="attribution">Data by CoinGecko API · Anchored on Solana devnet (MVP)</p>
      </footer>
    </>
  );
}

// SC9 Answer (F16): the earner opens the reader's link, sees what is asked, and connects the wallet
// they're paid to (or previews an address). The request fixes the period and the currency.
import Link from "next/link";
import { HomeActions } from "@/components/HomeActions";
import { SiteHeader } from "@/components/SiteHeader";
import { loadRequest } from "@/lib/server/requests";
import { CURRENCIES } from "@/lib/statement";
import { type IncomeRequest } from "@/lib/request";
import { money } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function AnswerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let request: IncomeRequest | null = null;
  let failed = false;
  try {
    request = await loadRequest(id);
  } catch {
    failed = true;
  }

  return (
    <>
      <SiteHeader context="Income request" />
      <main id="content">
        <section className={`hero hero--answer band${request ? "" : " hero--solo"}`}>
          {request ? (
            <>
              <div className="hero__figure">
                <p className="wl-total cond">{money(request.minMonthly, request.currency)}</p>
                <p className="hero__cap">
                  At least this a month, judged as the average per 30 days over the last {request.windowDays} days, in{" "}
                  {request.currency.toUpperCase()} ({CURRENCIES[request.currency].name}).
                </p>
              </div>
              <div className="hero__copy">
                <h1 className="hero__title semi">&ldquo;{request.label}&rdquo; asks you for proof of income</h1>
                <p className="hero__lead">
                  Connect the wallet you&apos;re paid to. Docket lists the USDC, USDT and SOL it received in the last {request.windowDays} days
                  and values each payment in {request.currency.toUpperCase()} at the hour it arrived. You tick which are income. Nothing is
                  shared until you issue the statement.
                </p>
                <HomeActions request={request} />
              </div>
            </>
          ) : (
            <div className="hero__copy">
              <div className="state-msg">
                <p className="state-msg__line">{failed ? "Couldn't load the request: storage unavailable." : "No request with this code."}</p>
                <p>{failed ? "Refresh the page to try again." : "Check the link you were sent."}</p>
                <Link className="btn btn--secondary" href="/">Go to Docket</Link>
              </div>
            </div>
          )}
        </section>
      </main>
      <footer className="site-footer site-footer--slim">
        <p className="attribution">Data by CoinGecko API · Anchored on Solana devnet (MVP)</p>
      </footer>
    </>
  );
}

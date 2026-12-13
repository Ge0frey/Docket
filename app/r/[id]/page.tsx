// SC9 Answer (F16): the earner opens the reader's link, sees what is asked, and connects the wallet
// they're paid to (or previews an address). The request fixes the period and the currency.
import Link from "next/link";
import { HomeActions } from "@/components/HomeActions";
import { loadRequest } from "@/lib/server/requests";
import { CURRENCIES } from "@/lib/statement";
import { requirementPhrase, type IncomeRequest } from "@/lib/request";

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
      <header className="wl-nav band">
        <Link className="wordmark" href="/">Docket</Link>
      </header>
      <main id="content">
        <section className="wl-hero band">
          <div className="home">
            {request ? (
              <>
                <h1 className="home__lead semi">&ldquo;{request.label}&rdquo; asks you for proof of income</h1>
                <p className="semi">
                  {requirementPhrase(request, request.currency).replace(/^at least/, "At least")}, in {request.currency.toUpperCase()} ({CURRENCIES[request.currency].name}).
                </p>
                <p>
                  Connect the wallet you&apos;re paid to. Docket lists the USDC, USDT and SOL it received in the last {request.windowDays} days
                  and values each payment in {request.currency.toUpperCase()} at the hour it arrived. You tick which are income. Nothing is
                  shared until you issue the statement.
                </p>
                <HomeActions request={request} />
              </>
            ) : (
              <div className="state-msg">
                <p className="state-msg__line">{failed ? "Couldn't load the request: storage unavailable." : "No request with this code."}</p>
                <p>{failed ? "Refresh the page to try again." : "Check the link you were sent."}</p>
                <Link className="btn btn--secondary" href="/">Go to Docket</Link>
              </div>
            )}
          </div>
        </section>
      </main>
      <footer className="wl-close">
        <p className="attribution">Data by CoinGecko API · Anchored on Solana devnet (MVP)</p>
      </footer>
    </>
  );
}

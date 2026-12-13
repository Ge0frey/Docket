# Docket

Turn the USDC, USDT and SOL paid to your Solana wallet into an income statement in your own currency that a landlord or lender can check by scanning one code.

People paid in stablecoins are still asked for proof of income in naira, pesos or rupees, and the spreadsheets they make can't be checked. Docket values each payment at the hour it arrived using CoinGecko prices. The wallet signs the statement and a Solana memo anchors it, and the PDF carries a QR code. Whoever scans it sees every payment re-checked live against Solana and CoinGecko, and an edited amount in a copy is flagged on its line.

A landlord can also ask first: they set a monthly minimum and a period, send a link, and the statement that comes back says whether the verified income meets it. Spam transfers are set aside before the earner picks receipts, and the reader can see the figures in another currency.

**Built for** Long Tail — Consumer Apps with CoinGecko Data (Superteam Earn), Consumer Apps · **Try it:** https://docket-gold-chi.vercel.app · **Video:** (pending)

**Try this, no wallet needed:**
1. Open the [sample statement](https://docket-gold-chi.vercel.app/v/b000f9e79c727b78d5e8ee5b21b4b0dd59880bb022d5ffa19b6a29f8e07b1496): AR$4,404.61 that answers the request ["Loan application"](https://docket-gold-chi.vercel.app/ask/Y5VhexwYeqUJYAhbdwm6YH) (at least AR$3,000 a month over the last 30 days). Every check runs live and ends in **Verified**, including "Answers the request"; the bars show it meets the minimum. Tap **USD** or **GBP** to see the line re-priced at its own hour; **Back to ARS** returns the signed figures.
2. Edit any amount in [its PDF](docs/samples/sample-statement.pdf) and upload it under **Compare your copy**: that line is flagged with both values. [This copy](docs/samples/sample-statement-edited.pdf) has receipt #1 raised from AR$4,404.61 to AR$14,404.61.
3. On the home page, paste any Solana address under **Preview** to see its receipts valued in your currency, with spam transfers set aside. A preview is never issued.
4. Open [/ask](https://docket-gold-chi.vercel.app/ask), create a request (for example at least ₦400,000 a month over the last 60 days) and open the link it gives you. Preview any address there: the receipts screen shows the request and whether the ticked income meets it.
5. The home page's **See a sample statement** opens an [earlier statement](https://docket-gold-chi.vercel.app/v/6722b6aefaa78e76c8f280ea6f8f41217480195439548403c7064fc0ef249e4a) ($85.79, 7 SOL payments, issued before the spam check): there the spam check names receipts #4–#7 as dust, and the verdict is still **Verified**.

| Verify (phone) | Compare a copy | Receipts | Income request |
|---|---|---|---|
| ![Verified statement that meets its request](docs/screenshots/verify.png) | ![Edited copy caught](docs/screenshots/compare.png) | ![Receipts, spam set aside, payer checks](docs/screenshots/receipts.png) | ![A reader's request, answered](docs/screenshots/request.png) |

## What works
Everything below runs on real data: there's no mock or demo mode.

| Part | Status | Proof |
|---|---|---|
| Connect a wallet (e.g. Phantom) | Works | `components/ConnectWallet.tsx` |
| Incoming USDC/USDT (CoinGecko) and SOL (Solana RPC) per period, with a coverage line | Works | `lib/server/receipts.ts`, `lib/server/solana.ts` |
| Pick and label receipts; monthly subtotals; payday wall | Works | `app/receipts/page.tsx`, `lib/client/selection.ts` |
| Value each receipt at its hour in USD, EUR, GBP, NGN, ARS, PHP or INR | Works | `lib/server/valuation.ts`, `tests/valuation.test.ts` (a recorded CoinGecko response) |
| Payer check: recipients paid in 90 days, payments to you, "you sent funds to this payer" warning | Works | `lib/server/payers.ts`, `components/PayerCard.tsx` |
| Spam guard: dust and lookalike payers set aside on the receipts screen; the verify page names spam lines | Works | `lib/spam.ts`, `app/api/receipts/route.ts`, `components/AddressDiff.tsx`, `tests/spam.test.ts` |
| Issue: canonical JSON → SHA-256 → wallet signature → devnet memo `docket:v1:{hash}` → stored | Works | `lib/statement.ts`, `lib/client/issue.ts`, `lib/server/issue.ts`, `tests/issue.test.ts` |
| PDF with QR, every line and the fingerprint | Works | `lib/pdf.ts`, `tests/pdf-compare.test.ts` |
| Verify page: hash, signature, memo, receipts, prices and totals recomputed live | Works | `lib/server/verify.ts`, `app/api/verify/[id]/route.ts`, `tests/verify.test.ts` |
| Compare a copy, line by line, in the browser | Works | `lib/compare.ts`, `lib/client/read-pdf.ts`, `tests/pdf-compare.test.ts` |
| Preview any address without a wallet | Works | `components/HomeActions.tsx` |
| Income requests: a reader sets a monthly minimum and a period and gets a link; the statement carries the request, and the verify page and PDF say whether it meets it | Works: the sample answers a real request, and the request's page shows it answered | `lib/request.ts`, `lib/server/requests.ts`, `app/ask/`, `app/r/[id]/page.tsx`, `components/RequirementPanel.tsx`, `tests/request.test.ts` |
| Currency switch on the verify page: every line re-priced at its own hour in another currency | Works | `app/v/[id]/page.tsx`, `lib/lens.ts`, `tests/lens.test.ts` |
| Anchor network | Solana **devnet** (MVP), labelled on screen and in the PDF | [Sample memo on devnet](https://explorer.solana.com/tx/4gk8C88qSadueCDW5gYZWSuL9uYJphmskFhEcRtKBSU4dviQ14o3woPM6DwUcdTDX2x3uC1BshSx741PHjFdoCHh?cluster=devnet) |

## Known limitations
- **Anchor network:** memos are anchored on Solana **devnet**, not mainnet. If devnet were reset, its memos would be gone and older statements would fail the anchor check.
- **Token history:** CoinGecko's Solana wallet transfers start on 13 Oct 2026, so USDC/USDT receipts before then don't appear. The receipts screen says so in amber, and so does the request form when a window reaches back before that date.
- **SOL history:** SOL receipts come from the wallet's last 300 transactions. Very busy wallets show only their most recent token receipts, and the coverage line names the earliest date listed.
- **Recipient count:** "other wallets paid" counts the payer's outgoing transfers of any token, SOL included, and stops at 5 pages, shown with a "+". Statements issued before 14 Dec 2026, both samples included, print it as "in USDC or USDT"; the count was always any token.
- **Received, not earned:** a statement proves which payments reached the wallet and from whom. The payer check helps a reader judge whether that looks like income, but it can't prove the money was earned.
- **Compare a copy** checks each line's value and the total, not its date, payer or crypto amount. The PDF prints payer checks as issued; the verify page recomputes them.
- **Spam check:** the lookalike rule compares the first and last 4 characters against addresses the wallet knows (itself, those it paid in 180 days, other payers); other imitations aren't caught. If paid addresses can't load, only dust is checked and the screen says so.
- **Income requests:** windows are 30, 60 or 90 days ending on the issue day, so only a wallet paid in that window can answer one usefully. A request's label is visible to anyone with its link, and creating requests is anonymous with a best-effort rate limit. A statement that falls short of a request has been checked in unit tests and on the earner's screen, not yet issued live.
- **Currency switch:** a display for the reader; the signed statement keeps its one currency, and the request's result stays in the request's currency.
- **Sample statements:** small and real. The README's sample is one 2.7 USDC payment sent to the demo wallet for this demo, answering a request created for it. The home page's earlier sample is 7 SOL payments, $85.79, issued before the spam check, so 4 of its lines are dust and the verify page says so.
- **Statements can't be revoked,** and their wallet and receipts are public (the privacy notice says so).
- **Untested wallet states:** a refresh after signing, a disconnect mid-issue and a wallet with no devnet SOL are handled in code but untested in a browser.

## Judging criteria
| Criterion | What we built | Where to look |
|---|---|---|
| Usefulness | A statement in the earner's currency that a reader with no crypto knowledge can check by scanning; the reader can ask for it with their own minimum and see it answered | The sample statement link above; `app/v/[id]/page.tsx`; `app/ask/` |
| CoinGecko data at work | Token receipts, every value (hourly, in the chosen currency), every payer check and the spam check come from CoinGecko; the reader re-prices a statement in another currency live | `lib/server/coingecko.ts`; [How CoinGecko API is used](#how-coingecko-api-is-used) |
| Execution | Verification recomputes hash, signature, memo, the request, receipts, prices and totals, with no verdict when a source is down; edited copies are caught line by line | `lib/server/verify.ts`, `lib/compare.ts`; `npm test` |
| Solana integration | Wallet-signed statements, SPL Memo anchors, and receipts and memos confirmed over RPC | [How Solana is used](#how-solana-is-used) |
| Design and demo | The verdict leads, with the reason in plain words; a request shows its result as bars against the minimum | `app/v/[id]/page.tsx`, `components/RequirementPanel.tsx` |
| API key kept server-side | Keys are read only in server modules; the browser calls this app's routes | `lib/server/env.ts`, `app/api/` |
| Attribution and labels | "Data by CoinGecko API" on every screen and the PDF that shows data; payer checks, the spam check and the request result labelled "Docket's analysis" | `components/Attribution.tsx`, `lib/pdf.ts` |

## How CoinGecko API is used
All calls run on the server with `x-cg-pro-api-key` (`lib/server/coingecko.ts`):
- **`GET /onchain/networks/solana/wallets/{address}/transfers`**:
  - incoming USDC and USDT for the earner (`lib/server/receipts.ts`);
  - the payer's outgoing transfers, for the count of other wallets paid in 90 days (`lib/server/payers.ts`);
  - the earner's outgoing transfers, for the "sent funds to this payer" check and for the spam check's list of addresses the wallet has paid (`lib/spam.ts`).

  Windows are at most 30 days and paged by cursor.
- **`GET /coins/{id}/market_chart/range?interval=hourly`** for `usd-coin`, `tether` and `solana` in the chosen currency (`lib/server/valuation.ts`). A receipt uses the latest hourly point in the hour up to its time (failing that, the first point in the hour after), and the statement prints that timestamp. The verify page's currency switch calls the same endpoint in the reader's currency, so each line is re-priced at its own hour.
- The verify page fetches transfers and prices again; a price that moved by up to 0.5% since issue shows "Verified with notes" with both values.
- 429s and server errors are retried with backoff. If CoinGecko is down, the screen names it and offers Retry, and the verify page gives no verdict.

## How Solana is used
- **Receipts:** SOL transfers are read from the earner's recent transactions over RPC (`lib/server/solana.ts`). Before a statement is stored, and again on every verification, each receipt's transaction is re-read on mainnet. That check confirms it succeeded, paid this wallet from that payer, and has the stated amount and time.
- **Authorship:** the wallet signs `Docket statement v1 / Wallet / Hash / Issued` with `signMessage` (`lib/client/issue.ts`). The signature is checked with ed25519 (`lib/signature.ts`).
- **Anchor:** the same wallet sends an SPL Memo transaction on devnet containing `docket:v1:{sha256}` (`lib/client/issue.ts`). The server confirms the memo's text and signer before storing (`lib/server/issue.ts`), and the verify page confirms it again. When a statement answers a request, the request is part of the hashed content, so the signature and the memo cover it too.
- **RPC:** Helius when `HELIUS_API_KEY` is set, with the public endpoint as a fallback when Helius can't be reached (`lib/server/rpc.ts`). The browser sends its memo transaction through a narrow relay (`app/api/devnet-rpc/route.ts`), so no key reaches the client.

## How it works
A statement is canonical JSON whose SHA-256 is its id, the QR's target and the memo's content. Issuing stores it in Vercel Blob after the server checks the signature, memo, shape, any request it answers, and every receipt; verifying recomputes it all and streams each check. Requests, the spam check and the code layout are in [docs/how-it-works.md](docs/how-it-works.md).

## Tech stack
Next.js 16, React 19, TypeScript · CoinGecko Pro API · `@solana/web3.js`, wallet adapter, SPL Memo · Vercel Blob · `pdf-lib`, `qrcode`, `pdfjs-dist` · `tweetnacl`, `bs58` · Vitest.

## Demo
Video: (pending). The golden path and the income-request flow are walked through in [docs/how-it-works.md](docs/how-it-works.md#demo-walkthrough). If the memo doesn't confirm, **Retry anchor** resends it with the signature kept; if a data source is down, the screen names it and offers **Retry**.

## Prerequisites
Node.js 22 (22.13+) or 24+, and npm. A CoinGecko API key (Analyst plan or higher, for wallet transfers) and a Vercel Blob store. Issuing needs a wallet with a little devnet SOL ([faucet.solana.com](https://faucet.solana.com)).

## Setup
```bash
npm ci
cp .env.example .env   # then fill in the keys
```

## Environment variables
Names only; `.env.example` says where to get each.
- `COINGECKO_API_KEY` (required): receipts, prices, payer and spam checks, verification.
- `BLOB_READ_WRITE_TOKEN` (required to issue, verify and create requests): Vercel Blob storage.
- `HELIUS_API_KEY` (recommended): Solana RPC; without it the public endpoints rate-limit hard.
- `NEXT_PUBLIC_ANCHOR_CLUSTER` (required): `devnet`, the only value this MVP supports.
- `NEXT_PUBLIC_SAMPLE_STATEMENT_ID` (optional): the statement shown on the home page as the sample.

## Run
```bash
npm run dev    # http://localhost:3000
```
`/api/health` checks every source. If Node can't reach the RPC endpoint (`ETIMEDOUT`) on a network with slow IPv6, start it with `NODE_OPTIONS=--network-family-autoselection-attempt-timeout=1500 npm run dev`.

## Tests
```bash
npm test            # 65 unit tests
npm run typecheck
npm run build
```
They cover the hash, signatures, pricing on a recorded CoinGecko response, verify verdicts, a PDF read back and compared, RPC fallback and retries, the spam check, income requests (including issuing and verifying against a stored request, and the sample still hashing to its id) and the currency switch.

## Credits and licenses
- **Fonts:** Archivo and Red Hat Mono (SIL Open Font License), via Google Fonts.
- **Data:** market data and Solana wallet transfers from the [CoinGecko API](https://www.coingecko.com/en/api).
- **Libraries:** Next.js, React, `@solana/web3.js`, `pdf-lib`, `qrcode`, `bs58`, Vitest (MIT); `pdfjs-dist`, `@solana/wallet-adapter-react`, `@vercel/blob` (Apache-2.0); `tweetnacl` (Unlicense).
- **Docket:** MIT, see [LICENSE](LICENSE).

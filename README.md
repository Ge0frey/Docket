# Docket

**Proof of income for people paid in crypto, checked by anyone who scans one code.**

Docket turns the USDC, USDT and SOL paid to a Solana wallet into an income statement in the earner's own currency. Each payment is valued at CoinGecko's price for the hour it arrived. The wallet signs the statement, a Solana memo anchors its fingerprint, and the PDF carries a QR code. The landlord or lender who scans it needs no wallet and no crypto knowledge: the page re-checks every payment, price and total against Solana and CoinGecko, then says **Verified**, or points to the exact line that was changed.

## The problem
Freelancers and remote workers who are paid in stablecoins still have to show a monthly income in their local currencies to rent a flat, take a loan or apply for a visa. Their bank statement doesn't show that income, so they hand over a spreadsheet or a screenshot of their wallet. The reader can't check either: which payments are income, what each was worth on the day it arrived, and whether anyone changed the numbers.

Docket gives the reader a document they can check without trusting the earner, and the earner a way to produce it in a few minutes from the wallet they're already paid to.

## What Docket does
**The earner** connects the Solana wallet they're paid to:
1. Docket lists the incoming USDC, USDT and SOL for a period. Dust and payers whose address imitates one the wallet knows (address poisoning) are set aside first, so a spam transfer isn't counted as income by mistake.
2. The earner ticks the payments that are income. Each is valued in USD, EUR, GBP, NGN, ARS, PHP or INR at CoinGecko's price for its hour. A payer check beside each payer shows how many other wallets it paid in 90 days, how often it paid this one, and whether this wallet sent it funds in the last 180 days (its own money coming back).
3. The wallet signs the statement and sends a memo transaction holding its fingerprint. The server stores it only after checking the signature, the memo and every payment on Solana. The earner gets a link, a QR code and a PDF.

**The reader** needs nothing installed:
1. Scan the QR code or open the link. Every check runs again, live: the fingerprint, the signature, the memo, each payment on Solana, each price on CoinGecko, the totals.
2. Upload the PDF they were sent under **Compare your copy**. It's read in the browser, and a changed amount is flagged on its line.
3. Or ask first: set a monthly minimum and a period at `/ask` and send the link. The statement that comes back is bound to that request and shows whether the verified income meets it.
4. See the figures in another currency. Each line is re-priced at its own hour; the signed figures stay the record.

## How CoinGecko API is used
CoinGecko supplies most of what a statement says: the USDC and USDT payments that arrived (SOL comes from Solana RPC), what every payment was worth at its hour, and what each payer's own transfers show. Verification asks CoinGecko again, so the reader checks the statement against CoinGecko rather than taking the earner's word for it. All calls run on the server with `x-cg-pro-api-key` (`lib/server/coingecko.ts`).

| Endpoint | What Docket gets from it | Code |
|---|---|---|
| `GET /onchain/networks/solana/wallets/{address}/transfers`, incoming, filtered by the USDC and USDT mints | The earner's token receipts | `lib/server/receipts.ts` |
| The same endpoint, the payer's outgoing transfers over 90 days | How many distinct wallets the payer paid (any token, SOL included) | `lib/server/payers.ts` |
| The same endpoint, the earner's outgoing transfers over 180 days | The "you sent funds to this payer" warning, and the known addresses the spam check compares payers with | `lib/server/payers.ts`, `lib/spam.ts` |
| `GET /coins/{id}/market_chart/range?interval=hourly` for `usd-coin`, `tether` and `solana`, in 7 fiat currencies | Each receipt's price at its hour; the reader's currency switch | `lib/server/valuation.ts`, `app/api/value/route.ts` |

- **Pricing rule:** a receipt uses the latest hourly point in the hour up to its time, or else the first point in the hour after. The statement prints that point's timestamp and price next to the value.
- **On verification**, prices are fetched fresh, and each token receipt must appear in CoinGecko's transfers for the wallet with the same transaction, token, payer and amount. A price revised by up to 0.5% since issue gives **Verified with notes**, showing both values.
- **Fetching:** transfers are read in 30-day windows paged by cursor; hourly prices are fetched in 90-day chunks and cached for 6 hours, while verification always fetches fresh.
- **Attribution:** "Data by CoinGecko API" on every screen that shows data and in the PDF footer (`components/Attribution.tsx`, `lib/pdf.ts`). Payer checks, the spam check and request results are labelled "Docket's analysis".

## Demo
[Docket on YouTube](https://youtu.be/kf24QQhs_yY), with chapters: a lender asks for proof of income in pesos, the earner answers from Phantom, the lender checks it, switches currency and catches an edited PDF, then a wallet-free preview. The golden path and the request flow are written out in [docs/how-it-works.md](docs/how-it-works.md#demo-walkthrough).

## Screenshots
| A lender asks for proof of income | The answer checks out | An edited copy is caught |
|---|---|---|
| ![A request for at least AR$3,000 a month, answered](docs/screenshots/request.png) | ![Verified: every check passes and the income meets the request](docs/screenshots/verify-top.png) | ![An edited PDF: receipt #1 and the total flagged](docs/screenshots/compare.png) |

<sub>Phone screens from production. The verify page continues with the receipts, the payer check, the spam check and the CoinGecko attribution: [full page](docs/screenshots/verify.png).</sub>

![The earner's receipts screen: a year of payments on a calendar, four dust transfers set aside, a payer check for each payer](docs/screenshots/receipts.png)
<sub>The earner's screen, previewing the demo wallet over 12 months: payments on a calendar, dust set aside with the reason, a payer check for each payer.</sub>

## Try it in two minutes, no wallet needed
1. Open the [sample statement](https://docketstatements.vercel.app/v/b000f9e79c727b78d5e8ee5b21b4b0dd59880bb022d5ffa19b6a29f8e07b1496): AR$4,404.61 from one 2.7 USDC payment sent to the demo wallet, answering the request ["Loan application"](https://docketstatements.vercel.app/ask/Y5VhexwYeqUJYAhbdwm6YH) (at least AR$3,000 a month over the last 30 days). The checks run live and end in **Verified**, including "Answers the request"; the bars show it meets the minimum. Tap **USD** or **GBP** to re-price the line at its own hour; **Back to ARS** returns the signed figures.
2. Download [its PDF](docs/samples/sample-statement.pdf), change any amount, and upload it under **Compare your copy**: that line is flagged with both values. [This copy](docs/samples/sample-statement-edited.pdf) already has receipt #1 raised from AR$4,404.61 to AR$14,404.61.
3. On the [home page](https://docketstatements.vercel.app), paste any Solana address under **Preview** to see its receipts valued in your currency, with spam set aside. A preview is never issued.
4. Create a request at [/ask](https://docketstatements.vercel.app/ask) (for example at least ₦400,000 a month over the last 60 days) and open the earner link it gives you. Preview any address there: the receipts screen shows the request and whether the ticked income meets it.
5. The home page's **Check the sample** opens an [earlier statement](https://docketstatements.vercel.app/v/6722b6aefaa78e76c8f280ea6f8f41217480195439548403c7064fc0ef249e4a) ($85.79, 7 SOL payments): the spam check names receipts #4–#7 as dust, and the verdict stays **Verified**, because analysis never changes the proof.

## What works
Everything below runs on real data. There's no mock or demo mode; the samples are real payments to a real wallet.

| Part | Status | Proof |
|---|---|---|
| Connect a wallet (Phantom or any Wallet Standard wallet) | Works | `components/ConnectWallet.tsx`, `components/Providers.tsx` |
| Incoming USDC/USDT (CoinGecko) and SOL (Solana RPC) per period | Works | `lib/server/receipts.ts`, `lib/server/solana.ts` |
| Pick and label receipts; monthly subtotals; payday calendar | Works | `app/receipts/page.tsx`, `lib/client/selection.ts` |
| Value each receipt at its hour in USD, EUR, GBP, NGN, ARS, PHP or INR | Works | `lib/server/valuation.ts`, `tests/valuation.test.ts` (a recorded CoinGecko response) |
| Payer check: wallets paid in 90 days, payments to you, "you sent funds to this payer" warning | Works | `lib/server/payers.ts`, `components/PayerCard.tsx` |
| Spam guard: dust and lookalike payers set aside; the verify page names spam lines | Works | `lib/spam.ts`, `app/api/receipts/route.ts`, `components/AddressDiff.tsx`, `tests/spam.test.ts` |
| Issue: canonical JSON → SHA-256 → wallet signature → devnet memo `docket:v1:{hash}` → stored after server checks | Works | `lib/statement.ts`, `lib/client/issue.ts`, `lib/server/issue.ts`, `tests/issue.test.ts` |
| PDF with QR code, every line and the fingerprint | Works | `lib/pdf.ts`, `tests/pdf-compare.test.ts` |
| Verify page: hash, signature, memo, request, receipts, prices and totals recomputed live | Works | `lib/server/verify.ts`, `app/api/verify/[id]/route.ts`, `tests/verify.test.ts` |
| Compare a copy, line by line, in the browser | Works | `lib/compare.ts`, `lib/client/read-pdf.ts`, `tests/pdf-compare.test.ts` |
| Preview any address without a wallet | Works | `components/HomeActions.tsx` |
| Income requests: the reader sets a minimum and a period; the statement carries the request; the verify page and PDF show the result | Works: the sample answers a real request, and its page shows **Answered** | `lib/request.ts`, `lib/server/requests.ts`, `app/ask/`, `app/r/[id]/page.tsx`, `components/RequirementPanel.tsx`, `tests/request.test.ts` |
| Currency switch on the verify page, each line re-priced at its own hour | Works | `app/v/[id]/page.tsx`, `lib/lens.ts`, `tests/lens.test.ts` |
| Anchor | SPL Memo on Solana devnet, shown on screen and in the PDF | [Sample memo on devnet](https://explorer.solana.com/tx/4gk8C88qSadueCDW5gYZWSuL9uYJphmskFhEcRtKBSU4dviQ14o3woPM6DwUcdTDX2x3uC1BshSx741PHjFdoCHh?cluster=devnet) |

## How Solana is used
- **Receipts, checked on mainnet:** SOL receipts are read from the wallet's recent transactions over RPC (`lib/server/solana.ts`). Before a statement is stored, and again on every verification, each receipt's transaction is re-read on mainnet: it must have succeeded and must move that exact amount, at that exact time, from that payer to this wallet (for tokens, the token account's owner).
- **Authorship:** the wallet signs `Docket statement v1 / Wallet / Hash / Issued` with `signMessage` (`lib/client/issue.ts`). The server checks the ed25519 signature against the exact bytes it received (`lib/signature.ts`).
- **Anchor:** the same wallet sends an SPL Memo transaction on devnet holding `docket:v1:{sha256}`. The server confirms the memo's text, its signer and its success before storing (`lib/server/issue.ts`), and the verify page confirms them again. A statement that answers a request carries the request inside the hashed content, so the signature and the memo cover it too.
- **Wallets and RPC:** Wallet Standard through `@solana/wallet-adapter-react`, tested with Phantom. Helius RPC when `HELIUS_API_KEY` is set, otherwise Solana's public endpoints (`lib/server/rpc.ts`). The browser sends its memo transaction through a narrow relay (`app/api/devnet-rpc/route.ts`), so no key reaches the client.

## Architecture
```mermaid
sequenceDiagram
    participant E as Earner (browser + wallet)
    participant D as Docket server
    participant CG as CoinGecko API
    participant S as Solana
    participant R as Reader (phone)
    E->>D: wallet, period, currency
    D->>CG: token transfers (in and out), hourly prices
    D->>S: SOL receipts (mainnet RPC)
    D-->>E: receipts valued at their hour, payer checks, spam set aside
    Note over E: canonical JSON, then SHA-256, then the wallet signs the hash
    E->>S: memo docket:v1:hash, sent by the same wallet (devnet)
    E->>D: statement, signature, memo transaction
    D->>S: re-read the memo (devnet) and every receipt (mainnet)
    D-->>E: stored under its hash: link, QR code, PDF
    R->>D: scan the QR code: /v/hash
    D->>S: memo and receipts again
    D->>CG: transfers and prices again
    D-->>R: the verdict, with every check shown
```

Decisions that shape it:
- **One fingerprint for everything.** A statement is canonical JSON (sorted keys, no whitespace). Its SHA-256 is the statement's id, the URL in the QR code, the text of the memo and the fingerprint printed on the PDF.
- **No floating point in money.** Amounts, prices and values are fixed-scale decimal strings computed with BigInt (`lib/decimal.ts`), so the browser, the server and a later verifier produce the same bytes and the same hash.
- **Nothing from the browser is taken on trust.** The server re-hashes the body it receives before checking the signature, then re-reads the memo and every receipt before storing. An edit after signing is rejected (`tests/issue.test.ts`).
- **Every check is shown as it runs.** Verification streams each check as it finishes (`app/api/verify/[id]/route.ts`), and a changed line is named in the verdict.
- **Proof and analysis stay apart.** Payer checks, spam flags and whether income meets a request are labelled "Docket's analysis" and never change the verdict.
- **Old statements keep their hash.** The request field is optional and absent when unused; a test proves the earlier sample still hashes to its id.
- **The reader's PDF stays on their device.** `pdfjs-dist` reads it in the browser and matches lines by number.

The statement format, requests, the spam rules and the code layout are in [docs/how-it-works.md](docs/how-it-works.md).

## Quick links
**Live app:** https://docketstatements.vercel.app

**Demo video:** https://youtu.be/kf24QQhs_yY

**Sample statement, verifies live:** https://docketstatements.vercel.app/v/b000f9e79c727b78d5e8ee5b21b4b0dd59880bb022d5ffa19b6a29f8e07b1496

**The request it answers ("Loan application"):** https://docketstatements.vercel.app/ask/Y5VhexwYeqUJYAhbdwm6YH

**Create an income request:** https://docketstatements.vercel.app/ask

**Earlier sample, with dust lines named:** https://docketstatements.vercel.app/v/6722b6aefaa78e76c8f280ea6f8f41217480195439548403c7064fc0ef249e4a

**Sample PDF and an edited copy:** [sample-statement.pdf](docs/samples/sample-statement.pdf) · [sample-statement-edited.pdf](docs/samples/sample-statement-edited.pdf)

**Live status of every data source:** https://docketstatements.vercel.app/api/health

**Detailed docs:** [docs/how-it-works.md](docs/how-it-works.md)

**Source code:** https://github.com/Ge0frey/Docket

### On chain

**Demo earner wallet (mainnet):** [BvrL8Q7hNYC7XXbBfsoL8kkdQrwbeeYCqHerry52zSYF](https://explorer.solana.com/address/BvrL8Q7hNYC7XXbBfsoL8kkdQrwbeeYCqHerry52zSYF)

**Sample payment, 2.7 USDC (mainnet):** [2mjy8xdqA2rRHNU9dUVkmXCnH6GK2pCk4snjmfDTGFhyDujogz7mwEsASUXwAQGxEeZXPTyKhjdmcWSJp1vQPQwJ](https://explorer.solana.com/tx/2mjy8xdqA2rRHNU9dUVkmXCnH6GK2pCk4snjmfDTGFhyDujogz7mwEsASUXwAQGxEeZXPTyKhjdmcWSJp1vQPQwJ)

**Sample anchor memo (devnet):** [4gk8C88qSadueCDW5gYZWSuL9uYJphmskFhEcRtKBSU4dviQ14o3woPM6DwUcdTDX2x3uC1BshSx741PHjFdoCHh](https://explorer.solana.com/tx/4gk8C88qSadueCDW5gYZWSuL9uYJphmskFhEcRtKBSU4dviQ14o3woPM6DwUcdTDX2x3uC1BshSx741PHjFdoCHh?cluster=devnet), holding `docket:v1:b000f9e79c727b78d5e8ee5b21b4b0dd59880bb022d5ffa19b6a29f8e07b1496`

**SPL Memo program:** [MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr](https://explorer.solana.com/address/MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr), used for the anchors: memo transactions signed by the earner's wallet.

---

## What a statement proves
Scanning a Docket statement establishes, from public data:
- **Who issued it:** the wallet the payments went to signed it.
- **That it hasn't been changed:** its content hashes to the fingerprint in the QR code, on the PDF and in the memo on Solana.
- **That every payment is real:** each transaction is on Solana mainnet and moved that amount, at that time, from that payer to this wallet.
- **What each payment was worth:** CoinGecko's price for its hour, in the statement's currency, with totals that re-add.
- **Which request it answers**, when there is one, and whether the income meets it.
- **Who paid:** for each payer, how many other wallets it paid in 90 days and whether this wallet had sent it funds, so the reader can judge whether a payment looks like income.

## Run it locally
**Prerequisites:** Node.js 22 (22.13+) or 24+, and npm. A CoinGecko API key on the Analyst plan or higher (the Solana wallet transfers endpoint needs it), a Vercel Blob store, and for issuing, a wallet with a little devnet SOL ([faucet.solana.com](https://faucet.solana.com)).

```bash
npm ci
cp .env.example .env   # then fill in the keys
npm run dev            # http://localhost:3000
```
Open http://localhost:3000/api/health: it checks CoinGecko, mainnet and devnet RPC, and storage, and reports each one.

**Environment variables** (names only; `.env.example` says where to get each):
- `COINGECKO_API_KEY` (required): receipts, prices, payer and spam checks, verification.
- `BLOB_READ_WRITE_TOKEN` (required to issue, verify and create requests): Vercel Blob storage.
- `HELIUS_API_KEY` (recommended): Solana RPC through Helius.
- `NEXT_PUBLIC_ANCHOR_CLUSTER` (required): `devnet`.
- `NEXT_PUBLIC_SAMPLE_STATEMENT_ID` (optional): the statement the home page links as its sample.

**Tests:**
```bash
npm test            # 65 unit tests in 12 files
npm run typecheck
npm run build
```
They cover the canonical hash, signatures, pricing on a recorded CoinGecko response, every verify verdict, a PDF drawn, read back and compared, the spam rules, income requests (issuing and verifying against a stored request, and the sample still hashing to its id) and the currency switch.

**Where to start reading:** `lib/statement.ts` → `lib/server/issue.ts` → `lib/server/verify.ts` → `lib/server/receipts.ts` → `lib/compare.ts` → `lib/request.ts` → `lib/spam.ts`.

## Long Tail criteria: where to look
Built during Long Tail: Consumer Apps with CoinGecko Data (Superteam Earn), Consumer Apps track, in December 2026. Docket is a new project.

| Criterion | What Docket does | Where to look |
|---|---|---|
| Usefulness | A proof of income in the earner's currency that a reader with no crypto knowledge checks by scanning; the reader can ask for it with their own minimum | The sample statement; `app/v/[id]/page.tsx`; `app/ask/` |
| CoinGecko data at work | Token receipts, every value, every payer check and the spam check come from CoinGecko, and verification re-asks CoinGecko live | [How CoinGecko API is used](#how-coingecko-api-is-used); `lib/server/coingecko.ts` |
| Execution | Issue and verify end to end on production; edited copies caught line by line | `lib/server/verify.ts`, `lib/compare.ts`; `npm test` |
| Solana integration | Wallet-signed statements, SPL Memo anchors, every receipt re-read on mainnet | [How Solana is used](#how-solana-is-used) |
| Design and demo | The verdict leads, with the reason in plain words; a request shows its result as bars against the minimum | [Demo video](https://youtu.be/kf24QQhs_yY); `app/v/[id]/page.tsx`, `components/RequirementPanel.tsx` |

## Tech stack
Next.js 16, React 19, TypeScript · CoinGecko Pro API · `@solana/web3.js`, Wallet Standard adapter, SPL Memo · Vercel Blob · `pdf-lib`, `qrcode`, `pdfjs-dist` · `tweetnacl`, `bs58` · Vitest.

## Credits and licenses
- **Fonts:** Archivo and Red Hat Mono (SIL Open Font License), via Google Fonts.
- **Data:** market data and Solana wallet transfers from the [CoinGecko API](https://www.coingecko.com/en/api).
- **Libraries:** Next.js, React, `@solana/web3.js`, `pdf-lib`, `qrcode`, `bs58`, Vitest (MIT); `pdfjs-dist`, `@solana/wallet-adapter-react`, `@vercel/blob` (Apache-2.0); `tweetnacl` (Unlicense).
- **Docket:** MIT, see [LICENSE](LICENSE).

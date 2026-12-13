# Docket

Turn the USDC, USDT and SOL paid to your Solana wallet into an income statement in your own currency that a landlord or lender can check by scanning one code.

People paid in stablecoins are still asked for proof of income in naira, pesos or rupees, and the spreadsheets they make can't be checked. Docket values each payment at the hour it arrived using CoinGecko prices. The wallet signs the statement and a Solana memo anchors it, and the PDF carries a QR code. Whoever scans it sees every payment re-checked live against Solana and CoinGecko, and an edited amount in a copy is flagged on its line.

**Built for** Long Tail — Consumer Apps with CoinGecko Data (Superteam Earn), Consumer Apps · **Try it:** https://docket-gold-chi.vercel.app · **Video:** (pending)

**Try this, no wallet needed:**
1. Open the [sample statement](https://docket-gold-chi.vercel.app/v/6722b6aefaa78e76c8f280ea6f8f41217480195439548403c7064fc0ef249e4a). Every check runs live and ends in **Verified**.
2. Edit any amount in [its PDF](docs/samples/sample-statement.pdf) and upload it under **Compare your copy**: that line is flagged with both values. [This copy](docs/samples/sample-statement-edited.pdf) has receipt #1 raised from $85.20 to $185.20.
3. On the home page, paste any Solana address under **Preview** to see its receipts valued in your currency. A preview is never issued.

| Verify (phone) | Compare a copy | Receipts |
|---|---|---|
| ![Verified statement](docs/screenshots/verify.png) | ![Edited copy caught](docs/screenshots/compare.png) | ![Receipts and payer checks](docs/screenshots/receipts.png) |

## What works
Everything below runs on real data: there's no mock or demo mode.

| Part | Status | Proof |
|---|---|---|
| Connect a wallet (e.g. Phantom) | Works | `components/ConnectWallet.tsx` |
| Incoming USDC/USDT (CoinGecko) and SOL (Solana RPC) per period, with a coverage line | Works | `lib/server/receipts.ts`, `lib/server/solana.ts` |
| Pick and label receipts; monthly subtotals; payday wall | Works | `app/receipts/page.tsx`, `lib/client/selection.ts` |
| Value each receipt at its hour in USD, EUR, GBP, NGN, ARS, PHP or INR | Works | `lib/server/valuation.ts`, `tests/valuation.test.ts` (a recorded CoinGecko response) |
| Payer check: recipients paid in 90 days, payments to you, "you sent funds to this payer" warning | Works | `lib/server/payers.ts`, `components/PayerCard.tsx` |
| Issue: canonical JSON → SHA-256 → wallet signature → devnet memo `docket:v1:{hash}` → stored | Works | `lib/statement.ts`, `lib/client/issue.ts`, `lib/server/issue.ts`, `tests/issue.test.ts` |
| PDF with QR, every line and the fingerprint | Works | `lib/pdf.ts`, `tests/pdf-compare.test.ts` |
| Verify page: hash, signature, memo, receipts, prices and totals recomputed live | Works | `lib/server/verify.ts`, `app/api/verify/[id]/route.ts`, `tests/verify.test.ts` |
| Compare a copy, line by line, in the browser | Works | `lib/compare.ts`, `lib/client/read-pdf.ts`, `tests/pdf-compare.test.ts` |
| Preview any address without a wallet | Works | `components/HomeActions.tsx` |
| Anchor network | Solana **devnet** (MVP), labelled on screen and in the PDF | [Sample memo on devnet](https://explorer.solana.com/tx/H31K4UApvGEgFGvDhiNSNAqSDh1GAEBkd7qvYQkF2ACQbjSU8bDEsn4ov3QVSiqFQDuTjm974TmjmhAkdH1Sgcw?cluster=devnet) |

## Judging criteria
| Criterion | What we built | Where to look |
|---|---|---|
| Usefulness | A statement in the earner's currency that a reader with no crypto knowledge can check by scanning | The sample statement link above; `app/v/[id]/page.tsx` |
| CoinGecko data at work | Token receipts, every value (hourly, in the chosen currency) and every payer check come from CoinGecko | `lib/server/coingecko.ts`; [How CoinGecko API is used](#how-coingecko-api-is-used) |
| Execution | Verification recomputes hash, signature, memo, receipts, prices and totals, with no verdict when a source is down; edited copies are caught line by line | `lib/server/verify.ts`, `lib/compare.ts`; `npm test` |
| Solana integration | Wallet-signed statements, SPL Memo anchors, and receipts and memos confirmed over RPC | [How Solana is used](#how-solana-is-used) |
| Design and demo | The verdict leads, with the reason in plain words | `app/v/[id]/page.tsx` |
| API key kept server-side | Keys are read only in server modules; the browser calls this app's routes | `lib/server/env.ts`, `app/api/` |
| Attribution and labels | "Data by CoinGecko API" on every screen and the PDF that shows data; payer checks labelled "Docket's analysis" | `components/Attribution.tsx`, `lib/pdf.ts` |

## How CoinGecko API is used
All calls run on the server with `x-cg-pro-api-key` (`lib/server/coingecko.ts`):
- **`GET /onchain/networks/solana/wallets/{address}/transfers`**:
  - incoming USDC and USDT for the earner (`lib/server/receipts.ts`);
  - the payer's outgoing transfers, for the count of other wallets paid in 90 days (`lib/server/payers.ts`);
  - the earner's outgoing transfers, for the "sent funds to this payer" check.

  Windows are at most 30 days and paged by cursor.
- **`GET /coins/{id}/market_chart/range?interval=hourly`** for `usd-coin`, `tether` and `solana` in the chosen currency (`lib/server/valuation.ts`). A receipt uses the hourly point at or before its time, and the statement prints that timestamp.
- The verify page fetches transfers and prices again; a price that moved by up to 0.5% since issue shows "Verified with notes" with both values.
- 429s and server errors are retried with backoff. If CoinGecko is down, the screen names it and offers Retry, and the verify page gives no verdict.

## How Solana is used
- **Receipts:** SOL transfers are read from the earner's recent transactions over RPC (`lib/server/solana.ts`). Before a statement is stored, and again on every verification, each receipt's transaction is re-read on mainnet. That check confirms it succeeded, paid this wallet from that payer, and has the stated amount and time.
- **Authorship:** the wallet signs `Docket statement v1 / Wallet / Hash / Issued` with `signMessage` (`lib/client/issue.ts`). The signature is checked with ed25519 (`lib/signature.ts`).
- **Anchor:** the same wallet sends an SPL Memo transaction on devnet containing `docket:v1:{sha256}` (`lib/client/issue.ts`). The server confirms the memo's text and signer before storing (`lib/server/issue.ts`), and the verify page confirms it again.
- **RPC:** Helius when `HELIUS_API_KEY` is set, with the public endpoint as a fallback when Helius can't be reached (`lib/server/rpc.ts`). The browser sends its memo transaction through a narrow relay (`app/api/devnet-rpc/route.ts`), so no key reaches the client.

## How it works
A statement is canonical JSON (sorted keys, BigInt fixed-scale decimals). Its SHA-256 is its id, the QR's target and the memo's content. Issuing stores it in Vercel Blob under that hash after the server checks the signature, memo, shape and every receipt; verifying recomputes it all and streams each check.

**Start here:** `lib/statement.ts` → `lib/server/issue.ts` → `lib/server/verify.ts` → `lib/server/receipts.ts` → `lib/compare.ts`.

## Code layout
| Folder | What's in it |
|---|---|
| `app/` | Screens (`page.tsx` home, `receipts`, `review`, `issued/[id]`, `v/[id]`, `v/[id]/compare`) and API routes (`app/api/`) |
| `components/` | Wall, payer card, statement, wallet connect, QR |
| `lib/` | Rules shared by browser and server: statement format, decimals, signature, PDF, compare |
| `lib/server/` | Server-only adapters: CoinGecko, Solana RPC, Blob storage, issue and verify |
| `lib/client/` | Browser state (the draft statement), API calls, signing and anchoring |
| `tests/` | Unit tests; `tests/fixtures/` holds one recorded CoinGecko response |

Comment tags: SC1–SC6 are the screens (home, receipts, review, issued, verify, compare). F1–F13 are features: connect, receipts, pick, valuation, payer check, issue, PDF, verify, compare, attribution, preview, sample, privacy notice.

## Tech stack
Next.js 16 (App Router), React 19 and TypeScript · CoinGecko Pro API · `@solana/web3.js` 1.99 and `@solana/wallet-adapter-react` (Wallet Standard), SPL Memo · Vercel Blob · `pdf-lib`, `qrcode` and `pdfjs-dist` (PDFs built and read in the browser) · `tweetnacl`, `bs58` · Vitest.

## Prerequisites
Node.js 22 (22.13+) or 24+, and npm. A CoinGecko API key (Analyst plan or higher, for wallet transfers) and a Vercel Blob store. Issuing needs a wallet with a little devnet SOL ([faucet.solana.com](https://faucet.solana.com)).

## Setup
```bash
npm ci
cp .env.example .env   # then fill in the keys
```

## Environment variables
`.env.example` says where to get each.

| Variable | Required | What it's for |
|---|---|---|
| `COINGECKO_API_KEY` | Yes | Receipts, prices, payer checks, verification |
| `BLOB_READ_WRITE_TOKEN` | Yes, to issue and verify | Storing and reading statements (Vercel Blob) |
| `HELIUS_API_KEY` | Recommended | Solana RPC; without it the public endpoints are used and rate-limit hard |
| `NEXT_PUBLIC_ANCHOR_CLUSTER` | Yes | `devnet`, the only value this MVP supports |
| `NEXT_PUBLIC_SAMPLE_STATEMENT_ID` | No | An issued statement shown on the home page as the sample |

## Run
```bash
npm run dev    # http://localhost:3000
```
`/api/health` checks every source. If Node can't reach the RPC endpoint (`ETIMEDOUT`) on a network with slow IPv6, start it with `NODE_OPTIONS=--network-family-autoselection-attempt-timeout=1500 npm run dev`.

## Tests
```bash
npm test            # 39 unit tests
npm run typecheck
npm run build
```
They cover the hash, signatures, pricing on a recorded CoinGecko response, verify verdicts, a PDF built, read back and compared, the RPC fallback and rate-limit retries.

## Demo
**Golden path:** connect a wallet → tick the receipts that are income → review, confirm the privacy notice, sign and approve the devnet memo → download the PDF and scan its QR: **Verified** → edit one amount in a PDF editor and upload it under **Compare your copy**: that line is flagged.

**If something fails on stage:** if the memo doesn't confirm, the signature is kept and **Retry anchor** resends it. If a data source is down, the screen names it and offers **Retry**.

## Known limitations
- **Anchor network:** memos are anchored on Solana **devnet**, not mainnet.
- **Token history:** CoinGecko's Solana wallet transfers start on 13 Oct 2026, so USDC/USDT receipts before then don't appear. The receipts screen says so in amber.
- **SOL history:** SOL receipts come from the wallet's last 300 transactions. Very busy wallets show only their most recent token receipts, and the coverage line names the earliest date listed.
- **Recipient count:** "other wallets paid" counts USDC/USDT transfers only, because CoinGecko's transfers leave out native SOL. The count stops at 5 pages, shown with a "+".
- **Compare a copy** checks each line's value and the total, not its date, payer or crypto amount. The PDF prints payer checks as issued; the verify page recomputes them.
- **Spam:** tiny "dust" transfers are listed like any receipt; untick them before issuing.
- **Sample statement:** small and real: 7 SOL payments, $85.79.
- **Statements can't be revoked,** and their wallet and receipts are public (the privacy notice says so).
- **Not built:** a second currency column.
- **Untested wallet states:** a refresh after signing, a disconnect mid-issue and a wallet with no devnet SOL are handled in code but untested in a browser, as each needs a wallet.

## Credits and licenses
- **Fonts:** Archivo and Red Hat Mono (SIL Open Font License), via Google Fonts.
- **Data:** market data and Solana wallet transfers from the [CoinGecko API](https://www.coingecko.com/en/api).
- **Libraries:** Next.js, React, `@solana/web3.js`, `pdf-lib`, `qrcode`, `bs58`, Vitest (MIT); `pdfjs-dist`, `@solana/wallet-adapter-react`, `@vercel/blob` (Apache-2.0); `tweetnacl` (Unlicense).
- **Docket:** MIT, see [LICENSE](LICENSE).

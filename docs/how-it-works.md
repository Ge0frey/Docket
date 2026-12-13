# How Docket works

The detail behind the [README](../README.md): the statement format, income requests, the spam check, the code layout and the stack.

## The statement
A statement is canonical JSON (sorted keys, BigInt fixed-scale decimals). Its SHA-256 is its id, the QR's target and the memo's content. Issuing stores it in Vercel Blob under that hash after the server checks the signature, memo, shape and every receipt; verifying recomputes it all and streams each check.

## Income requests
 A request is stored once under a random id (`requests/{id}.json`) with a label, a currency, a monthly minimum and a window of 30, 60 or 90 days. The earner's link fixes the statement's period (the window, ending on the day it's issued) and currency. The statement carries the request, so it's hashed and signed with it. The server accepts it only if it matches the stored request, then records the answer (`answers/{id}/{hash}.json`), which the reader's request page picks up. "Meets" means the average per 30 days is at or above the minimum; each 30-day block is shown too.

## Spam check
 A transfer below 0.01 USDC/USDT or 0.0001 SOL is dust. A payer whose address has the same first and last 4 characters as an address the wallet knows (itself, an address it paid in 180 days, or another payer) is a lookalike, the pattern of address poisoning. Both are set aside on the receipts screen with the reason, and can still be ticked. The verify page recomputes the check; it's Docket's analysis and not part of the verdict.

## Start here
 `lib/statement.ts` → `lib/server/issue.ts` → `lib/server/verify.ts` → `lib/server/receipts.ts` → `lib/compare.ts` → `lib/request.ts` → `lib/spam.ts`.

## Code layout
| Folder | What's in it |
|---|---|
| `app/` | Screens (`page.tsx` home, `receipts`, `review`, `issued/[id]`, `v/[id]`, `v/[id]/compare`, `ask`, `ask/[id]`, `r/[id]`) and API routes (`app/api/`) |
| `components/` | Wall, payer card, statement, wallet connect, QR, address diff, requirement panel |
| `lib/` | Rules shared by browser and server: statement format, decimals, signature, PDF, compare, requests, spam check, currency switch |
| `lib/server/` | Server-only adapters: CoinGecko, Solana RPC, Blob storage, requests, issue and verify |
| `lib/client/` | Browser state (the draft statement), API calls, signing and anchoring |
| `tests/` | Unit tests; `tests/fixtures/` holds one recorded CoinGecko response and the earlier sample statement (public data), used to prove old statements hash the same |

Comment tags: SC1–SC9 are the screens (home, receipts, review, issued, verify, compare, ask, request, answer). F1–F17 are features: connect, receipts, pick, valuation, payer check, issue, PDF, verify, compare, attribution, preview, sample, privacy notice, a second currency column (not built; F17 covers it for readers), spam guard, income requests, currency switch.

## Tech stack
Next.js 16 (App Router), React 19 and TypeScript · CoinGecko Pro API · `@solana/web3.js` 1.99 and `@solana/wallet-adapter-react` (Wallet Standard), SPL Memo · Vercel Blob · `pdf-lib`, `qrcode` and `pdfjs-dist` (PDFs built and read in the browser) · `tweetnacl`, `bs58` · Vitest.

## Demo walkthrough
**Golden path:** connect a wallet → tick the receipts that are income → review, confirm the privacy notice, sign and approve the devnet memo → download the PDF and scan its QR: **Verified** → edit one amount in a PDF editor and upload it under **Compare your copy**: that line is flagged.

**With a request:** a reader creates a request at `/ask` and sends its link → the earner opens it, connects and ticks income while the bars show the average against the minimum → issues → the reader's request page shows **Answered** within 10 seconds → **Check it** opens the verify page with the result against the request.

**If something fails on stage:** if the memo doesn't confirm, the signature is kept and **Retry anchor** resends it. If a data source is down, the screen names it and offers **Retry**.

# How Docket works

The detail behind the [README](../README.md): the statement format, what is checked when a statement is issued and when it's verified, income requests, the spam check, the code layout and the stack.

## The statement
A statement is canonical JSON: sorted keys, no whitespace, and every amount, price and value a fixed-scale decimal string computed with BigInt (`lib/decimal.ts`), never a float. Its SHA-256 is its id, the QR code's target, the memo's content and the fingerprint on the PDF.

This is the [sample statement](https://docketstatements.vercel.app/v/b000f9e79c727b78d5e8ee5b21b4b0dd59880bb022d5ffa19b6a29f8e07b1496) as stored (`GET /api/statements/{hash}` returns it with its anchor), laid out for reading:

```json
{
  "version": "docket/1",
  "wallet": "BvrL8Q7hNYC7XXbBfsoL8kkdQrwbeeYCqHerry52zSYF",
  "period": { "from": "2026-11-14", "to": "2026-12-13" },
  "currency": "ars",
  "rateSource": "CoinGecko market chart, hourly",
  "issuedAt": "2026-12-13T14:01:34Z",
  "receipts": [{
    "n": 1,
    "txHash": "2mjy8xdqA2rRHNU9dUVkmXCnH6GK2pCk4snjmfDTGFhyDujogz7mwEsASUXwAQGxEeZXPTyKhjdmcWSJp1vQPQwJ",
    "asset": "USDC", "amount": "2.700000",
    "from": "8DfHuYFv7VQ6wgcGtVDN2vtFn5ezF52hHNtPWYcqm8hU",
    "blockTime": "2026-12-13T13:46:47Z",
    "priceAt": "2026-12-13T13:00:00Z", "price": "1631.33709201", "value": "4404.61"
  }],
  "payers": [{
    "address": "8DfHuYFv7VQ6wgcGtVDN2vtFn5ezF52hHNtPWYcqm8hU", "label": "",
    "distinctRecipients": 1293, "recipientsCapped": true,
    "paymentsToWallet": 1, "medianDaysBetween": null, "fundedByWallet": false
  }],
  "totals": { "value": "4404.61", "count": 1 },
  "anchorCluster": "devnet",
  "request": { "id": "Y5VhexwYeqUJYAhbdwm6YH", "label": "Loan application", "minMonthly": "3000.00", "windowDays": 30 }
}
```

Its anchor: signature `3i3hhAzT…kuHGr` over `Docket statement v1 / Wallet / Hash / Issued`, and the devnet memo [`4gk8C88q…oCHh`](https://explorer.solana.com/tx/4gk8C88qSadueCDW5gYZWSuL9uYJphmskFhEcRtKBSU4dviQ14o3woPM6DwUcdTDX2x3uC1BshSx741PHjFdoCHh?cluster=devnet) holding `docket:v1:b000f9e79c727b78d5e8ee5b21b4b0dd59880bb022d5ffa19b6a29f8e07b1496`. The value is 2.7 × 1631.33709201 = 4,404.61, at CoinGecko's 13:00 UTC point for the payment that landed at 13:46.

## Issuing: what the server checks before storing
`lib/server/issue.ts`, in order. A statement is stored only when all six pass.
1. The SHA-256 of the exact body received matches the hash the wallet signed, so an amount changed after signing is rejected.
2. The statement's shape: every value is amount × price, the total re-adds, payer cadences match their receipts (`lib/statement-check.ts`).
3. The issue time is within 30 minutes of now, and the statement isn't already stored (409).
4. If it answers a request: the stored request says exactly the same, in the same currency, and the period ends on the issue day.
5. The devnet memo succeeded, was signed by the wallet, and holds `docket:v1:{hash}`.
6. Every receipt's transaction on mainnet succeeded and moved that amount, at that time, from that payer to this wallet.

It then writes `statements/{hash}.json` and `anchors/{hash}.json` to Vercel Blob, and records the answer to the request if there is one.

## Verifying: the checks and the verdict
`lib/server/verify.ts` streams each check as newline-delimited JSON (`/api/verify/{hash}`), and the page draws it as it arrives.

| Check | Source | Part of the verdict |
|---|---|---|
| The stored content hashes to the id | Storage | Yes; a mismatch stops at once |
| The signature matches the wallet | ed25519 | Yes |
| The memo holds the fingerprint and was signed by the wallet | Solana devnet | Yes |
| The request it answers still says the same | Storage | Yes, when there is one |
| Each receipt: on Solana, in CoinGecko's transfers (tokens), re-priced at its hour | Solana mainnet, CoinGecko | Yes |
| The totals re-add | The statement | Yes |
| Payer checks, recomputed now | CoinGecko, Solana | No: Docket's analysis |
| Lines that look like spam | CoinGecko, Solana | No: Docket's analysis |

| Verdict | When |
|---|---|
| **Verified** | Every check passes |
| **Verified with notes** | Every check passes, and a price CoinGecko revised since issue is within 0.5%; both values are shown |
| **Not verified** | A check doesn't match; the line is named, e.g. "Receipt #2: the transaction paid a different wallet" |

Each rule has a unit test in `tests/verify.test.ts`.

## Income requests
A request is stored once under a random id (`requests/{id}.json`) with a label, a currency, a monthly minimum and a window of 30, 60 or 90 days. The earner's link fixes the statement's period (the window, ending on the day it's issued) and currency. The statement carries the request, so it's hashed and signed with it. The server accepts it only if it matches the stored request, then records the answer (`answers/{id}/{hash}.json`), which the reader's request page picks up. "Meets" means the average per 30 days is at or above the minimum; each 30-day block is shown too.

## Spam check
A transfer below 0.01 USDC/USDT or 0.0001 SOL is dust. A payer whose address has the same first and last 4 characters as an address the wallet knows (itself, an address it paid in 180 days, or another payer) is a lookalike, the pattern of address poisoning. Both are set aside on the receipts screen with the reason, and can still be ticked. The verify page recomputes the check; it's Docket's analysis and not part of the verdict.

## Start here
`lib/statement.ts` → `lib/server/issue.ts` → `lib/server/verify.ts` → `lib/server/receipts.ts` → `lib/compare.ts` → `lib/request.ts` → `lib/spam.ts`.

## Code layout
| Folder | What's in it |
|---|---|
| `app/` | Screens (`page.tsx` home, `receipts`, `review`, `issued/[id]`, `v/[id]`, `v/[id]/compare`; `ask` and `ask/[id]` are the reader's request pages, `r/[id]` the link the earner opens) and API routes (`app/api/`) |
| `components/` | Wall, payer card, statement, wallet connect, QR, address diff, requirement panel |
| `lib/` | Rules shared by browser and server: statement format, decimals, signature, PDF, compare, requests, spam check, currency switch |
| `lib/server/` | Server-only adapters: CoinGecko, Solana RPC, Blob storage, requests, issue and verify |
| `lib/client/` | Browser state (the draft statement), API calls, signing and anchoring |
| `tests/` | Unit tests; `tests/fixtures/` holds one recorded CoinGecko response and the earlier sample statement (public data), used to prove old statements hash the same |

Comment tags: SC1–SC9 are the screens (home, receipts, review, issued, verify, compare, ask, request, answer). F1–F17 are features: connect, receipts, pick, valuation, payer check, issue, PDF, verify, compare, attribution, preview, sample, privacy notice, a second currency column (superseded by F17), spam guard, income requests, currency switch.

## Tech stack
Next.js 16 (App Router), React 19 and TypeScript · CoinGecko Pro API · `@solana/web3.js` 1.99 and `@solana/wallet-adapter-react` (Wallet Standard), SPL Memo · Vercel Blob · `pdf-lib`, `qrcode` and `pdfjs-dist` (PDFs built and read in the browser) · `tweetnacl`, `bs58` · Vitest.

## Demo walkthrough
**Video:** [the request flow end to end, on YouTube](https://youtu.be/kf24QQhs_yY). Jump to: 0:32 the lender asks for proof of income · 1:38 signing and anchoring on Solana · 2:15 the lender checks it · 2:55 comparing a PDF copy.

**Golden path:** connect a wallet → tick the receipts that are income → review, confirm the privacy notice, sign and approve the devnet memo → download the PDF and scan its QR: **Verified** → edit one amount in a PDF editor and upload it under **Compare your copy**: that line is flagged.

**With a request:** a reader creates a request at `/ask` and sends its link → the earner opens it, connects and ticks income while the bars show the average against the minimum → issues → the reader's request page shows **Answered** within 10 seconds → **Check it** opens the verify page with the result against the request.

// F8: re-check an issued statement from public data. Recompute the hash, check the wallet's
// signature and the devnet memo, confirm every receipt on Solana and in CoinGecko's transfers,
// re-price every line, re-add the totals and recompute the payer checks and the spam check (F15).
// Never green on an incomplete run.
import { canonical, memoText, sha256Hex, signedMessage, type Anchor, type Statement } from "../statement";
import { verifyWalletSignature } from "../signature";
import { add, relDiff } from "../decimal";
import { DRIFT_TOLERANCE, type VerifyEvent, type Verdict } from "../verify-types";
import { confirmMemo, confirmReceipt, type ReceiptCheck } from "./solana";
import { splReceipts } from "./receipts";
import { valueReceipts } from "./valuation";
import { payerFacts, walletOutflows } from "./payers";
import { isFlagged, spamFlags } from "../spam";
import { sameRequest, type IncomeRequest } from "../request";
import { periodBounds } from "../period";
import { UpstreamError } from "./upstream";
import { ConfigError } from "./env";

export interface VerifyDeps {
  load: (id: string) => Promise<{ statement: Statement; anchor: Anchor } | null>;
  confirmMemo: typeof confirmMemo;
  confirmReceipt: typeof confirmReceipt;
  splReceipts: typeof splReceipts;
  valueReceipts: typeof valueReceipts;
  payerFacts: typeof payerFacts;
  walletOutflows: typeof walletOutflows;
  loadRequest: (id: string) => Promise<IncomeRequest | null>;
}

const RECEIPT_REASON: Record<Exclude<ReceiptCheck, { ok: true }>["reason"], string> = {
  "not-found": "transaction not found on Solana",
  failed: "the transaction failed on Solana",
  "wrong-wallet": "the transaction paid a different wallet",
  "amount-mismatch": "the amount or payer doesn't match the transaction",
  "wrong-time": "the time doesn't match the transaction",
};

function sourceName(e: unknown): string {
  if (e instanceof UpstreamError) return e.source === "coingecko" ? "CoinGecko" : e.source === "storage" ? "storage" : "Solana RPC";
  if (e instanceof ConfigError) return "configuration";
  return "a data source";
}

export async function* verifyStatement(id: string, deps: VerifyDeps): AsyncGenerator<VerifyEvent> {
  let loaded: { statement: Statement; anchor: Anchor } | null;
  try {
    loaded = await deps.load(id);
  } catch (e) {
    yield { type: "report", verdict: "incomplete", reason: `Couldn't finish checking: ${sourceName(e)} unavailable` };
    return;
  }
  if (!loaded) {
    yield { type: "report", verdict: "not-verified", reason: "No statement with this code" };
    return;
  }
  const { statement: s, anchor } = loaded;
  yield { type: "start", receipts: s.receipts.length };

  let failed: string | null = null;
  let incomplete: string | null = null;
  let notes = false;
  const fail = (reason: string) => {
    failed ??= reason;
  };

  // 1. The stored content must be exactly what was hashed, signed and anchored.
  const hash = await sha256Hex(canonical(s));
  if (hash !== id || anchor.hash !== id) {
    yield { type: "check", id: "hash", state: "fail", detail: "content doesn't match the anchored hash" };
    yield { type: "report", verdict: "not-verified", reason: "content doesn't match the anchored hash" };
    return;
  }
  yield { type: "check", id: "hash", state: "pass" };

  // 2. Signed by the wallet that issued it.
  const sigOk = verifyWalletSignature(signedMessage(s.wallet, hash, s.issuedAt), anchor.signature, s.wallet);
  yield { type: "check", id: "signature", state: sigOk ? "pass" : "fail", detail: sigOk ? undefined : "signature does not match the wallet" };
  if (!sigOk) fail("signature does not match the wallet");

  // 3. The memo on devnet holds the hash and was signed by the wallet.
  try {
    const m = await deps.confirmMemo(anchor.memoTx, s.wallet, memoText(hash));
    yield { type: "check", id: "anchor", state: m.ok ? "pass" : "fail", detail: m.ok ? undefined : `memo: ${m.reason}` };
    if (!m.ok) fail("the memo on Solana doesn't hold this statement's fingerprint");
  } catch (e) {
    incomplete ??= `Couldn't finish checking: ${sourceName(e)} unavailable`;
    yield { type: "check", id: "anchor", state: "error", detail: `${sourceName(e)} unavailable` };
  }

  // 3b. F16: the request this statement answers still says the same (it's part of the signed content).
  if (s.request) {
    try {
      const stored = await deps.loadRequest(s.request.id);
      const ok = !!stored && sameRequest(s.request, s.currency, stored);
      yield { type: "check", id: "request", state: ok ? "pass" : "fail", detail: ok ? undefined : "the request it answers doesn't match" };
      if (!ok) fail("the request this statement answers doesn't match");
    } catch (e) {
      incomplete ??= `Couldn't finish checking: ${sourceName(e)} unavailable`;
      yield { type: "check", id: "request", state: "error", detail: `${sourceName(e)} unavailable` };
    }
  }

  // 4. Every receipt: on Solana (RPC), in CoinGecko's transfers (tokens), and re-priced.
  const { fromMs, toMs } = periodBounds(s.period.from, s.period.to);
  let cgTx: Set<string> | null = null;
  let cgError: string | null = null;
  if (s.receipts.some((r) => r.asset !== "SOL")) {
    try {
      cgTx = new Set((await deps.splReceipts(s.wallet, fromMs, toMs)).receipts.map((r) => `${r.txHash}|${r.asset}|${r.from}|${r.amount}`));
    } catch (e) {
      cgError = `${sourceName(e)} unavailable`;
    }
  }
  let prices: Awaited<ReturnType<typeof valueReceipts>> | null = null;
  let priceError: string | null = null;
  try {
    prices = await deps.valueReceipts(s.receipts, s.currency, { fresh: true });
  } catch (e) {
    priceError = `${sourceName(e)} unavailable`;
  }

  for (const r of s.receipts) {
    let onChain: ReceiptCheck;
    try {
      onChain = await deps.confirmReceipt(r, s.wallet);
    } catch (e) {
      incomplete ??= `Couldn't finish checking: ${sourceName(e)} unavailable`;
      yield { type: "receipt", n: r.n, state: "error", at: "chain", detail: `${sourceName(e)} unavailable` };
      continue;
    }
    if (!onChain.ok) {
      fail(`Receipt #${r.n}: ${RECEIPT_REASON[onChain.reason]}`);
      yield { type: "receipt", n: r.n, state: "fail", at: "chain", detail: RECEIPT_REASON[onChain.reason] };
      continue;
    }
    if (r.asset !== "SOL") {
      if (cgError) {
        incomplete ??= `Couldn't finish checking: ${cgError}`;
        yield { type: "receipt", n: r.n, state: "error", at: "transfers", detail: cgError };
        continue;
      }
      if (!cgTx!.has(`${r.txHash}|${r.asset}|${r.from}|${r.amount}`)) {
        fail(`Receipt #${r.n}: not in CoinGecko's transfers for this wallet`);
        yield { type: "receipt", n: r.n, state: "fail", at: "transfers", detail: "not in CoinGecko's transfers for this wallet" };
        continue;
      }
    }
    if (priceError || !prices) {
      incomplete ??= `Couldn't finish checking: ${priceError ?? "CoinGecko unavailable"}`;
      yield { type: "receipt", n: r.n, state: "error", at: "price", detail: priceError ?? "CoinGecko unavailable" };
      continue;
    }
    const p = prices[r.n - 1];
    if (!p) {
      fail(`Receipt #${r.n}: CoinGecko has no price for this hour`);
      yield { type: "receipt", n: r.n, state: "fail", at: "price", detail: "CoinGecko has no price for this hour" };
      continue;
    }
    if (p.value === r.value) {
      yield { type: "receipt", n: r.n, state: "pass" };
    } else {
      const drift = relDiff(p.value, r.value);
      if (drift <= DRIFT_TOLERANCE) {
        notes = true;
        yield { type: "receipt", n: r.n, state: "note", at: "price", stated: r.value, now: p.value, drift };
      } else {
        fail(`Receipt #${r.n}: the value doesn't match CoinGecko's price for that hour`);
        yield { type: "receipt", n: r.n, state: "fail", at: "price", detail: "value doesn't match CoinGecko's price for that hour", stated: r.value, now: p.value, drift };
      }
    }
  }

  // 5. Totals re-added from the lines.
  const reAdded = add(s.receipts.map((r) => r.value), 2);
  const totalsOk = reAdded === s.totals.value && s.totals.count === s.receipts.length;
  yield { type: "check", id: "totals", state: totalsOk ? "pass" : "fail" };
  if (!totalsOk) fail("the total doesn't add up");

  // 6. Payer checks recomputed now (Docket's analysis; shown, not part of the verdict).
  for (const p of s.payers) {
    try {
      const f = await deps.payerFacts(p.address, s.wallet, true);
      yield { type: "payer", address: p.address, ...f };
    } catch {
      yield { type: "payer-error", address: p.address };
    }
  }

  // 7. Lines that look like spam (Docket's analysis; shown, not part of the verdict).
  try {
    const paid = await deps.walletOutflows(s.wallet);
    const flags = spamFlags(s.receipts, s.wallet, paid);
    yield {
      type: "lines",
      flagged: s.receipts.flatMap((r, i) => (isFlagged(flags[i]) ? [{ n: r.n, dust: flags[i].dust, lookalike: flags[i].lookalike }] : [])),
    };
  } catch {
    yield { type: "lines-error" };
  }

  let verdict: Verdict;
  let reason: string | undefined;
  if (failed) {
    verdict = "not-verified";
    reason = failed;
  } else if (incomplete) {
    verdict = "incomplete";
    reason = incomplete;
  } else if (notes) {
    verdict = "notes";
    reason = "price source updated since issue";
  } else verdict = "verified";
  yield { type: "report", verdict, reason };
}

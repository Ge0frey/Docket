// F6: accept an issued statement only when every check passes, then store it under its hash.
import { checkStatementShape } from "../statement-check";
import { canonical, memoText, sha256Hex, signedMessage, SOLANA_ADDRESS_RE, type Anchor, type Statement } from "../statement";
import { verifyWalletSignature } from "../signature";
import { confirmMemo, confirmReceipt } from "./solana";
import { getJson, putJson } from "./store";
import { loadRequest, recordAnswer } from "./requests";
import { sameRequest } from "../request";

export type IssueResult =
  | { ok: true; id: string }
  | { ok: false; status: 400 | 409 | 422; error: string; id?: string };

const REASON: Record<string, string> = {
  "not-found": "transaction not found on Solana",
  failed: "transaction failed on Solana",
  "wrong-wallet": "transaction didn't pay this wallet",
  "amount-mismatch": "amount or payer doesn't match the transaction",
  "wrong-time": "time doesn't match the transaction",
  "wrong-signer": "memo transaction wasn't signed by this wallet",
  "wrong-memo": "memo doesn't hold this statement's fingerprint",
};

export async function issueStatement(body: { statement?: unknown; signature?: unknown; memoTx?: unknown }): Promise<IssueResult> {
  const raw = body.statement as { wallet?: unknown; issuedAt?: unknown } | undefined;
  if (!raw || typeof raw !== "object" || typeof raw.wallet !== "string" || !SOLANA_ADDRESS_RE.test(raw.wallet) || typeof raw.issuedAt !== "string") {
    return { ok: false, status: 400, error: "statement missing" };
  }
  if (typeof body.signature !== "string" || typeof body.memoTx !== "string" || !/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(body.memoTx)) {
    return { ok: false, status: 400, error: "signature and memo transaction are required" };
  }
  // The signature covers the exact content received: any edit after signing fails here.
  const hash = await sha256Hex(canonical(body.statement));
  if (!verifyWalletSignature(signedMessage(raw.wallet, hash, raw.issuedAt), body.signature, raw.wallet)) {
    return { ok: false, status: 422, error: "signature does not match" };
  }
  const shape = checkStatementShape(body.statement);
  if (!shape.ok) return { ok: false, status: 422, error: shape.error };
  const s: Statement = shape.statement;
  const issued = Date.parse(s.issuedAt);
  if (Math.abs(Date.now() - issued) > 30 * 60_000) return { ok: false, status: 422, error: "issue time is too far from now" };
  if (await getJson<Statement>(`statements/${hash}.json`)) return { ok: false, status: 409, error: "already issued", id: hash };

  // F16: a statement that answers a request must say exactly what the stored request says, and
  // cover the requested days up to the day it's issued.
  if (s.request) {
    const stored = await loadRequest(s.request.id);
    if (!stored || !sameRequest(s.request, s.currency, stored)) return { ok: false, status: 422, error: "doesn't match the request it answers" };
    const issuedDay = Date.parse(s.issuedAt.slice(0, 10) + "T00:00:00Z");
    const lag = (issuedDay - Date.parse(s.period.to + "T00:00:00Z")) / 86_400_000;
    if (lag < 0 || lag > 1) return { ok: false, status: 422, error: "the period must end on the day it's issued" };
  }

  const memo = await confirmMemo(body.memoTx, s.wallet, memoText(hash));
  if (!memo.ok) return { ok: false, status: 422, error: `anchor: ${REASON[memo.reason]}` };

  for (const r of s.receipts) {
    const c = await confirmReceipt(r, s.wallet);
    if (!c.ok) return { ok: false, status: 422, error: `receipt #${r.n}: ${REASON[c.reason]}` };
  }

  const anchor: Anchor = { hash, signature: body.signature, memoTx: body.memoTx, cluster: "devnet", confirmedAt: memo.confirmedAt };
  await putJson(`statements/${hash}.json`, s);
  await putJson(`anchors/${hash}.json`, anchor);
  if (s.request) {
    try {
      await recordAnswer(s.request.id, hash, s.issuedAt);
    } catch {
      // The statement is issued and verifiable; only the request page's "answered" notice is missed.
      console.error("[storage] couldn't record the answer to a request");
    }
  }
  return { ok: true, id: hash };
}

export async function loadStatement(id: string): Promise<{ statement: Statement; anchor: Anchor } | null> {
  const [statement, anchor] = await Promise.all([getJson<Statement>(`statements/${id}.json`), getJson<Anchor>(`anchors/${id}.json`)]);
  if (!statement || !anchor) return null;
  return { statement, anchor };
}

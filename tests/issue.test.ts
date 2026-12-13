import { describe, it, expect } from "vitest";
import nacl from "tweetnacl";
import bs58 from "bs58";
import { buildStatement, signedMessage, statementHash, type Statement } from "@/lib/statement";
import { checkStatementShape } from "@/lib/statement-check";
import { issueStatement } from "@/lib/server/issue";

const sig64 = () => bs58.encode(nacl.randomBytes(64));
const addr = () => bs58.encode(nacl.sign.keyPair().publicKey);

function statement(wallet: string, payer: string): Statement {
  const now = new Date();
  const iso = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, "Z");
  const t1 = new Date(now.getTime() - 40 * 86_400_000);
  const t2 = new Date(now.getTime() - 10 * 86_400_000);
  const from = new Date(now.getTime() - 60 * 86_400_000).toISOString().slice(0, 10);
  return buildStatement({
    wallet,
    period: { from, to: now.toISOString().slice(0, 10) },
    currency: "ngn",
    issuedAt: iso(now),
    lines: [
      { txHash: sig64(), asset: "USDC", amount: "850.000000", from: payer, blockTime: iso(t1), priceAt: iso(new Date(t1.getTime() - 60_000)), price: "1528.41000000", value: "1299148.50" },
      { txHash: sig64(), asset: "USDC", amount: "850.000000", from: payer, blockTime: iso(t2), priceAt: iso(new Date(t2.getTime() - 60_000)), price: "1531.20000000", value: "1301520.00" },
    ],
    payers: [{ address: payer, label: "Bounties", distinctRecipients: 412, recipientsCapped: false, paymentsToWallet: 2, medianDaysBetween: 30, fundedByWallet: false }],
  });
}

describe("statement shape", () => {
  it("accepts a consistent statement", () => {
    expect(checkStatementShape(statement(addr(), addr())).ok).toBe(true);
  });
  it("rejects a value that isn't amount × price, and a wrong total", () => {
    const s = statement(addr(), addr());
    const a = structuredClone(s);
    a.receipts[0].value = "1399148.50";
    expect(checkStatementShape(a)).toEqual({ ok: false, error: "receipt #1: value doesn't equal amount × price" });
    const b = structuredClone(s);
    b.totals.value = "1.00";
    expect(checkStatementShape(b)).toEqual({ ok: false, error: "total doesn't add up" });
  });
  it("rejects a payer cadence that doesn't match its receipts", () => {
    const s = statement(addr(), addr());
    s.payers[0].medianDaysBetween = 7;
    expect(checkStatementShape(s).ok).toBe(false);
  });
});

describe("issue (F6.2)", () => {
  it("returns 422 'signature does not match' when an amount is altered after signing", async () => {
    const kp = nacl.sign.keyPair();
    const wallet = bs58.encode(kp.publicKey);
    const s = statement(wallet, addr());
    const msg = signedMessage(wallet, await statementHash(s), s.issuedAt);
    const signature = bs58.encode(nacl.sign.detached(new TextEncoder().encode(msg), kp.secretKey));

    const altered = structuredClone(s);
    altered.receipts[1].amount = "950.000000";
    const r = await issueStatement({ statement: altered, signature, memoTx: sig64() });
    expect(r).toEqual({ ok: false, status: 422, error: "signature does not match" });
  });
});

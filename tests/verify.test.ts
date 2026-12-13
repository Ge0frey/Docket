// F8 verdict rules with injected data sources (the live sources are exercised in tests/live).
import { describe, it, expect } from "vitest";
import nacl from "tweetnacl";
import bs58 from "bs58";
import { buildStatement, signedMessage, statementHash, type Anchor, type Statement } from "@/lib/statement";
import { verifyStatement, type VerifyDeps } from "@/lib/server/verify";
import { UpstreamError } from "@/lib/server/upstream";
import type { VerifyEvent } from "@/lib/verify-types";

const sig64 = () => bs58.encode(nacl.randomBytes(64));

async function issued() {
  const kp = nacl.sign.keyPair();
  const wallet = bs58.encode(kp.publicKey);
  const payer = bs58.encode(nacl.sign.keyPair().publicKey);
  const s = buildStatement({
    wallet,
    period: { from: "2026-10-01", to: "2026-12-12" },
    currency: "ngn",
    issuedAt: "2026-12-12T10:00:00Z",
    lines: [
      { txHash: sig64(), asset: "USDC", amount: "850.000000", from: payer, blockTime: "2026-10-28T14:03:55Z", priceAt: "2026-10-28T14:00:00Z", price: "1528.41000000", value: "1299148.50" },
      { txHash: sig64(), asset: "SOL", amount: "2.100000000", from: payer, blockTime: "2026-11-28T11:05:00Z", priceAt: "2026-11-28T11:00:00Z", price: "199872.40000000", value: "419732.04" },
    ],
    payers: [{ address: payer, label: "Bounties", distinctRecipients: 30, recipientsCapped: false, paymentsToWallet: 2, medianDaysBetween: 31, fundedByWallet: false }],
  });
  const hash = await statementHash(s);
  const signature = bs58.encode(nacl.sign.detached(new TextEncoder().encode(signedMessage(wallet, hash, s.issuedAt)), kp.secretKey));
  const anchor: Anchor = { hash, signature, memoTx: sig64(), cluster: "devnet", confirmedAt: "2026-12-12T10:00:30Z" };
  return { s, hash, anchor };
}

function deps(s: Statement, anchor: Anchor, over: Partial<VerifyDeps> = {}): VerifyDeps {
  return {
    load: async () => ({ statement: s, anchor }),
    confirmMemo: async () => ({ ok: true, confirmedAt: anchor.confirmedAt }),
    confirmReceipt: async () => ({ ok: true }),
    splReceipts: async () => ({ receipts: s.receipts.filter((r) => r.asset !== "SOL").map((r) => ({ ...r, source: "coingecko" as const })), capped: false }),
    valueReceipts: async (rs) =>
      rs.map((r) => {
        const l = s.receipts.find((x) => x.txHash === r.txHash)!;
        return { priceAt: l.priceAt, price: l.price, value: l.value };
      }),
    payerFacts: async () => ({ distinctRecipients: 30, recipientsCapped: false, fundedByWallet: false }),
    walletOutflows: async () => new Set<string>(),
    loadRequest: async () => null,
    ...over,
  };
}

async function run(id: string, d: VerifyDeps): Promise<VerifyEvent[]> {
  const out: VerifyEvent[] = [];
  for await (const e of verifyStatement(id, d)) out.push(e);
  return out;
}
const report = (ev: VerifyEvent[]) => ev[ev.length - 1] as Extract<VerifyEvent, { type: "report" }>;

describe("verify (F8)", () => {
  it("an untouched statement is Verified with every check passing (F8.1 rule)", async () => {
    const { s, hash, anchor } = await issued();
    const ev = await run(hash, deps(s, anchor));
    expect(report(ev)).toEqual({ type: "report", verdict: "verified", reason: undefined });
    expect(ev.filter((e) => e.type === "check" || e.type === "receipt").every((e) => (e as { state: string }).state === "pass")).toBe(true);
    expect(ev.filter((e) => e.type === "receipt")).toHaveLength(2);
  });

  it("a stored statement edited after issue is Not verified on the hash (F8.2)", async () => {
    const { s, hash, anchor } = await issued();
    const edited = structuredClone(s);
    edited.receipts[0].value = "1399148.50";
    const ev = await run(hash, deps(edited, anchor));
    expect(report(ev)).toEqual({ type: "report", verdict: "not-verified", reason: "content doesn't match the anchored hash" });
  });

  it("a receipt whose transaction paid a different wallet fails and is named (F8.3 rule)", async () => {
    const { s, hash, anchor } = await issued();
    const ev = await run(hash, deps(s, anchor, { confirmReceipt: async (r) => (r.asset === "SOL" ? { ok: false, reason: "wrong-wallet" } : { ok: true }) }));
    expect(report(ev)).toEqual({ type: "report", verdict: "not-verified", reason: "Receipt #2: the transaction paid a different wallet" });
    expect(ev).toContainEqual({ type: "receipt", n: 2, state: "fail", at: "chain", detail: "the transaction paid a different wallet" });
  });

  it("a price revised within 0.5% gives Verified with notes, showing both values", async () => {
    const { s, hash, anchor } = await issued();
    const ev = await run(hash, deps(s, anchor, {
      valueReceipts: async () => [{ priceAt: "2026-10-28T14:00:00Z", price: "1529.00000000", value: "1299650.00" }, { priceAt: "2026-11-28T11:00:00Z", price: "199872.40000000", value: "419732.04" }],
    }));
    expect(report(ev).verdict).toBe("notes");
    const note = ev.find((e) => e.type === "receipt" && e.n === 1) as Extract<VerifyEvent, { type: "receipt" }>;
    expect(note).toMatchObject({ state: "note", stated: "1299148.50", now: "1299650.00" });
  });

  it("a revision beyond 0.5% is a mismatch", async () => {
    const { s, hash, anchor } = await issued();
    const ev = await run(hash, deps(s, anchor, {
      valueReceipts: async () => [{ priceAt: "x", price: "1600.00000000", value: "1360000.00" }, { priceAt: "y", price: "199872.40000000", value: "419732.04" }],
    }));
    expect(report(ev).verdict).toBe("not-verified");
  });

  it("never gives a green verdict when a source is down", async () => {
    const { s, hash, anchor } = await issued();
    const ev = await run(hash, deps(s, anchor, { valueReceipts: async () => { throw new UpstreamError("coingecko", "down"); } }));
    expect(report(ev)).toEqual({ type: "report", verdict: "incomplete", reason: "Couldn't finish checking: CoinGecko unavailable" });
  });

  it("an unknown code is reported", async () => {
    const { s, anchor } = await issued();
    const ev = await run("0".repeat(64), deps(s, anchor, { load: async () => null }));
    expect(report(ev)).toEqual({ type: "report", verdict: "not-verified", reason: "No statement with this code" });
  });

  it("reports lines that look like spam without changing the verdict (F15)", async () => {
    const { s, hash, anchor } = await issued();
    const payer = s.receipts[0].from;
    const known = payer.slice(0, 4) + "9".repeat(36) + payer.slice(-4);
    const ev = await run(hash, deps(s, anchor, { walletOutflows: async () => new Set([known]) }));
    const lines = ev.find((e) => e.type === "lines") as Extract<VerifyEvent, { type: "lines" }>;
    expect(lines.flagged.map((f) => f.n)).toEqual([1, 2]);
    expect(lines.flagged[0].lookalike).toEqual({ address: known, kind: "paid" });
    expect(report(ev).verdict).toBe("verified");
  });

  it("a failed spam check is reported, and the verdict still stands (F15)", async () => {
    const { s, hash, anchor } = await issued();
    const ev = await run(hash, deps(s, anchor, { walletOutflows: async () => { throw new UpstreamError("coingecko", "down"); } }));
    expect(ev.some((e) => e.type === "lines-error")).toBe(true);
    expect(report(ev).verdict).toBe("verified");
  });
});

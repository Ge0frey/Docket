// F16: income requests: input checks, 30-day blocks, the requirement, the statement binding, and
// the issue and verify checks against the stored request.
import { describe, it, expect, vi, beforeEach } from "vitest";
import nacl from "tweetnacl";
import bs58 from "bs58";
import { readFileSync } from "node:fs";
import { buildStatement, statementHash, signedMessage, type Statement } from "@/lib/statement";
import { checkStatementShape } from "@/lib/statement-check";
import { checkRequestInput, cleanLabel, requestPeriod, requirementResult, sameRequest, REQUEST_VERSION, type IncomeRequest } from "@/lib/request";
import { cmpDec, divInt } from "@/lib/decimal";

const stored = new Map<string, unknown>();
vi.mock("@/lib/server/store", () => ({
  getJson: async (p: string) => stored.get(p) ?? null,
  putJson: async (p: string, d: unknown) => void stored.set(p, d),
  listPaths: async (prefix: string) => [...stored.keys()].filter((k) => k.startsWith(prefix)).map((pathname) => ({ pathname, uploadedAt: "2026-12-13T10:00:00.000Z" })),
}));
vi.mock("@/lib/server/solana", () => ({
  confirmMemo: async () => ({ ok: true, confirmedAt: "2026-12-13T10:00:30Z" }),
  confirmReceipt: async () => ({ ok: true }),
}));
const { issueStatement } = await import("@/lib/server/issue");
const { verifyStatement } = await import("@/lib/server/verify");
const { createRequest, listAnswers } = await import("@/lib/server/requests");

const sig64 = () => bs58.encode(nacl.randomBytes(64));
const iso = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, "Z");

describe("request input (F16)", () => {
  it("accepts a clean request and normalises the minimum", () => {
    expect(checkRequestInput({ label: "  Flat 3B   application ", currency: "ngn", minMonthly: "400,000", windowDays: 60 })).toEqual({
      ok: true,
      value: { label: "Flat 3B application", currency: "ngn", minMonthly: "400000.00", windowDays: 60 },
    });
  });
  it("rejects a missing label, a zero or malformed minimum, an unknown currency and other windows", () => {
    expect(checkRequestInput({ label: " ", currency: "ngn", minMonthly: "1", windowDays: 30 }).ok).toBe(false);
    expect(checkRequestInput({ label: "A", currency: "ngn", minMonthly: "0", windowDays: 30 }).ok).toBe(false);
    expect(checkRequestInput({ label: "A", currency: "ngn", minMonthly: "1.234", windowDays: 30 }).ok).toBe(false);
    expect(checkRequestInput({ label: "A", currency: "jpy", minMonthly: "1", windowDays: 30 }).ok).toBe(false);
    expect(checkRequestInput({ label: "A", currency: "ngn", minMonthly: "1", windowDays: 45 }).ok).toBe(false);
  });
  it("strips control and bidi-override characters from labels and caps them at 60", () => {
    expect(cleanLabel("Flat" + String.fromCharCode(0x202e) + "3B" + String.fromCharCode(0x0007))).toBe("Flat 3B");
    expect(cleanLabel("x".repeat(100))).toHaveLength(60);
  });
});

describe("decimal helpers", () => {
  it("compares and divides exactly, rounding half away from zero once", () => {
    expect(cmpDec("400000.00", "400000")).toBe(0);
    expect(cmpDec("399999.99", "400000.00")).toBe(-1);
    expect(divInt("100.00", 3, 2)).toBe("33.33");
    expect(divInt("0.05", 2, 2)).toBe("0.03");
    expect(divInt("862400.00", 2, 2)).toBe("431200.00");
  });
});

describe("requirement (F16)", () => {
  const period = requestPeriod(60, new Date("2026-12-13T12:00:00Z"));
  it("covers the last 60 days ending today", () => {
    expect(period).toEqual({ from: "2026-10-15", to: "2026-12-13" });
  });
  it("splits the window into 30-day blocks counted back from the end, oldest first", () => {
    const r = requirementResult(period, [
      { blockTime: "2026-10-15T00:00:01Z", value: "100.00" }, // first day of block 1
      { blockTime: "2026-11-13T23:59:59Z", value: "200.00" }, // last day of block 1
      { blockTime: "2026-11-14T00:00:00Z", value: "500.00" }, // first day of block 2
    ], { minMonthly: "300.00", windowDays: 60 });
    expect(r.blocks.map((b) => [b.from, b.to, b.value, b.below])).toEqual([
      ["2026-10-15", "2026-11-13", "300.00", false],
      ["2026-11-14", "2026-12-13", "500.00", false],
    ]);
    expect(r.average).toBe("400.00");
    expect(r.meets).toBe(true);
  });
  it("meets at exactly the minimum, not below it", () => {
    const line = (v: string) => [{ blockTime: "2026-12-01T00:00:00Z", value: v }];
    const p30 = requestPeriod(30, new Date("2026-12-13T12:00:00Z"));
    expect(requirementResult(p30, line("400000.00"), { minMonthly: "400000.00", windowDays: 30 }).meets).toBe(true);
    expect(requirementResult(p30, line("399999.99"), { minMonthly: "400000.00", windowDays: 30 }).meets).toBe(false);
  });
  it("an average can meet the minimum while one block is below it", () => {
    const r = requirementResult(period, [
      { blockTime: "2026-10-20T00:00:00Z", value: "100.00" },
      { blockTime: "2026-12-01T00:00:00Z", value: "700.00" },
    ], { minMonthly: "400.00", windowDays: 60 });
    expect(r.meets).toBe(true);
    expect(r.blocks.map((b) => b.below)).toEqual([true, false]);
  });
});

describe("the statement binds the request (F16)", () => {
  it("a statement without a request hashes exactly as before: the real sample keeps its id", async () => {
    const sample = JSON.parse(readFileSync(new URL("./fixtures/sample-statement-6722b6ae.json", import.meta.url), "utf8")) as Statement;
    expect(await statementHash(sample)).toBe("6722b6aefaa78e76c8f280ea6f8f41217480195439548403c7064fc0ef249e4a");
    const rebuilt = buildStatement({ wallet: sample.wallet, period: sample.period, currency: sample.currency, issuedAt: sample.issuedAt, lines: sample.receipts, payers: sample.payers });
    expect("request" in rebuilt).toBe(false);
    expect(await statementHash(rebuilt)).toBe("6722b6aefaa78e76c8f280ea6f8f41217480195439548403c7064fc0ef249e4a");
  });

  it("the request changes the hash and must match the period", async () => {
    const s = statementWith(addr(), addr(), { id: "8xY3kq2vB7nR4mT9pL1wZs", label: "Flat 3B application", minMonthly: "400000.00", windowDays: 60 });
    expect(checkStatementShape(s).ok).toBe(true);
    const wrong = structuredClone(s);
    wrong.request!.windowDays = 30;
    expect(checkStatementShape(wrong)).toEqual({ ok: false, error: "period doesn't match the request" });
    const nul = { ...structuredClone(s), request: null } as unknown;
    expect(checkStatementShape(nul).ok).toBe(false);
  });
});

function addr() {
  return bs58.encode(nacl.sign.keyPair().publicKey);
}

function statementWith(wallet: string, payer: string, request?: Statement["request"], now = new Date()): Statement {
  const days = request?.windowDays ?? 60;
  const period = requestPeriod(days as 30 | 60 | 90, now);
  const t = new Date(now.getTime() - 5 * 86_400_000);
  return buildStatement({
    wallet,
    period,
    currency: "ngn",
    issuedAt: iso(now),
    lines: [{ txHash: sig64(), asset: "USDC", amount: "850.000000", from: payer, blockTime: iso(t), priceAt: iso(new Date(t.getTime() - 60_000)), price: "1528.41000000", value: "1299148.50" }],
    payers: [{ address: payer, label: "Bounties", distinctRecipients: 12, recipientsCapped: false, paymentsToWallet: 1, medianDaysBetween: null, fundedByWallet: false }],
    request,
  });
}

async function signed(s: Statement, kp: nacl.SignKeyPair) {
  const hash = await statementHash(s);
  return bs58.encode(nacl.sign.detached(new TextEncoder().encode(signedMessage(s.wallet, hash, s.issuedAt)), kp.secretKey));
}

describe("issue and verify against the stored request (F16)", () => {
  beforeEach(() => stored.clear());

  it("issues a statement that answers a stored request, and records the answer", async () => {
    const req = await createRequest({ label: "Flat 3B application", currency: "ngn", minMonthly: "400000.00", windowDays: 60 });
    const kp = nacl.sign.keyPair();
    const s = statementWith(bs58.encode(kp.publicKey), addr(), { id: req.id, label: req.label, minMonthly: req.minMonthly, windowDays: req.windowDays });
    const r = await issueStatement({ statement: s, signature: await signed(s, kp), memoTx: sig64() });
    expect(r.ok).toBe(true);
    const answers = await listAnswers(req.id);
    expect(answers.map((a) => a.hash)).toEqual([(r as { id: string }).id]);
  });

  it("rejects a statement whose request says less than the stored one", async () => {
    const req = await createRequest({ label: "Flat 3B application", currency: "ngn", minMonthly: "400000.00", windowDays: 60 });
    const kp = nacl.sign.keyPair();
    const s = statementWith(bs58.encode(kp.publicKey), addr(), { id: req.id, label: req.label, minMonthly: "40000.00", windowDays: 60 });
    const r = await issueStatement({ statement: s, signature: await signed(s, kp), memoTx: sig64() });
    expect(r).toEqual({ ok: false, status: 422, error: "doesn't match the request it answers" });
  });

  it("rejects a statement in another currency than the request, or answering an unknown request", async () => {
    const req = await createRequest({ label: "Visa", currency: "gbp", minMonthly: "2000.00", windowDays: 60 });
    const kp = nacl.sign.keyPair();
    const s = statementWith(bs58.encode(kp.publicKey), addr(), { id: req.id, label: req.label, minMonthly: req.minMonthly, windowDays: 60 });
    expect(await issueStatement({ statement: s, signature: await signed(s, kp), memoTx: sig64() })).toEqual({ ok: false, status: 422, error: "doesn't match the request it answers" });
    const unknown = statementWith(bs58.encode(kp.publicKey), addr(), { id: "8xY3kq2vB7nR4mT9pL1wZs", label: "Visa", minMonthly: "2000.00", windowDays: 60 });
    expect((await issueStatement({ statement: unknown, signature: await signed(unknown, kp), memoTx: sig64() })).ok).toBe(false);
  });

  it("verify checks the request: pass when it matches, fail when the stored one differs", async () => {
    const kp = nacl.sign.keyPair();
    const req: IncomeRequest = { version: REQUEST_VERSION, id: "8xY3kq2vB7nR4mT9pL1wZs", createdAt: "2026-12-12T09:00:00Z", label: "Flat 3B application", currency: "ngn", minMonthly: "400000.00", windowDays: 60 };
    const s = statementWith(bs58.encode(kp.publicKey), addr(), { id: req.id, label: req.label, minMonthly: req.minMonthly, windowDays: 60 });
    expect(sameRequest(s.request!, s.currency, req)).toBe(true);
    const hash = await statementHash(s);
    const anchor = { hash, signature: await signed(s, kp), memoTx: sig64(), cluster: "devnet" as const, confirmedAt: s.issuedAt };
    const deps = (loadRequest: () => Promise<IncomeRequest | null>) => ({
      load: async () => ({ statement: s, anchor }),
      confirmMemo: async () => ({ ok: true as const, confirmedAt: s.issuedAt }),
      confirmReceipt: async () => ({ ok: true as const }),
      splReceipts: async () => ({ receipts: s.receipts.map((r) => ({ ...r, source: "coingecko" as const })), capped: false }),
      valueReceipts: async () => s.receipts.map((r) => ({ priceAt: r.priceAt, price: r.price, value: r.value })),
      payerFacts: async () => ({ distinctRecipients: 12, recipientsCapped: false, fundedByWallet: false }),
      walletOutflows: async () => new Set<string>(),
      loadRequest,
    });
    const events = async (d: ReturnType<typeof deps>) => {
      const out = [];
      for await (const e of verifyStatement(hash, d)) out.push(e);
      return out;
    };
    const ok = await events(deps(async () => req));
    expect(ok.find((e) => e.type === "check" && e.id === "request")).toMatchObject({ state: "pass" });
    expect(ok[ok.length - 1]).toMatchObject({ verdict: "verified" });
    const bad = await events(deps(async () => ({ ...req, minMonthly: "500000.00" })));
    expect(bad.find((e) => e.type === "check" && e.id === "request")).toMatchObject({ state: "fail" });
    expect(bad[bad.length - 1]).toMatchObject({ verdict: "not-verified", reason: "the request this statement answers doesn't match" });
  });
});

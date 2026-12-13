import { describe, it, expect } from "vitest";
import nacl from "tweetnacl";
import bs58 from "bs58";
import { add, fixed, mul, fromBaseUnits, relDiff } from "@/lib/decimal";
import {
  buildStatement, canonical, statementHash, signedMessage, memoText, pickPrice, medianDaysBetween,
  cadencePhrase, HASH_RE, type Statement,
} from "@/lib/statement";
import { verifyWalletSignature } from "@/lib/signature";

describe("decimal", () => {
  it("fixes scale and rounds half away from zero", () => {
    expect(fixed("850", 6)).toBe("850.000000");
    expect(fixed("1.005", 2)).toBe("1.01");
    expect(fixed("1.004", 2)).toBe("1.00");
    expect(mul("850.000000", "1528.41000000", 2)).toBe("1299148.50");
    expect(mul("2.100000000", "199872.40000000", 2)).toBe("419732.04");
    expect(add(["1299148.50", "419732.04"], 2)).toBe("1718880.54");
    expect(fromBaseUnits("2100000000", 9)).toBe("2.100000000");
    expect(fromBaseUnits(5n, 6)).toBe("0.000005");
  });
  it("measures relative drift", () => {
    expect(relDiff("100.40", "100.00")).toBeCloseTo(0.004);
  });
});

function sample(wallet: string): Statement {
  return buildStatement({
    wallet,
    period: { from: "2026-06-01", to: "2026-11-30" },
    currency: "ngn",
    issuedAt: "2026-12-14T10:02:11Z",
    lines: [
      { txHash: "tx2", asset: "SOL", amount: "2.100000000", from: "payerB", blockTime: "2026-09-28T11:05:00Z", priceAt: "2026-09-28T11:00:00Z", price: "199872.40000000", value: "419732.04" },
      { txHash: "tx1", asset: "USDC", amount: "850.000000", from: "payerA", blockTime: "2026-06-28T14:03:55Z", priceAt: "2026-06-28T14:00:00Z", price: "1528.41000000", value: "1299148.50" },
    ],
    payers: [],
  });
}

describe("statement", () => {
  it("numbers receipts by time and totals them", () => {
    const s = sample("W");
    expect(s.receipts.map((r) => [r.n, r.txHash])).toEqual([[1, "tx1"], [2, "tx2"]]);
    expect(s.totals).toEqual({ value: "1718880.54", count: 2 });
  });
  it("canonical form sorts keys at every level", () => {
    expect(canonical({ b: 1, a: { d: "x", c: [{ f: 1, e: 2 }] } })).toBe('{"a":{"c":[{"e":2,"f":1}],"d":"x"},"b":1}');
  });
  it("hash is stable and changes when one figure changes", async () => {
    const s = sample("W");
    const h1 = await statementHash(s);
    const h2 = await statementHash(JSON.parse(JSON.stringify(s)));
    expect(h1).toMatch(HASH_RE);
    expect(h2).toBe(h1);
    const edited = structuredClone(s);
    edited.receipts[1].value = "519732.04";
    expect(await statementHash(edited)).not.toBe(h1);
  });
  it("memo text carries the hash", () => {
    expect(memoText("ab".repeat(32))).toBe("docket:v1:" + "ab".repeat(32));
  });
});

describe("signature (F6.2)", () => {
  it("accepts the wallet's signature and rejects it after an amount is altered", async () => {
    const kp = nacl.sign.keyPair();
    const wallet = bs58.encode(kp.publicKey);
    const s = sample(wallet);
    const hash = await statementHash(s);
    const msg = signedMessage(wallet, hash, s.issuedAt);
    const sig = bs58.encode(nacl.sign.detached(new TextEncoder().encode(msg), kp.secretKey));
    expect(verifyWalletSignature(msg, sig, wallet)).toBe(true);

    const altered = structuredClone(s);
    altered.receipts[0].amount = "950.000000";
    const alteredMsg = signedMessage(wallet, await statementHash(altered), s.issuedAt);
    expect(verifyWalletSignature(alteredMsg, sig, wallet)).toBe(false);
    expect(verifyWalletSignature(msg, sig, bs58.encode(nacl.sign.keyPair().publicKey))).toBe(false);
    expect(verifyWalletSignature(msg, "not-base58!", wallet)).toBe(false);
  });
});

describe("pickPrice (F4.1 rule)", () => {
  const t = Date.parse("2026-06-28T14:03:00Z");
  const at = (iso: string, price: number) => ({ t: Date.parse(iso), price });
  it("takes the latest point at or before the receipt within the hour", () => {
    const p = pickPrice([at("2026-06-28T13:00:05Z", 1), at("2026-06-28T14:00:07Z", 2), at("2026-06-28T15:00:02Z", 3)], t);
    expect(p?.price).toBe(2);
  });
  it("falls back to the earliest point within the hour after", () => {
    expect(pickPrice([at("2026-06-28T12:59:00Z", 1), at("2026-06-28T14:30:00Z", 2), at("2026-06-28T14:50:00Z", 3)], t)?.price).toBe(2);
  });
  it("returns none when nothing is within the hour", () => {
    expect(pickPrice([at("2026-06-28T12:00:00Z", 1), at("2026-06-28T15:30:00Z", 2)], t)).toBeNull();
  });
});

describe("cadence (F5)", () => {
  it("medians the gaps in days", () => {
    expect(medianDaysBetween(["2026-06-28T00:00:00Z", "2026-07-28T00:00:00Z", "2026-08-27T00:00:00Z"])).toBe(30);
    expect(medianDaysBetween(["2026-06-28T00:00:00Z"])).toBeNull();
  });
  it("phrases the rhythm", () => {
    expect(cadencePhrase(5, 30)).toBe("Every 30 days");
    expect(cadencePhrase(1, null)).toBe("Once");
    expect(cadencePhrase(8, 7)).toBe("Every week");
    expect(cadencePhrase(2, 0)).toBe("Same day");
    expect(cadencePhrase(9, 1)).toBe("Daily");
  });
});

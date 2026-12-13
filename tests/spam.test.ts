// F15: dust and lookalike rules.
import { describe, it, expect } from "vitest";
import { flagReason, isDust, isFlagged, looksAlike, spamFlags } from "@/lib/spam";

const WALLET = "BvrL8Q7hD3Lr1e7Yp1fHcH4uYJ3f5mS9qQ4b2nXkzSYF";
const PAID = "Fnca9pX2tW1kK7b3mNcQe8vR6hL5sYd4gJzA1uTbktLj";
// Same first and last 4 characters as PAID, different in between: an address-poisoning lookalike.
const FAKE = "FncaZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZktLj";
const OTHER = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";

describe("dust (F15)", () => {
  it("flags amounts below the threshold, not at or above it", () => {
    expect(isDust("0.009999", "USDC")).toBe(true);
    expect(isDust("0.010000", "USDC")).toBe(false);
    expect(isDust("850.000000", "USDT")).toBe(false);
    expect(isDust("0.000001000", "SOL")).toBe(true);
    expect(isDust("0.000099999", "SOL")).toBe(true);
    expect(isDust("0.000100000", "SOL")).toBe(false);
  });
});

describe("lookalikes (F15)", () => {
  it("matches the first and last 4 characters of a different address", () => {
    expect(looksAlike(FAKE, PAID)).toBe(true);
    expect(looksAlike(PAID, PAID)).toBe(false);
    expect(looksAlike(OTHER, PAID)).toBe(false);
  });

  it("flags a payer imitating an address the wallet paid, and names it", () => {
    const [real, fake] = spamFlags(
      [
        { from: OTHER, asset: "USDC", amount: "850.000000" },
        { from: FAKE, asset: "USDC", amount: "0.000001" },
      ],
      WALLET,
      [PAID],
    );
    expect(isFlagged(real)).toBe(false);
    expect(fake).toEqual({ dust: true, lookalike: { address: PAID, kind: "paid" } });
    expect(flagReason(fake)).toBe("Imitates an address you've paid");
  });

  it("flags a payer imitating the wallet itself", () => {
    const fakeWallet = WALLET.slice(0, 4) + "1111111111111111111111111111111111111" + WALLET.slice(-4);
    const [f] = spamFlags([{ from: fakeWallet, asset: "SOL", amount: "1.000000000" }], WALLET, []);
    expect(f.lookalike).toEqual({ address: WALLET, kind: "wallet" });
    expect(f.dust).toBe(false);
  });

  it("never flags a payer this wallet has paid, even if another known address looks like it", () => {
    const [f] = spamFlags([{ from: PAID, asset: "USDC", amount: "100.000000" }], WALLET, [PAID, FAKE]);
    expect(isFlagged(f)).toBe(false);
  });

  it("compares against payers of real (non-dust) receipts only", () => {
    // FAKE sent dust only, so it is not a known payer: PAID (unpaid by the wallet here) isn't flagged.
    const flags = spamFlags(
      [
        { from: PAID, asset: "USDC", amount: "500.000000" },
        { from: FAKE, asset: "USDC", amount: "0.000001" },
      ],
      WALLET,
      [],
    );
    expect(isFlagged(flags[0])).toBe(false);
    expect(flags[1].lookalike).toEqual({ address: PAID, kind: "payer" });
  });

  it("leaves unrelated payers alone", () => {
    const flags = spamFlags([{ from: OTHER, asset: "SOL", amount: "0.500000000" }], WALLET, [PAID]);
    expect(flags).toEqual([{ dust: false, lookalike: null }]);
  });
});

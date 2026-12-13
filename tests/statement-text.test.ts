// Payer-check wording says what was measured (USDC/USDT recipients) and never "every 0 days".
import { describe, it, expect } from "vitest";
import { payerSentence, recipientsText, cadenceText } from "@/lib/statement-text";

const base = { address: "FncazAs6omJJjtLVzquzT9KoyXn6tFixr9kGjr42ktLj", label: "", distinctRecipients: 1131, recipientsCapped: true, paymentsToWallet: 2, medianDaysBetween: 0, fundedByWallet: false };

describe("payer wording", () => {
  it("names the assets counted, with a cap marker and grouping", () => {
    expect(recipientsText(1131, true)).toBe("paid 1,131+ other wallets in USDC or USDT in the last 90 days");
    expect(recipientsText(1, false)).toBe("paid 1 other wallet in USDC or USDT in the last 90 days");
    expect(recipientsText(0, false)).toBe("paid no other wallets in USDC or USDT in the last 90 days (SOL payments aren't counted)");
  });
  it("describes cadence without zero-day intervals", () => {
    expect(cadenceText(1, null)).toBe("once");
    expect(cadenceText(2, 0)).toBe("2 times, less than a day apart");
    expect(cadenceText(6, 1)).toBe("6 times, about every day");
    expect(cadenceText(6, 30)).toBe("6 times, about every 30 days");
  });
  it("reads as one sentence for a reader", () => {
    expect(payerSentence(base, true)).toBe(
      "Fnca…ktLj paid 1,131+ other wallets in USDC or USDT in the last 90 days and paid this wallet 2 times, less than a day apart. No funds sent to this payer in the last 180 days.",
    );
    expect(payerSentence({ ...base, fundedByWallet: true }, false)).toMatch(/You have sent funds to this payer\.$/);
  });
});

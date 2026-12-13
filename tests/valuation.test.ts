// F4.1 against a real CoinGecko response captured once (tests/fixtures), never hand-written prices.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { pickPrice, valueLine, CURRENCY_CODES } from "@/lib/statement";
import { priceString } from "@/lib/decimal";
import { money } from "@/lib/format";

const fx = JSON.parse(readFileSync(new URL("./fixtures/coingecko-usdc-ngn-2026-11-01.json", import.meta.url), "utf8"));
const points = (fx.response.prices as [number, number][]).map(([t, price]) => ({ t, price }));

describe("valuation on a captured CoinGecko response (F4.1)", () => {
  it("uses the hourly point at or before a 14:03 UTC receipt, with its timestamp", () => {
    const blockTime = Date.parse("2026-11-01T14:03:00Z");
    const p = pickPrice(points, blockTime)!;
    expect(new Date(p.t).toISOString()).toBe("2026-11-01T14:00:00.000Z");
    expect(p.t).toBeLessThanOrEqual(blockTime);
    // no other point lies between it and the receipt
    expect(points.filter((q) => q.t > p.t && q.t <= blockTime)).toHaveLength(0);
    const price = priceString(p.price);
    expect(valueLine("850.000000", price)).toBe(
      // amount × price rounded half away from zero at 2 decimals, computed independently with BigInt
      (() => {
        const units = BigInt("850000000") * BigInt(price.replace(".", ""));
        const scale = 10n ** 12n;
        const q = units / scale, r = units % scale;
        const cents = q + (r * 2n >= scale ? 1n : 0n);
        return `${cents / 100n}.${String(cents % 100n).padStart(2, "0")}`;
      })(),
    );
  });
  it("a receipt exactly on a point uses that point", () => {
    const t = points[2].t;
    expect(pickPrice(points, t)?.t).toBe(t);
  });
});

describe("currencies (F4.2 formatting)", () => {
  it("formats every supported currency", () => {
    expect(CURRENCY_CODES).toEqual(["usd", "eur", "gbp", "ngn", "ars", "php", "inr"]);
    const out = CURRENCY_CODES.map((c) => money("1299148.50", c));
    expect(out).toEqual(["$1,299,148.50", "€1,299,148.50", "£1,299,148.50", "₦1,299,148.50", "AR$1,299,148.50", "₱1,299,148.50", "₹1,299,148.50"]);
  });
});

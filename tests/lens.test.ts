// F17: the converted view keeps every line in place and says when its total is partial.
import { describe, it, expect } from "vitest";
import { convertedView } from "@/lib/lens";

describe("currency switch (F17)", () => {
  const receipts = [{ n: 1 }, { n: 2 }, { n: 3 }];
  it("maps each priced line to its receipt and adds them", () => {
    const v = convertedView(receipts, [{ index: 0, value: "10.50" }, { index: 1, value: "2.25" }, { index: 2, value: "0.01" }], []);
    expect([...v.values.entries()]).toEqual([[1, "10.50"], [2, "2.25"], [3, "0.01"]]);
    expect(v.total).toBe("12.76");
    expect(v.partial).toBe(false);
  });
  it("leaves unpriced lines out of the total and marks it partial", () => {
    const v = convertedView(receipts, [{ index: 0, value: "10.50" }, { index: 2, value: "1.00" }], [1]);
    expect(v.values.get(2)).toBeNull();
    expect(v.total).toBe("11.50");
    expect(v.partial).toBe(true);
  });
});

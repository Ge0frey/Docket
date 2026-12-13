// CoinGecko rate limits and server errors are retried with backoff; other errors are not.
import { describe, it, expect, vi, afterEach } from "vitest";
import { cgGet } from "@/lib/server/coingecko";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("CoinGecko retries", () => {
  it("retries a 429 and succeeds", async () => {
    vi.stubEnv("COINGECKO_API_KEY", "test");
    let n = 0;
    vi.stubGlobal("fetch", async () => (++n < 3 ? new Response("slow down", { status: 429 }) : new Response(JSON.stringify({ gecko_says: "ok" }))));
    vi.useFakeTimers();
    const p = cgGet("/ping");
    await vi.runAllTimersAsync();
    await expect(p).resolves.toEqual({ gecko_says: "ok" });
    expect(n).toBe(3);
  });
  it("does not retry a 401", async () => {
    vi.stubEnv("COINGECKO_API_KEY", "test");
    let n = 0;
    vi.stubGlobal("fetch", async () => {
      n++;
      return new Response("bad key", { status: 401 });
    });
    await expect(cgGet("/ping")).rejects.toMatchObject({ status: 401, source: "coingecko" });
    expect(n).toBe(1);
  });
});

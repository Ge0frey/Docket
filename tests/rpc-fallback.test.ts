// When Helius can't be reached at all, an RPC call is retried once on the public endpoint;
// an HTTP error from Helius is an answer and is not retried elsewhere.
import { describe, it, expect, vi, afterEach } from "vitest";
import { rpc } from "@/lib/server/rpc";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("RPC fallback", () => {
  it("falls back to the public endpoint when Helius is unreachable", async () => {
    vi.stubEnv("HELIUS_API_KEY", "test");
    const hosts: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      hosts.push(new URL(url).host);
      if (url.includes("helius")) throw new TypeError("fetch failed");
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: "ok" }));
    });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(rpc("devnet", "getHealth")).resolves.toBe("ok");
    expect(hosts).toEqual(["devnet.helius-rpc.com", "api.devnet.solana.com"]);
  });

  it("does not fall back to another endpoint on an HTTP error", async () => {
    vi.stubEnv("HELIUS_API_KEY", "test");
    const hosts: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      hosts.push(new URL(url).host);
      return new Response("bad request", { status: 400 });
    });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(rpc("mainnet", "getHealth")).rejects.toMatchObject({ status: 400 });
    expect(hosts).toEqual(["mainnet.helius-rpc.com"]);
  });
});

describe("RPC rate limits", () => {
  it("retries a 429 on a single call", async () => {
    vi.stubEnv("HELIUS_API_KEY", "test");
    let n = 0;
    vi.stubGlobal("fetch", async () => (++n < 3 ? new Response("busy", { status: 429 }) : new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: "ok" }))));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.useFakeTimers();
    const p = rpc("mainnet", "getHealth");
    await vi.runAllTimersAsync();
    await expect(p).resolves.toBe("ok");
    expect(n).toBe(3);
    vi.useRealTimers();
  });
});

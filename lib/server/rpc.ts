// Solana JSON-RPC adapter (Helius when a key is set, public endpoints otherwise). When Helius
// can't be reached at all (no HTTP answer), the call is retried once on the public endpoint.
import { rpcUrl, rpcUrls } from "./env";
import { fetchJson, UpstreamError } from "./upstream";

type Cluster = "mainnet" | "devnet";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function rpc<T>(cluster: Cluster, method: string, params: unknown[] = []): Promise<T> {
  const source = cluster === "mainnet" ? "solana-rpc" : "solana-devnet";
  const body = (await withRateLimitRetry(() =>
    withFallback(cluster, (url) =>
      fetchJson(source, url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      }),
    ),
  )) as { result?: T; error?: { code: number; message: string } };
  if (body.error) throw new UpstreamError(source, `${method} failed: ${body.error.message}`);
  return body.result as T;
}

/** Unreachable or timed out (no HTTP status) → try the next endpoint. HTTP errors are answers, not outages. */
export async function withFallback<T>(cluster: Cluster, call: (url: string) => Promise<T>): Promise<T> {
  const urls = rpcUrls(cluster);
  for (let i = 0; ; i++) {
    try {
      return await call(urls[i]);
    } catch (e) {
      if (i + 1 < urls.length && e instanceof UpstreamError && e.status === undefined) continue;
      throw e;
    }
  }
}

/** Retries an HTTP 429 (rate limit) with growing pauses. */
async function withRateLimitRetry<T>(call: () => Promise<T>, attempts = 4): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await call();
    } catch (e) {
      if (!(e instanceof UpstreamError && e.status === 429) || i + 1 >= attempts) throw e;
      await wait(1000 * (i + 1));
    }
  }
}

export async function health(cluster: Cluster): Promise<{ ok: boolean; provider: string }> {
  const r = await rpc<string>(cluster, "getHealth");
  return { ok: r === "ok", provider: rpcUrl(cluster).provider };
}

const BATCH = 10;
const PAUSE_MS = 1000; // keeps within the free plans' ~10 requests per second


/** Runs one method over many parameter lists as JSON-RPC batches, in order. Null for items that errored. */
export async function rpcBatch<T>(cluster: Cluster, method: string, paramsList: unknown[][]): Promise<(T | null)[]> {
  const source = cluster === "mainnet" ? "solana-rpc" : "solana-devnet";
  const out: (T | null)[] = [];
  for (let i = 0; i < paramsList.length; i += BATCH) {
    if (i > 0) await wait(PAUSE_MS);
    const chunk = paramsList.slice(i, i + BATCH).map((params, j) => ({ jsonrpc: "2.0", id: i + j, method, params }));
    let attempt = 0;
    for (;;) {
      try {
        const body = (await withFallback(cluster, (url) =>
          fetchJson(source, url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(chunk) }, 20000),
        )) as { id: number; result?: T; error?: unknown }[];
        const byId = new Map(body.map((r) => [r.id, r]));
        for (const req of chunk) {
          const r = byId.get(req.id);
          out.push(r && !r.error ? (r.result as T) : null);
        }
        break;
      } catch (e) {
        if (e instanceof UpstreamError && e.status === 429 && attempt < 5) {
          attempt++;
          await wait(1500 * attempt);
          continue;
        }
        throw e;
      }
    }
  }
  return out;
}

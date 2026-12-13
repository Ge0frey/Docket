// Shared error type for calls to outside services. Routes turn it into {error, source} with a 502.

export type Source = "coingecko" | "solana-rpc" | "solana-devnet" | "storage";

export class UpstreamError extends Error {
  constructor(public source: Source, message: string, public status?: number) {
    super(message);
  }
}

export async function fetchJson(source: Source, url: string, init: RequestInit = {}, timeoutMs = 15000): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal, cache: "no-store" });
    if (!res.ok) {
      // Never echo the URL: it may carry an API key.
      console.error(`[${source}] HTTP ${res.status}`);
      throw new UpstreamError(source, `${source} answered HTTP ${res.status}`, res.status);
    }
    return await res.json();
  } catch (e) {
    if (e instanceof UpstreamError) throw e;
    const reason = e instanceof Error && e.name === "AbortError" ? "timed out" : "unreachable";
    // Log the cause server-side only (never the URL, which may hold a key).
    console.error(`[${source}] ${reason}:`, e instanceof Error ? `${e.name}: ${e.message}` : e, (e as { cause?: unknown })?.cause ?? "");
    throw new UpstreamError(source, `${source} ${reason}`);
  } finally {
    clearTimeout(timer);
  }
}

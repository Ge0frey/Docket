"use client";
// Browser calls to this app's routes, with timeouts and the {error, source} shape on failure.

export class ApiError extends Error {
  constructor(message: string, public source: string, public status: number, public body?: unknown) {
    super(message);
  }
}

export async function api<T>(path: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<T> {
  const ctrl = new AbortController();
  const outer = init.signal;
  const onAbort = () => ctrl.abort();
  outer?.addEventListener("abort", onAbort);
  const timer = setTimeout(() => ctrl.abort(), init.timeoutMs ?? 30000);
  try {
    const res = await fetch(path, { ...init, signal: ctrl.signal, headers: { "content-type": "application/json", ...(init.headers ?? {}) } });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      const b = (body ?? {}) as { error?: string; source?: string };
      throw new ApiError(b.error ?? `HTTP ${res.status}`, b.source ?? "app", res.status, body);
    }
    return body as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if (outer?.aborted) throw new ApiError("Cancelled", "cancelled", 0);
    throw new ApiError(ctrl.signal.aborted ? "Timed out" : "Network error", "network", 0);
  } finally {
    clearTimeout(timer);
    outer?.removeEventListener("abort", onAbort);
  }
}

export const SOURCE_LABEL: Record<string, string> = {
  coingecko: "USDC and USDT receipts couldn't load",
  "solana-rpc": "SOL receipts couldn't load",
};

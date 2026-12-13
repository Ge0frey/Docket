// A narrow devnet JSON-RPC relay for the browser's memo transaction, so the RPC key stays on the server.
import { rpcUrls } from "@/lib/server/env";

const ALLOWED = new Set([
  "getLatestBlockhash",
  "sendTransaction",
  "getSignatureStatuses",
  "getBlockHeight",
  "getBalance",
  "isBlockhashValid",
  "getFeeForMessage",
]);

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON", source: "input" }, { status: 400 });
  }
  const calls = Array.isArray(body) ? body : [body];
  if (calls.length === 0 || calls.length > 10 || !calls.every((c) => c && typeof c === "object" && ALLOWED.has((c as { method?: string }).method ?? ""))) {
    return Response.json({ error: "Method not allowed", source: "input" }, { status: 400 });
  }
  // Try Helius, then the public devnet endpoint if Helius can't be reached at all.
  for (const url of rpcUrls("devnet")) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: ctrl.signal,
        cache: "no-store",
      });
      return new Response(await res.text(), { status: res.status, headers: { "content-type": "application/json" } });
    } catch {
      // unreachable or timed out: next endpoint
    } finally {
      clearTimeout(timer);
    }
  }
  return Response.json({ error: "Solana devnet unreachable", source: "solana-devnet" }, { status: 502 });
}

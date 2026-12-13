// Server-side configuration. Secrets are read here only and never sent to the browser.

export class ConfigError extends Error {
  constructor(public variable: string, hint: string) {
    super(`${variable} is not set. ${hint}`);
  }
}

function required(name: string, hint: string): string {
  const v = process.env[name];
  if (!v || !v.trim()) throw new ConfigError(name, hint);
  return v.trim();
}

export function coingeckoKey(): string {
  return required("COINGECKO_API_KEY", "Add your CoinGecko Analyst key to .env (see .env.example).");
}

export function blobToken(): string {
  return required("BLOB_READ_WRITE_TOKEN", "Create a Vercel Blob store and copy its read-write token to .env.");
}

/** Helius is optional: without a key, Solana's public RPC endpoints are used. */
export function rpcUrl(cluster: "mainnet" | "devnet"): { url: string; provider: "helius" | "public" } {
  const key = process.env.HELIUS_API_KEY?.trim();
  if (key) {
    const host = cluster === "mainnet" ? "mainnet.helius-rpc.com" : "devnet.helius-rpc.com";
    return { url: `https://${host}/?api-key=${encodeURIComponent(key)}`, provider: "helius" };
  }
  const url = cluster === "mainnet" ? "https://api.mainnet-beta.solana.com" : "https://api.devnet.solana.com";
  return { url, provider: "public" };
}

/** Endpoints to try in order: Helius first when a key is set, then the public cluster endpoint. */
export function rpcUrls(cluster: "mainnet" | "devnet"): string[] {
  const primary = rpcUrl(cluster);
  const pub = cluster === "mainnet" ? "https://api.mainnet-beta.solana.com" : "https://api.devnet.solana.com";
  return primary.provider === "helius" ? [primary.url, pub] : [pub];
}

export function anchorCluster(): "devnet" {
  const c = process.env.NEXT_PUBLIC_ANCHOR_CLUSTER?.trim() || "devnet";
  if (c !== "devnet") throw new ConfigError("NEXT_PUBLIC_ANCHOR_CLUSTER", 'Only "devnet" is supported in this version.');
  return "devnet";
}

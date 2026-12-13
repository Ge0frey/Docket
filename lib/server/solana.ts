// Reads Solana directly: native SOL receipts (CoinGecko's transfers endpoint excludes them),
// confirmation that each receipt transaction really paid the wallet, and the devnet memo anchor.
import { rpc, rpcBatch } from "./rpc";
import { UpstreamError } from "./upstream";
import { fromBaseUnits } from "../decimal";
import { ASSETS, MEMO_PROGRAM_ID, type Asset, type RawReceipt } from "../statement";

export const SOL_SCAN_LIMIT = 300;

interface SigInfo {
  signature: string;
  blockTime: number | null;
  err: unknown;
}

interface ParsedIx {
  program?: string;
  programId: string;
  parsed?: { type?: string; info?: Record<string, unknown> } | string;
}

interface ParsedTx {
  blockTime: number | null;
  slot: number;
  meta: {
    err: unknown;
    innerInstructions?: { instructions: ParsedIx[] }[];
    preTokenBalances?: TokenBalance[];
    postTokenBalances?: TokenBalance[];
  } | null;
  transaction: {
    signatures: string[];
    message: { accountKeys: { pubkey: string; signer: boolean; writable: boolean }[]; instructions: ParsedIx[] };
  };
}

interface TokenBalance {
  accountIndex: number;
  mint: string;
  owner?: string;
  uiTokenAmount: { amount: string; decimals: number };
}

export interface SolTransfer {
  source: string;
  destination: string;
  lamports: bigint;
}

export interface SplTransfer {
  mint: string;
  fromOwner: string;
  toOwner: string;
  amountRaw: bigint;
}

function allInstructions(tx: ParsedTx): ParsedIx[] {
  const inner = tx.meta?.innerInstructions?.flatMap((g) => g.instructions) ?? [];
  return [...tx.transaction.message.instructions, ...inner];
}

export function solTransfers(tx: ParsedTx): SolTransfer[] {
  const out: SolTransfer[] = [];
  for (const ix of allInstructions(tx)) {
    if (ix.program !== "system" || typeof ix.parsed !== "object" || !ix.parsed) continue;
    const { type, info } = ix.parsed;
    if ((type === "transfer" || type === "transferWithSeed") && info) {
      const source = String(info.source ?? info.from ?? "");
      const destination = String(info.destination ?? info.to ?? "");
      if (source && destination && info.lamports !== undefined) out.push({ source, destination, lamports: BigInt(String(info.lamports)) });
    }
  }
  return out;
}

export function splTransfers(tx: ParsedTx): SplTransfer[] {
  const keys = tx.transaction.message.accountKeys.map((k) => k.pubkey);
  const accounts = new Map<string, { owner?: string; mint: string }>();
  for (const b of [...(tx.meta?.preTokenBalances ?? []), ...(tx.meta?.postTokenBalances ?? [])]) {
    accounts.set(keys[b.accountIndex], { owner: b.owner, mint: b.mint });
  }
  const out: SplTransfer[] = [];
  for (const ix of allInstructions(tx)) {
    if ((ix.program !== "spl-token" && ix.program !== "spl-token-2022") || typeof ix.parsed !== "object" || !ix.parsed) continue;
    const { type, info } = ix.parsed;
    if (!info || (type !== "transfer" && type !== "transferChecked")) continue;
    const src = accounts.get(String(info.source));
    const dst = accounts.get(String(info.destination));
    const mint = String(info.mint ?? dst?.mint ?? src?.mint ?? "");
    const tokenAmount = info.tokenAmount as { amount?: string } | undefined;
    const raw = String(info.amount ?? tokenAmount?.amount ?? "");
    const fromOwner = src?.owner ?? String(info.authority ?? info.multisigAuthority ?? "");
    if (!mint || !raw || !dst?.owner) continue;
    out.push({ mint, fromOwner, toOwner: dst.owner, amountRaw: BigInt(raw) });
  }
  return out;
}

export async function getParsedTx(cluster: "mainnet" | "devnet", signature: string): Promise<ParsedTx | null> {
  return rpc<ParsedTx | null>(cluster, "getTransaction", [
    signature,
    { encoding: "jsonParsed", maxSupportedTransactionVersion: 1, commitment: "confirmed" },
  ]);
}

const iso = (sec: number) => new Date(sec * 1000).toISOString().replace(/\.\d{3}Z$/, "Z");

export interface WalletScan {
  /** Incoming native SOL transfers from others, newest first. */
  incoming: RawReceipt[];
  /** Destinations this wallet sent SOL to, with time in seconds (funding check). */
  outgoing: { to: string; time: number }[];
  scanned: number;
  oldestScanned: string | null;
}

const SCAN_TTL_MS = 10 * 60_000;
const SCAN_MAX_AGE_SEC = 366 * 86_400;
const scans = new Map<string, { at: number; value: Promise<WalletScan> }>();

/**
 * Scans the wallet's last SOL_SCAN_LIMIT transactions (up to a year old) once, and caches the result
 * briefly: incoming native SOL transfers are receipts; outgoing ones feed the funding check.
 */
export function scanSol(wallet: string): Promise<WalletScan> {
  const hit = scans.get(wallet);
  if (hit && Date.now() - hit.at < SCAN_TTL_MS) return hit.value;
  const value = doScan(wallet);
  scans.set(wallet, { at: Date.now(), value });
  value.catch(() => scans.delete(wallet));
  return value;
}

async function doScan(wallet: string): Promise<WalletScan> {
  const sigs = await rpc<SigInfo[]>("mainnet", "getSignaturesForAddress", [wallet, { limit: SOL_SCAN_LIMIT, commitment: "confirmed" }]);
  const since = Math.floor(Date.now() / 1000) - SCAN_MAX_AGE_SEC;
  const wanted = sigs.filter((s) => !s.err && s.blockTime !== null && s.blockTime >= since);
  const txs = await rpcBatch<ParsedTx | null>(
    "mainnet",
    "getTransaction",
    wanted.map((s) => [s.signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 1, commitment: "confirmed" }]),
  );
  const incoming: RawReceipt[] = [];
  const outgoing: { to: string; time: number }[] = [];
  txs.forEach((tx, i) => {
    if (!tx || tx.meta?.err || tx.blockTime === null) return;
    const sig = wanted[i].signature;
    for (const t of solTransfers(tx)) {
      if (t.destination === wallet && t.source !== wallet) {
        incoming.push({
          txHash: sig,
          asset: "SOL",
          amount: fromBaseUnits(t.lamports, ASSETS.SOL.decimals),
          from: t.source,
          blockTime: iso(tx.blockTime),
          source: "rpc",
        });
      }
      if (t.source === wallet && t.destination !== wallet) outgoing.push({ to: t.destination, time: tx.blockTime });
    }
  });
  const oldest = sigs.length ? sigs[sigs.length - 1].blockTime : null;
  return { incoming, outgoing, scanned: sigs.length, oldestScanned: oldest ? iso(oldest) : null };
}

export type ReceiptCheck =
  | { ok: true }
  | { ok: false; reason: "not-found" | "failed" | "wrong-wallet" | "amount-mismatch" | "wrong-time" };

/** Confirms on mainnet that a receipt's transaction paid this wallet this amount of this asset from this payer. */
export async function confirmReceipt(
  r: { txHash: string; asset: Asset; amount: string; from: string; blockTime: string },
  wallet: string,
): Promise<ReceiptCheck> {
  const tx = await getParsedTx("mainnet", r.txHash);
  if (!tx) return { ok: false, reason: "not-found" };
  if (tx.meta?.err) return { ok: false, reason: "failed" };
  if (tx.blockTime === null || iso(tx.blockTime) !== r.blockTime) return { ok: false, reason: "wrong-time" };
  const decimals = ASSETS[r.asset].decimals;
  let toWallet = false;
  if (r.asset === "SOL") {
    for (const t of solTransfers(tx)) {
      if (t.destination !== wallet) continue;
      toWallet = true;
      if (t.source === r.from && fromBaseUnits(t.lamports, decimals) === r.amount) return { ok: true };
    }
  } else {
    const mint = ASSETS[r.asset].mint;
    for (const t of splTransfers(tx)) {
      if (t.mint !== mint || t.toOwner !== wallet) continue;
      toWallet = true;
      if (t.fromOwner === r.from && fromBaseUnits(t.amountRaw, decimals) === r.amount) return { ok: true };
    }
  }
  return { ok: false, reason: toWallet ? "amount-mismatch" : "wrong-wallet" };
}

export type MemoCheck =
  | { ok: true; confirmedAt: string }
  | { ok: false; reason: "not-found" | "failed" | "wrong-signer" | "wrong-memo" };

/** Confirms on devnet that the memo transaction succeeded, was signed by the wallet, and holds the text. */
export async function confirmMemo(memoTx: string, wallet: string, expected: string): Promise<MemoCheck> {
  const tx = await getParsedTx("devnet", memoTx);
  if (!tx) return { ok: false, reason: "not-found" };
  if (tx.meta?.err) return { ok: false, reason: "failed" };
  const signer = tx.transaction.message.accountKeys.some((k) => k.pubkey === wallet && k.signer);
  if (!signer) return { ok: false, reason: "wrong-signer" };
  const memos = allInstructions(tx)
    .filter((ix) => ix.programId === MEMO_PROGRAM_ID)
    .map((ix) => (typeof ix.parsed === "string" ? ix.parsed : ""));
  if (!memos.includes(expected)) return { ok: false, reason: "wrong-memo" };
  return { ok: true, confirmedAt: tx.blockTime ? iso(tx.blockTime) : new Date().toISOString() };
}

export function isUpstream(e: unknown): e is UpstreamError {
  return e instanceof UpstreamError;
}

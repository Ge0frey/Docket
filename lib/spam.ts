// F15: transfers that look like spam. Pure, shared by the receipts screen and the verify page.
// Dust: an amount too small to be pay. Lookalike: a payer whose address copies the first and last
// characters of an address this wallet knows (address poisoning), so the two are easy to mix up.
import { parseDec, rescale } from "./decimal";
import type { Asset } from "./statement";

/** Below these amounts a transfer counts as dust. Token amounts, so no price is needed. */
export const DUST: Record<Asset, string> = { USDC: "0.01", USDT: "0.01", SOL: "0.0001" };

/** How many characters at each end of an address a lookalike copies. */
export const LOOKALIKE_CHARS = 4;

export type KnownKind = "wallet" | "paid" | "payer";

export interface SpamFlag {
  dust: boolean;
  /** The known address this payer imitates, and how this wallet knows it. */
  lookalike: { address: string; kind: KnownKind } | null;
}

export function isDust(amount: string, asset: Asset): boolean {
  const a = parseDec(amount);
  const t = parseDec(DUST[asset]);
  const scale = Math.max(a.scale, t.scale);
  return rescale(a, scale).units < rescale(t, scale).units;
}

export function looksAlike(a: string, b: string): boolean {
  const n = LOOKALIKE_CHARS;
  return a !== b && a.slice(0, n) === b.slice(0, n) && a.slice(-n) === b.slice(-n);
}

/**
 * Flags each receipt. Known addresses: the wallet itself, the addresses it paid (outflows), and the
 * payers of receipts that aren't dust. A payer this wallet has paid is trusted and never flagged.
 */
export function spamFlags(
  receipts: { from: string; asset: Asset; amount: string }[],
  wallet: string,
  paid: Iterable<string>,
): SpamFlag[] {
  const paidSet = new Set(paid);
  const dust = receipts.map((r) => isDust(r.amount, r.asset));
  const payers = new Set(receipts.filter((_, i) => !dust[i]).map((r) => r.from));
  const known: { address: string; kind: KnownKind }[] = [
    { address: wallet, kind: "wallet" },
    ...[...paidSet].map((address) => ({ address, kind: "paid" as const })),
    ...[...payers].filter((a) => !paidSet.has(a) && a !== wallet).map((address) => ({ address, kind: "payer" as const })),
  ];
  const memo = new Map<string, SpamFlag["lookalike"]>();
  const lookalikeFor = (from: string) => {
    if (paidSet.has(from)) return null;
    if (!memo.has(from)) memo.set(from, known.find((k) => looksAlike(from, k.address)) ?? null);
    return memo.get(from)!;
  };
  return receipts.map((r, i) => ({ dust: dust[i], lookalike: lookalikeFor(r.from) }));
}

export function isFlagged(f: SpamFlag | null | undefined): f is SpamFlag {
  return !!f && (f.dust || !!f.lookalike);
}

/** The reason in plain words, e.g. "Imitates an address you've paid". */
export function flagReason(f: SpamFlag, reader = false): string {
  const whose = reader ? "this wallet" : "you";
  if (f.lookalike) {
    if (f.lookalike.kind === "wallet") return reader ? "The payer's address imitates this wallet's own address" : "Imitates your own address";
    if (f.lookalike.kind === "paid") return reader ? `The payer's address imitates an address ${whose} has paid` : "Imitates an address you've paid";
    return reader ? "The payer's address imitates another payer's" : "Imitates another payer's address";
  }
  return "Looks like dust: too small to be a payment";
}

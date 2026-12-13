"use client";
// F6 in the browser: sign the statement message, anchor its hash in a devnet memo, then save.
import { PublicKey, Transaction, TransactionInstruction, type Connection } from "@solana/web3.js";
import { Buffer } from "buffer";
import bs58 from "bs58";
import { MEMO_PROGRAM_ID, memoText, signedMessage, statementHash, type Statement } from "@/lib/statement";
import { api, ApiError } from "./api";

const PENDING = "docket:pending";
export const MIN_DEVNET_LAMPORTS = 10_000;

export interface Pending {
  statement: Statement;
  hash: string;
  signature: string;
  memoTx?: string;
}

export function loadPending(): Pending | null {
  try {
    const raw = sessionStorage.getItem(PENDING);
    return raw ? (JSON.parse(raw) as Pending) : null;
  } catch {
    return null;
  }
}
export function savePending(p: Pending) {
  sessionStorage.setItem(PENDING, JSON.stringify(p));
}
export function clearPending() {
  sessionStorage.removeItem(PENDING);
}

export async function signStatement(statement: Statement, signMessage: (m: Uint8Array) => Promise<Uint8Array>): Promise<Pending> {
  const hash = await statementHash(statement);
  const sig = await signMessage(new TextEncoder().encode(signedMessage(statement.wallet, hash, statement.issuedAt)));
  return { statement, hash, signature: bs58.encode(sig) };
}

export class AnchorError extends Error {
  constructor(public kind: "no-sol" | "rejected" | "unconfirmed" | "failed", message: string) {
    super(message);
  }
}

export async function anchor(
  p: Pending,
  connection: Connection,
  sendTransaction: (tx: Transaction, c: Connection) => Promise<string>,
): Promise<string> {
  const payer = new PublicKey(p.statement.wallet);
  let balance: number;
  try {
    balance = await connection.getBalance(payer, "confirmed");
  } catch {
    throw new AnchorError("failed", "Solana devnet didn't answer");
  }
  if (balance < MIN_DEVNET_LAMPORTS) throw new AnchorError("no-sol", "no devnet SOL");

  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  const tx = new Transaction({ feePayer: payer, blockhash, lastValidBlockHeight }).add(
    new TransactionInstruction({
      programId: new PublicKey(MEMO_PROGRAM_ID),
      keys: [{ pubkey: payer, isSigner: true, isWritable: false }],
      data: Buffer.from(memoText(p.hash), "utf8"),
    }),
  );
  let sig: string;
  try {
    sig = await sendTransaction(tx, connection);
  } catch (e) {
    const msg = e instanceof Error ? e.message.toLowerCase() : "";
    if (msg.includes("reject") || msg.includes("cancel") || msg.includes("denied")) throw new AnchorError("rejected", "not approved");
    if (msg.includes("insufficient") || msg.includes("0x1") || msg.includes("debit")) throw new AnchorError("no-sol", "no devnet SOL");
    throw new AnchorError("failed", "the transaction wasn't sent");
  }
  savePending({ ...p, memoTx: sig });
  await waitConfirmed(connection, sig);
  return sig;
}

/** Polls for confirmation for up to 60 s. */
export async function waitConfirmed(connection: Connection, sig: string): Promise<void> {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    const { value } = await connection.getSignatureStatuses([sig]);
    const st = value[0];
    if (st?.err) throw new AnchorError("failed", "the memo transaction failed");
    if (st && (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized")) return;
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new AnchorError("unconfirmed", "Not confirmed yet");
}

export async function save(p: Pending & { memoTx: string }): Promise<string> {
  try {
    const r = await api<{ id: string }>("/api/statements", {
      method: "POST",
      body: JSON.stringify({ statement: p.statement, signature: p.signature, memoTx: p.memoTx }),
      timeoutMs: 120000,
    });
    return r.id;
  } catch (e) {
    if (e instanceof ApiError && e.status === 409) {
      const id = (e.body as { id?: string } | undefined)?.id;
      if (id) return id;
    }
    throw e;
  }
}

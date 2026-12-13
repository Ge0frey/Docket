// The verification report (F8), streamed to SC5 one check at a time and computed per request.
import type { KnownKind } from "./spam";

export type CheckState = "pass" | "fail" | "note" | "error";

export type VerifyEvent =
  | { type: "start"; receipts: number }
  | { type: "check"; id: "hash" | "signature" | "anchor" | "request" | "totals"; state: CheckState; detail?: string }
  | { type: "receipt"; n: number; state: CheckState; at?: ReceiptStage; detail?: string; stated?: string; now?: string; drift?: number }
  | { type: "payer"; address: string; distinctRecipients: number; recipientsCapped: boolean; fundedByWallet: boolean }
  | { type: "payer-error"; address: string }
  | { type: "lines"; flagged: { n: number; dust: boolean; lookalike: { address: string; kind: KnownKind } | null }[] }
  | { type: "lines-error" }
  | { type: "report"; verdict: Verdict; reason?: string };

/** Which check a receipt stopped at: found and paid on Solana, listed in CoinGecko's transfers, re-priced. */
export type ReceiptStage = "chain" | "transfers" | "price";

export type Verdict = "verified" | "notes" | "not-verified" | "incomplete";

/** Within this relative difference a re-priced value is "verified with notes" instead of a mismatch. */
export const DRIFT_TOLERANCE = 0.005;

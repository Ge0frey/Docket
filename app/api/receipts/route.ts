import type { NextRequest } from "next/server";
import { fetchReceipts } from "@/lib/server/receipts";
import { walletOutflows } from "@/lib/server/payers";
import { validPeriod } from "@/lib/period";
import { SOLANA_ADDRESS_RE } from "@/lib/statement";
import { isFlagged, spamFlags } from "@/lib/spam";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const wallet = q.get("wallet") ?? "";
  const from = q.get("from") ?? "";
  const to = q.get("to") ?? "";
  if (!SOLANA_ADDRESS_RE.test(wallet)) return Response.json({ error: "That isn't a Solana address", source: "input" }, { status: 400 });
  if (!validPeriod(from, to)) return Response.json({ error: "Invalid period", source: "input" }, { status: 400 });
  // The addresses this wallet paid feed the lookalike check (F15); if they can't load, only dust is flagged.
  const [result, paid] = await Promise.all([fetchReceipts(wallet, from, to), walletOutflows(wallet).catch(() => null)]);
  // Both sources failed: nothing usable.
  if (result.errors.length >= 2) return Response.json({ error: result.errors.map((e) => e.error).join("; "), source: "upstream", errors: result.errors }, { status: 502 });
  const { solOutgoing: _omit, ...body } = result;
  const flags = spamFlags(result.receipts, wallet, paid ?? []).map((f) => (isFlagged(f) ? f : null));
  return Response.json({ ...body, flags, flagsPartial: !paid });
}

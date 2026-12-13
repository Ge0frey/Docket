import type { NextRequest } from "next/server";
import { fetchReceipts } from "@/lib/server/receipts";
import { validPeriod } from "@/lib/period";
import { SOLANA_ADDRESS_RE } from "@/lib/statement";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const wallet = q.get("wallet") ?? "";
  const from = q.get("from") ?? "";
  const to = q.get("to") ?? "";
  if (!SOLANA_ADDRESS_RE.test(wallet)) return Response.json({ error: "That isn't a Solana address", source: "input" }, { status: 400 });
  if (!validPeriod(from, to)) return Response.json({ error: "Invalid period", source: "input" }, { status: 400 });
  const result = await fetchReceipts(wallet, from, to);
  // Both sources failed: nothing usable.
  if (result.errors.length >= 2) return Response.json({ error: result.errors.map((e) => e.error).join("; "), source: "upstream", errors: result.errors }, { status: 502 });
  const { solOutgoing: _omit, ...body } = result;
  return Response.json(body);
}

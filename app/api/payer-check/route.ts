import type { NextRequest } from "next/server";
import { payerFacts } from "@/lib/server/payers";
import { toSourceError } from "@/lib/server/receipts";
import { SOLANA_ADDRESS_RE } from "@/lib/statement";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const payer = req.nextUrl.searchParams.get("payer") ?? "";
  const wallet = req.nextUrl.searchParams.get("wallet") ?? "";
  if (!SOLANA_ADDRESS_RE.test(payer) || !SOLANA_ADDRESS_RE.test(wallet)) {
    return Response.json({ error: "That isn't a Solana address", source: "input" }, { status: 400 });
  }
  try {
    return Response.json(await payerFacts(payer, wallet));
  } catch (e) {
    return Response.json(toSourceError(e, "coingecko"), { status: 502 });
  }
}

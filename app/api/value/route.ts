import { valueReceipts } from "@/lib/server/valuation";
import { toSourceError } from "@/lib/server/receipts";
import { ASSETS, isCurrency, type Asset } from "@/lib/statement";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

interface In {
  txHash: string;
  asset: Asset;
  amount: string;
  blockTime: string;
}

function valid(r: unknown): r is In {
  const x = r as Record<string, unknown>;
  return !!x && typeof x.txHash === "string" && typeof x.asset === "string" && x.asset in ASSETS &&
    typeof x.amount === "string" && /^\d+(\.\d+)?$/.test(x.amount) && typeof x.blockTime === "string" && Number.isFinite(Date.parse(x.blockTime));
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { receipts?: unknown[]; currency?: string } | null;
  if (!body || !Array.isArray(body.receipts) || body.receipts.length > 1000 || !body.receipts.every(valid)) {
    return Response.json({ error: "Invalid receipts", source: "input" }, { status: 400 });
  }
  if (!body.currency || !isCurrency(body.currency)) return Response.json({ error: "Unsupported currency", source: "input" }, { status: 400 });
  try {
    const out = await valueReceipts(body.receipts as In[], body.currency);
    const lines = out.map((v, i) => (v ? { txHash: (body.receipts![i] as In).txHash, index: i, ...v } : null)).filter(Boolean);
    const missing = out.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
    return Response.json({ lines, missing });
  } catch (e) {
    const err = toSourceError(e, "coingecko");
    return Response.json(err, { status: 502 });
  }
}

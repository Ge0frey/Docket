// Streams the verification as newline-delimited JSON events, ending with the report.
import { verifyStatement, type VerifyDeps } from "@/lib/server/verify";
import { loadStatement } from "@/lib/server/issue";
import { confirmMemo, confirmReceipt } from "@/lib/server/solana";
import { splReceipts } from "@/lib/server/receipts";
import { valueReceipts } from "@/lib/server/valuation";
import { payerFacts, walletOutflows } from "@/lib/server/payers";
import { isHash } from "@/lib/statement-check";
import { loadRequest } from "@/lib/server/requests";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const deps: VerifyDeps = { load: loadStatement, confirmMemo, confirmReceipt, splReceipts, valueReceipts, payerFacts, walletOutflows, loadRequest };

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isHash(id)) {
    return new Response(JSON.stringify({ type: "report", verdict: "not-verified", reason: "No statement with this code" }) + "\n", {
      status: 404,
      headers: { "content-type": "application/x-ndjson" },
    });
  }
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const ev of verifyStatement(id, deps)) controller.enqueue(enc.encode(JSON.stringify(ev) + "\n"));
      } catch {
        controller.enqueue(enc.encode(JSON.stringify({ type: "report", verdict: "incomplete", reason: "Couldn't finish checking" }) + "\n"));
      }
      controller.close();
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson", "cache-control": "no-store" } });
}

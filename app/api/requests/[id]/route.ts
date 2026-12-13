// F16: a request and the statements that answer it (newest first).
import { listAnswers, loadRequest } from "@/lib/server/requests";
import { toSourceError } from "@/lib/server/receipts";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const request = await loadRequest(id);
    if (!request) return Response.json({ error: "No request with this code", source: "storage" }, { status: 404 });
    const answers = await listAnswers(id);
    return Response.json({ request, answers }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return Response.json(toSourceError(e, "storage"), { status: 502 });
  }
}

import { loadStatement } from "@/lib/server/issue";
import { toSourceError } from "@/lib/server/receipts";
import { isHash } from "@/lib/statement-check";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isHash(id)) return Response.json({ error: "No statement with this code", source: "input" }, { status: 404 });
  try {
    const r = await loadStatement(id);
    if (!r) return Response.json({ error: "No statement with this code", source: "storage" }, { status: 404 });
    return Response.json(r);
  } catch (e) {
    return Response.json(toSourceError(e, "storage"), { status: 502 });
  }
}

import { issueStatement } from "@/lib/server/issue";
import { toSourceError } from "@/lib/server/receipts";
import { UpstreamError } from "@/lib/server/upstream";
import { ConfigError } from "@/lib/server/env";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return Response.json({ error: "Invalid JSON", source: "input" }, { status: 400 });
  try {
    const r = await issueStatement(body as Record<string, unknown>);
    if (r.ok) return Response.json({ id: r.id });
    return Response.json({ error: r.error, source: "check", id: r.id }, { status: r.status });
  } catch (e) {
    if (e instanceof UpstreamError || e instanceof ConfigError) return Response.json(toSourceError(e, "storage"), { status: 502 });
    throw e;
  }
}

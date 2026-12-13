// F16: a reader creates an income request. Anonymous, so the body is small, only checked fields are
// stored, and each address may create a few requests per window (best effort on serverless).
import { checkRequestInput } from "@/lib/request";
import { createRequest } from "@/lib/server/requests";
import { toSourceError } from "@/lib/server/receipts";

export const dynamic = "force-dynamic";

const WINDOW_MS = 10 * 60_000;
const MAX_PER_WINDOW = 10;
const recent = new Map<string, number[]>();

function allowed(ip: string): boolean {
  const now = Date.now();
  const times = (recent.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (times.length >= MAX_PER_WINDOW) return false;
  times.push(now);
  recent.set(ip, times);
  if (recent.size > 5000) recent.clear();
  return true;
}

export async function POST(req: Request) {
  const text = await req.text().catch(() => "");
  if (text.length > 2000) return Response.json({ error: "Request too large", source: "input" }, { status: 413 });
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    return Response.json({ error: "Invalid JSON", source: "input" }, { status: 400 });
  }
  const input = checkRequestInput(body);
  if (!input.ok) return Response.json({ error: input.error, source: "input" }, { status: 400 });
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!allowed(ip)) return Response.json({ error: "Too many requests created. Try again in a few minutes.", source: "input" }, { status: 429 });
  try {
    const r = await createRequest(input.value);
    return Response.json({ id: r.id });
  } catch (e) {
    return Response.json(toSourceError(e, "storage"), { status: 502 });
  }
}

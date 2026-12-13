// F16: income requests on Vercel Blob. requests/{id}.json is written once when a reader creates it;
// answers/{id}/{hash}.json is written when a statement answering it is stored.
import bs58 from "bs58";
import { REQUEST_ID_RE, REQUEST_VERSION, type IncomeRequest, type RequestInput } from "../request";
import { HASH_RE } from "../statement";
import { getJson, listPaths, putJson } from "./store";

const isoSec = (d = new Date()) => d.toISOString().replace(/\.\d{3}Z$/, "Z");

export async function createRequest(input: RequestInput): Promise<IncomeRequest> {
  const id = bs58.encode(crypto.getRandomValues(new Uint8Array(16)));
  const r: IncomeRequest = { version: REQUEST_VERSION, id, createdAt: isoSec(), ...input };
  await putJson(`requests/${id}.json`, r);
  return r;
}

export async function loadRequest(id: string): Promise<IncomeRequest | null> {
  if (!REQUEST_ID_RE.test(id)) return null;
  return getJson<IncomeRequest>(`requests/${id}.json`);
}

export async function recordAnswer(requestId: string, hash: string, issuedAt: string): Promise<void> {
  await putJson(`answers/${requestId}/${hash}.json`, { hash, issuedAt });
}

/** Statements stored as answers to this request, newest first. */
export async function listAnswers(requestId: string): Promise<{ hash: string; answeredAt: string }[]> {
  if (!REQUEST_ID_RE.test(requestId)) return [];
  const paths = await listPaths(`answers/${requestId}/`);
  return paths
    .map((p) => ({ hash: p.pathname.slice(p.pathname.lastIndexOf("/") + 1).replace(/\.json$/, ""), answeredAt: p.uploadedAt }))
    .filter((a) => HASH_RE.test(a.hash));
}

// Statement store on Vercel Blob: statements/{hash}.json and anchors/{hash}.json, written once.
import { put, get, list } from "@vercel/blob";
import { blobToken } from "./env";
import { UpstreamError } from "./upstream";

async function wrap<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof UpstreamError) throw e;
    throw new UpstreamError("storage", e instanceof Error ? e.message : "storage failed");
  }
}

export async function putJson(pathname: string, data: unknown): Promise<void> {
  const token = blobToken();
  await wrap(() =>
    put(pathname, JSON.stringify(data), { access: "public", contentType: "application/json", addRandomSuffix: false, token }),
  );
}

export async function getJson<T>(pathname: string): Promise<T | null> {
  const token = blobToken();
  return wrap(async () => {
    const r = await get(pathname, { access: "public", token, useCache: false });
    if (!r) return null;
    return (await new Response(r.stream).json()) as T;
  });
}

export async function storeHealth(): Promise<boolean> {
  const token = blobToken();
  await wrap(() => list({ limit: 1, token }));
  return true;
}

/** Paths under a prefix with their upload times, newest first. */
export async function listPaths(prefix: string): Promise<{ pathname: string; uploadedAt: string }[]> {
  const token = blobToken();
  return wrap(async () => {
    const r = await list({ prefix, limit: 100, token });
    return r.blobs
      .map((b) => ({ pathname: b.pathname, uploadedAt: new Date(b.uploadedAt).toISOString() }))
      .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
  });
}

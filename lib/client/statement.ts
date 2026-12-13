// Loads an issued statement (statement + anchor) from the server.
import { api } from "./api";
import type { Anchor, Statement } from "../statement";

export interface Issued {
  statement: Statement;
  anchor: Anchor;
}

export function loadIssued(id: string, signal?: AbortSignal): Promise<Issued> {
  return api<Issued>(`/api/statements/${id}`, { signal, timeoutMs: 60000 });
}

export function verifyUrl(id: string): string {
  return `${window.location.origin}/v/${id}`;
}

export async function downloadPdf(issued: Issued): Promise<string> {
  const { buildStatementPdf } = await import("../pdf");
  const bytes = await buildStatementPdf(issued.statement, issued.anchor, verifyUrl(issued.anchor.hash));
  const name = `docket-statement-${issued.anchor.hash.slice(0, 8)}.pdf`;
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return name;
}

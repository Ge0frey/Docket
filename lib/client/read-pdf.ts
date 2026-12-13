// Reads a PDF's text in the browser with pdf.js; the file never leaves the device.
import type { TextItem } from "../compare";
import { linesFromItems } from "../compare";

export async function readPdfLines(file: File): Promise<string[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const data = new Uint8Array(await file.arrayBuffer());
  const task = pdfjs.getDocument({ data });
  const doc = await task.promise;
  const lines: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const tc = await (await doc.getPage(i)).getTextContent();
    const items: TextItem[] = tc.items.flatMap((it) => ("str" in it ? [{ str: it.str, x: it.transform[4], y: it.transform[5] }] : []));
    lines.push(...linesFromItems(items));
  }
  await task.destroy();
  return lines;
}

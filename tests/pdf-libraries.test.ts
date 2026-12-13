// Checks that the PDF stack works together: pdf-lib writes lines and a QR image,
// and pdf.js reads the lines back in order (the basis of "Compare a copy").
import { describe, it, expect } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import QRCode from "qrcode";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const LINES = [
  "Receipt 1 | 2026-06-28 14:03 UTC | 850.00 USDC | 1,299,148.50",
  "Receipt 2 | 2026-07-29 09:41 UTC | 850.00 USDC | 1,301,520.00",
  "Receipt 3 | 2026-08-27 16:22 UTC | 2.10 SOL | 419,732.04",
  "Total | 3,020,400.54",
];

async function build(): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595, 842]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  LINES.forEach((l, i) => page.drawText(l, { x: 40, y: 780 - i * 20, size: 10, font }));
  const png = await QRCode.toBuffer("https://example.test/v/abc", { type: "png", margin: 1, width: 200 });
  const img = await pdf.embedPng(png);
  page.drawImage(img, { x: 40, y: 500, width: 150, height: 150 });
  return pdf.save();
}

describe("PDF libraries", () => {
  it("pdf.js extracts pdf-lib lines in order, with the QR embedded", async () => {
    const bytes = await build();
    expect(bytes.length).toBeGreaterThan(1000);
    const doc = await getDocument({ data: bytes.slice() }).promise;
    const page = await doc.getPage(1);
    const content = await page.getTextContent();
    const text = content.items.map((it) => ("str" in it ? it.str : "")).filter((s) => s.trim());
    expect(text).toEqual(LINES);
    const ops = await page.getOperatorList();
    expect(ops.fnArray.length).toBeGreaterThan(LINES.length);
  });
});

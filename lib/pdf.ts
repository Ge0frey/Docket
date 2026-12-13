// F7: the statement PDF. Drawn with pdf-lib in the browser (and in tests). Each receipt is one
// text line ("#4 …  NGN 419,732.04") so "Compare a copy" can read it back with pdf.js.
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import QRCode from "qrcode";
import { CURRENCIES, type Anchor, type Statement } from "./statement";
import { MONTHS, monthsIn, periodLabel } from "./period";
import { group, payment } from "./format";
import { payerSentence } from "./statement-text";
import { requirementResult } from "./request";

const A4: [number, number] = [595.28, 841.89];
const M = 48;
// The design tokens' values (navy-950, slate-600, cobalt-600, sun-400, tomato-700); a PDF can't read CSS variables.
const NAVY = rgb(0x0b / 255, 0x12 / 255, 0x40 / 255);
const MUTED = rgb(0x4a / 255, 0x50 / 255, 0x70 / 255);
const COBALT = rgb(0x1f / 255, 0x3f / 255, 0xd1 / 255);
const SUN = rgb(0xff / 255, 0xd2 / 255, 0x3f / 255);
const RED = rgb(0xc0 / 255, 0x26 / 255, 0x2d / 255);

export const PDF_MARKER = "Docket income statement";

export function pdfMoney(value: string, s: Pick<Statement, "currency">): string {
  return `${s.currency.toUpperCase()} ${group(value)}`;
}

/** The text of receipt line n exactly as the PDF prints it. */
export function pdfLine(r: Statement["receipts"][number], s: Statement, label: string): string {
  const d = new Date(r.blockTime);
  const when = `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()} ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")} UTC`;
  return `#${r.n}  ${when}  ${payment(r.amount, r.asset)}  ${label}  ${pdfMoney(r.value, s)}`;
}

/** Keep text within the standard font's character set (WinAnsi). */
function safe(text: string): string {
  return text.replace(/[^\x20-\x7E -ÿ–—‘’“”•…]/g, "?");
}

export async function buildStatementPdf(s: Statement, anchor: Anchor, verifyUrl: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Docket statement ${anchor.hash.slice(0, 8)}`);
  pdf.setSubject(`Income statement issued by the wallet owner ${s.wallet}`);
  pdf.setProducer("Docket");
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const labels = new Map(s.payers.map((p) => [p.address, p.label.trim() || `${p.address.slice(0, 4)}…${p.address.slice(-4)}`]));

  let page = pdf.addPage(A4);
  let y = A4[1] - M;
  const text = (t: string, size: number, f: PDFFont = font, color = NAVY, x = M) => {
    page.drawText(safe(t), { x, y, size, font: f, color });
  };
  const newPageIfNeeded = (need: number) => {
    if (y - need < M + 40) {
      footer(page, font, anchor, verifyUrl);
      page = pdf.addPage(A4);
      y = A4[1] - M;
    }
  };

  // Header and QR
  const qr = await QRCode.toDataURL(verifyUrl, { margin: 1, width: 400, errorCorrectionLevel: "M", color: { dark: "#0B1240", light: "#FFFFFF" } });
  const qrImg = await pdf.embedPng(qr);
  const qrSize = 120;
  page.drawImage(qrImg, { x: A4[0] - M - qrSize, y: A4[1] - M - qrSize + 10, width: qrSize, height: qrSize });

  text(PDF_MARKER, 20, bold);
  y -= 20;
  text("Issued by the wallet owner", 11, bold);
  y -= 15;
  text(`Wallet: ${s.wallet}`, 8.5, font, MUTED);
  y -= 13;
  text(`Period: ${periodLabel(s.period.from, s.period.to)}`, 10);
  y -= 13;
  text(`Currency: ${s.currency.toUpperCase()} (${CURRENCIES[s.currency].name}). CoinGecko market rate at the hour received.`, 9, font, MUTED);
  y -= 13;
  text(`Issued: ${s.issuedAt.replace("T", " ").replace("Z", " UTC")}. Anchored on Solana devnet (MVP).`, 9, font, MUTED);
  y -= 12;
  text("Scan the code to check this statement against the Solana record.", 8, font, MUTED);
  y -= 34;

  // Footed total
  const total = `Total ${pdfMoney(s.totals.value, s)}`;
  text(total, 26, bold);
  y -= 8;
  page.drawRectangle({ x: M, y, width: bold.widthOfTextAtSize(safe(total), 26), height: 3, color: NAVY });
  y -= 16;
  text(`${s.totals.count} payment${s.totals.count === 1 ? "" : "s"}`, 10, font, MUTED);
  y -= 28;

  // F16: the request this statement answers, and whether it meets it. Worded so "Compare a copy"
  // never reads it as a receipt line or the total.
  if (s.request) {
    const r = requirementResult(s.period, s.receipts, s.request);
    const line =
      `Answers the request "${s.request.label.replace(/#/g, "No. ")}": at least ${pdfMoney(s.request.minMonthly, s)} a month over the last ${s.request.windowDays} days. ` +
      `Average ${pdfMoney(r.average, s)} per 30 days: ${r.meets ? "meets it" : "doesn't meet it"} (Docket's analysis).`;
    for (const ln of wrap(line, bold, 9.5, A4[0] - 2 * M)) {
      text(ln, 9.5, bold);
      y -= 12.5;
    }
    y -= 14;
  }

  // Payday wall: one dot per day, a sun dot with its date for each day a receipt landed.
  y = drawWall(page, font, bold, s, y);
  y -= 18;

  // Receipt lines
  text("Receipts", 12, bold);
  y -= 6;
  page.drawRectangle({ x: M, y, width: A4[0] - 2 * M, height: 1.5, color: NAVY });
  y -= 16;
  for (const r of s.receipts) {
    newPageIfNeeded(30);
    text(pdfLine(r, s, labels.get(r.from) ?? r.from), 9);
    y -= 11;
    text(`tx ${r.txHash}  ·  price ${r.price} at ${r.priceAt.replace("T", " ").replace("Z", " UTC")}`, 6.5, font, MUTED, M + 14);
    y -= 13;
  }
  newPageIfNeeded(20);
  text(`Total ${pdfMoney(s.totals.value, s)}`, 10, bold);
  y -= 26;

  // Payer checks
  newPageIfNeeded(60);
  text("Payer checks (Docket's analysis)", 12, bold);
  y -= 6;
  page.drawRectangle({ x: M, y, width: A4[0] - 2 * M, height: 1.5, color: NAVY });
  y -= 16;
  for (const p of s.payers) {
    for (const ln of wrap(payerSentence(p, true), font, 9, A4[0] - 2 * M)) {
      newPageIfNeeded(14);
      text(ln, 9, p.fundedByWallet ? bold : font, p.fundedByWallet ? RED : NAVY);
      y -= 12;
    }
    y -= 6;
  }
  footer(page, font, anchor, verifyUrl);
  return pdf.save();
}

function footer(page: PDFPage, font: PDFFont, anchor: Anchor, verifyUrl: string) {
  const lines = [
    `Verify: ${verifyUrl}`,
    `Fingerprint ${anchor.hash}  ·  memo on Solana devnet, transaction ${anchor.memoTx.slice(0, 16)}…`,
    "Data by CoinGecko API. Payer checks are Docket's analysis. Docket is not a bank; this statement is issued by the wallet owner.",
  ];
  lines.forEach((l, i) => page.drawText(safe(l), { x: M, y: M - 10 + (lines.length - 1 - i) * 10, size: 6.5, font, color: MUTED }));
}

function wrap(t: string, font: PDFFont, size: number, width: number): string[] {
  const words = safe(t).split(" ");
  const out: string[] = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (font.widthOfTextAtSize(next, size) > width && line) {
      out.push(line);
      line = w;
    } else line = next;
  }
  if (line) out.push(line);
  return out;
}

function drawWall(page: PDFPage, font: PDFFont, bold: PDFFont, s: Statement, top: number): number {
  const months = monthsIn(s.period.from, s.period.to);
  const paid = new Set(s.receipts.map((r) => r.blockTime.slice(0, 10)));
  const cols = Math.min(6, months.length);
  const gap = 12;
  const colW = (A4[0] - 2 * M - gap * (cols - 1)) / cols;
  const cell = colW / 7;
  const r = cell * 0.42;
  let y = top;
  for (let row = 0; row * cols < months.length; row++) {
    const slice = months.slice(row * cols, row * cols + cols);
    slice.forEach(([yy, mm], i) => {
      const x0 = M + i * (colW + gap);
      page.drawText(MONTHS[mm].toUpperCase(), { x: x0, y, size: 8, font: bold, color: NAVY });
      const lead = (new Date(Date.UTC(yy, mm, 1)).getUTCDay() + 6) % 7;
      const days = new Date(Date.UTC(yy, mm + 1, 0)).getUTCDate();
      for (let d = 1; d <= days; d++) {
        const idx = lead + d - 1;
        const cx = x0 + (idx % 7) * cell + cell / 2;
        const cy = y - 10 - Math.floor(idx / 7) * cell - cell / 2;
        const date = `${yy}-${String(mm + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
        if (paid.has(date)) {
          page.drawCircle({ x: cx, y: cy, size: r, color: SUN });
          const label = String(d);
          const sz = Math.min(5.5, r * 1.1);
          page.drawText(label, { x: cx - bold.widthOfTextAtSize(label, sz) / 2, y: cy - sz / 3, size: sz, font: bold, color: NAVY });
        } else {
          page.drawCircle({ x: cx, y: cy, size: r, color: COBALT, opacity: 0.14 });
        }
      }
    });
    y -= 10 + 6 * cell + 14;
  }
  page.drawText("Each yellow day: a payment found on Solana, paid to this wallet.", { x: M, y: y + 4, size: 6.5, font, color: MUTED });
  return y - 6;
}

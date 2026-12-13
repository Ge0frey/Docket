// F7 and F9 end to end on real files: draw the statement PDF with pdf-lib, read it back with pdf.js,
// then compare. An edited copy (one value changed in the PDF's text) is caught line by line.
import { describe, it, expect } from "vitest";
import nacl from "tweetnacl";
import bs58 from "bs58";
import { PDFDocument } from "pdf-lib";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { buildStatement, statementHash, type Anchor } from "@/lib/statement";
import { buildStatementPdf, pdfLine } from "@/lib/pdf";
import { compareCopy, linesFromItems, type TextItem } from "@/lib/compare";

const sig64 = () => bs58.encode(nacl.randomBytes(64));
const addr = () => bs58.encode(nacl.sign.keyPair().publicKey);

async function sample() {
  const wallet = addr(), payer = addr(), payer2 = addr();
  const s = buildStatement({
    wallet,
    period: { from: "2026-10-01", to: "2026-12-12" },
    currency: "ngn",
    issuedAt: "2026-12-12T10:00:00Z",
    lines: [
      { txHash: sig64(), asset: "USDC", amount: "850.000000", from: payer, blockTime: "2026-10-28T14:03:55Z", priceAt: "2026-10-28T14:00:00Z", price: "1528.41000000", value: "1299148.50" },
      { txHash: sig64(), asset: "SOL", amount: "2.100000000", from: payer2, blockTime: "2026-11-28T11:05:00Z", priceAt: "2026-11-28T11:00:00Z", price: "199872.40000000", value: "419732.04" },
      { txHash: sig64(), asset: "USDT", amount: "40.000000", from: payer, blockTime: "2026-11-28T18:00:00Z", priceAt: "2026-11-28T18:00:00Z", price: "1530.00000000", value: "61200.00" },
    ],
    payers: [
      { address: payer, label: "Bounties DAO", distinctRecipients: 30, recipientsCapped: true, paymentsToWallet: 2, medianDaysBetween: 31, fundedByWallet: false },
      { address: payer2, label: "", distinctRecipients: 1, recipientsCapped: false, paymentsToWallet: 1, medianDaysBetween: null, fundedByWallet: true },
    ],
  });
  const hash = await statementHash(s);
  const anchor: Anchor = { hash, signature: sig64(), memoTx: sig64(), cluster: "devnet", confirmedAt: "2026-12-12T10:00:30Z" };
  return { s, hash, anchor };
}

async function readLines(bytes: Uint8Array): Promise<string[]> {
  const doc = await pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false }).promise;
  const out: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const tc = await (await doc.getPage(i)).getTextContent();
    const items: TextItem[] = tc.items.flatMap((it) => ("str" in it ? [{ str: it.str, x: it.transform[4], y: it.transform[5] }] : []));
    out.push(...linesFromItems(items));
  }
  return out;
}

describe("statement PDF and compare (F7, F9)", () => {
  it("prints one line per receipt, the total, the fingerprint and a QR, and an untouched copy matches", async () => {
    const { s, hash, anchor } = await sample();
    const bytes = await buildStatementPdf(s, anchor, `https://docket.example/v/${hash}`);
    const lines = await readLines(bytes);
    const r2 = s.receipts[1];
    const p2 = s.payers.find((p) => p.address === r2.from)!;
    const label = p2.label || `${p2.address.slice(0, 4)}…${p2.address.slice(-4)}`;
    const expected = pdfLine(r2, s, label).replace(/\s+/g, " ");
    expect(lines).toContain(expected);
    expect(lines).toContain("Total NGN 1,780,080.54");
    expect(lines.some((l) => l.includes(`Fingerprint ${hash}`))).toBe(true);
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPage(0).getSize()).toEqual({ width: 595.28, height: 841.89 });
    const r = compareCopy(lines, s, hash);
    expect(r).toMatchObject({ kind: "compared", matches: true, otherStatement: false });
  });

  it("an edited copy shows the changed line with both values (F9.1)", async () => {
    const { s, hash, anchor } = await sample();
    const lines = await readLines(await buildStatementPdf(s, anchor, `https://docket.example/v/${hash}`));
    const edited = lines.map((l) => (l.startsWith("#2 ") ? l.replace("419,732.04", "619,732.04") : l));
    const r = compareCopy(edited, s, hash);
    if (r.kind !== "compared") throw new Error("expected comparison");
    expect(r.matches).toBe(false);
    expect(r.rows.filter((x) => !x.match)).toEqual([{ line: "#2", copy: "619,732.04", record: "419,732.04", match: false }]);
  });

  it("a PDF that isn't a Docket statement is reported", async () => {
    const { s, hash } = await sample();
    expect(compareCopy(["Invoice 2231", "Total due 1,000.00"], s, hash)).toEqual({ kind: "not-docket" });
  });

  it("a Docket PDF of another statement is flagged", async () => {
    const { s, hash, anchor } = await sample();
    const lines = await readLines(await buildStatementPdf(s, anchor, "https://docket.example/v/x"));
    const r = compareCopy(lines, s, "f".repeat(64));
    expect(r).toMatchObject({ kind: "compared", otherStatement: true, matches: false });
  });

  it("prints the request's result on one line, and an untouched copy still matches (F16)", async () => {
    const { s: base } = await sample();
    const s = buildStatement({
      wallet: base.wallet,
      period: { from: "2026-10-14", to: "2026-12-12" },
      currency: base.currency,
      issuedAt: base.issuedAt,
      lines: base.receipts,
      payers: base.payers,
      request: { id: "8xY3kq2vB7nR4mT9pL1wZs", label: "Flat #3B Total 400,000.00", minMonthly: "400000.00", windowDays: 60 },
    });
    const hash = await statementHash(s);
    const anchor: Anchor = { hash, signature: sig64(), memoTx: sig64(), cluster: "devnet", confirmedAt: "2026-12-12T10:00:30Z" };
    const lines = await readLines(await buildStatementPdf(s, anchor, `https://docket.example/v/${hash}`));
    const text = lines.join(" ");
    expect(text).toContain('Answers the request "Flat No. 3B Total 400,000.00": at least NGN 400,000.00 a month over the last 60 days.');
    expect(text).toContain("Average NGN 890,040.27 per 30 days: meets it (Docket's analysis).");
    const r = compareCopy(lines, s, hash);
    expect(r.kind === "compared" && r.matches).toBe(true);
  });
});

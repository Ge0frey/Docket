// F9: compare the text of an uploaded PDF with the verified statement, line by line.
import { PDF_MARKER } from "./pdf";
import { group } from "./format";
import type { Statement } from "./statement";

export interface TextItem {
  str: string;
  x: number;
  y: number;
}

/** Joins text items into lines by their vertical position (editors often split or re-flow text). */
export function linesFromItems(items: TextItem[]): string[] {
  const rows: { y: number; parts: TextItem[] }[] = [];
  for (const it of items) {
    if (!it.str.trim()) continue;
    const row = rows.find((r) => Math.abs(r.y - it.y) < 2.5);
    if (row) row.parts.push(it);
    else rows.push({ y: it.y, parts: [it] });
  }
  return rows
    .sort((a, b) => b.y - a.y)
    .map((r) => r.parts.sort((a, b) => a.x - b.x).map((p) => p.str).join(" ").replace(/\s+/g, " ").trim());
}

export interface DiffRow {
  line: string; // "#4" or "Total"
  copy: string | null;
  record: string;
  match: boolean;
}

export type CompareResult =
  | { kind: "not-docket" }
  | { kind: "compared"; rows: DiffRow[]; matches: boolean; otherStatement: boolean };

const MONEY = /([A-Z]{3})\s*([\d,]+\.\d{2})\s*$/;

export function compareCopy(lines: string[], s: Statement, hash: string): CompareResult {
  const text = lines.join("\n");
  if (!text.includes(PDF_MARKER) && !/Fingerprint [0-9a-f]{64}/.test(text)) return { kind: "not-docket" };
  const copyLines = new Map<number, string>();
  let copyTotal: string | null = null;
  for (const l of lines) {
    const m = l.match(/^#\s?(\d+)\s/);
    if (m) {
      const v = l.match(MONEY);
      if (v && !copyLines.has(Number(m[1]))) copyLines.set(Number(m[1]), v[2]);
      continue;
    }
    const t = l.match(/^Total\s+[A-Z]{3}\s*([\d,]+\.\d{2})\s*$/);
    if (t) copyTotal = t[1];
  }
  if (copyLines.size === 0 && copyTotal === null) return { kind: "not-docket" };
  const rows: DiffRow[] = s.receipts.map((r) => {
    const copy = copyLines.get(r.n) ?? null;
    const record = group(r.value);
    return { line: `#${r.n}`, copy, record, match: copy === record };
  });
  for (const [n, v] of copyLines) if (n > s.receipts.length) rows.push({ line: `#${n}`, copy: v, record: "—", match: false });
  const recordTotal = group(s.totals.value);
  rows.push({ line: "Total", copy: copyTotal, record: recordTotal, match: copyTotal === recordTotal });
  const fp = text.match(/Fingerprint ([0-9a-f]{64})/);
  const otherStatement = !!fp && fp[1] !== hash;
  return { kind: "compared", rows, matches: !otherStatement && rows.every((r) => r.match), otherStatement };
}

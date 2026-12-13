// Exact decimal arithmetic on strings, so the statement hashes the same everywhere.
// A decimal is held as a BigInt of units at a given scale (digits after the point).

export interface Dec {
  units: bigint;
  scale: number;
}

const DEC_RE = /^-?\d+(\.\d+)?$/;

export function parseDec(s: string): Dec {
  if (!DEC_RE.test(s)) throw new Error(`not a decimal: ${s}`);
  const neg = s.startsWith("-");
  const body = neg ? s.slice(1) : s;
  const [int, frac = ""] = body.split(".");
  const units = BigInt(int + frac) * (neg ? -1n : 1n);
  return { units, scale: frac.length };
}

export function rescale(d: Dec, scale: number): Dec {
  if (scale === d.scale) return d;
  if (scale > d.scale) return { units: d.units * 10n ** BigInt(scale - d.scale), scale };
  // Round half away from zero when dropping digits.
  const div = 10n ** BigInt(d.scale - scale);
  const q = d.units / div;
  const r = d.units % div;
  const twice = (r < 0n ? -r : r) * 2n;
  const bump = twice >= div ? (d.units < 0n ? -1n : 1n) : 0n;
  return { units: q + bump, scale };
}

export function formatDec(d: Dec): string {
  const neg = d.units < 0n;
  const abs = (neg ? -d.units : d.units).toString().padStart(d.scale + 1, "0");
  const int = abs.slice(0, abs.length - d.scale);
  const frac = d.scale ? "." + abs.slice(abs.length - d.scale) : "";
  return (neg ? "-" : "") + int + frac;
}

/** Normalise a decimal string to a fixed scale, e.g. fixed("850", 6) === "850.000000". */
export function fixed(s: string, scale: number): string {
  return formatDec(rescale(parseDec(s), scale));
}

export function mul(a: string, b: string, scale: number): string {
  const x = parseDec(a);
  const y = parseDec(b);
  return formatDec(rescale({ units: x.units * y.units, scale: x.scale + y.scale }, scale));
}

export function add(values: string[], scale: number): string {
  let total = 0n;
  for (const v of values) total += rescale(parseDec(v), scale).units;
  return formatDec({ units: total, scale });
}

/** Integer base units (lamports, token raw amounts) to a decimal string. */
export function fromBaseUnits(raw: string | bigint, decimals: number): string {
  return formatDec({ units: BigInt(raw), scale: decimals });
}

/** |a - b| / |b| as a float, for tolerance checks only (never stored). */
export function relDiff(a: string, b: string): number {
  const x = Number(a);
  const y = Number(b);
  if (y === 0) return x === 0 ? 0 : Infinity;
  return Math.abs(x - y) / Math.abs(y);
}

/** A float price from an API, held at a fixed scale of 8 digits. */
export function priceString(p: number): string {
  if (!Number.isFinite(p) || p < 0) throw new Error("bad price");
  return p.toFixed(8);
}

/** Compares two decimals exactly: -1, 0 or 1. */
export function cmpDec(a: string, b: string): number {
  const x = parseDec(a);
  const y = parseDec(b);
  const scale = Math.max(x.scale, y.scale);
  const u = rescale(x, scale).units;
  const v = rescale(y, scale).units;
  return u < v ? -1 : u > v ? 1 : 0;
}

/** a ÷ n for a positive whole n, at a fixed scale, rounding half away from zero. */
export function divInt(a: string, n: number, scale: number): string {
  if (!Number.isInteger(n) || n <= 0) throw new Error("divisor must be a positive whole number");
  const units = rescale(parseDec(a), scale).units;
  const d = BigInt(n);
  const q = units / d;
  const r = units % d;
  const bump = (r < 0n ? -r : r) * 2n >= d ? (units < 0n ? -1n : 1n) : 0n;
  return formatDec({ units: q + bump, scale });
}

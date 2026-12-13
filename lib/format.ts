// Display formatting. Money is formatted from its decimal string, never through a float.
import { CURRENCIES, type Asset, type Currency } from "./statement";
import { MONTHS } from "./period";

export function group(dec: string): string {
  const neg = dec.startsWith("-");
  const [int, frac] = (neg ? dec.slice(1) : dec).split(".");
  const g = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return (neg ? "-" : "") + g + (frac !== undefined ? "." + frac : "");
}

export function money(value: string, currency: Currency): string {
  return CURRENCIES[currency].symbol + group(value);
}

/** Token amount with at least 2 decimals and no trailing zeros beyond them. */
export function tokenAmount(amount: string): string {
  const [int, frac = ""] = amount.split(".");
  const trimmed = frac.replace(/0+$/, "");
  return group(int) + "." + (trimmed.length >= 2 ? trimmed : trimmed.padEnd(2, "0"));
}

export function payment(amount: string, asset: Asset): string {
  return `${tokenAmount(amount)} ${asset}`;
}

export function shortAddr(a: string): string {
  return a.length > 12 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a;
}

/** "28 Jun 2026 · 14:03" in UTC */
export function dateTime(iso: string): string {
  const d = new Date(iso);
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()} · ${hh}:${mm}`;
}

export function dayMonth(iso: string): string {
  const d = new Date(iso);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

export function longDate(iso: string): string {
  const d = new Date(iso);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

const EURO = ["de", "fr", "es", "it", "nl", "pt", "fi", "ie", "at", "be", "gr", "sk", "si", "ee", "lv", "lt", "lu", "mt", "cy", "hr"];

/** The statement currency suggested by the browser's locale, else USD. */
export function localeCurrency(locale: string | undefined): Currency {
  if (!locale) return "usd";
  const [lang, region = ""] = locale.toLowerCase().split("-");
  const r = region || lang;
  if (r === "ng") return "ngn";
  if (r === "ar") return "ars";
  if (r === "ph" || lang === "fil" || lang === "tl") return "php";
  if (r === "in" || lang === "hi") return "inr";
  if (r === "gb") return "gbp";
  if (EURO.includes(r) && region) return "eur";
  return "usd";
}

export function explorerTx(sig: string, cluster: "mainnet" | "devnet"): string {
  return `https://explorer.solana.com/tx/${sig}${cluster === "devnet" ? "?cluster=devnet" : ""}`;
}

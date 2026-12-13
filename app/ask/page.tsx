"use client";
// SC7 Ask (F16): a reader asks for proof of income: what it's for, the currency, the monthly
// minimum and how many days to look back. Creating it gives a link to send to the earner.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api, ApiError } from "@/lib/client/api";
import { CURRENCIES, CURRENCY_CODES, type Currency } from "@/lib/statement";
import { WINDOWS, requestPeriod, type WindowDays } from "@/lib/request";
import { TOKEN_HISTORY_FROM } from "@/lib/period";
import { localeCurrency, longDate } from "@/lib/format";

export default function AskPage() {
  const router = useRouter();
  const [label, setLabel] = useState("");
  const [currency, setCurrency] = useState<Currency>("usd");
  const [minMonthly, setMinMonthly] = useState("");
  const [windowDays, setWindowDays] = useState<WindowDays>(60);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const reachesBack = requestPeriod(windowDays).from < TOKEN_HISTORY_FROM;

  // Suggest the browser's currency once mounted (the server render can't know it).
  useEffect(() => setCurrency(localeCurrency(navigator.language)), []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ id: string }>("/api/requests", { method: "POST", body: JSON.stringify({ label, currency, minMonthly, windowDays }) });
      router.push(`/ask/${r.id}`);
    } catch (err) {
      setBusy(false);
      setError(err instanceof ApiError && err.source === "input" ? err.message : "Couldn't create the request. Try again.");
    }
  };

  return (
    <>
      <header className="reader-bar band">
        <Link className="wordmark" href="/">Docket</Link>
        <span className="semi">Ask for proof of income</span>
      </header>
      <main id="content" className="page">
        <div className="ask">
          <h1 className="ask__title semi">Ask someone for proof of income</h1>
          <p>
            Set what you need. Docket gives you a link to send them. They connect the wallet they&apos;re paid to and issue a
            statement that answers your request, and you can check every payment yourself.
          </p>
          <form onSubmit={submit} noValidate>
            <label>
              What it&apos;s for
              <input className="input" name="label" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} placeholder="Flat 3B application" required />
              <span className="hint">Anyone with the link sees this, so leave out names and other personal details.</span>
            </label>
            <label>
              Currency
              <select className="input" name="currency" value={currency} onChange={(e) => setCurrency(e.target.value as Currency)}>
                {CURRENCY_CODES.map((c) => (
                  <option key={c} value={c}>{c.toUpperCase()} {CURRENCIES[c].symbol} · {CURRENCIES[c].name}</option>
                ))}
              </select>
            </label>
            <label>
              Monthly income, at least
              <span className="money-input">
                <b aria-hidden="true">{CURRENCIES[currency].symbol}</b>
                <input className="input num" name="minMonthly" inputMode="decimal" value={minMonthly} onChange={(e) => setMinMonthly(e.target.value)} placeholder="400000" required />
              </span>
              <span className="hint">Judged as the average per 30 days.</span>
            </label>
            <label>
              Look back over
              <select className="input" name="windowDays" value={windowDays} onChange={(e) => setWindowDays(Number(e.target.value) as WindowDays)}>
                {WINDOWS.map((w) => (
                  <option key={w} value={w}>The last {w} days</option>
                ))}
              </select>
              {reachesBack && (
                <span className="hint coverage is-warn">
                  USDC and USDT records start on {longDate(TOKEN_HISTORY_FROM)}, so before then only SOL payments can be counted.
                </span>
              )}
            </label>
            {error && <p className="field-error" role="alert">{error}</p>}
            <button type="submit" className="btn btn--primary" disabled={busy}>
              {busy ? "Creating…" : "Create request"}
            </button>
          </form>
        </div>
      </main>
    </>
  );
}

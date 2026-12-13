"use client";
// SC2 Receipts: choose the income receipts, label payers, see values, totals and payer checks.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Attribution } from "@/components/Attribution";
import { AppBar } from "@/components/AppBar";
import { PaydayWall } from "@/components/PaydayWall";
import { Cadence, PayerFacts, payerName } from "@/components/PayerCard";
import { useDraft, receiptKey, type PayerFacts as Facts, type ReceiptsCoverage, type ValuedLine } from "@/lib/client/draft";
import { api, ApiError, SOURCE_LABEL } from "@/lib/client/api";
import { monthlySubtotals, payersOf, rowsOf, tickedRows, totalOfRows } from "@/lib/client/selection";
import { CURRENCIES, CURRENCY_CODES, type Currency, type RawReceipt } from "@/lib/statement";
import { lastMonths } from "@/lib/period";
import { dateTime, explorerTx, longDate, money, payment, shortAddr } from "@/lib/format";

interface ReceiptsResponse {
  receipts: RawReceipt[];
  coverage: ReceiptsCoverage;
  errors: { source: string; error: string }[];
}

type Phase = "idle" | "finding" | "valuing" | "done" | "failed" | "cancelled";


/** Ledger rows rendered at a time; busy wallets can have thousands of receipts. */
const PAGE = 100;
/** Matches the valuation API's per-request limit. */
const VALUE_BATCH = 1000;
/** Payer checks run in parallel at most this many at a time. */
const PAYER_CONCURRENCY = 2;
export default function ReceiptsPage() {
  const router = useRouter();
  const { draft, ready, update } = useDraft();
  const [phase, setPhase] = useState<Phase>("idle");
  const [slow, setSlow] = useState(false);
  const [sourceErrors, setSourceErrors] = useState<{ source: string; error: string }[]>([]);
  const [failMsg, setFailMsg] = useState("");
  const [valueError, setValueError] = useState(false);
  const [payerState, setPayerState] = useState<Record<string, "loading" | "error">>({});
  const abort = useRef<AbortController | null>(null);
  const loadedKey = useRef<string | null>(null);

  const key = draft.address ? `${draft.address}|${draft.period.from}|${draft.period.to}` : null;

  useEffect(() => {
    if (ready && !draft.address) router.replace("/");
  }, [ready, draft.address, router]);

  const value = useCallback(
    async (receipts: RawReceipt[], currency: Currency, signal: AbortSignal) => {
      setPhase("valuing");
      setValueError(false);
      try {
        // The valuation API takes up to VALUE_BATCH receipts per call; prices are cached server-side.
        const values: Record<string, ValuedLine | null> = {};
        for (let start = 0; start < receipts.length; start += VALUE_BATCH) {
          const batch = receipts.slice(start, start + VALUE_BATCH);
          const r = await api<{ lines: (ValuedLine & { index: number })[]; missing: number[] }>("/api/value", {
            method: "POST",
            body: JSON.stringify({ receipts: batch, currency }),
            signal,
            timeoutMs: 90000,
          });
          for (const l of r.lines) values[receiptKey(batch[l.index])] = { txHash: l.txHash, priceAt: l.priceAt, price: l.price, value: l.value };
          for (const i of r.missing) values[receiptKey(batch[i])] = null;
        }
        update({ values, valuedIn: currency });
        setPhase("done");
      } catch (e) {
        if (e instanceof ApiError && e.source === "cancelled") return setPhase("cancelled");
        setValueError(true);
        setPhase("done");
      }
    },
    [update],
  );

  const load = useCallback(async () => {
    if (!draft.address || !key) return;
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;
    loadedKey.current = key;
    setPhase("finding");
    setSourceErrors([]);
    setFailMsg("");
    try {
      const r = await api<ReceiptsResponse>(
        `/api/receipts?wallet=${encodeURIComponent(draft.address)}&from=${draft.period.from}&to=${draft.period.to}`,
        { signal: ctrl.signal, timeoutMs: 150000 },
      );
      setSourceErrors(r.errors);
      update((d) => ({ receipts: r.receipts, coverage: r.coverage, receiptsKey: key, values: {}, valuedIn: null, selected: keepSelection(d.selected, r.receipts) }));
      if (r.receipts.length) await value(r.receipts, draft.currency, ctrl.signal);
      else setPhase("done");
    } catch (e) {
      if (e instanceof ApiError && e.source === "cancelled") return setPhase("cancelled");
      const body = e instanceof ApiError ? (e.body as { errors?: { source: string; error: string }[] } | undefined) : undefined;
      setSourceErrors(body?.errors ?? []);
      setFailMsg(e instanceof Error ? e.message : "failed");
      setPhase("failed");
    }
  }, [draft.address, draft.period.from, draft.period.to, draft.currency, key, update, value]);

  // Load receipts for this address and period (cached in the draft across refreshes).
  useEffect(() => {
    if (!ready || !key) return;
    if (draft.receiptsKey === key && draft.receipts) {
      if (phase === "idle") setPhase("done");
      return;
    }
    if (loadedKey.current !== key) void load();
  }, [ready, key, draft, load, phase]);

  // Revalue when the currency changes; receipts stay cached.
  useEffect(() => {
    if (!ready || phase !== "done" || valueError || !draft.receipts?.length || draft.valuedIn === draft.currency) return;
    const ctrl = new AbortController();
    abort.current = ctrl;
    void value(draft.receipts, draft.currency, ctrl.signal);
  }, [ready, phase, valueError, draft, value]);

  // "Still working" after 30 s.
  useEffect(() => {
    setSlow(false);
    if (phase !== "finding" && phase !== "valuing") return;
    const t = setTimeout(() => setSlow(true), 30000);
    return () => clearTimeout(t);
  }, [phase]);

  const rows = useMemo(() => rowsOf(draft), [draft]);
  const [shown, setShown] = useState(PAGE);
  const ticked = useMemo(() => tickedRows(rows), [rows]);
  const payers = useMemo(() => payersOf(rows, draft.labels), [rows, draft.labels]);
  const total = useMemo(() => totalOfRows(rows), [rows]);
  const subtotals = useMemo(() => monthlySubtotals(rows, draft.period.from, draft.period.to), [rows, draft.period]);

  // Payer checks for every payer of a ticked receipt.
  const checkPayer = useCallback(
    async (payer: string) => {
      if (!draft.address) return;
      setPayerState((s) => ({ ...s, [payer]: "loading" }));
      try {
        const f = await api<Facts>(`/api/payer-check?payer=${encodeURIComponent(payer)}&wallet=${encodeURIComponent(draft.address)}`, { timeoutMs: 90000 });
        update((d) => ({ payerFacts: { ...d.payerFacts, [payer]: f } }));
        setPayerState((s) => {
          const n = { ...s };
          delete n[payer];
          return n;
        });
      } catch {
        setPayerState((s) => ({ ...s, [payer]: "error" }));
      }
    },
    [draft.address, update],
  );
  useEffect(() => {
    // At most PAYER_CONCURRENCY checks at once, to stay within the data source's rate limits.
    let free = PAYER_CONCURRENCY - Object.values(payerState).filter((s) => s === "loading").length;
    for (const p of payers) {
      if (free <= 0) break;
      if (!draft.payerFacts[p.address] && !payerState[p.address]) {
        free--;
        void checkPayer(p.address);
      }
    }
  }, [payers, draft.payerFacts, payerState, checkPayer]);

  if (!ready || !draft.address) return null;

  const cur = draft.currency;
  const busy = phase === "finding" || phase === "valuing";
  const hasRows = rows.length > 0;
  const allPayersChecked = payers.every((p) => draft.payerFacts[p.address]);
  const canContinue = ticked.length > 0 && allPayersChecked && !busy;
  const coverage = draft.coverage;
  const solShort = !!(coverage && coverage.solScanned >= coverage.solScanLimit && coverage.solOldest && coverage.solOldest.slice(0, 10) > draft.period.from);
  const cgShort = !!(coverage?.cgFrom && coverage.cgFrom > draft.period.from);

  const setMonths = (m: 3 | 6 | 12) => update({ months: m, period: lastMonths(m) });
  const toggle = (k: string, on: boolean) => update((d) => ({ selected: { ...d.selected, [k]: on } }));

  return (
    <>
      <AppBar step="receipts" />
      <main id="content" className="page">
        <div className="controls">
          <label>
            Period
            <select className="input" value={draft.months} onChange={(e) => setMonths(Number(e.target.value) as 3 | 6 | 12)} disabled={busy}>
              <option value={3}>Last 3 months</option>
              <option value={6}>Last 6 months</option>
              <option value={12}>Last 12 months</option>
            </select>
          </label>
          <label>
            Currency
            <select className="input" value={cur} onChange={(e) => { setValueError(false); update({ currency: e.target.value as Currency }); }} disabled={busy}>
              {CURRENCY_CODES.map((c) => (
                <option key={c} value={c}>{c.toUpperCase()} {CURRENCIES[c].symbol}</option>
              ))}
            </select>
          </label>
          {coverage && (
            <p className={`coverage${solShort || cgShort || coverage.cgCapped ? " is-warn" : ""}`}>
              {coverage.cgFrom
                ? cgShort
                  ? coverage.cgCapped
                    ? `USDC and USDT records from ${longDate(coverage.cgFrom)} only: this wallet has more than Docket can list (CoinGecko transfers)`
                    : `USDC and USDT records available from ${longDate(coverage.cgFrom)} (CoinGecko transfers)`
                  : `CoinGecko transfers from ${longDate(coverage.cgFrom)}`
                : "CoinGecko transfers unavailable"}
              {" · "}
              {solShort
                ? `SOL records available from ${longDate(coverage.solOldest!)} (Solana RPC, last ${coverage.solScanLimit} transactions)`
                : `SOL via Solana RPC, last ${coverage.solScanLimit} transactions`}

            </p>
          )}
        </div>

        <div aria-live="polite">
          {phase === "finding" && (
            <div className="state-msg">
              <p className="state-msg__line"><span className="pulse" aria-hidden="true" />Finding your receipts…</p>
              <div className="skeleton" aria-hidden="true"><span /><span /><span /><span /></div>
            </div>
          )}
          {phase === "valuing" && (
            <div className="state-msg">
              <p className="state-msg__line"><span className="pulse" aria-hidden="true" />Valuing in {cur.toUpperCase()}…</p>
            </div>
          )}
          {busy && slow && (
            <div className="state-msg" style={{ paddingTop: 0 }}>
              <p>Still working — large wallets take longer</p>
              <button type="button" className="btn btn--secondary" onClick={() => abort.current?.abort()}>Cancel</button>
            </div>
          )}
          {phase === "cancelled" && (
            <div className="state-msg">
              <p className="state-msg__line">Stopped. Nothing was loaded.</p>
              <button type="button" className="btn btn--secondary" onClick={() => { loadedKey.current = null; void load(); }}>Try again</button>
            </div>
          )}
          {phase === "failed" && (
            <div className="state-msg state-msg--error">
              <p className="state-msg__line">Your receipts couldn&apos;t load.</p>
              {sourceErrors.length ? (
                <ul>{sourceErrors.map((e) => <li key={e.source}>{SOURCE_LABEL[e.source] ?? e.error}</li>)}</ul>
              ) : (
                <p>{failMsg}</p>
              )}
              <button type="button" className="btn btn--secondary" onClick={() => { loadedKey.current = null; void load(); }}>Retry</button>
            </div>
          )}
          {phase !== "failed" && sourceErrors.map((e) => (
            <div key={e.source} className="state-msg state-msg--error">
              <p className="state-msg__line">{SOURCE_LABEL[e.source] ?? `${e.source} couldn't load`}</p>
              <p>The other receipts are still here.</p>
              <button type="button" className="btn btn--secondary" onClick={() => { loadedKey.current = null; void load(); }}>Retry</button>
            </div>
          ))}
          {valueError && (
            <div className="state-msg state-msg--error">
              <p className="state-msg__line">Prices couldn&apos;t load from CoinGecko.</p>
              <button type="button" className="btn btn--secondary" onClick={() => draft.receipts && void value(draft.receipts, cur, new AbortController().signal)}>Retry</button>
            </div>
          )}
          {phase === "done" && !hasRows && sourceErrors.length < 2 && (
            <div className="state-msg">
              <p className="state-msg__line">No USDC, USDT or SOL arrived in this period</p>
              {draft.months < 12 && <button type="button" className="btn btn--secondary" onClick={() => setMonths(12)}>Try a longer period</button>}
            </div>
          )}
        </div>

        {hasRows && phase !== "finding" && (
          <div className="receipts">
            <div className="wallstrip band">
              <PaydayWall
                from={draft.period.from}
                to={draft.period.to}
                variant="strip"
                live
                label={`Ticked payments by day: ${ticked.length} payment${ticked.length === 1 ? "" : "s"}`}
                days={ticked.map((r) => ({ date: r.receipt.blockTime.slice(0, 10), state: "paid" as const }))}
              />
            </div>
            <div className="receipts__main">
              <div className="table-wrap">
                <table className="ledger ledger--pick">
                  <caption className="sr-only">Incoming payments; tick the ones that are income</caption>
                  <thead>
                    <tr>
                      <th scope="col">Income</th>
                      <th scope="col">Received (UTC)</th>
                      <th scope="col" className="num">Payment</th>
                      <th scope="col">From</th>
                      <th scope="col" className="num">Value {CURRENCIES[cur].symbol}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.slice(0, shown).map((r) => {
                      const label = draft.labels[r.receipt.from];
                      const noPrice = r.valued === null;
                      return (
                        <tr key={r.key} className={r.ticked ? "" : "is-off"}>
                          <td>
                            <label>
                              <input
                                type="checkbox"
                                checked={r.ticked}
                                disabled={!r.valued}
                                onChange={(e) => toggle(r.key, e.target.checked)}
                                aria-label={`Count ${payment(r.receipt.amount, r.receipt.asset)} received ${dateTime(r.receipt.blockTime)} as income`}
                              />
                            </label>
                          </td>
                          <td>
                            {dateTime(r.receipt.blockTime)}
                            <a href={explorerTx(r.receipt.txHash, "mainnet")} target="_blank" rel="noreferrer" style={{ display: "block" }}>
                              Explorer<span className="sr-only"> (opens in a new tab)</span>
                            </a>
                          </td>
                          <td className="num">{payment(r.receipt.amount, r.receipt.asset)}</td>
                          <td>
                            {label || <span className="muted">No label</span>} <code className="mono">{shortAddr(r.receipt.from)}</code>
                          </td>
                          <td className="num">
                            {noPrice ? <span className="no-price">No price for this hour</span> : r.valued ? money(r.valued.value, cur) : "…"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={4}>{ticked.length} of {rows.length} ticked</td>
                      <td className="num footed">{money(total, cur)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
              {rows.length > shown && (
                <p className="more-rows">
                  Showing {shown.toLocaleString("en-US")} of {rows.length.toLocaleString("en-US")} receipts.{" "}
                  <button type="button" className="btn btn--secondary btn--small" onClick={() => setShown((n) => n + PAGE)}>
                    Show {Math.min(PAGE, rows.length - shown)} more
                  </button>
                </p>
              )}
              {rows.some((r) => r.valued === null) && (
                <p className="note">Receipts marked <b>No price for this hour</b> are left out of the totals.</p>
              )}
              <dl className="subtotals" aria-label="Monthly subtotals">
                {subtotals.map((s) => (
                  <div key={s.ym}>
                    <dt>{s.label}</dt>
                    <dd>{money(s.value, cur)}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <aside className="payers" aria-label="Payer checks">
              {payers.length === 0 && <p className="muted">Tick a receipt to see its payer check.</p>}
              {payers.map((p) => {
                const f = draft.payerFacts[p.address];
                const st = payerState[p.address];
                return (
                  <article className="payer" key={p.address}>
                    <h3>
                      {payerName(p)}
                      {p.label.trim() && (
                        <>
                          {" "}
                          <code className="mono">{shortAddr(p.address)}</code>
                        </>
                      )}
                    </h3>
                    <Cadence p={p} />
                    <label className="payer__label">
                      Label
                      <input
                        className="input"
                        value={draft.labels[p.address] ?? ""}
                        placeholder="Who paid you"
                        maxLength={60}
                        onChange={(e) => update((d) => ({ labels: { ...d.labels, [p.address]: e.target.value } }))}
                      />
                    </label>
                    {f ? (
                      <PayerFacts p={{ ...p, ...f }} />
                    ) : st === "error" ? (
                      <div>
                        <p className="inline-error">Payer check couldn&apos;t load</p>
                        <button type="button" className="btn btn--secondary btn--small" onClick={() => void checkPayer(p.address)}>Retry</button>
                      </div>
                    ) : (
                      <p className="muted"><span className="pulse" aria-hidden="true" style={{ display: "inline-block", marginRight: 8 }} />Checking this payer…</p>
                    )}
                    <p className="label-analysis">Docket&apos;s analysis</p>
                  </article>
                );
              })}
            </aside>
            <div className="bar-actions">
              <Attribution />
              <button type="button" className="btn btn--primary" disabled={!canContinue} onClick={() => router.push("/review")}>
                Continue to review
              </button>
            </div>
          </div>
        )}
      </main>
    </>
  );
}

function keepSelection(prev: Record<string, boolean>, receipts: RawReceipt[]): Record<string, boolean> {
  const keys = new Set(receipts.map(receiptKey));
  return Object.fromEntries(Object.entries(prev).filter(([k, v]) => v && keys.has(k)));
}

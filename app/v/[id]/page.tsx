"use client";
// SC5 Verify (F8, F5, F10): every check re-run live from public data, ticking in one by one.
// A verdict appears only when every check finished; a source outage never shows green.
import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { Attribution } from "@/components/Attribution";
import { PaydayWall, type WallDay } from "@/components/PaydayWall";
import { loadIssued, type Issued } from "@/lib/client/statement";
import { ApiError } from "@/lib/client/api";
import { explorerTx, longDate, money, payment, shortAddr, dateTime } from "@/lib/format";
import { periodLabel } from "@/lib/period";
import { payerName, payerSentence } from "@/lib/statement-text";
import { AddressDiff } from "@/components/AddressDiff";
import { flagReason } from "@/lib/spam";
import { RequirementPanel } from "@/components/RequirementPanel";
import { requirementResult } from "@/lib/request";
import { convertedView, type ConvertedView } from "@/lib/lens";
import { api } from "@/lib/client/api";
import { CURRENCY_CODES, type Currency } from "@/lib/statement";
import type { VerifyEvent, Verdict } from "@/lib/verify-types";

type ReceiptEv = Extract<VerifyEvent, { type: "receipt" }>;
type CheckEv = Extract<VerifyEvent, { type: "check" }>;
type PayerEv = Extract<VerifyEvent, { type: "payer" }>;
type LinesEv = Extract<VerifyEvent, { type: "lines" }>;

interface Run {
  checks: Partial<Record<CheckEv["id"], CheckEv>>;
  receipts: Map<number, ReceiptEv>;
  payers: Map<string, PayerEv | "error">;
  lines: LinesEv | "error" | null;
  report: { verdict: Verdict; reason?: string } | null;
  streamError: boolean;
}

const emptyRun = (): Run => ({ checks: {}, receipts: new Map(), payers: new Map(), lines: null, report: null, streamError: false });

export default function VerifyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [issued, setIssued] = useState<Issued | null>(null);
  const [missing, setMissing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [run, setRun] = useState<Run>(emptyRun);
  const [slow, setSlow] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const runRef = useRef<Run>(emptyRun());

  useEffect(() => {
    const ac = new AbortController();
    loadIssued(id, ac.signal)
      .then(setIssued)
      .catch((e) => {
        if (ac.signal.aborted) return;
        if (e instanceof ApiError && (e.status === 404 || e.status === 400)) setMissing(true);
        else
          setLoadError(
            e instanceof ApiError && e.source === "network"
              ? "Couldn't reach Docket: check your connection."
              : "Couldn't finish checking: storage unavailable.",
          );
      });
    return () => ac.abort();
  }, [id, attempt]);

  const verify = useCallback(
    async (signal: AbortSignal) => {
      runRef.current = emptyRun();
      setRun(emptyRun());
      setSlow(false);
      const slowTimer = setTimeout(() => setSlow(true), 45000);
      const push = () => setRun({ ...runRef.current, checks: { ...runRef.current.checks }, receipts: new Map(runRef.current.receipts), payers: new Map(runRef.current.payers) });
      try {
        const res = await fetch(`/api/verify/${id}`, { signal, cache: "no-store" });
        if (!res.body) throw new Error("no stream");
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let nl: number;
          while ((nl = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);
            if (!line) continue;
            const ev = JSON.parse(line) as VerifyEvent;
            const r = runRef.current;
            if (ev.type === "check") r.checks[ev.id] = ev;
            else if (ev.type === "receipt") r.receipts.set(ev.n, ev);
            else if (ev.type === "payer") r.payers.set(ev.address, ev);
            else if (ev.type === "payer-error") r.payers.set(ev.address, "error");
            else if (ev.type === "lines") r.lines = ev;
            else if (ev.type === "lines-error") r.lines = "error";
            else if (ev.type === "report") r.report = { verdict: ev.verdict, reason: ev.reason };
            push();
          }
        }
        if (!runRef.current.report) {
          runRef.current.streamError = true;
          push();
        }
      } catch {
        if (signal.aborted) return;
        runRef.current.streamError = true;
        push();
      } finally {
        clearTimeout(slowTimer);
      }
    },
    [id],
  );

  useEffect(() => {
    if (!issued) return;
    const ac = new AbortController();
    verify(ac.signal);
    return () => ac.abort();
  }, [issued, verify, attempt]);

  const retry = () => {
    setLoadError(null);
    if (issued) {
      setIssued({ ...issued });
    } else setAttempt((a) => a + 1);
  };

  return (
    <>
      <SiteHeader context="Statement check" />
      <main id="content">
        {!issued && (
        <div className="page">
        {missing && (
          <div className="state-msg">
            <p className="state-msg__line">No statement with this code.</p>
            <p className="muted">Check the link, or scan the QR again.</p>
          </div>
        )}
        {loadError && (
          <div className="state-msg state-msg--error">
            <p className="state-msg__line">{loadError}</p>
            <p>No verdict until every check is done.</p>
            <button type="button" className="btn btn--secondary" onClick={retry}>Retry</button>
          </div>
        )}
        {!missing && !loadError && (
          <div className="state-msg">
            <p className="state-msg__line"><span className="pulse" aria-hidden="true" />Opening the statement…</p>
          </div>
        )}
        </div>
        )}
        {issued && <Report issued={issued} run={run} slow={slow} onRetry={retry} id={id} />}
      </main>
    </>
  );
}

function Report({ issued, run, slow, onRetry, id }: { issued: Issued; run: Run; slow: boolean; onRetry: () => void; id: string }) {
  const s = issued.statement;
  const total = s.receipts.length;
  // F17: the reader's currency switch (display only; the signed figures stay the record).
  const [lens, setLens] = useState<Currency>(s.currency);
  const [view, setView] = useState<ConvertedView | null>(null);
  const [lensState, setLensState] = useState<"idle" | "loading" | "error">("idle");
  const [lensFailed, setLensFailed] = useState<Currency | null>(null);
  const lensCache = useRef(new Map<Currency, ConvertedView>());
  const chooseLens = async (c: Currency) => {
    if (c === s.currency) {
      setLens(c);
      setView(null);
      setLensState("idle");
      return;
    }
    const hit = lensCache.current.get(c);
    if (hit) {
      setLens(c);
      setView(hit);
      setLensState("idle");
      return;
    }
    setLensState("loading");
    setLensFailed(null);
    try {
      const r = await api<{ lines: { index: number; value: string }[]; missing: number[] }>("/api/value", {
        method: "POST",
        body: JSON.stringify({ currency: c, receipts: s.receipts.map((x) => ({ txHash: x.txHash, asset: x.asset, amount: x.amount, blockTime: x.blockTime })) }),
        timeoutMs: 90000,
      });
      const v = convertedView(s.receipts, r.lines, r.missing);
      lensCache.current.set(c, v);
      setLens(c);
      setView(v);
      setLensState("idle");
    } catch {
      setLensFailed(c);
      setLensState("error");
    }
  };
  const shownValue = (n: number, issuedValue: string) => {
    if (!view) return money(issuedValue, s.currency);
    const v = view.values.get(n);
    return v == null ? "No price for this hour" : money(v, lens);
  };
  const done = run.receipts.size;
  const report = run.report;
  const incomplete = report?.verdict === "incomplete" || run.streamError;
  const finished = !!report && !incomplete;
  const lensReady = finished && (report?.verdict === "verified" || report?.verdict === "notes");

  const days: WallDay[] = useMemo(
    () =>
      s.receipts.map((r) => {
        const ev = run.receipts.get(r.n);
        const lit = ev && (ev.state === "pass" || ev.state === "note" || (ev.state !== "error" && ev.at !== "chain" && ev.at !== "transfers"));
        return { date: r.blockTime.slice(0, 10), state: lit ? "paid" : "pending" } as WallDay;
      }),
    [s.receipts, run.receipts],
  );

  const chainBad = [...run.receipts.values()].filter((e) => e.at === "chain" && e.state === "fail");
  const transfersBad = [...run.receipts.values()].filter((e) => e.at === "transfers" && e.state === "fail");
  const priceBad = [...run.receipts.values()].filter((e) => e.at === "price" && e.state === "fail");
  const notes = [...run.receipts.values()].filter((e) => e.state === "note");
  const errors = [...run.receipts.values()].filter((e) => e.state === "error");
  const foundOk = done - chainBad.length - transfersBad.length - errors.filter((e) => e.at !== "price").length;
  const checksFinished =
    Object.values(run.checks).filter((c) => c && c.state !== "error").length + [...run.receipts.values()].filter((e) => e.state !== "error").length;
  const checksTotal = 4 + (s.request ? 1 : 0) + total;

  const head = (() => {
    if (incomplete) return null;
    if (!report)
      return (
        <p className="verdict-wait" aria-live="polite">
          <span className="pulse" aria-hidden="true" />
          <span>
            {done < total ? `Checking receipt ${Math.min(done + 1, total)} of ${total}…` : "Checking the totals and payers…"}
          </span>
        </p>
      );
    if (report.verdict === "verified")
      return (
        <div className="verdict-band verdict-band--page verdict--ok" role="status">
          <p className="verdict-band__word cond">Verified</p>
          <p className="verdict-band__line">Every payment, price and total matches the Solana record and CoinGecko.</p>
        </div>
      );
    if (report.verdict === "notes")
      return (
        <div className="verdict-band verdict-band--page verdict--notes" role="status">
          <p className="verdict-band__word cond">Verified with notes</p>
          <p className="verdict-band__line">CoinGecko updated a price since this was issued, within 0.5%.</p>
        </div>
      );
    return (
      <div className="verdict-band verdict-band--page verdict--bad" role="status">
        <p className="verdict-band__word cond">Not verified</p>
        <p className="verdict-band__line">{report.reason}</p>
      </div>
    );
  })();

  const li = (state: "ok" | "bad" | "wait" | "note", label: React.ReactNode, details?: React.ReactNode) => (
    <li className={state === "bad" ? "is-bad" : state === "wait" ? "is-wait" : undefined}>
      <span className={`dot${state === "bad" ? " dot--bad" : state === "wait" ? " dot--wait" : state === "note" ? " dot--note" : ""}`} aria-hidden="true" />
      {details ? (
        <details>
          <summary>{label}</summary>
          {details}
        </details>
      ) : (
        <span>{label}</span>
      )}
    </li>
  );
  const checkState = (c?: CheckEv) => (!c ? "wait" : c.state === "pass" ? "ok" : c.state === "error" ? "wait" : "bad");

  return (
    <>
      {report && !incomplete && head}
      <section className="hero hero--app hero--verify band" aria-labelledby="page-h1">
        <div className="hero__figure">
          <h1 id="page-h1" className="sr-only">Income statement check</h1>
          <p className="wl-total verify__total cond">{view ? money(view.total, lens) : money(s.totals.value, s.currency)}</p>
          <p className="hero__cap">
            {s.totals.count} payment{s.totals.count === 1 ? "" : "s"} · {periodLabel(s.period.from, s.period.to)}
            {view?.partial && " · some payments have no price for their hour in this currency and are left out"}
            {" · "}issued by the wallet owner <code className="mono" title={s.wallet}>{shortAddr(s.wallet)}</code> on {longDate(s.issuedAt)}, anchored on Solana devnet
          </p>
        </div>
        <div className="hero__copy">
          {!report && !incomplete && head}
          {incomplete && (
            <div className="state-msg state-msg--error state-msg--flush" role="alert">
              <p className="state-msg__line">{report?.reason ?? "Couldn't finish checking."}</p>
              <p>{checksFinished} of {checksTotal} checks finished. No verdict until every check is done.</p>
              <button type="button" className="btn btn--secondary" onClick={onRetry}>Retry</button>
            </div>
          )}
          {slow && !report && <p className="note">Some checks are slow. The finished ones are shown below.</p>}
          <div className="lens" role="group" aria-label="See the amounts in another currency">
            <span className="lens__label">See the amounts in</span>
            <div className="lens__chips">
              {CURRENCY_CODES.map((c) => (
                <button
                  key={c}
                  type="button"
                  className="chip"
                  aria-pressed={c === lens}
                  disabled={!lensReady || lensState === "loading"}
                  onClick={() => chooseLens(c)}
                >
                  {c.toUpperCase()}
                  {c === s.currency && <span className="chip__note"> · as issued</span>}
                </button>
              ))}
            </div>
            {!lensReady && <span className="lens__hint">{finished ? "Available for verified statements" : "Available once checked"}</span>}
            {lensState === "loading" && <span className="lens__hint loading-line"><span className="pulse" aria-hidden="true" />Pricing each payment…</span>}
            {lensState === "error" && (
              <span className="lens__hint">
                Couldn&apos;t load prices from CoinGecko.{" "}
                {lensFailed && <button type="button" className="linkbtn" onClick={() => chooseLens(lensFailed)}>Retry</button>}
              </span>
            )}
          </div>
        </div>
        <div className="hero__wall">
          <PaydayWall from={s.period.from} to={s.period.to} days={days} variant="strip" live={!finished} label={finished ? "Checked payments by day" : "Payments being checked, by day"} />
          <p className="wall-legend">Each lit day: a payment found on Solana and paid to this wallet</p>
        </div>
      </section>

      <div className="page">
      {view && (
        <p className="lens-banner" role="status">
          Reader&apos;s view in {lens.toUpperCase()}, priced at each payment&apos;s hour from CoinGecko. The signed statement is in {s.currency.toUpperCase()}.{" "}
          <button type="button" className="linkbtn" onClick={() => chooseLens(s.currency)}>Back to {s.currency.toUpperCase()}</button>
        </p>
      )}
      {notes.map((n) => (
        <p key={n.n} className="note note--warn">
          Receipt #{n.n}: stated {money(n.stated!, s.currency)} · now {money(n.now!, s.currency)} ({((n.drift ?? 0) * 100).toFixed(2)}% apart, within 0.5%).
        </p>
      ))}
    <div className="verify">
      <div className="verify__detail">
        <section className="verify__section" aria-labelledby="checks-h">
          <h2 id="checks-h" className="section-title">
            Checks{!incomplete && <span className="section-title__count">{finished ? "re-run just now" : "running…"}</span>}
          </h2>
          <ul className="checks" aria-live="polite">
            {li(checkState(run.checks.hash), "Content matches the anchored fingerprint")}
            {li(checkState(run.checks.signature), "Signed by this wallet")}
            {li(
              checkState(run.checks.anchor),
              "Memo on Solana holds this statement's fingerprint",
              run.checks.anchor?.detail ? (
                <ul>
                  <li>{run.checks.anchor.detail}</li>
                </ul>
              ) : undefined,
            )}
            {s.request &&
              li(
                checkState(run.checks.request),
                `Answers the request “${s.request.label}”`,
                run.checks.request?.detail ? (
                  <ul>
                    <li>{run.checks.request.detail}</li>
                  </ul>
                ) : undefined,
              )}
            {li(
              chainBad.length || transfersBad.length ? "bad" : done === total && !errors.some((e) => e.at !== "price") ? "ok" : "wait",
              chainBad[0] ? `Receipt #${chainBad[0].n}: ${chainBad[0].detail}` : transfersBad[0] ? `Receipt #${transfersBad[0].n}: ${transfersBad[0].detail}` : `${foundOk} of ${total} payments found, each paid to this wallet`,
              <ul>
                {[...run.receipts.values()].filter((e) => e.state === "fail" || e.state === "error").map((e) => (
                  <li key={e.n}>Receipt #{e.n}: {e.detail}</li>
                ))}
                <li>Each transaction re-read on Solana; each USDC and USDT receipt also matched in CoinGecko&apos;s transfers for this wallet.</li>
              </ul>,
            )}
            {li(
              priceBad.length ? "bad" : done === total && !errors.length ? (notes.length ? "note" : "ok") : "wait",
              priceBad[0] ? `Receipt #${priceBad[0].n}: ${priceBad[0].detail}` : "Values match CoinGecko's price for each hour",
              priceBad.length ? (
                <ul>
                  {priceBad.map((e) => (
                    <li key={e.n}>Receipt #{e.n}: stated {e.stated ? money(e.stated, s.currency) : "—"} · CoinGecko now {e.now ? money(e.now, s.currency) : "—"}</li>
                  ))}
                </ul>
              ) : undefined,
            )}
            {li(checkState(run.checks.totals), "Totals re-added")}
          </ul>
        </section>

        {s.request && finished && (report.verdict === "verified" || report.verdict === "notes") && (
          <RequirementPanel result={requirementResult(s.period, s.receipts, s.request)} request={s.request} currency={s.currency} viewer="reader" />
        )}
      </div>
      <div className="verify__detail">

        <section className="verify__section" aria-labelledby="receipts-h">
          <h2 id="receipts-h" className="section-title">
            Receipts <span className="section-title__count">{total}</span>
          </h2>
          <ol className="receipt-list" aria-label="Receipts">
            {s.receipts.map((r) => {
              const ev = run.receipts.get(r.n);
              const p = s.payers.find((x) => x.address === r.from);
              const flag = run.lines && run.lines !== "error" ? run.lines.flagged.find((f) => f.n === r.n) : undefined;
              return (
                <li key={r.n} className={ev?.state === "fail" ? "is-bad" : undefined}>
                  <span className="num">#{r.n}</span>
                  <span>
                    {dateTime(r.blockTime)} · {payment(r.amount, r.asset)}
                    <br />
                    <span className="muted">{p ? payerName(p) : shortAddr(r.from)}</span>{" "}
                    <a href={explorerTx(r.txHash, "mainnet")} target="_blank" rel="noreferrer">Solana explorer</a>
                    {flag && <span className="flag-reason">{flagReason(flag, true)}</span>}
                  </span>
                  <span className="num">{shownValue(r.n, r.value)}</span>
                </li>
              );
            })}
          </ol>
        </section>

        <section className="verify__section" aria-labelledby="analysis-h">
          <h2 id="analysis-h" className="section-title">Payers and spam</h2>
          <SpamAnalysis lines={run.lines} statement={s} />

          {s.payers.map((p) => {
            const now = run.payers.get(p.address);
            const facts = now && now !== "error" ? { ...p, distinctRecipients: now.distinctRecipients, recipientsCapped: now.recipientsCapped, fundedByWallet: now.fundedByWallet } : p;
            return (
              <div key={p.address} className="payer payer--compact">
                <p className={facts.fundedByWallet ? "is-bad" : undefined}>{payerSentence(facts, true)}</p>
                <p className="label-analysis">
                  Docket&apos;s analysis · {now === "error" ? "as stated at issue (couldn't re-check now)" : now ? "re-checked now" : "re-checking…"}
                </p>
              </div>
            );
          })}

        </section>

      </div>
      <div className="verify__close">
        <section className="compare-cta" aria-labelledby="compare-h">
          <div>
            <h2 id="compare-h" className="compare-cta__title">Were you given a PDF?</h2>
            <p className="muted">Compare it with this record line by line. It&apos;s read in your browser.</p>
          </div>
          <Link className="btn btn--secondary" href={`/v/${id}/compare`}>Compare your copy</Link>
        </section>
        <p className="fingerprint">
          Fingerprint {id.slice(0, 8)}…{id.slice(-8)} ·{" "}
          <a href={explorerTx(issued.anchor.memoTx, "devnet")} target="_blank" rel="noreferrer">memo on Solana devnet</a>
        </p>
        <Attribution />
      </div>
    </div>
      </div>
    </>
  );
}

/** F15: whether any line looks like spam. Docket's analysis, recomputed now; not part of the verdict. */
function SpamAnalysis({ lines, statement: s }: { lines: Run["lines"]; statement: Issued["statement"] }) {
  const label = (
    <p className="label-analysis">
      Docket&apos;s analysis · {lines === "error" ? "couldn't check now" : lines ? "checked now" : "checking…"}
    </p>
  );
  if (!lines || lines === "error")
    return (
      <div className="analysis">
        <p className="muted">{lines === "error" ? "Couldn't check the lines for spam: a data source is unavailable." : "Checking the lines for spam…"}</p>
        {label}
      </div>
    );
  return (
    <div className="analysis">
      <ul className="facts">
        {lines.flagged.length === 0 ? (
          <li>
            <span className="dot" aria-hidden="true" />
            <span>No line looks like spam: none is dust, and no payer imitates an address this wallet knows.</span>
          </li>
        ) : (
          lines.flagged.map((f) => {
            const r = s.receipts.find((x) => x.n === f.n);
            return (
              <li key={f.n} className="is-warn">
                <span className="dot dot--note" aria-hidden="true" />
                {f.lookalike && r ? (
                  <details>
                    <summary>Receipt #{f.n}: {flagReason(f, true).toLowerCase()}</summary>
                    <AddressDiff address={r.from} known={f.lookalike.address} kind={f.lookalike.kind} reader />
                  </details>
                ) : (
                  <span>
                    Receipt #{f.n}: {flagReason(f, true).toLowerCase()}
                    {r ? ` (${payment(r.amount, r.asset)})` : ""}
                  </span>
                )}
              </li>
            );
          })
        )}
      </ul>
      {label}
    </div>
  );
}

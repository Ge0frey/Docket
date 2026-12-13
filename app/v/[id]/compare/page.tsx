"use client";
// SC6 Compare a copy (F9): the reader's PDF is read in the browser and compared line by line
// with the stored, verified statement.
import { use, useEffect, useState } from "react";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { Attribution } from "@/components/Attribution";
import { loadIssued, type Issued } from "@/lib/client/statement";
import { ApiError } from "@/lib/client/api";
import { readPdfLines } from "@/lib/client/read-pdf";
import { compareCopy, type CompareResult } from "@/lib/compare";
import { money } from "@/lib/format";
import { CURRENCIES } from "@/lib/statement";

type State = { kind: "empty" } | { kind: "reading" } | { kind: "result"; result: CompareResult; file: string } | { kind: "unreadable" };

export default function ComparePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [issued, setIssued] = useState<Issued | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [state, setState] = useState<State>({ kind: "empty" });
  const [over, setOver] = useState(false);

  useEffect(() => {
    const ac = new AbortController();
    loadIssued(id, ac.signal)
      .then(setIssued)
      .catch((e) => !ac.signal.aborted && setLoadError(e instanceof ApiError && e.status === 404 ? "No statement with this code." : "Couldn't load the record."));
    return () => ac.abort();
  }, [id]);

  const read = async (file: File | undefined) => {
    if (!file || !issued) return;
    setState({ kind: "reading" });
    try {
      const lines = await readPdfLines(file);
      setState({ kind: "result", result: compareCopy(lines, issued.statement, id), file: file.name });
    } catch {
      setState({ kind: "unreadable" });
    }
  };

  const s = issued?.statement;
  const sym = s ? CURRENCIES[s.currency].symbol : "";

  return (
    <>
      <SiteHeader context="Compare a copy" />
      <main id="content">
        <section className="hero hero--app hero--solo band" aria-labelledby="page-h1">
          <div className="hero__copy">
            <h1 id="page-h1" className="hero__title semi">Compare your copy</h1>
            <p className="hero__lead">
              Check a PDF you were given against the stored record{s ? ` of ${money(s.totals.value, s.currency)}` : ""}. Any changed line is flagged.
            </p>
          </div>
        </section>
        <div className="page">
        {loadError && (
          <div className="state-msg state-msg--error">
            <p className="state-msg__line">{loadError}</p>
            <Link className="btn btn--secondary" href={`/v/${id}`}>Back to the verification</Link>
          </div>
        )}
        {s && (
          <div className="compare" aria-live="polite">
            {state.kind === "reading" && (
              <div className="state-msg">
                <p className="state-msg__line"><span className="pulse" aria-hidden="true" />Reading your copy…</p>
              </div>
            )}
            {(state.kind === "unreadable" || (state.kind === "result" && state.result.kind === "not-docket")) && (
              <div className="state-msg state-msg--error" role="alert">
                <p className="state-msg__line">This file doesn&apos;t look like a Docket statement.</p>
                <p>Compare the total by eye: <b className="num">{money(s.totals.value, s.currency)}</b></p>
              </div>
            )}
            {state.kind === "result" && state.result.kind === "compared" && <Diff r={state.result} sym={sym} lines={s.receipts.length} />}

            {state.kind !== "reading" && (
              <div
                className={`dropzone${over ? " is-over" : ""}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setOver(true);
                }}
                onDragLeave={() => setOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setOver(false);
                  read(e.dataTransfer.files[0]);
                }}
              >
                <p className="dropzone__title semi">{state.kind === "empty" ? "Drop the PDF you were given here" : "Compare another file"}</p>
                <p className="muted">It&apos;s read in your browser and compared with the record line by line.</p>
                <label className={`btn ${state.kind === "empty" ? "btn--primary" : "btn--secondary"}`}>
                  Choose a PDF{" "}
                  <input type="file" accept="application/pdf" className="sr-only" onChange={(e) => { read(e.target.files?.[0]); e.target.value = ""; }} />
                </label>
              </div>
            )}
            <Link className="back-link" href={`/v/${id}`}>Back to the verification</Link>
            <Attribution />
          </div>
        )}
        {!s && !loadError && (
          <div className="state-msg">
            <p className="state-msg__line"><span className="pulse" aria-hidden="true" />Opening the record…</p>
          </div>
        )}
        </div>
      </main>
    </>
  );
}

function Diff({ r, sym, lines }: { r: Extract<CompareResult, { kind: "compared" }>; sym: string; lines: number }) {
  const bad = r.rows.filter((x) => !x.match);
  const matching = r.rows.filter((x) => x.match && x.line !== "Total").map((x) => x.line.slice(1));
  if (r.otherStatement)
    return (
      <div className="verdict verdict--bad" role="status">
        <p className="verdict__word">Different statement</p>
        <p className="verdict__line">This PDF carries another statement&apos;s fingerprint. Open the link printed on it to check it.</p>
      </div>
    );
  if (r.matches)
    return (
      <div className="verdict verdict--ok" role="status">
        <p className="verdict__word">Your copy matches</p>
        <p className="verdict__line">All {lines} line{lines === 1 ? "" : "s"} and the total agree with the record.</p>
      </div>
    );
  const first = bad[0];
  const lineName = first.line === "Total" ? "The total" : `Receipt ${first.line}`;
  return (
    <>
      <div className="verdict verdict--bad" role="status">
        <p className="verdict__word">Your copy differs</p>
        <p className="verdict__line">
          {first.copy === null ? `${lineName} is missing from your copy.` : `${lineName} says ${sym}${first.copy}; the record says ${first.record === "—" ? "nothing" : `${sym}${first.record}`}.`}
        </p>
      </div>
      <table className="diff">
        <caption className="sr-only">Your copy compared with the record, line by line</caption>
        <thead>
          <tr><th scope="col">Line</th><th scope="col" className="num">Your copy</th><th scope="col" className="num">The record</th></tr>
        </thead>
        <tbody>
          {r.rows.map((x) => (
            <tr key={x.line} className={x.match ? undefined : "is-bad"}>
              <td>{x.line}</td>
              <td className="num">{x.match ? x.copy : <span className="ring">{x.copy ?? "missing"}</span>}</td>
              <td className="num">{x.record}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted">
        {matching.length ? `Line${matching.length === 1 ? "" : "s"} ${listJoin(matching)} match. ` : ""}Read in your browser; the file wasn&apos;t uploaded.
      </p>
    </>
  );
}

function listJoin(xs: string[]): string {
  return xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

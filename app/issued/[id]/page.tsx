"use client";
// SC4 Issued (F7): the verify link with copy, its QR, the PDF download and the devnet memo.
import { use, useEffect, useState } from "react";
import Link from "next/link";
import { AppBar } from "@/components/AppBar";
import { Attribution } from "@/components/Attribution";
import { QrCode } from "@/components/QrCode";
import { downloadPdf, loadIssued, verifyUrl, type Issued } from "@/lib/client/statement";
import { ApiError } from "@/lib/client/api";
import { explorerTx, money } from "@/lib/format";
import { periodLabel } from "@/lib/period";

type Pdf = { kind: "idle" } | { kind: "building" } | { kind: "saved"; name: string } | { kind: "failed" };

export default function IssuedPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [issued, setIssued] = useState<Issued | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pdf, setPdf] = useState<Pdf>({ kind: "idle" });
  const [copied, setCopied] = useState(false);
  const [url, setUrl] = useState("");

  useEffect(() => {
    setUrl(verifyUrl(id));
    const ac = new AbortController();
    loadIssued(id, ac.signal)
      .then(setIssued)
      .catch((e) => {
        if (ac.signal.aborted) return;
        setError(e instanceof ApiError && e.status === 404 ? "No statement with this code" : "Couldn't load the statement");
      });
    return () => ac.abort();
  }, [id]);

  const build = async () => {
    if (!issued) return;
    setPdf({ kind: "building" });
    try {
      setPdf({ kind: "saved", name: await downloadPdf(issued) });
    } catch {
      setPdf({ kind: "failed" });
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <>
      <AppBar step="issued" />
      <main id="content">
        {issued && (
          <section className="hero hero--app band" aria-labelledby="page-h1">
            <div className="hero__figure">
              <p className="wl-total cond">{money(issued.statement.totals.value, issued.statement.currency)}</p>
              <p className="hero__cap">
                {issued.statement.totals.count} receipt{issued.statement.totals.count === 1 ? "" : "s"} · {periodLabel(issued.statement.period.from, issued.statement.period.to)} · signed by your wallet and anchored in a memo on Solana devnet
              </p>
            </div>
            <div className="hero__copy">
              <h1 id="page-h1" className="hero__title semi">Statement issued</h1>
              <p className="hero__lead">
                Send the link or the PDF. Whoever opens it can check every payment against the Solana record.
              </p>
              {issued.statement.request && (
                <p className="note note--band">
                  Answers the request &ldquo;{issued.statement.request.label}&rdquo;. Its page now shows it as answered, so the reader can check it.
                </p>
              )}
              <div className="hero__actions">
                <button type="button" className="btn btn--sun" onClick={build} disabled={pdf.kind === "building"}>
                  {pdf.kind === "failed" ? "Try again" : "Download PDF"}
                </button>
                <Link className="btn btn--secondary" href={`/v/${id}`}>Open the verify page</Link>
              </div>
              <div aria-live="polite">
                {pdf.kind === "building" && <p className="state-msg__line state-msg__line--sm"><span className="pulse" aria-hidden="true" />Building your PDF…</p>}
                {pdf.kind === "saved" && <p className="state-msg__line state-msg__line--sm"><span className="dot dot--band" aria-hidden="true" />Saved <code className="mono">{pdf.name}</code></p>}
                {pdf.kind === "failed" && (
                  <div className="state-msg state-msg--error state-msg--flush">
                    <p className="state-msg__line">The PDF couldn&apos;t be built.</p>
                    <p>The link and QR still work.</p>
                  </div>
                )}
              </div>
            </div>
          </section>
        )}
        <div className="page">
          {error && (
            <div className="state-msg state-msg--error">
              <p className="state-msg__line">{error}</p>
              <Link className="btn btn--secondary" href="/">Back to Docket</Link>
            </div>
          )}
          {!issued && !error && (
            <div className="state-msg">
              <p className="state-msg__line"><span className="pulse" aria-hidden="true" />Loading your statement…</p>
            </div>
          )}
          {issued && (
            <div className="issued">
              <section className="share" aria-labelledby="share-h">
                <h2 id="share-h" className="section-title">The link</h2>
                <p className="muted">Anyone with it can open the check page. Scanning the QR code does the same.</p>
                <div className="copyfield">
                  <code className="copyfield__value" title={url}>{url ? url.replace(/^https?:\/\//, "") : `/v/${id.slice(0, 16)}`}</code>
                  <button type="button" className="btn btn--secondary btn--small" onClick={copy}>{copied ? "Link copied" : "Copy link"}</button>
                </div>
              </section>
              {url && (
                <div className="issued__qr">
                  <QrCode url={url} caption="Scan to check this statement against the Solana record" />
                </div>
              )}
              <div className="issued__foot">
                <p className="fingerprint">
                  Fingerprint {id} ·{" "}
                  <a href={explorerTx(issued.anchor.memoTx, "devnet")} target="_blank" rel="noreferrer">in a memo on Solana devnet</a>
                </p>
                <Attribution />
              </div>
            </div>
          )}
        </div>
      </main>
    </>
  );
}

"use client";
// SC8 Request (F16): the reader's page for one request: the link and QR to send, and whether a
// statement has answered it. It never shows a verdict itself: checking happens on the statement's page.
import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { QrCode } from "@/components/QrCode";
import { api, ApiError } from "@/lib/client/api";
import { dateTime, longDate } from "@/lib/format";
import { CURRENCIES } from "@/lib/statement";
import { requirementPhrase, type IncomeRequest } from "@/lib/request";

interface Loaded {
  request: IncomeRequest;
  answers: { hash: string; answeredAt: string }[];
}

const POLL_MS = 10_000;
const POLL_FOR_MS = 15 * 60_000;

export default function RequestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [data, setData] = useState<Loaded | null>(null);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [copied, setCopied] = useState(false);
  const [link, setLink] = useState("");
  const [attempt, setAttempt] = useState(0);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const r = await api<Loaded>(`/api/requests/${id}`, { signal, timeoutMs: 30000 });
        setData(r);
        setError(false);
        return r;
      } catch (e) {
        if (e instanceof ApiError && e.source === "cancelled") return null;
        if (e instanceof ApiError && e.status === 404) setMissing(true);
        else setError(true);
        return null;
      }
    },
    [id],
  );

  useEffect(() => {
    setLink(`${window.location.origin}/r/${id}`);
    const ac = new AbortController();
    const started = Date.now();
    let timer: ReturnType<typeof setTimeout> | null = null;
    setStopped(false);
    const tick = async () => {
      const r = await load(ac.signal);
      if (ac.signal.aborted) return;
      if (r && r.answers.length) return; // answered: stop checking
      if (Date.now() - started > POLL_FOR_MS) return setStopped(true);
      timer = setTimeout(tick, POLL_MS);
    };
    void tick();
    return () => {
      ac.abort();
      if (timer) clearTimeout(timer);
    };
  }, [load, attempt]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <>
      <header className="reader-bar band">
        <Link className="wordmark" href="/">Docket</Link>
        <span className="semi">Income request</span>
      </header>
      <main id="content" className="page">
        {missing && (
          <div className="state-msg">
            <p className="state-msg__line">No request with this code.</p>
            <Link className="btn btn--secondary" href="/ask">Create a request</Link>
          </div>
        )}
        {!data && !missing && error && (
          <div className="state-msg state-msg--error">
            <p className="state-msg__line">Couldn&apos;t load the request: storage unavailable.</p>
            <button type="button" className="btn btn--secondary" onClick={() => setAttempt((a) => a + 1)}>Retry</button>
          </div>
        )}
        {!data && !missing && !error && (
          <div className="state-msg">
            <p className="state-msg__line"><span className="pulse" aria-hidden="true" />Opening the request…</p>
          </div>
        )}
        {data && (
          <div className="ask">
            <h1 className="ask__title semi">&ldquo;{data.request.label}&rdquo;</h1>
            <p>
              You asked for {requirementPhrase(data.request, data.request.currency)}, in {data.request.currency.toUpperCase()} ({CURRENCIES[data.request.currency].name}).{" "}
              <span className="muted">Created {longDate(data.request.createdAt)}.</span>
            </p>

            <div className="status" aria-live="polite">
              {data.answers.length === 0 ? (
                <>
                  <p className="state-msg__line">
                    {stopped ? "Not answered yet." : <><span className="pulse" aria-hidden="true" />Waiting for an answer…</>}
                  </p>
                  <p className="muted">
                    {stopped ? "Stopped checking. Refresh the page to check again." : "This page checks every 10 seconds."}
                  </p>
                </>
              ) : (
                <>
                  <p className="state-msg__line">Answered</p>
                  <ul className="answers">
                    {data.answers.map((a) => (
                      <li key={a.hash}>
                        <span>Statement issued {dateTime(a.answeredAt)} UTC</span>
                        <Link className="btn btn--primary btn--small" href={`/v/${a.hash}`}>Check it</Link>
                      </li>
                    ))}
                  </ul>
                  <p className="muted">Checking re-reads every payment from Solana and CoinGecko, then shows whether it meets your request.</p>
                </>
              )}
            </div>

            <div className="status">
              <p><b>Send this link to the person you&apos;re asking</b></p>
              <p className="linkline">
                <code className="mono">{link.replace(/^https?:\/\//, "")}</code>{" "}
                <button type="button" className="btn btn--secondary btn--small" onClick={copy}>{copied ? "Link copied" : "Copy link"}</button>
              </p>
              {link && <QrCode url={link} caption="Or let them scan this code." />}
              <p className="muted">Keep this page&apos;s address to come back to it.</p>
            </div>
          </div>
        )}
      </main>
    </>
  );
}

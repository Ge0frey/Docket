"use client";
// SC3 Review and issue (F6, F13): the statement as readers will see it, the privacy notice, then
// sign → anchor on devnet → save. A refresh after signing keeps the signature and retries the anchor.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { AppBar } from "@/components/AppBar";
import { Attribution } from "@/components/Attribution";
import { StatementBlock } from "@/components/StatementBlock";
import { RequirementPanel } from "@/components/RequirementPanel";
import { requirementResult } from "@/lib/request";
import { ConnectWallet } from "@/components/ConnectWallet";
import { useDraft } from "@/lib/client/draft";
import { statementFrom } from "@/lib/client/selection";
import { anchor, AnchorError, clearPending, loadPending, save, savePending, signStatement, type Pending } from "@/lib/client/issue";
import { ApiError } from "@/lib/client/api";
import { shortAddr } from "@/lib/format";

type Step = "review" | "sign" | "anchor" | "save";
type Problem =
  | { kind: "not-signed" }
  | { kind: "no-sol" }
  | { kind: "not-approved" }
  | { kind: "unconfirmed" }
  | { kind: "anchor-failed"; message: string }
  | { kind: "save-failed"; message: string }
  | { kind: "rejected-by-check"; message: string };

const nowIso = () => new Date().toISOString().replace(/\.\d{3}Z$/, "Z");

export default function ReviewPage() {
  const router = useRouter();
  const { draft, ready } = useDraft();
  const { publicKey, connected, signMessage, sendTransaction } = useWallet();
  const { connection } = useConnection();
  const [confirmed, setConfirmed] = useState(false);
  const [step, setStep] = useState<Step>("review");
  const [problem, setProblem] = useState<Problem | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);

  // The statement shown here is the one signed: issuedAt is fixed when signing starts.
  const preview = useMemo(() => (ready ? statementFrom(draft, nowIso()) : null), [ready, draft]);

  useEffect(() => {
    if (!ready) return;
    if (!draft.address) return router.replace("/");
    const p = loadPending();
    if (p && p.statement.wallet === draft.address) setPending(p);
    else if (!preview) router.replace("/receipts");
  }, [ready, draft.address, preview, router]);

  const walletMatches = connected && publicKey?.toBase58() === draft.address;

  const finish = useCallback(
    async (p: Pending & { memoTx: string }) => {
      setStep("save");
      try {
        const id = await save(p);
        clearPending();
        router.push(`/issued/${id}`);
      } catch (e) {
        setStep("review");
        if (e instanceof ApiError && e.status === 422) setProblem({ kind: "rejected-by-check", message: e.message });
        else setProblem({ kind: "save-failed", message: e instanceof Error ? e.message : "failed" });
      }
    },
    [router],
  );

  const runAnchor = useCallback(
    async (p: Pending) => {
      setProblem(null);
      setStep("anchor");
      try {
        const memoTx = await anchor(p, connection, sendTransaction);
        const done = { ...p, memoTx };
        setPending(done);
        await finish(done);
      } catch (e) {
        setStep("review");
        if (e instanceof AnchorError) {
          if (e.kind === "no-sol") setProblem({ kind: "no-sol" });
          else if (e.kind === "rejected") setProblem({ kind: "not-approved" });
          else if (e.kind === "unconfirmed") setProblem({ kind: "unconfirmed" });
          else setProblem({ kind: "anchor-failed", message: e.message });
        } else setProblem({ kind: "anchor-failed", message: e instanceof Error ? e.message : "failed" });
      }
    },
    [connection, sendTransaction, finish],
  );

  const issue = async () => {
    if (!signMessage || !walletMatches || step !== "review") return;
    const s = statementFrom(draft, nowIso());
    if (!s) return;
    setProblem(null);
    setStep("sign");
    let p: Pending;
    try {
      p = await signStatement(s, signMessage);
    } catch {
      setStep("review");
      setProblem({ kind: "not-signed" });
      return;
    }
    savePending(p);
    setPending(p);
    await runAnchor(p);
  };

  const resume = async () => {
    if (!pending) return;
    if (pending.memoTx) await finish(pending as Pending & { memoTx: string });
    else await runAnchor(pending);
  };

  const discard = () => {
    clearPending();
    setPending(null);
    setProblem(null);
    if (!preview) router.replace("/receipts");
  };

  if (!ready || !draft.address) return null;
  const shown = pending?.statement ?? preview;
  if (!shown) return null;
  const isPreview = draft.mode === "preview";
  const busy = step !== "review";
  const stepClass = (s: Step) => {
    const order: Step[] = ["sign", "anchor", "save"];
    const i = order.indexOf(s), cur = order.indexOf(step);
    return cur > i ? "is-done" : cur === i ? "is-current" : "";
  };

  return (
    <>
      <AppBar step="review" />
      <main id="content">
        <section className="hero hero--app hero--solo band" aria-labelledby="page-h1">
          <div className="hero__copy">
            <h1 id="page-h1" className="hero__title semi">{isPreview ? "Statement preview" : "Review and issue"}</h1>
            <p className="hero__lead">
              {isPreview
                ? "This is the statement readers would see for this address. A preview isn't signed or issued."
                : "This is exactly what readers will see. Check it, then sign it with your wallet to issue it."}
            </p>
          </div>
        </section>
        <div className="page">
        <div className="review">
          <div className="review__doc">
            <StatementBlock s={shown} />
            <Attribution />
          </div>
          <div className="issue" aria-live="polite">
            {shown.request && (
              <RequirementPanel result={requirementResult(shown.period, shown.receipts, shown.request)} request={shown.request} currency={shown.currency} viewer="earner" />
            )}
            {isPreview ? (
              <div className="state-msg state-msg--flush">
                <p className="stamp-preview cond">Preview — not issued</p>
                <p>This statement shows the receipts of <code className="mono">{shortAddr(draft.address)}</code>. It isn&apos;t signed, so there is no PDF or link.</p>
                <Link className="btn btn--secondary" href="/receipts">Back to receipts</Link>
              </div>
            ) : (
              <>
                <h2 className="section-title">Issue</h2>
                {!pending && (
                  <div className="notice">
                    <p><b>Before you issue.</b> Your wallet address and the chosen receipts become public: anyone with the link can see them.</p>
                    <label className="check">
                      <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} disabled={busy} /> I understand
                    </label>
                  </div>
                )}
                <p className="muted">Anchored on Solana devnet (MVP). Your wallet asks twice: once to sign the statement, once to approve a memo transaction.</p>

                {busy && (
                  <ol className="progress-steps">
                    <li className={stepClass("sign")}><span className="dot" aria-hidden="true" />Waiting for your signature…</li>
                    <li className={stepClass("anchor")}><span className="dot" aria-hidden="true" />Anchoring on Solana…</li>
                    <li className={stepClass("save")}><span className="dot" aria-hidden="true" />Saving…</li>
                  </ol>
                )}

                {problem && <ProblemLine problem={problem} />}

                {!walletMatches && !busy && (
                  <div className="state-msg state-msg--flush">
                    <p>Connect the wallet <code className="mono">{shortAddr(draft.address)}</code> to sign.</p>
                    <ConnectWallet className="btn btn--secondary" onConnected={() => undefined} />
                  </div>
                )}

                {pending && !busy ? (
                  <div className="state-msg state-msg--flush">
                    <p>Your signature is kept. {pending.memoTx ? "The memo is on devnet; saving is left." : "The anchor is left."}</p>
                    <button type="button" className="btn btn--primary" onClick={resume} disabled={!walletMatches && !pending.memoTx}>
                      {pending.memoTx ? "Retry saving" : "Retry anchor"}
                    </button>
                    <button type="button" className="btn btn--secondary" onClick={discard}>Discard and start again</button>
                  </div>
                ) : (
                  !busy && (
                    <>
                      <button type="button" className="btn btn--primary btn--lg btn--block" onClick={issue} disabled={!confirmed || !walletMatches || !signMessage}>
                        Issue statement
                      </button>
                      <Link className="act-quiet" href="/receipts">Back to receipts</Link>
                    </>
                  )
                )}
              </>
            )}
          </div>
        </div>
        </div>
      </main>
    </>
  );
}

function ProblemLine({ problem }: { problem: Problem }) {
  const line = (title: string, extra?: React.ReactNode) => (
    <div className="state-msg state-msg--error state-msg--flush">
      <p className="state-msg__line">{title}</p>
      {extra}
    </div>
  );
  switch (problem.kind) {
    case "not-signed":
      return line("Not signed — nothing was issued");
    case "not-approved":
      return line("Memo not approved — nothing was issued");
    case "no-sol":
      return line(
        "Anchor failed: your wallet needs devnet SOL",
        <p>Get free devnet SOL at <a href="https://faucet.solana.com" target="_blank" rel="noreferrer">faucet.solana.com</a>, then retry. Your signature is kept.</p>,
      );
    case "unconfirmed":
      return line("Not confirmed yet", <p>The memo transaction hasn&apos;t confirmed on devnet. Your signature is kept.</p>);
    case "anchor-failed":
      return line("Anchor failed", <p>{problem.message}. Your signature is kept.</p>);
    case "save-failed":
      return line("Couldn't save the statement", <p>It isn&apos;t issued until it&apos;s saved. Retry saving.</p>);
    case "rejected-by-check":
      return line("Not issued", <p>A check failed: {problem.message}.</p>);
  }
}

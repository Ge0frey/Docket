"use client";
import Link from "next/link";
import { useWallet } from "@solana/wallet-adapter-react";
import { useRouter } from "next/navigation";
import { useDraft } from "@/lib/client/draft";
import { shortAddr } from "@/lib/format";

const STEPS = [
  { id: "receipts", label: "Receipts" },
  { id: "review", label: "Review" },
  { id: "issued", label: "Issued" },
] as const;

export function AppBar({ step }: { step: (typeof STEPS)[number]["id"] }) {
  const { draft, reset } = useDraft();
  const { connected, disconnect } = useWallet();
  const router = useRouter();
  const leave = async () => {
    if (connected) await disconnect().catch(() => undefined);
    reset();
    router.push("/");
  };
  const current = STEPS.findIndex((s) => s.id === step);
  return (
    <header className="site-header appbar band">
      <div className="site-header__inner">
        <Link className="wordmark" href="/">Docket</Link>
        <ol className="steps" aria-label={`Issuing steps: step ${current + 1} of ${STEPS.length}`}>
          {STEPS.map((s, i) => (
            <li key={s.id} aria-current={i === current ? "step" : undefined} className={i < current ? "is-done" : undefined}>
              <span className="steps__n" aria-hidden="true">{i + 1}</span>
              <span className="steps__label">{s.label}</span>
            </li>
          ))}
        </ol>
        {draft.address && (
          <div className="appbar__wallet">
            <span className="wallet-pill">
              <span className={`wallet-pill__dot${draft.mode === "preview" ? " is-preview" : ""}`} aria-hidden="true" />
              <span className="sr-only">{draft.mode === "preview" ? "Previewing address:" : "Connected wallet:"}</span>
              <code className="mono">{shortAddr(draft.address)}</code>
              <span className="wallet-pill__mode">{draft.mode === "preview" ? "Preview" : "Connected"}</span>
            </span>
            <button type="button" className="btn btn--ghost btn--small" onClick={leave}>
              {draft.mode === "preview" ? "End preview" : "Disconnect"}
            </button>
          </div>
        )}
      </div>
    </header>
  );
}

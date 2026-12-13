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
  return (
    <header className="appbar band">
      <Link className="wordmark" href="/">Docket</Link>
      <ol className="steps" aria-label="Issuing steps">
        {STEPS.map((s) => (
          <li key={s.id} aria-current={s.id === step ? "step" : undefined}>{s.label}</li>
        ))}
      </ol>
      {draft.address && (
        <p className="appbar__wallet">
          <span>
            <span className="sr-only">{draft.mode === "preview" ? "Previewing address:" : "Connected wallet:"}</span>
            <code className="mono">{shortAddr(draft.address)}</code> · {draft.mode === "preview" ? "Preview" : "Connected"}
          </span>
          <button type="button" className="btn btn--secondary btn--small" onClick={leave}>
            {draft.mode === "preview" ? "End preview" : "Disconnect"}
          </button>
        </p>
      )}
    </header>
  );
}

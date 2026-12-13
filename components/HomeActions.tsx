"use client";
// SC1 actions: connect (F1), preview any address (F11).
import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { ConnectWallet } from "./ConnectWallet";
import { useDraft } from "@/lib/client/draft";
import { localeCurrency } from "@/lib/format";
import { SOLANA_ADDRESS_RE } from "@/lib/statement";

export function HomeActions() {
  const router = useRouter();
  const { start } = useDraft();
  const [address, setAddress] = useState("");
  const [invalid, setInvalid] = useState(false);

  const onConnected = useCallback(
    (addr: string) => {
      start(addr, "wallet", localeCurrency(navigator.language));
      router.push("/receipts");
    },
    [router, start],
  );

  const preview = (e: React.FormEvent) => {
    e.preventDefault();
    const v = address.trim();
    if (!SOLANA_ADDRESS_RE.test(v)) {
      setInvalid(true);
      document.getElementById("preview-address")?.focus();
      return;
    }
    setInvalid(false);
    start(v, "preview", localeCurrency(navigator.language));
    router.push("/receipts");
  };

  return (
    <div className="home__actions">
      <ConnectWallet onConnected={onConnected} />
      <form className="preview-form" onSubmit={preview} noValidate>
        <label htmlFor="preview-address">Or preview any Solana address</label>
        <div className="field-row">
          <input
            id="preview-address"
            className="input mono"
            name="address"
            autoComplete="off"
            spellCheck={false}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            aria-invalid={invalid}
            aria-describedby={invalid ? "preview-error" : undefined}
            placeholder="A Solana wallet address"
          />
          <button type="submit" className="btn btn--secondary">Preview</button>
        </div>
        {invalid && <p id="preview-error" className="field-error" role="alert">That isn&apos;t a Solana address</p>}
      </form>
    </div>
  );
}

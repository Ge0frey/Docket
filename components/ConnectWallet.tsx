"use client";
// F1: connect a Solana wallet (Wallet Standard). States follow SC1: connecting, slow, none, cancelled.
import { useEffect, useRef, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { WalletReadyState, type WalletName } from "@solana/wallet-adapter-base";

type Phase = "idle" | "choose" | "connecting" | "slow" | "none" | "cancelled" | "failed";

export function ConnectWallet({ onConnected, className = "btn btn--sun" }: { onConnected: (address: string) => void; className?: string }) {
  const { wallets, wallet, select, connect, disconnect, connected, connecting, publicKey } = useWallet();
  const [phase, setPhase] = useState<Phase>("idle");
  const chosen = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const installed = wallets.filter((w) => w.readyState === WalletReadyState.Installed);

  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  const choose = (name: string) => {
    chosen.current = name;
    setPhase("connecting");
    clear();
    timer.current = setTimeout(() => setPhase((p) => (p === "connecting" ? "slow" : p)), 20000);
    if (wallet?.adapter.name === name && !connected) {
      void doConnect();
    } else {
      select(name as WalletName);
    }
  };

  const doConnect = async () => {
    try {
      await connect();
    } catch (e) {
      clear();
      chosen.current = null;
      const msg = e instanceof Error ? e.message.toLowerCase() : "";
      setPhase(msg.includes("reject") || msg.includes("cancel") || msg.includes("denied") ? "cancelled" : "failed");
    }
  };

  // After select() the adapter is swapped in on the next render; connect then.
  useEffect(() => {
    if (chosen.current && wallet?.adapter.name === chosen.current && !connected && !connecting && phase === "connecting") {
      void doConnect();
    }
  }, [wallet, connected, connecting, phase]);

  useEffect(() => {
    if (connected && publicKey && chosen.current) {
      clear();
      chosen.current = null;
      onConnected(publicKey.toBase58());
    }
  }, [connected, publicKey, onConnected]);

  useEffect(() => clear, []);

  const start = () => {
    if (connected && publicKey) return onConnected(publicKey.toBase58());
    if (installed.length === 0) return setPhase("none");
    if (installed.length === 1) return choose(installed[0].adapter.name);
    setPhase("choose");
  };

  const retry = async () => {
    clear();
    try {
      await disconnect();
    } catch {
      /* nothing to disconnect */
    }
    setPhase("idle");
  };

  return (
    <div className="state-msg" style={{ padding: 0 }} aria-live="polite">
      {(phase === "idle" || phase === "cancelled" || phase === "failed" || phase === "none") && (
        <button type="button" className={className} onClick={start}>Connect wallet</button>
      )}
      {phase === "choose" && (
        <div className="field-row" role="group" aria-label="Choose a wallet">
          {installed.map((w) => (
            <button key={w.adapter.name} type="button" className="btn btn--secondary" onClick={() => choose(w.adapter.name)}>
              {w.adapter.name}
            </button>
          ))}
        </div>
      )}
      {phase === "connecting" && (
        <p className="state-msg__line"><span className="pulse" aria-hidden="true" />Connecting to your wallet…</p>
      )}
      {phase === "slow" && (
        <div className="state-msg state-msg--error" style={{ padding: 0 }}>
          <p className="state-msg__line">Wallet didn&apos;t respond</p>
          <button type="button" className="btn btn--secondary" onClick={retry}>Try again</button>
        </div>
      )}
      {phase === "none" && (
        <p className="inline-error">Install a Solana wallet such as Phantom, or preview an address</p>
      )}
      {phase === "cancelled" && <p className="inline-error">Connection cancelled</p>}
      {phase === "failed" && <p className="inline-error">Wallet didn&apos;t respond. Try again.</p>}
    </div>
  );
}

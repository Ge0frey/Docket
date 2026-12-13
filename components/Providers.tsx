"use client";
// Wallet connection via Wallet Standard (Phantom and other installed wallets are detected automatically).
import { useMemo } from "react";
import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { DraftProvider } from "@/lib/client/draft";

export function Providers({ children }: { children: React.ReactNode }) {
  // The memo transaction goes to devnet through this app's relay (the path names the cluster).
  const endpoint = useMemo(
    () => (typeof window === "undefined" ? "http://localhost/api/devnet-rpc" : `${window.location.origin}/api/devnet-rpc`),
    [],
  );
  return (
    <ConnectionProvider endpoint={endpoint} config={{ commitment: "confirmed" }}>
      <WalletProvider wallets={[]} autoConnect={false}>
        <DraftProvider>{children}</DraftProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}

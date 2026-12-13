"use client";
// The statement being prepared in this browser tab: who, which period and currency, which receipts
// are income, payer labels, and what the server returned. Kept in sessionStorage so a refresh keeps it.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { Currency, RawReceipt } from "@/lib/statement";
import { lastMonths } from "@/lib/period";

export interface ValuedLine {
  txHash: string;
  priceAt: string;
  price: string;
  value: string;
}

export interface PayerFacts {
  distinctRecipients: number;
  recipientsCapped: boolean;
  fundedByWallet: boolean;
}

export interface ReceiptsCoverage {
  cgFrom: string | null;
  cgCapped: boolean;
  solScanned: number;
  solScanLimit: number;
  solOldest: string | null;
}

export interface DraftState {
  address: string | null;
  mode: "wallet" | "preview";
  months: 3 | 6 | 12;
  period: { from: string; to: string };
  currency: Currency;
  receipts: RawReceipt[] | null;
  /** address|from|to the receipts were loaded for */
  receiptsKey: string | null;
  /** currency the values were computed in */
  valuedIn: Currency | null;
  coverage: ReceiptsCoverage | null;
  /** keyed by receiptKey */
  values: Record<string, ValuedLine | null>;
  selected: Record<string, boolean>;
  labels: Record<string, string>;
  payerFacts: Record<string, PayerFacts>;
}

export const receiptKey = (r: Pick<RawReceipt, "txHash" | "asset" | "from" | "amount">) => `${r.txHash}:${r.asset}:${r.from}:${r.amount}`;

const KEY = "docket:draft";

function initial(): DraftState {
  return {
    address: null,
    mode: "wallet",
    months: 3,
    period: lastMonths(3),
    currency: "usd",
    receipts: null,
    receiptsKey: null,
    valuedIn: null,
    coverage: null,
    values: {},
    selected: {},
    labels: {},
    payerFacts: {},
  };
}

interface DraftApi {
  draft: DraftState;
  ready: boolean;
  update: (patch: Partial<DraftState> | ((d: DraftState) => Partial<DraftState>)) => void;
  start: (address: string, mode: "wallet" | "preview", currency: Currency) => void;
  reset: () => void;
}

const Ctx = createContext<DraftApi | null>(null);

export function DraftProvider({ children }: { children: React.ReactNode }) {
  const [draft, setDraft] = useState<DraftState>(initial);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(KEY);
      if (raw) setDraft({ ...initial(), ...(JSON.parse(raw) as Partial<DraftState>) });
    } catch {
      sessionStorage.removeItem(KEY);
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      sessionStorage.setItem(KEY, JSON.stringify(draft));
    } catch {
      // Too large for session storage (very busy wallets): keep choices, refetch receipts after a refresh.
      try {
        sessionStorage.setItem(KEY, JSON.stringify({ ...draft, receipts: null, receiptsKey: null, values: {}, valuedIn: null, coverage: null }));
      } catch {
        sessionStorage.removeItem(KEY);
      }
    }
  }, [draft, ready]);

  const update = useCallback<DraftApi["update"]>((patch) => {
    setDraft((d) => ({ ...d, ...(typeof patch === "function" ? patch(d) : patch) }));
  }, []);

  const start = useCallback<DraftApi["start"]>((address, mode, currency) => {
    setDraft((d) =>
      d.address === address && d.mode === mode ? d : { ...initial(), address, mode, currency },
    );
  }, []);

  const reset = useCallback(() => setDraft(initial()), []);

  const api = useMemo(() => ({ draft, ready, update, start, reset }), [draft, ready, update, start, reset]);
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useDraft(): DraftApi {
  const v = useContext(Ctx);
  if (!v) throw new Error("useDraft outside DraftProvider");
  return v;
}

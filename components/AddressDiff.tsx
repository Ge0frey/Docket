// F15: a lookalike payer address drawn above the address it imitates. The copied first and last
// characters are marked; the different middle is in the danger colour, and a sentence says why.
import { LOOKALIKE_CHARS, type KnownKind } from "@/lib/spam";

const KNOWN: Record<KnownKind, [earner: string, reader: string]> = {
  wallet: ["Your own address", "This wallet's address"],
  paid: ["An address you've paid", "An address this wallet paid"],
  payer: ["Another payer", "Another payer"],
};

function Addr({ a, odd }: { a: string; odd?: boolean }) {
  const n = LOOKALIKE_CHARS;
  return (
    <code className="mono addr-diff__addr">
      <mark>{a.slice(0, n)}</mark>
      <span className={odd ? "addr-diff__mid" : undefined}>{a.slice(n, -n)}</span>
      <mark>{a.slice(-n)}</mark>
    </code>
  );
}

export function AddressDiff({ address, known, kind, reader = false }: { address: string; known: string; kind: KnownKind; reader?: boolean }) {
  return (
    <div className="addr-diff">
      <p className="addr-diff__row">
        <span className="addr-diff__label">This payer</span>
        <Addr a={address} odd />
      </p>
      <p className="addr-diff__row">
        <span className="addr-diff__label">{KNOWN[kind][reader ? 1 : 0]}</span>
        <Addr a={known} />
      </p>
      <p className="muted">
        Same first and last {LOOKALIKE_CHARS} characters, different in between, so the two are easy to mistake for each other.
      </p>
    </div>
  );
}

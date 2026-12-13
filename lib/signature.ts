// Ed25519 check that a statement message was signed by the wallet that issued it (F6).
import nacl from "tweetnacl";
import bs58 from "bs58";

export function verifyWalletSignature(message: string, signatureB58: string, walletB58: string): boolean {
  let sig: Uint8Array;
  let key: Uint8Array;
  try {
    sig = bs58.decode(signatureB58);
    key = bs58.decode(walletB58);
  } catch {
    return false;
  }
  if (sig.length !== 64 || key.length !== 32) return false;
  return nacl.sign.detached.verify(new TextEncoder().encode(message), sig, key);
}

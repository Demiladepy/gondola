import { canonicalJSON } from './canonical';

/** One card in the recipient's sealed ranking. `real` is false for decoys. */
export interface SealedCard {
  id: string;
  title: string;
  real: boolean;
}

export interface SealInput {
  ringId: string;
  ranking: SealedCard[];
  salt: string; // 64 hex chars (32 random bytes)
}

const enc = new TextEncoder();

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** The exact string that is hashed. */
export function sealPreimage(input: SealInput): string {
  return canonicalJSON({ ringId: input.ringId, ranking: input.ranking, salt: input.salt });
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', enc.encode(text));
  return toHex(digest);
}

/** commitment = SHA-256( canonicalJSON({ ringId, ranking, salt }) ) */
export async function commit(input: SealInput): Promise<string> {
  return sha256Hex(sealPreimage(input));
}

export async function verify(input: SealInput, commitment: string): Promise<boolean> {
  return (await commit(input)) === commitment.toLowerCase();
}

export function randomSaltHex(bytes = 32): string {
  const a = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Base64 of the preimage, so the shell command never fights with quotes. */
export function preimageBase64(input: SealInput): string {
  const bytes = enc.encode(sealPreimage(input));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

export function verifyCommand(input: SealInput): string {
  return `echo '${preimageBase64(input)}' | base64 -d | shasum -a 256`;
}

import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { log } from './util';

/**
 * Encrypts the sealed ranking and salt at rest (AES-256-GCM), so a restarted
 * instance can still reveal them. The key lives in GONDOLA_SEAL_KEY (64 hex chars).
 */
let key: Buffer | null = null;
let warned = false;

function getKey(): Buffer {
  if (key) return key;
  const raw = process.env.GONDOLA_SEAL_KEY;
  if (raw && /^[0-9a-fA-F]{64}$/.test(raw)) {
    key = Buffer.from(raw, 'hex');
  } else {
    if (!warned) log('GONDOLA_SEAL_KEY missing or not 64 hex chars: using a development key. Set it in production.');
    warned = true;
    key = createHash('sha256').update('gondola-development-key:' + (raw ?? '')).digest();
  }
  return key;
}

export const vaultKeyConfigured = () => /^[0-9a-fA-F]{64}$/.test(process.env.GONDOLA_SEAL_KEY ?? '');

export function seal(plaintext: string): Buffer {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', getKey(), iv);
  const body = Buffer.concat([c.update(plaintext, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]);
}

export function open(blob: Buffer): string {
  const iv = blob.subarray(0, 12);
  const tag = blob.subarray(12, 28);
  const d = createDecipheriv('aes-256-gcm', getKey(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(blob.subarray(28)), d.final()]).toString('utf8');
}

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { AdDevice, AdPage, AdPlacementId } from '@bijliwala/contracts';

/**
 * Signed tracking tokens (one impression token and one click token per served ad).
 * Format: base64url(JSON payload) + "." + base64url(HMAC-SHA256). They carry only what the
 * tracking endpoints need to count an event; no personal data. `s` (serve id) makes each token
 * unique, so redeeming it once is the de-duplication key.
 */
export interface TrackingPayload {
  /** i = impression, c = click */
  t: 'i' | 'c';
  /** Random serve id, shared by the impression and click token of one served ad. */
  s: string;
  a: string;
  p: AdPlacementId;
  g: AdPage;
  k?: string;
  d: AdDevice;
  c?: string;
  /** Expiry, seconds since epoch. */
  x: number;
}

export type VerifyResult =
  | { ok: true; payload: TrackingPayload }
  | { ok: false; reason: 'malformed' | 'signature' | 'expired'; payload?: TrackingPayload };

const b64 = (buf: Buffer) => buf.toString('base64url');

/** Key derived from the platform secret, so rotating HASH_PEPPER rotates tracking tokens too. */
export function deriveTrackingKey(secret: string): Buffer {
  return createHmac('sha256', secret).update('ads-tracking-v1').digest();
}

export function newServeId(): string {
  return b64(randomBytes(12));
}

export function signToken(payload: TrackingPayload, key: Buffer): string {
  const body = b64(Buffer.from(JSON.stringify(payload)));
  return `${body}.${b64(createHmac('sha256', key).update(body).digest())}`;
}

export function verifyToken(
  token: string,
  key: Buffer,
  expectedType: TrackingPayload['t'],
  now = new Date(),
): VerifyResult {
  const [body, sig, extra] = token.split('.');
  if (!body || !sig || extra !== undefined || token.length > 1024) return { ok: false, reason: 'malformed' };
  const expected = createHmac('sha256', key).update(body).digest();
  const given = Buffer.from(sig, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected))
    return { ok: false, reason: 'signature' };
  let payload: TrackingPayload;
  try {
    payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as TrackingPayload;
  } catch {
    return { ok: false, reason: 'malformed' };
  }
  if (payload.t !== expectedType || typeof payload.a !== 'string' || !/^[a-f0-9]{24}$/.test(payload.a))
    return { ok: false, reason: 'malformed' };
  if (!Number.isFinite(payload.x) || payload.x * 1000 < now.getTime())
    return { ok: false, reason: 'expired', payload };
  return { ok: true, payload };
}

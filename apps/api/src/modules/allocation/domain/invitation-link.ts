import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Short signed deep-link tokens for invitation messages (FR-INV-03). The token only identifies the
 * invitation and its expiry; opening it still requires the provider to sign in.
 * Format: `<invitationId>.<expiry seconds base36>.<16-byte HMAC base64url>`.
 */
export function deriveLinkKey(secret: string): Buffer {
  return createHmac('sha256', secret).update('invitation-link-v1').digest();
}

function mac(key: Buffer, body: string): string {
  return createHmac('sha256', key).update(body).digest().subarray(0, 16).toString('base64url');
}

export function signInvitationLink(invitationId: string, expiresAt: Date, key: Buffer): string {
  const body = `${invitationId}.${Math.floor(expiresAt.getTime() / 1000).toString(36)}`;
  return `${body}.${mac(key, body)}`;
}

export function verifyInvitationLink(token: string, key: Buffer, now = new Date()): string | null {
  const parts = token.split('.');
  if (parts.length !== 3 || token.length > 100) return null;
  const [id, exp, sig] = parts as [string, string, string];
  if (!/^[a-f0-9]{24}$/.test(id)) return null;
  const expected = Buffer.from(mac(key, `${id}.${exp}`));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  const expiry = parseInt(exp, 36) * 1000;
  if (!Number.isFinite(expiry) || expiry < now.getTime()) return null;
  return id;
}

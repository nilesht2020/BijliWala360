import {
  createECDH,
  createPrivateKey,
  hkdfSync,
  randomBytes,
  sign,
  createCipheriv,
  type KeyObject,
} from 'node:crypto';

/**
 * Web Push without a library (ARCHITECTURE §11.7): RFC 8291 message encryption (aes128gcm,
 * RFC 8188) and RFC 8292 VAPID authentication, built on Node's crypto. Pure functions; the sender
 * in push.service.ts does the HTTP.
 */

export const b64url = {
  encode: (buf: Buffer): string => buf.toString('base64url'),
  decode: (s: string): Buffer => Buffer.from(s, 'base64url'),
};

export interface PushKeys {
  /** The browser's P-256 public key (65 bytes, uncompressed), base64url. */
  p256dh: string;
  /** The browser's 16-byte auth secret, base64url. */
  auth: string;
}

export interface VapidKeys {
  /** Uncompressed P-256 public key (65 bytes), base64url: what the browser's subscribe() needs. */
  publicKey: string;
  /** The private scalar d (32 bytes), base64url. */
  privateKey: string;
}

const RECORD_SIZE = 4096;
const utf8 = (s: string) => Buffer.from(s, 'utf8');
const zero = Buffer.from([0]);

export function generateVapidKeys(): VapidKeys {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  return { publicKey: b64url.encode(ecdh.getPublicKey()), privateKey: b64url.encode(ecdh.getPrivateKey()) };
}

export function isValidPushKeys(keys: PushKeys): boolean {
  try {
    const pub = b64url.decode(keys.p256dh);
    const auth = b64url.decode(keys.auth);
    return pub.length === 65 && pub[0] === 0x04 && auth.length === 16;
  } catch {
    return false;
  }
}

/**
 * Encrypts a payload for one subscription (RFC 8291 §3.4): a single aes128gcm record with the
 * sender's ephemeral public key as the key id. `salt` and `ephemeral` are injectable for tests.
 */
export function encryptPayload(
  payload: Buffer,
  keys: PushKeys,
  opts: { salt?: Buffer; ephemeralPrivateKey?: Buffer } = {},
): Buffer {
  const uaPublic = b64url.decode(keys.p256dh);
  const authSecret = b64url.decode(keys.auth);
  const ecdh = createECDH('prime256v1');
  if (opts.ephemeralPrivateKey) ecdh.setPrivateKey(opts.ephemeralPrivateKey);
  else ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const sharedSecret = ecdh.computeSecret(uaPublic);

  const keyInfo = Buffer.concat([utf8('WebPush: info'), zero, uaPublic, asPublic]);
  const ikm = Buffer.from(hkdfSync('sha256', sharedSecret, authSecret, keyInfo, 32));
  const salt = opts.salt ?? randomBytes(16);
  const cek = Buffer.from(
    hkdfSync('sha256', ikm, salt, Buffer.concat([utf8('Content-Encoding: aes128gcm'), zero]), 16),
  );
  const nonce = Buffer.from(
    hkdfSync('sha256', ikm, salt, Buffer.concat([utf8('Content-Encoding: nonce'), zero]), 12),
  );

  if (payload.length > RECORD_SIZE - 17 - 86) throw new Error('Push payload is too large');
  const cipher = createCipheriv('aes-128-gcm', cek, nonce);
  // 0x02: padding delimiter of the last (and only) record.
  const body = Buffer.concat([
    cipher.update(Buffer.concat([payload, Buffer.from([2])])),
    cipher.final(),
    cipher.getAuthTag(),
  ]);

  const header = Buffer.alloc(16 + 4 + 1);
  salt.copy(header, 0);
  header.writeUInt32BE(RECORD_SIZE, 16);
  header.writeUInt8(asPublic.length, 20);
  return Buffer.concat([header, asPublic, body]);
}

function vapidPrivateKey(keys: VapidKeys): KeyObject {
  const pub = b64url.decode(keys.publicKey);
  return createPrivateKey({
    key: {
      kty: 'EC',
      crv: 'P-256',
      d: keys.privateKey,
      x: b64url.encode(pub.subarray(1, 33)),
      y: b64url.encode(pub.subarray(33, 65)),
    },
    format: 'jwk',
  });
}

/** The `Authorization` header value for a push service (RFC 8292 §3, ES256 JWT, 12 h). */
export function vapidAuthorization(
  endpoint: string,
  keys: VapidKeys,
  subject: string,
  now = new Date(),
): string {
  const header = b64url.encode(utf8(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64url.encode(
    utf8(
      JSON.stringify({
        aud: new URL(endpoint).origin,
        exp: Math.floor(now.getTime() / 1000) + 12 * 3600,
        sub: subject,
      }),
    ),
  );
  const unsigned = `${header}.${claims}`;
  const signature = sign('sha256', utf8(unsigned), { key: vapidPrivateKey(keys), dsaEncoding: 'ieee-p1363' });
  return `vapid t=${unsigned}.${b64url.encode(signature)}, k=${keys.publicKey}`;
}

/**
 * Push services browsers use. Subscriptions to any other host are refused, so a stored endpoint
 * can never make the server call an arbitrary URL (SSRF).
 */
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /^[a-z0-9-]+\.notify\.windows\.com$/,
  /^web\.push\.apple\.com$/,
  /^[a-z0-9.-]+\.push\.apple\.com$/,
];

export function isAllowedPushEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    return url.protocol === 'https:' && !url.port && PUSH_HOSTS.some((re) => re.test(url.hostname));
  } catch {
    return false;
  }
}

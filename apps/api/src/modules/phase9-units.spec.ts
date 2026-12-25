import { createDecipheriv, createECDH, hkdfSync, randomBytes, verify, createPublicKey } from 'node:crypto';
import { createServer, type AddressInfo, type Socket } from 'node:net';
import { randomBytes as rb } from 'node:crypto';
import { validateEnv } from '../core/config/env.schema';
import {
  buildMime,
  buildSmsUrl,
  encodeHeader,
  HttpSmsProvider,
  MetaWhatsAppProvider,
  metaTemplateBody,
  SmtpEmailProvider,
} from '../core/channels/providers';
import {
  b64url,
  encryptPayload,
  generateVapidKeys,
  isAllowedPushEndpoint,
  isValidPushKeys,
  vapidAuthorization,
} from '../core/channels/web-push';
import { prepareBlocks } from './cms/cms.service';
import { buildRobots, buildSitemap, renderBlocksHtml, renderHeadTags } from './cms/seo-render';
import { nameKey, parseCsv, parseGeoCsv } from './geography/geo-csv';

/* ---------------------------------------------------------------- web push (RFC 8291 / 8292) */

/** The browser side of RFC 8291: decrypts what encryptPayload produced. */
function browserDecrypt(message: Buffer, uaPrivate: Buffer, uaPublic: Buffer, authSecret: Buffer): Buffer {
  const salt = message.subarray(0, 16);
  const rs = message.readUInt32BE(16);
  const idlen = message.readUInt8(20);
  const asPublic = message.subarray(21, 21 + idlen);
  const ciphertext = message.subarray(21 + idlen);
  expect(rs).toBe(4096);
  const ecdh = createECDH('prime256v1');
  ecdh.setPrivateKey(uaPrivate);
  const secret = ecdh.computeSecret(asPublic);
  const zero = Buffer.from([0]);
  const info = Buffer.concat([Buffer.from('WebPush: info'), zero, uaPublic, asPublic]);
  const ikm = Buffer.from(hkdfSync('sha256', secret, authSecret, info, 32));
  const cek = Buffer.from(
    hkdfSync('sha256', ikm, salt, Buffer.concat([Buffer.from('Content-Encoding: aes128gcm'), zero]), 16),
  );
  const nonce = Buffer.from(
    hkdfSync('sha256', ikm, salt, Buffer.concat([Buffer.from('Content-Encoding: nonce'), zero]), 12),
  );
  const decipher = createDecipheriv('aes-128-gcm', cek, nonce);
  decipher.setAuthTag(ciphertext.subarray(ciphertext.length - 16));
  const plain = Buffer.concat([
    decipher.update(ciphertext.subarray(0, ciphertext.length - 16)),
    decipher.final(),
  ]);
  expect(plain[plain.length - 1]).toBe(2); // last-record delimiter
  return plain.subarray(0, plain.length - 1);
}

describe('Web push', () => {
  const ua = createECDH('prime256v1');
  ua.generateKeys();
  const auth = randomBytes(16);
  const keys = { p256dh: b64url.encode(ua.getPublicKey()), auth: b64url.encode(auth) };

  it('encrypts a payload the browser can decrypt', () => {
    const msg = encryptPayload(Buffer.from('{"title":"Duty tomorrow"}'), keys);
    expect(browserDecrypt(msg, ua.getPrivateKey(), ua.getPublicKey(), auth).toString()).toBe(
      '{"title":"Duty tomorrow"}',
    );
    // A fresh salt and key each time.
    expect(encryptPayload(Buffer.from('x'), keys).equals(encryptPayload(Buffer.from('x'), keys))).toBe(false);
  });

  it('signs a VAPID JWT for the push service origin', () => {
    const vapid = generateVapidKeys();
    const header = vapidAuthorization(
      'https://fcm.googleapis.com/fcm/send/abc',
      vapid,
      'mailto:a@b.in',
      new Date(0),
    );
    const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(header)!;
    expect(m[4]).toBe(vapid.publicKey);
    const claims = JSON.parse(b64url.decode(m[2]!).toString()) as { aud: string; exp: number; sub: string };
    expect(claims).toEqual({ aud: 'https://fcm.googleapis.com', exp: 12 * 3600, sub: 'mailto:a@b.in' });
    const pub = b64url.decode(vapid.publicKey);
    const key = createPublicKey({
      key: {
        kty: 'EC',
        crv: 'P-256',
        x: b64url.encode(pub.subarray(1, 33)),
        y: b64url.encode(pub.subarray(33)),
      },
      format: 'jwk',
    });
    const ok = verify(
      'sha256',
      Buffer.from(`${m[1]}.${m[2]}`),
      { key, dsaEncoding: 'ieee-p1363' },
      b64url.decode(m[3]!),
    );
    expect(ok).toBe(true);
  });

  it('accepts only real push services and valid keys', () => {
    expect(isAllowedPushEndpoint('https://fcm.googleapis.com/fcm/send/x')).toBe(true);
    expect(isAllowedPushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/x')).toBe(true);
    expect(isAllowedPushEndpoint('https://web.push.apple.com/x')).toBe(true);
    expect(isAllowedPushEndpoint('http://fcm.googleapis.com/x')).toBe(false);
    expect(isAllowedPushEndpoint('https://169.254.169.254/latest')).toBe(false);
    expect(isAllowedPushEndpoint('https://fcm.googleapis.com.evil.test/x')).toBe(false);
    expect(isAllowedPushEndpoint('https://fcm.googleapis.com:8443/x')).toBe(false);
    expect(isValidPushKeys(keys)).toBe(true);
    expect(isValidPushKeys({ ...keys, auth: 'short' })).toBe(false);
  });
});

/* ---------------------------------------------------------------- SMS, WhatsApp and email */

describe('Channel providers', () => {
  it('fills the SMS gateway URL with encoded values', () => {
    expect(
      buildSmsUrl(
        'https://sms.test/send?to={to}&text={message}&dlt={templateId}&from={sender}',
        { to: '+919812345678', body: 'OTP 123 & more', dltTemplateId: '1107' },
        'BIJLWL',
      ),
    ).toBe('https://sms.test/send?to=919812345678&text=OTP%20123%20%26%20more&dlt=1107&from=BIJLWL');
  });

  it('sends SMS and reads the id from the reply', async () => {
    const fetchFn = jest
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ data: { id: 'm1' } }), { status: 200 }));
    const sms = new HttpSmsProvider(
      { urlTemplate: 'https://sms.test/s?to={to}', method: 'GET', sender: 'X', idField: 'data.id' },
      fetchFn,
    );
    await expect(sms.send({ to: '+911234567890', body: 'hi' })).resolves.toEqual({
      providerMessageId: 'sms-m1',
    });
    fetchFn.mockResolvedValueOnce(new Response('nope', { status: 500 }));
    await expect(sms.send({ to: '+911234567890', body: 'hi' })).rejects.toThrow('500');
  });

  it('builds WhatsApp Cloud API template messages', async () => {
    expect(
      metaTemplateBody({ to: '+919812345678', templateName: 'duty', language: 'en', params: ['A', 'B'] }),
    ).toEqual({
      messaging_product: 'whatsapp',
      to: '919812345678',
      type: 'template',
      template: {
        name: 'duty',
        language: { code: 'en' },
        components: [
          {
            type: 'body',
            parameters: [
              { type: 'text', text: 'A' },
              { type: 'text', text: 'B' },
            ],
          },
        ],
      },
    });
    const fetchFn = jest
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ messages: [{ id: 'wamid.1' }] }), { status: 200 }));
    const wa = new MetaWhatsAppProvider(
      { phoneNumberId: '123', accessToken: 'tok', apiVersion: 'v21.0' },
      fetchFn,
    );
    await expect(wa.send({ to: '+911', templateName: 't', language: 'en', params: [] })).resolves.toEqual({
      providerMessageId: 'wamid.1',
    });
    const [url, init] = fetchFn.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://graph.facebook.com/v21.0/123/messages');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
  });

  it('builds safe MIME messages', () => {
    expect(encodeHeader('Hello')).toBe('Hello');
    expect(encodeHeader('Bcc: x\r\nInjected')).toBe('Bcc: x Injected');
    expect(encodeHeader('नमस्ते')).toMatch(/^=\?UTF-8\?B\?.+\?=$/);
    const mime = buildMime('App <no-reply@bijliwala.in>', { to: 'a@b.in', subject: 'S', html: '<p>.</p>' });
    expect(mime).toContain('Message-ID: <');
    expect(mime).toContain('@bijliwala.in>');
    expect(() => buildMime('x', { to: 'a@b.in\r\nBcc: c@d.in', subject: 's', html: '' })).toThrow();
  });

  it('talks SMTP: auth, envelope and data', async () => {
    const seen: string[] = [];
    const server = createServer((socket: Socket) => {
      let inData = false;
      let buf = '';
      socket.write('220 fake ESMTP\r\n');
      socket.on('data', (chunk) => {
        buf += chunk.toString();
        let i: number;
        while ((i = buf.indexOf('\r\n')) >= 0) {
          const line = buf.slice(0, i);
          buf = buf.slice(i + 2);
          if (inData) {
            if (line === '.') {
              inData = false;
              socket.write('250 2.0.0 Ok: queued as ABC123\r\n');
            }
            continue;
          }
          seen.push(line.split(' ')[0]!);
          if (line.startsWith('EHLO')) socket.write('250-fake\r\n250-AUTH PLAIN LOGIN\r\n250 8BITMIME\r\n');
          else if (line.startsWith('AUTH PLAIN')) {
            const decoded = Buffer.from(line.slice(11), 'base64').toString();
            socket.write(decoded === '\u0000user@x.in\u0000p@ss' ? '235 ok\r\n' : '535 bad\r\n');
          } else if (line === 'DATA') {
            inData = true;
            socket.write('354 go\r\n');
          } else if (line === 'QUIT') socket.end('221 bye\r\n');
          else socket.write('250 ok\r\n');
        }
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const port = (server.address() as AddressInfo).port;
    try {
      const smtp = new SmtpEmailProvider(
        `smtp://user%40x.in:p%40ss@127.0.0.1:${port}?tls=off`,
        'App <no-reply@x.in>',
      );
      await expect(smtp.send({ to: 'to@x.in', subject: 'Hi', html: '<p>Hi</p>' })).resolves.toEqual({
        providerMessageId: 'smtp-ABC123',
      });
      expect(seen).toEqual(['EHLO', 'AUTH', 'MAIL', 'RCPT', 'DATA', 'QUIT']);
    } finally {
      server.close();
    }
  });

  it('requires provider settings in the environment', () => {
    const base = {
      MONGO_URI: 'mongodb://localhost/x',
      JWT_ACCESS_SECRET: 'j'.repeat(32),
      FIELD_ENCRYPTION_KEYS: `1:${rb(32).toString('base64')}`,
      HASH_PEPPER: 'h'.repeat(32),
    };
    expect(() => validateEnv({ ...base, SMS_PROVIDER: 'http' })).toThrow(/SMS_HTTP_URL/);
    expect(() => validateEnv({ ...base, WHATSAPP_PROVIDER: 'meta' })).toThrow(/WHATSAPP_ACCESS_TOKEN/);
    expect(() => validateEnv({ ...base, EMAIL_PROVIDER: 'smtp' })).toThrow(/SMTP_URL/);
    expect(() => validateEnv({ ...base, VAPID_PUBLIC_KEY: 'x' })).toThrow(/VAPID/);
    expect(
      validateEnv({ ...base, SMS_PROVIDER: 'http', SMS_HTTP_URL: 'https://sms.test/?to={to}' }).SMS_PROVIDER,
    ).toBe('http');
  });
});

/* ---------------------------------------------------------------- geography CSV */

describe('Geography CSV', () => {
  it('parses quotes, CRLF and a BOM', () => {
    const bom = String.fromCharCode(0xfeff);
    expect(parseCsv(`${bom}a,b\r\n"x, y","say ""hi"""\n\n`)).toEqual([
      ['a', 'b'],
      ['x, y', 'say "hi"'],
    ]);
  });

  it('validates rows and reports line numbers', () => {
    const { rows, errors } = parseGeoCsv(
      [
        'state_gst_code,district,city,pin_code,lat,lng',
        '7,New Delhi,New Delhi,110001,28.6,77.2',
        '27,P,,,,',
        '27,Pune,,41100,,',
        '27,Pune,Pune,,91,0',
      ].join('\n'),
    );
    expect(rows).toEqual([
      {
        line: 2,
        gstStateCode: '07',
        district: 'New Delhi',
        city: 'New Delhi',
        pinCode: '110001',
        location: { lat: 28.6, lng: 77.2 },
      },
    ]);
    expect(errors.map((e) => e.row)).toEqual([3, 4, 5]);
    expect(parseGeoCsv('foo,bar\n1,2').errors[0]!.message).toMatch(/header/);
    expect(nameKey('  Navi   MUMBAI ')).toBe('navi mumbai');
  });
});

/* ---------------------------------------------------------------- CMS rendering */

describe('CMS rendering', () => {
  it('assigns unique block ids and sanitises rich text', () => {
    const blocks = prepareBlocks([
      { type: 'hero', heading: 'A', id: 'b2' },
      { type: 'richText', html: '<p onclick=x>t</p>' },
      { type: 'cta', heading: 'h', buttonLabel: 'b', buttonHref: '/x', id: 'b2' },
    ]);
    expect(blocks.map((b) => b.id)).toEqual(['b2', 'b1', 'b3']);
    expect(blocks[1]).toMatchObject({ html: '<p>t</p>' });
  });

  it('renders crawlable HTML with one h1 and escaped text', () => {
    const html = renderBlocksHtml(
      [
        { type: 'hero', heading: 'Hire <fast>' },
        { type: 'hero', heading: 'Second' },
        { type: 'faq', items: [{ question: 'Q?', answer: 'A & B' }] },
        { type: 'adSlot', placementId: 'AD_HOME_TOP' },
        { type: 'categoryList', heading: 'Trades' },
      ],
      { categories: [{ name: 'Electrical', slug: 'electrical' }], cities: [] },
    );
    expect(html).toContain('<h1>Hire &lt;fast&gt;</h1>');
    expect(html).toContain('<h2>Second</h2>');
    expect(html).toContain('<p>A &amp; B</p>');
    expect(html).toContain('<a href="/services/electrical">Electrical</a>');
    expect(html).not.toContain('AD_HOME_TOP');
  });

  it('renders head tags, sitemap and robots', () => {
    const head = renderHeadTags({ title: 'A "B"', canonicalUrl: 'https://x.in/a', noIndex: true });
    expect(head).toContain('<title>A &quot;B&quot;</title>');
    expect(head).not.toContain('keywords');
    expect(renderHeadTags({ title: 'A', canonicalUrl: 'https://x.in/a', keywords: 'hire "A", b' })).toContain(
      '<meta name="keywords" content="hire &quot;A&quot;, b">',
    );
    expect(head).toContain('noindex');
    const xml = buildSitemap('https://x.in', [{ path: '/a&b', lastmod: new Date('2026-12-01T10:00:00Z') }]);
    expect(xml).toContain('<loc>https://x.in/a&amp;b</loc><lastmod>2026-12-01</lastmod>');
    expect(buildRobots('https://x.in')).toContain('Sitemap: https://x.in/sitemap.xml');
  });
});

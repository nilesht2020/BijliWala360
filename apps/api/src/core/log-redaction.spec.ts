import { Writable } from 'node:stream';
import { Logger } from '@nestjs/common';
import pino from 'pino';
import type { AppConfig } from './config/app-config';
import {
  ConsoleEmailProvider,
  ConsoleSmsProvider,
  ConsoleWhatsAppProvider,
  maskEmail,
} from './channels/channels';
import { maskUrl, REDACT_PATHS } from './logging/logging.module';

/** Phase 11 log redaction check (SRS §10.6): secrets and personal data never reach the logs. */
describe('log redaction', () => {
  function capture() {
    const lines: string[] = [];
    const stream = new Writable({
      write(chunk: Buffer, _enc, done) {
        lines.push(chunk.toString());
        done();
      },
    });
    const log = pino({ redact: { paths: REDACT_PATHS, censor: '[REDACTED]' } }, stream);
    return { log, lines };
  }

  it('redacts credentials, codes, contact details and bank data in structured logs', () => {
    const { log, lines } = capture();
    log.info(
      {
        req: {
          headers: { authorization: 'Bearer abc.def', cookie: 'rt=secret', 'x-razorpay-signature': 'sig' },
        },
        body: {
          otp: '482913',
          totp: '123456',
          mfaToken: 'mfa-token',
          refreshToken: 'rt-value-xyz',
          password: 'hunter22',
          mobile: '+919812345678',
          email: 'ravi@example.in',
          accountNumber: '50100012345678',
          ifsc: 'HDFC0001234',
          pan: 'ABCDE1234F',
        },
      },
      'request',
    );
    const out = lines.join('');
    for (const secret of [
      'abc.def',
      'rt=secret',
      '"sig"',
      '482913',
      '123456',
      'mfa-token',
      'rt-value-xyz',
      'hunter22',
      '9812345678',
      'ravi@example.in',
      '50100012345678',
      'HDFC0001234',
      'ABCDE1234F',
    ])
      expect(out).not.toContain(secret);
    expect(out).toContain('[REDACTED]');
  });

  it('masks signed tokens in logged URLs', () => {
    expect(maskUrl('/api/v1/i/eyJhbGciOi.sig?x=1')).toBe('/api/v1/i/[REDACTED]?x=1');
    expect(maskUrl('/api/v1/public/ads/click/tok123')).toBe('/api/v1/public/ads/click/[REDACTED]');
    expect(maskUrl('/api/v1/jobs/123')).toBe('/api/v1/jobs/123');
  });

  describe('console message adapters', () => {
    let logged: string[];
    beforeEach(() => {
      logged = [];
      jest.spyOn(Logger.prototype, 'log').mockImplementation((m: unknown) => {
        logged.push(String(m));
      });
    });
    afterEach(() => jest.restoreAllMocks());
    const prod = { isProduction: true } as AppConfig;
    const dev = { isProduction: false } as AppConfig;

    it('never logs message bodies or template parameters in production', async () => {
      await new ConsoleSmsProvider(prod).send({ to: '+919812345678', body: 'Your code is 482913' });
      await new ConsoleWhatsAppProvider(prod).send({
        to: '+919812345678',
        templateName: 'otp',
        params: ['482913'],
      } as never);
      await new ConsoleEmailProvider().send({
        to: 'ravi@example.in',
        subject: 'Welcome',
        text: 'hi',
      } as never);
      const out = logged.join('\n');
      expect(out).not.toContain('482913');
      expect(out).not.toContain('9812345678');
      expect(out).not.toContain('ravi@example.in');
      expect(out).toContain('r***@example.in');
    });

    it('keeps bodies outside production for local testing', async () => {
      await new ConsoleSmsProvider(dev).send({ to: '+919812345678', body: 'Your code is 482913' });
      expect(logged.join('\n')).toContain('482913');
    });
  });

  it('masks email addresses', () => {
    expect(maskEmail('ravi@example.in')).toBe('r***@example.in');
  });
});

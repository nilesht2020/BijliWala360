import { envSchema } from './env.schema';
import { launchReadiness } from './launch-readiness';

const base = {
  MONGO_URI: 'mongodb://localhost/x',
  JWT_ACCESS_SECRET: 'x'.repeat(40),
  FIELD_ENCRYPTION_KEYS: '1:abc',
  HASH_PEPPER: 'p'.repeat(40),
};
const codes = (raw: Record<string, unknown>) =>
  launchReadiness(envSchema.parse({ ...base, ...raw })).map((f) => `${f.level}:${f.code}`);

const live = {
  NODE_ENV: 'production',
  SMS_PROVIDER: 'http',
  SMS_HTTP_URL: 'https://sms.example.in/send?to={to}',
  WHATSAPP_PROVIDER: 'meta',
  WHATSAPP_PHONE_NUMBER_ID: '1',
  WHATSAPP_ACCESS_TOKEN: 't',
  EMAIL_PROVIDER: 'smtp',
  SMTP_URL: 'smtps://u:p@mail.example.in:465',
  NOTIFICATION_WEBHOOK_TOKEN: 'w'.repeat(20),
  VAPID_PUBLIC_KEY: 'pub',
  VAPID_PRIVATE_KEY: 'priv',
  RAZORPAY_KEY_ID: 'rzp_live_abc',
  RAZORPAY_KEY_SECRET: 's',
  RAZORPAY_WEBHOOK_SECRET: 'w',
  STORAGE_DRIVER: 'mongo',
  SCANNER: 'clamav',
  WEB_BASE_URL: 'https://bijliwala.example.in',
  CORS_ORIGINS: 'https://bijliwala.example.in',
  SWAGGER_ENABLED: 'false',
};

describe('launch readiness (Phase 11)', () => {
  it('passes a fully configured live environment', () => {
    expect(codes(live)).toEqual([]);
  });

  it('blocks the test sign-in shortcuts and their production opt-in', () => {
    const out = codes({
      ...live,
      DEV_FIXED_OTP: '123456',
      DEV_FIXED_TOTP: '123456',
      ALLOW_DEV_AUTH_IN_PRODUCTION: 'true',
    });
    expect(out).toEqual(expect.arrayContaining(['BLOCKER:TEST_SIGN_IN', 'BLOCKER:ALLOW_DEV_AUTH']));
  });

  it('blocks test payment keys, console SMS, local storage and a local base URL', () => {
    const out = codes({
      ...live,
      RAZORPAY_KEY_ID: 'rzp_test_abc',
      SMS_PROVIDER: 'console',
      STORAGE_DRIVER: 'local',
      WEB_BASE_URL: 'http://localhost:5173',
    });
    expect(out).toEqual(
      expect.arrayContaining([
        'BLOCKER:RAZORPAY_TEST',
        'BLOCKER:SMS_CONSOLE',
        'BLOCKER:STORAGE_LOCAL',
        'BLOCKER:WEB_BASE_URL',
      ]),
    );
  });

  it('only warns about conveniences', () => {
    const out = codes({ ...live, SWAGGER_ENABLED: 'true', EMAIL_PROVIDER: 'console', LOG_LEVEL: 'debug' });
    expect(out.every((c) => c.startsWith('WARNING:'))).toBe(true);
    expect(out).toEqual(
      expect.arrayContaining(['WARNING:SWAGGER', 'WARNING:EMAIL_CONSOLE', 'WARNING:LOG_LEVEL']),
    );
  });
});

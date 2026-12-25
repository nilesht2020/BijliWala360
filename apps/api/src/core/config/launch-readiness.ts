import type { Env } from './env.schema';

/**
 * Go-live checklist for the environment (Phase 11 release, docs/handover/RUNBOOK.md §Launch).
 * Startup already refuses unsafe production settings (env.schema productionGuards); this goes
 * further and lists what still stands between a working deployment and real users: test sign-in
 * shortcuts, Razorpay test keys, console message adapters and developer conveniences.
 *
 * BLOCKER: must be fixed before real users. WARNING: fix or accept knowingly.
 */
export interface LaunchFinding {
  level: 'BLOCKER' | 'WARNING';
  code: string;
  message: string;
}

const isLocal = (url: string) => /localhost|127\.0\.0\.1|0\.0\.0\.0/.test(url);

export function launchReadiness(env: Env): LaunchFinding[] {
  const out: LaunchFinding[] = [];
  const blocker = (code: string, message: string) => out.push({ level: 'BLOCKER', code, message });
  const warning = (code: string, message: string) => out.push({ level: 'WARNING', code, message });

  if (env.NODE_ENV !== 'production') blocker('NODE_ENV', 'NODE_ENV must be "production".');

  const shortcuts = (['DEV_FIXED_OTP', 'DEV_FIXED_TOTP', 'DEV_SKIP_ADMIN_MFA'] as const).filter(
    (k) => env[k],
  );
  if (shortcuts.length)
    blocker(
      'TEST_SIGN_IN',
      `Test sign-in shortcuts are set (${shortcuts.join(', ')}): anyone can sign in with the fixed codes. Remove them.`,
    );
  if (env.ALLOW_DEV_AUTH_IN_PRODUCTION)
    blocker('ALLOW_DEV_AUTH', 'ALLOW_DEV_AUTH_IN_PRODUCTION must be removed (or false).');

  if (env.SMS_PROVIDER === 'console')
    blocker(
      'SMS_CONSOLE',
      'SMS_PROVIDER is "console": sign-in codes are never delivered. Use a real gateway (anksms or http).',
    );
  if (env.WHATSAPP_PROVIDER !== 'meta')
    warning('WHATSAPP_CONSOLE', 'WHATSAPP_PROVIDER is "console": WhatsApp messages are only logged.');
  if (env.EMAIL_PROVIDER !== 'smtp')
    warning(
      'EMAIL_CONSOLE',
      'EMAIL_PROVIDER is "console": emails (admin invites, receipts) are only logged.',
    );
  if (env.SMS_PROVIDER === 'anksms' && env.ANK_SMS_BASE_URL.startsWith('http:'))
    warning(
      'SMS_NOT_ENCRYPTED',
      'ANK_SMS_BASE_URL is http: the SMS password and sign-in codes travel unencrypted. Use https if ANK SMS offers it.',
    );
  if ((env.SMS_PROVIDER === 'http' || env.WHATSAPP_PROVIDER === 'meta') && !env.NOTIFICATION_WEBHOOK_TOKEN)
    warning(
      'DELIVERY_WEBHOOK',
      'NOTIFICATION_WEBHOOK_TOKEN is not set: delivery receipts cannot be accepted.',
    );
  if (!env.VAPID_PUBLIC_KEY)
    warning('WEB_PUSH', 'VAPID keys are not set: browser push notifications are off.');

  if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET || !env.RAZORPAY_WEBHOOK_SECRET)
    blocker('RAZORPAY_MISSING', 'Razorpay key id, key secret and webhook secret are all required.');
  else if (env.RAZORPAY_KEY_ID.startsWith('rzp_test_'))
    blocker('RAZORPAY_TEST', 'RAZORPAY_KEY_ID is a test key (rzp_test_...): use the live keys.');

  if (env.STORAGE_DRIVER === 'local')
    blocker('STORAGE_LOCAL', 'STORAGE_DRIVER is "local": uploads are lost on redeploy. Use "s3" or "mongo".');
  if (env.SCANNER !== 'clamav')
    blocker('NO_SCANNER', 'SCANNER is not "clamav": uploads are not virus-scanned.');
  if (env.QUEUE_MODE !== 'queue')
    warning('QUEUE_INLINE', 'QUEUE_MODE is "inline": background jobs run in requests.');

  if (isLocal(env.WEB_BASE_URL) || !env.WEB_BASE_URL.startsWith('https://'))
    blocker(
      'WEB_BASE_URL',
      `WEB_BASE_URL is ${env.WEB_BASE_URL}: links in messages must use the public https address.`,
    );
  const localOrigins = env.CORS_ORIGINS.filter(isLocal);
  if (localOrigins.length) warning('CORS_LOCAL', `CORS_ORIGINS allows ${localOrigins.join(', ')}.`);
  if (env.SWAGGER_ENABLED) warning('SWAGGER', 'SWAGGER_ENABLED is on: the API explorer is public.');
  if (env.LOG_LEVEL === 'debug' || env.LOG_LEVEL === 'trace')
    warning('LOG_LEVEL', `LOG_LEVEL is "${env.LOG_LEVEL}": use "info" to keep logs small.`);
  if (env.LOG_PRETTY) warning('LOG_PRETTY', 'LOG_PRETTY is on: production logs should be JSON.');
  return out;
}

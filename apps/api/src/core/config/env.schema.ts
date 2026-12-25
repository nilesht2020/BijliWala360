import { z } from 'zod';

/**
 * Infrastructure/secrets configuration only. Business configuration lives in the
 * BusinessConfig store (ARCHITECTURE §6.9) and must never be added here.
 */
const bool = z
  .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
  .transform((v) => v === true || v === 'true' || v === '1');

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  WORKER_HEALTH_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  LOG_PRETTY: bool.default(false),

  CORS_ORIGINS: z
    .string()
    .default('http://localhost:5173')
    .transform((v) =>
      v
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    ),

  MONGO_URI: z.string().min(1),
  DB_TXN_MAX_RETRIES: z.coerce.number().int().min(0).max(20).default(5),

  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
  /** `queue` = BullMQ on Redis (production). `inline` = in-process jobs for development without Redis. */
  QUEUE_MODE: z.enum(['queue', 'inline']).default('queue'),

  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 chars'),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
  JWT_ISSUER: z.string().default('bijliwala'),
  REFRESH_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),

  /** Base64-encoded 32-byte keys, versioned: "1:<b64>,2:<b64>". Highest version encrypts. */
  FIELD_ENCRYPTION_KEYS: z.string().min(1),
  /** Secret for searchable HMAC hashes (ID numbers, mobiles). */
  HASH_PEPPER: z.string().min(32),

  /**
   * `s3` = S3-compatible object storage. `mongo` = files in the app's MongoDB database (GridFS), for
   * hosts without object storage whose disk is wiped on redeploy. `local` = files on disk behind
   * signed URLs (development only).
   */
  STORAGE_DRIVER: z.enum(['s3', 'mongo', 'local']).default('s3'),
  LOCAL_STORAGE_DIR: z.string().default('.local-storage'),
  S3_ENDPOINT: z.string().url().optional(),
  S3_REGION: z.string().default('ap-south-1'),
  S3_BUCKET: z.string().min(1).default('bijliwala-private'),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  S3_FORCE_PATH_STYLE: bool.default(true),

  /** `clamav` = scan uploads with clamd. `none` = file-type checks only (development only). */
  SCANNER: z.enum(['clamav', 'none']).default('clamav'),
  /** Development only: every mobile OTP is this code and it is echoed to the sign-in page. Refused in production. */
  DEV_FIXED_OTP: z
    .string()
    .regex(/^\d{6}$/, 'DEV_FIXED_OTP must be 6 digits')
    .optional(),
  /** Development only: admin sign-in skips the authenticator (TOTP) step. Refused in production. */
  DEV_SKIP_ADMIN_MFA: bool.default(false),
  /**
   * Testing servers only: lets DEV_FIXED_OTP, DEV_FIXED_TOTP and DEV_SKIP_ADMIN_MFA work with NODE_ENV=production.
   * Anyone who knows a mobile number can then sign in as that user. Remove before real users arrive.
   */
  ALLOW_DEV_AUTH_IN_PRODUCTION: bool.default(false),
  /** Development only: this 6-digit code is accepted as the admin authenticator code (setup and sign-in). Refused in production. */
  DEV_FIXED_TOTP: z
    .string()
    .regex(/^\d{6}$/, 'DEV_FIXED_TOTP must be 6 digits')
    .optional(),
  CLAMAV_HOST: z.string().default('localhost'),
  CLAMAV_PORT: z.coerce.number().int().default(3310),

  /**
   * SMS (Phase 9). `http`: any DLT gateway with an HTTP send URL. SMS_HTTP_URL is a template with
   * {to} (digits, country code, no +), {message}, {templateId} (DLT) and {sender}, each URL-encoded,
   * e.g. https://api.example.in/send?key=XXX&to={to}&text={message}&dlt={templateId}&from={sender}.
   * `anksms`: ANK SMS (the ANK_SMS_* settings below).
   */
  SMS_PROVIDER: z.enum(['console', 'http', 'anksms']).default('console'),
  SMS_HTTP_URL: z.string().url().optional(),
  SMS_HTTP_METHOD: z.enum(['GET', 'POST']).default('GET'),
  SMS_SENDER_ID: z.string().max(11).default('BIJLWL'),
  /** Dotted path of the message id in the gateway's JSON reply (e.g. "data.id"); optional. */
  SMS_HTTP_ID_FIELD: z.string().max(60).optional(),
  ANK_SMS_BASE_URL: z.string().url().default('http://bulksms.anksms.com/api/mt/SendSMS'),
  ANK_SMS_USER: z.string().optional(),
  ANK_SMS_PASSWORD: z.string().optional(),
  ANK_SMS_SENDER_ID: z.string().max(11).optional(),
  /** Sign-in message exactly as approved on DLT, with {otp} where the code goes. */
  ANK_SMS_TEMPLATE: z.string().max(500).optional(),
  /** Optional: the DLT id of ANK_SMS_TEMPLATE, the DLT entity id, and the account's route number. */
  ANK_SMS_TEMPLATE_ID: z.string().max(40).optional(),
  ANK_SMS_ENTITY_ID: z.string().max(40).optional(),
  ANK_SMS_ROUTE: z.string().max(10).optional(),
  /** WhatsApp (Phase 9). `meta`: WhatsApp Cloud API with approved templates. */
  WHATSAPP_PROVIDER: z.enum(['console', 'meta']).default('console'),
  WHATSAPP_PHONE_NUMBER_ID: z.string().optional(),
  WHATSAPP_ACCESS_TOKEN: z.string().optional(),
  WHATSAPP_API_VERSION: z
    .string()
    .regex(/^v\d+\.\d+$/)
    .default('v21.0'),
  /** Email. `smtp`: SMTP_URL = smtps://user:pass@smtp.host:465 (TLS) or smtp://user:pass@host:587 (STARTTLS). */
  EMAIL_PROVIDER: z.enum(['console', 'smtp']).default('console'),
  SMTP_URL: z.string().optional(),
  /** Web Push (Phase 9). Generate once with `node apps/api/scripts/generate-vapid-keys.mjs`. */
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().default('mailto:support@bijliwala.in'),
  EMAIL_FROM: z.string().default('BijliWala360 <no-reply@bijliwala.local>'),

  RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional(),

  SWAGGER_ENABLED: bool.default(true),

  /** Public URL of the web app, used in emailed links (password set/reset). */
  WEB_BASE_URL: z.string().url().default('http://localhost:5173'),
  /** Shared secret for SMS/WhatsApp delivery-status webhooks (X-Webhook-Token header). */
  NOTIFICATION_WEBHOOK_TOKEN: z.string().min(16).optional(),
});

export type Env = z.infer<typeof envSchema>;

/** Development conveniences that must never reach production. */
function productionGuards(env: Env): string[] {
  if (env.NODE_ENV !== 'production') return [];
  const problems: string[] = [];
  if (env.QUEUE_MODE !== 'queue') problems.push('QUEUE_MODE must be "queue" in production');
  if (env.STORAGE_DRIVER === 'local')
    problems.push('STORAGE_DRIVER must be "s3" or "mongo" in production (local disk is wiped on redeploy)');
  if (env.SCANNER !== 'clamav') problems.push('SCANNER must be "clamav" in production');
  if (!env.ALLOW_DEV_AUTH_IN_PRODUCTION) {
    if (env.DEV_FIXED_OTP) problems.push('DEV_FIXED_OTP must not be set in production');
    if (env.DEV_SKIP_ADMIN_MFA) problems.push('DEV_SKIP_ADMIN_MFA must not be set in production');
    if (env.DEV_FIXED_TOTP) problems.push('DEV_FIXED_TOTP must not be set in production');
  }
  if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET || !env.RAZORPAY_WEBHOOK_SECRET) {
    problems.push(
      'RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET are required in production',
    );
  }
  return problems.map((p) => `  - ${p}`);
}

/** A chosen provider needs its settings (checked in every environment). */
function channelGuards(env: Env): string[] {
  const problems: string[] = [];
  if (env.SMS_PROVIDER === 'http' && !env.SMS_HTTP_URL) problems.push('SMS_PROVIDER=http needs SMS_HTTP_URL');
  if (env.SMS_PROVIDER === 'anksms') {
    for (const k of ['ANK_SMS_USER', 'ANK_SMS_PASSWORD', 'ANK_SMS_SENDER_ID'] as const)
      if (!env[k]) problems.push(`SMS_PROVIDER=anksms needs ${k}`);
    if (!env.ANK_SMS_TEMPLATE?.includes('{otp}'))
      problems.push('SMS_PROVIDER=anksms needs ANK_SMS_TEMPLATE with {otp} where the code goes');
  }
  if (env.WHATSAPP_PROVIDER === 'meta' && (!env.WHATSAPP_PHONE_NUMBER_ID || !env.WHATSAPP_ACCESS_TOKEN))
    problems.push('WHATSAPP_PROVIDER=meta needs WHATSAPP_PHONE_NUMBER_ID and WHATSAPP_ACCESS_TOKEN');
  if (env.EMAIL_PROVIDER === 'smtp' && !/^smtps?:\/\//.test(env.SMTP_URL ?? ''))
    problems.push(
      'EMAIL_PROVIDER=smtp needs SMTP_URL (smtps://user:pass@host:465 or smtp://user:pass@host:587)',
    );
  if (!!env.VAPID_PUBLIC_KEY !== !!env.VAPID_PRIVATE_KEY)
    problems.push('Set both VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY, or neither');
  return problems.map((p) => `  - ${p}`);
}

export function validateEnv(raw: Record<string, unknown>): Env {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  const guards = [...channelGuards(parsed.data), ...productionGuards(parsed.data)];
  if (guards.length) throw new Error(`Invalid production configuration:\n${guards.join('\n')}`);
  return parsed.data;
}

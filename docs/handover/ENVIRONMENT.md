# Environment variables

The API validates these at startup (`apps/api/src/core/config/env.schema.ts`) and refuses to start
when one is invalid or when a production guard fails. Outside production a `.env` file in the
repository root is read; in production set them in the host's environment. `.env.example` has a
commented template. **Never commit real values.**

Business settings (GST, fees, prefixes, matching weights, SLAs, the grievance email…) are not
environment variables: they live in Admin › Settings.

## Core

| Variable | Default | Production value / notes |
| --- | --- | --- |
| `NODE_ENV` | `development` | `production`. Turns on the production guards and disables `.env` loading. |
| `PORT` | `3000` | The port the host expects. |
| `WORKER_HEALTH_PORT` | `3001` | Health port of the worker process. |
| `LOG_LEVEL` | `info` | `info`. |
| `LOG_PRETTY` | `false` | `false` (JSON logs). |
| `CORS_ORIGINS` | `http://localhost:5173` | Comma-separated. With `server.js` the browser calls the same origin, so set the public URL only. |
| `WEB_BASE_URL` | `http://localhost:5173` | Public `https://` URL; used in emailed and messaged links. |
| `SWAGGER_ENABLED` | `true` | `false`. |

## Data

| Variable | Default | Notes |
| --- | --- | --- |
| `MONGO_URI` | required | Atlas replica-set URI including the database name. Transactions are required. |
| `DB_TXN_MAX_RETRIES` | `5` | Retries for transient transaction errors. |
| `REDIS_URL` | `redis://localhost:6379` | Managed Redis; use `rediss://` for TLS. |
| `QUEUE_MODE` | `queue` | `queue` in production (needs the worker). `inline` only for development without Redis. |

## Security (generate fresh values per environment)

| Variable | Notes |
| --- | --- |
| `JWT_ACCESS_SECRET` | At least 32 characters: `node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"`. Changing it signs everyone out (harmless). |
| `JWT_ACCESS_TTL_SECONDS` | Default `900` (15 minutes). |
| `JWT_ISSUER` | Default `bijliwala`. |
| `REFRESH_TTL_DAYS` | Default `30`. |
| `FIELD_ENCRYPTION_KEYS` | Versioned base64 32-byte keys, `1:<key>`; the highest version encrypts new data. **To rotate, append `2:<new key>` and keep `1:` forever**; removing a key makes data encrypted with it unreadable (bank and ID numbers). Generate with `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`. |
| `HASH_PEPPER` | At least 32 characters. Used for searchable hashes of mobiles and ID numbers. **Never change it after launch**: sign-in by mobile and duplicate checks would stop matching. |
| `ALLOW_DEV_AUTH_IN_PRODUCTION`, `DEV_FIXED_OTP`, `DEV_FIXED_TOTP`, `DEV_SKIP_ADMIN_MFA` | Testing shortcuts. **Must be absent in production** (`launch:check` blocks them). |
| `DEV_ADMIN_EMAIL`, `DEV_ADMIN_PASSWORD`, `DEV_VERIFIER_EMAIL`, `DEV_VERIFIER_PASSWORD` | Local development seeds only. Absent in production. |

## Files

| Variable | Default | Notes |
| --- | --- | --- |
| `STORAGE_DRIVER` | `s3` | `s3` (object storage) or `mongo` (GridFS in the same database). `local` is refused in production. |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE` | | For `s3`. Bucket must be private; CORS from `infra/s3/cors.json`. |
| `LOCAL_STORAGE_DIR` | `.local-storage` | Development only. |
| `SCANNER` | `clamav` | `clamav` in production. |
| `CLAMAV_HOST`, `CLAMAV_PORT` | `localhost`, `3310` | The `clamd` TCP address. |

## Messaging

| Variable | Default | Notes |
| --- | --- | --- |
| `SMS_PROVIDER` | `console` | `anksms` or `http` in production (console only logs, so sign-in codes never arrive). |
| `SMS_HTTP_URL` | | Gateway URL template with `{to}`, `{message}`, `{templateId}`, `{sender}`. See [INTEGRATIONS.md](INTEGRATIONS.md#sms-dlt). |
| `SMS_HTTP_METHOD` | `GET` | `GET` or `POST` (form body). |
| `SMS_SENDER_ID` | `BIJLWL` | DLT-registered header (max 11). |
| `SMS_HTTP_ID_FIELD` | | Dotted path of the message id in the gateway reply. |
| `ANK_SMS_USER`, `ANK_SMS_PASSWORD`, `ANK_SMS_SENDER_ID` | | ANK SMS login and DLT header. Needed with `SMS_PROVIDER=anksms`. |
| `ANK_SMS_TEMPLATE` | | Sign-in text exactly as approved on DLT, with `{otp}` where the code goes. |
| `ANK_SMS_BASE_URL` | ANK SMS send address | Use an `https` address if ANK SMS provides one: over `http` the password and codes travel unencrypted. |
| `ANK_SMS_TEMPLATE_ID`, `ANK_SMS_ENTITY_ID`, `ANK_SMS_ROUTE` | | Optional: DLT template id, DLT entity id, route number. |
| `WHATSAPP_PROVIDER` | `console` | `meta` for the WhatsApp Cloud API. |
| `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN` | | From Meta Business Manager (use a permanent system-user token). |
| `WHATSAPP_API_VERSION` | `v21.0` | Graph API version. |
| `EMAIL_PROVIDER` | `console` | `smtp` in production. |
| `SMTP_URL` | | `smtps://user:pass@host:465` or `smtp://user:pass@host:587`. |
| `EMAIL_FROM` | | e.g. `Bijli Wala <no-reply@yourdomain.in>`; the domain needs SPF and DKIM. |
| `NOTIFICATION_WEBHOOK_TOKEN` | | Shared secret (16+ chars) for delivery-status webhooks (`X-Webhook-Token`). |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | | Browser push. Generate once with `node apps/api/scripts/generate-vapid-keys.mjs`; changing them invalidates existing subscriptions. |

## Payments

| Variable | Notes |
| --- | --- |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Live keys (`rzp_live_…`) in production. |
| `RAZORPAY_WEBHOOK_SECRET` | The secret entered when registering the webhook in the Razorpay dashboard. |

## Checking an environment

```sh
pnpm --filter @bijliwala/api build
pnpm --filter @bijliwala/api launch:check   # BLOCKER / WARNING list; exit code 1 when a blocker remains
```
The check never prints secret values and never connects to the database.

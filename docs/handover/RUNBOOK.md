# Production runbook

For the people who deploy and operate the platform. Commands run from the repository root unless
noted. Environment variables are described in [ENVIRONMENT.md](ENVIRONMENT.md).

## 1. What runs where

| Piece | What it is | Notes |
| --- | --- | --- |
| Web + API | `node server.js`: one Node 22 process serving the built React app and the NestJS API on the same origin (`/api/v1`). | Stateless; run more than one behind a load balancer if needed. Health: `/health/live`, `/health/ready` (checks MongoDB and Redis). |
| Worker | `node apps/api/dist/worker.js`: BullMQ consumers and the scheduled jobs below. | Required when `QUEUE_MODE=queue` (production). Run exactly one copy at first; it is safe to add more. |
| MongoDB | Atlas replica set (transactions are required). | Files live in GridFS when `STORAGE_DRIVER=mongo`, so the database is also the file store. |
| Redis | Queues, rate limits, permission cache, idempotency keys. | Any managed Redis 6+ (TLS URL `rediss://`). |
| ClamAV | `clamd` on TCP for upload scanning (`SCANNER=clamav`). | Needs a VPS or container; shared Node hosting cannot run it. |

Scheduled jobs (worker): `documents.expire`, `quotations.expire`, `invitations.expire`,
`attendance.no_show`, `assignments.duty_reminder`, `complaints.sla`, `performance.recompute`,
`invoices.overdue`, `reconciliation.daily`, `geo.backfill`, `ads.expire`, `ads.rollup`,
`ads.assets.cleanup`, `ads.marketplace.tick`, `cms.media.cleanup`, `reports.exports.tick`.

> **Current hosting note (December 2026).** The test site runs on Hostinger Node.js hosting with
> MongoDB Atlas and GridFS storage. Production mode (`NODE_ENV=production`) refuses to start
> without `QUEUE_MODE=queue` (Redis plus a worker process) and `SCANNER=clamav`. Before launch,
> either move to a VPS or container host that can run the worker and `clamd`, or add a managed
> Redis and a reachable ClamAV service. `pnpm --filter @bijliwala/api launch:check` lists what is
> still missing.

## 2. Build

```sh
pnpm install --frozen-lockfile
pnpm build            # contracts, then API (apps/api/dist), then web (apps/web/dist)
```
Node 22 and pnpm 10 are required (`package.json` engines). On hosts that run `npm install` on
deploy, set `BUILD_ON_INSTALL=true` so the postinstall step builds.

## 3. Release steps

1. **Backup** the database ([BACKUP_RESTORE.md](BACKUP_RESTORE.md)). Keep it until the release is confirmed.
2. **Quality gates** on the release commit: `pnpm build:contracts && pnpm typecheck && pnpm lint && pnpm test`.
3. **Environment check:** `pnpm --filter @bijliwala/api launch:check` with the production variables. No blockers may remain.
4. **Indexes:** `pnpm --filter @bijliwala/api db:sync-indexes` (production runs with `autoIndex` off). It only adds indexes; it never drops one.
5. **Deploy** the build and restart the web/API process and then the worker.
6. **Startup seeds run by themselves:** system roles and new permissions (added once, so a permission a Super Admin removed is not re-added), business configuration defaults, notification templates, CMS pages and geography masters. They are idempotent.
7. **Smoke test** (5 minutes): `/health/ready` is 200; home page and a CMS page load; sign in as a company, a technician and an admin; open a list in each portal; check the worker log shows the scheduled jobs registering.
8. **Watch** errors and the queue for an hour (failed jobs appear in the worker log with the job name).

Rollback: redeploy the previous build. Schema changes are additive, so the previous build runs on
the new data. Restore the backup only if data was corrupted.

## 4. Launch checklist (go-live)

Run `pnpm --filter @bijliwala/api launch:check`; it checks the items marked ✱ automatically.

- [ ] ✱ **Remove the test sign-in shortcuts**: delete `DEV_FIXED_OTP`, `DEV_FIXED_TOTP`, `DEV_SKIP_ADMIN_MFA` and `ALLOW_DEV_AUTH_IN_PRODUCTION` from the host's environment and restart. Until then anyone can sign in as any mobile number.
- [ ] ✱ `NODE_ENV=production`, `QUEUE_MODE=queue` with a worker running, `SCANNER=clamav` reachable, `STORAGE_DRIVER=mongo` or `s3`.
- [ ] ✱ **Razorpay live keys** (`rzp_live_…`), live webhook secret, and the webhook URL `https://<domain>/api/v1/webhooks/razorpay` registered in the live dashboard for the `payment.captured`, `payment.failed`, `order.paid`, `refund.processed` and `refund.failed` events ([INTEGRATIONS.md](INTEGRATIONS.md#razorpay)).
- [ ] ✱ **SMS through the DLT gateway** (`SMS_PROVIDER=http`) with every SMS template registered on the DLT portal and its template id entered in Admin › Message templates.
- [ ] **WhatsApp templates approved** in Meta Business Manager with the same names and parameter order as Admin › Message templates; `WHATSAPP_PROVIDER=meta`.
- [ ] ✱ SMTP configured (`EMAIL_PROVIDER=smtp`), SPF/DKIM set for the sending domain.
- [ ] ✱ `WEB_BASE_URL` and `CORS_ORIGINS` are the public `https://` address; `SWAGGER_ENABLED=false`.
- [ ] Secrets are new for production (not copied from staging): `JWT_ACCESS_SECRET`, `HASH_PEPPER`, `FIELD_ENCRYPTION_KEYS`. **Never change `HASH_PEPPER` or remove an encryption key after launch**: hashed lookups and encrypted fields would become unreadable (rotate keys by adding a new version, see ENVIRONMENT.md).
- [ ] Test data removed: UAT accounts (`+9198000001xx`–`+9198000004xx`) deleted or suspended from Admin › Users, test companies and campaigns cancelled.
- [ ] At least two Super Admins exist, each with their own authenticator. The first one is created with `ADMIN_EMAIL=… ADMIN_NAME=… ADMIN_PASSWORD=… pnpm --filter @bijliwala/api cli:create-admin`.
- [ ] Business settings reviewed in Admin › Settings: GST rates and company GSTIN, invoice prefixes, registration plans and fees, matching weights, refund thresholds, `privacy.grievanceEmail`.
- [ ] CMS content approved: privacy policy and terms (and their versions), contact details, city pages.
- [ ] Backups scheduled and one restore drill done on the production backup ([BACKUP_RESTORE.md](BACKUP_RESTORE.md)).
- [ ] Monitoring: uptime check on `/health/ready`, alert on worker restarts, Atlas alerts on CPU, connections and storage.

## 5. Operating

| Task | How |
| --- | --- |
| Add a staff member | Admin › Users › Invite (email). They set a password and enrol an authenticator on first sign-in. |
| Reset a staff member's authenticator | Admin › Users › user › Reset MFA. |
| Lost Super Admin access | Run `cli:create-admin` on the server with a new email; it grants Super Admin. |
| Privacy request (DPDP) | Admin › Privacy requests. Respond within the configured days (`privacy.responseDays`). Erasure anonymises the account and keeps financial and audit records. |
| Failed message deliveries | Admin › Message templates shows delivery logs; check provider dashboards for DLT or template rejections. |
| Payment stuck in "pending confirmation" | Usually a missed webhook. Admin › Reconciliation › run for the day; the gateway check finds it. Then redeliver the webhook from the Razorpay dashboard. |
| Exports and reports | Admin › Reports; large exports run in the background and appear in the export list. |

## 6. Incidents

1. Check `/health/ready`: which dependency is down (MongoDB or Redis)?
2. Check the API and worker logs (JSON; every line has `req.id`, also returned to users as the `X-Request-Id` header, so ask users for it).
3. Payment discrepancy: never edit payments in the database. Use reconciliation and the refund or allocation actions so the ledger stays balanced.
4. Suspected account compromise: suspend the user in Admin › Users (their tokens stop working on the next request) and review Admin › Audit log for their actions.
5. Data loss: follow [BACKUP_RESTORE.md](BACKUP_RESTORE.md); restore into a new database first and compare.

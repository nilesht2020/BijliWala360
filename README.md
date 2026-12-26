# BijliWala360

Pan-India technical manpower supply, workforce management and advertising platform. BijliWala360
registers and verifies electricians, plumbers, HVAC technicians, engineers and other technical staff,
supplies them to client organisations through quotation, work order and **admin-controlled allocation**,
manages attendance, payroll, billing and payments, and sells dynamic ad placements to industrial brands.

The primary requirement document is [docs/bijli wala .docx](docs/bijli%20wala%20.docx); the SRS maps it
onto this codebase and the development plan tracks what is built and what is next.

| Document | Purpose |
|---|---|
| [docs/USER_GUIDE.md](docs/USER_GUIDE.md) | How to use the app, by type of user, with examples ([PDF](docs/USER_GUIDE.pdf)) |
| [docs/SRS.md](docs/SRS.md) | Requirements (v2.0, aligned with the requirement document) |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Modular monolith design, concurrency and payment flows |
| [docs/DATABASE.md](docs/DATABASE.md) | Collections, indexes, transaction boundaries |
| [docs/API.md](docs/API.md) | REST contract, permissions, error codes |
| [docs/DEVELOPMENT_PLAN.md](docs/DEVELOPMENT_PLAN.md) | Phased delivery plan and progress |
| [docs/TEST_PLAN.md](docs/TEST_PLAN.md) | Test strategy and critical scenarios |

## Repository layout

```
apps/api            NestJS backend: HTTP API (src/main.ts) and worker process (src/worker.ts)
apps/web            React + Vite SPA (public site, company, provider and admin portals)
packages/contracts  Shared Zod schemas, enums, error codes, permissions, business-config registry
packages/tsconfig   Strict TypeScript bases
infra/              Docker Compose (dev dependencies), Dockerfiles, Nginx config
```

> **Renamed from SkillConnect.** Packages are now `@bijliwala/*`, and the dev database, bucket and MinIO
> credentials changed from `skillconnect` to `bijliwala`. Copy the new values from `.env.example` and
> recreate the dev containers (`docker compose ... down -v && ... up -d`), or point `.env` at your old
> database name to keep existing local data.

## Prerequisites

- Node.js 22+ and pnpm 10 (`corepack enable`)
- Docker (for MongoDB replica set, Redis, MinIO, ClamAV, Mailpit). Tests do **not** need Docker:
  integration tests start an in-memory MongoDB replica set and mock Redis.

## Getting started

```bash
pnpm install
cp .env.example .env                 # then fill in the generated secrets (see comments in the file)
docker compose -f infra/compose/docker-compose.dev.yml up -d
pnpm build:contracts

pnpm dev:api      # http://localhost:3000  (Swagger: /api/docs, health: /health/ready)
pnpm dev:worker   # outbox relay + background jobs
pnpm dev:web      # http://localhost:5173  (proxies /api to the API)
```

Create the first Super Admin. The credentials come from environment variables rather than command-line
arguments, and two-factor setup happens on first sign-in at `/admin/login`:

```bash
pnpm --filter @bijliwala/api build
ADMIN_EMAIL=you@company.com ADMIN_NAME="Your Name" ADMIN_PASSWORD='a-long-password-123' \
  pnpm --filter @bijliwala/api cli:create-admin
```

In development, SMS and email go to the console adapters, so OTP codes and password links appear in
the API log.

**Fixed development OTP:** with `DEV_FIXED_OTP=123456` in `.env`, every mobile sign-in code is `123456`
and the sign-in page shows it with a "Use it" button. Remove the variable once a real SMS provider is
integrated; the API refuses to start in production while it is set.

**Staff authenticator shortcuts:** `DEV_FIXED_TOTP=123456` accepts `123456` as the admin authenticator code
(setup and sign-in); `DEV_SKIP_ADMIN_MFA=true` skips the code step entirely. Both are refused in production.

**Test server only:** `ALLOW_DEV_AUTH_IN_PRODUCTION=true` lets `DEV_FIXED_OTP`, `DEV_FIXED_TOTP` and
`DEV_SKIP_ADMIN_MFA` work with `NODE_ENV=production`. Anyone who knows a mobile number can then sign in as
that user, and `server.js` prints a warning at startup. Remove all four before real users arrive.

**Without Docker** (no Redis, MinIO or ClamAV), set these in `.env`. Each one is refused in production:
`QUEUE_MODE=inline` runs background jobs inside the API, `STORAGE_DRIVER=local` stores uploads in
`.local-storage/`, and `SCANNER=none` skips antivirus but still checks real file types. With no Razorpay
keys configured, a fake gateway is used, and the provider's "Pay online" step completes through a simulator.

Release step for databases (indexes are declared on the Mongoose schemas; production runs with
`autoIndex` off):

```bash
pnpm --filter @bijliwala/api build && pnpm --filter @bijliwala/api db:sync-indexes
```

### Production file storage (S3)

Uploads (ad creatives, documents, exports) must live in an S3 bucket in production; a hosting
platform's own disk is wiped on redeploy. The API never makes the bucket public: it reads ad creatives
itself and hands out short-lived signed links for everything else.

1. Create a **private** bucket (AWS S3, `ap-south-1`) with _Block all public access_ on.
2. Create an IAM user limited to that bucket with `s3:PutObject`, `s3:GetObject`, `s3:DeleteObject`
   and `s3:ListBucket`, and generate an access key for it.
3. Add the bucket CORS rules from [`infra/s3/cors.json`](infra/s3/cors.json), with your production
   domain in `AllowedOrigins`. Browsers upload straight to the bucket with signed PUT links.
4. Set on the host: `STORAGE_DRIVER=s3`, `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`,
   `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE=false`, and **remove** `S3_ENDPOINT` (only needed for
   MinIO or another S3-compatible service).
5. Copy files that were saved on local disk into the bucket (same keys, skips what is already there):

   ```bash
   # .env.s3 (git-ignored) holds the S3_* values from step 4
   cd apps/api
   node --env-file=../../.env.s3 scripts/upload-local-storage.mjs --dry-run
   node --env-file=../../.env.s3 scripts/upload-local-storage.mjs
   ```

### Production file storage without S3 (MongoDB GridFS)

On a host with no object storage (e.g. Hostinger Node.js hosting), set `STORAGE_DRIVER=mongo`. Files
are then kept in the app's own MongoDB database (GridFS collections `storage.files` / `storage.chunks`),
so they survive redeploys, and uploads and downloads go through short-lived signed links on the app's
own domain (no bucket or CORS setup). Mind the database size: on a small Atlas tier this suits ad
images and modest document volumes. The `S3_*` variables are not used in this mode.

Copy files that were saved on local disk into the database (same keys, skips what is already there).
`MONGO_URI` must be the database the website uses:

```bash
cd apps/api
node --env-file=../../.env scripts/upload-local-storage-to-mongo.mjs --dry-run
node --env-file=../../.env scripts/upload-local-storage-to-mongo.mjs
```

## Release, operations and handover

The handover pack is in [docs/handover/](docs/handover/README.md): production runbook, environment
variables, integrations, backup and restore, security review, test report, UAT scripts and training.

```sh
pnpm --filter @bijliwala/api launch:check            # go-live check of the environment (after build)
cd apps/api && node scripts/backup-db.mjs --out ../../backups        # logical backup (MONGO_URI)
cd apps/api && node scripts/restore-db.mjs --from <dir> --confirm <db>  # restore into the MONGO_URI database
cd apps/api && node scripts/backup-drill.mjs        # backup/restore drill on a throwaway database
node apps/api/scripts/seed-uat.mjs --base https://<staging> --otp 123456   # UAT accounts (staging only)
k6 run -e BASE_URL=https://<staging> infra/k6/public-site.js              # load test (see infra/k6/README.md)
```

## Quality gates

```bash
pnpm exec eslint apps/api/src apps/api/test apps/web/src packages/contracts/src
pnpm format:check
pnpm typecheck
pnpm --filter @bijliwala/contracts test
pnpm --filter @bijliwala/api test        # unit + integration (in-memory replica set)
pnpm --filter @bijliwala/web test
```

## Conventions (short version)

- Responses: `{ success: true, data, meta? }` / `{ success: false, error: { code, message, details? }, requestId }`.
- Money is **integer paise**; calendar dates are `YYYY-MM-DD` site-local; shifts are minutes from midnight.
- Business settings (fees, windows, weights, thresholds) come from the business-config store, never constants.
- Multi-document and financial writes go through `TransactionRunner`; side effects go through the outbox.
- Mutations that move money or allocate people require an `Idempotency-Key` header.

# BijliWala360
BijliWala360 website

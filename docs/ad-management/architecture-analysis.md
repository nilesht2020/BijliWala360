# Advertisement Management Module — Architecture Analysis (Phase 1)

| Field | Value |
|---|---|
| Status | **Draft, awaiting approval** (no code changed yet) |
| Date | 2026-11-29 |
| Branch inspected | `deployment_changes` @ `d379a98` |
| Related | `docs/SRS.md` §17, `docs/ARCHITECTURE.md` §11.4, `docs/DATABASE.md` §15, `docs/DEVELOPMENT_PLAN.md` Phase 8 |

---

## 0. Decisions needed before Phase 2

These change what gets built. Recommendations are marked ✅.

| # | Question | Options | Recommendation |
|---|---|---|---|
| D-1 | **Scope conflict with the SRS.** SRS §17, ARCHITECTURE §11.4 and plan Phase 8 describe a *third-party advertiser marketplace* (advertiser sign-up and portal, packages, Razorpay payment, budgets, CPC/CPM spend). This brief explicitly excludes advertiser portals and billing. | (a) This module **replaces** Phase 8 and the SRS §17 is cut down. (b) This module is **Phase 8a** — admin-managed ads now; the advertiser marketplace stays as a later 8b built on top of it. | ✅ **(b)**. The schemas below keep an optional, unused `advertiserId` slot open on campaigns so 8b does not need a migration. SRS/plan will be updated to say so. |
| D-2 | **Role names.** "ADMIN" collides with the existing `userType: 'ADMIN'` and the `OPS_ADMIN`/`FINANCE_ADMIN` roles. | Seed `AD_ADMIN` ("Advertising Admin") and `AD_ANALYST` ("Advertising Analyst") system roles; `SUPER_ADMIN` already gets every permission automatically. | ✅ `AD_ADMIN` + `AD_ANALYST`. |
| D-3 | **Image optimisation / WebP conversion** needs an image library. None is installed. `sharp` is a native binary and affects the single-Node deployment (`server.js`). | (a) Add `sharp` (resize, strip EXIF, WebP). (b) No new dependency: validate type by magic bytes and read dimensions from the file header in pure TypeScript; store the upload as-is. | ✅ **(b) for the MVP**, with the conversion step behind an interface so `sharp` can be dropped in later. Confirm if you want (a) now. |
| D-4 | **Charts.** The web app has no chart library. | (a) Small hand-written SVG line/bar components. (b) Add `recharts` (~100 KB gz). | ✅ (a) — only 4 chart kinds are needed. |
| D-5 | **Excel export.** No spreadsheet library. | (a) Add `exceljs` on the API. (b) CSV only for MVP. | ✅ (a), server-side only, as the brief asks for Excel. |
| D-6 | **Audit log.** The brief lists an `AdAuditLog` model, but the platform already has `audit_logs` + `AuditService` + the admin Audit page. | Reuse `audit_logs` with `entityType: 'Advertisement' / 'AdPlacement' / ...`. | ✅ Reuse (no new collection). |
| D-7 | **Approval step.** | `ads.approvalRequired` business-config flag (default **true**). `AD_ADMIN` submits; only holders of `ad.approve` (Super Admin by default) approve. | ✅ As described. |

---

## 1. Existing technology stack

| Layer | Technology (version) |
|---|---|
| Monorepo | pnpm 10 workspaces, Node ≥ 22, TypeScript 5.8 strict, ESLint 9, Prettier 3 |
| Shared contracts | `packages/contracts` — Zod 3.25 request schemas, view types, enums, `PERMISSIONS`, `SYSTEM_ROLES`, error codes, business-config registry |
| Backend | **NestJS 11** (Express 5), modular monolith with an `api` and a `worker` process (`apps/api`) |
| Database | **MongoDB** (replica set, transactions) via **Mongoose 8.18** / `@nestjs/mongoose` |
| Cache / queues | Redis (ioredis 5) + BullMQ 5; `QUEUE_MODE=inline` runs background work in the API process for dev |
| Storage | `StorageService` — S3-compatible driver (prod) or local-disk driver with HMAC-signed URLs (dev) |
| Frontend | **React 18.3 + Vite 6**, React Router 6.28 (lazy routes), TanStack Query 5, TanStack Table 8, React Hook Form + zodResolver, Tailwind 3 + Radix primitives, lucide-react icons |
| Tests | Jest 29 + supertest + mongodb-memory-server + ioredis-mock (API); Vitest 3 + Testing Library + MSW 2 (web) |
| Deployment | Single Node process (`server.js`) serves the API at `/api/v1` and the built SPA from the same origin. Dockerfiles + nginx config in `infra/`. Production requires `QUEUE_MODE=queue` (Redis) and `STORAGE_DRIVER=s3`. |

The brief's own stack conditions (React, Node/Express, MongoDB, Mongoose) are met; Express is used through NestJS, so the module is written as a **NestJS module** following the repo's conventions (`.claude/skills/new-backend-module`).

## 2. Existing project architecture

```
apps/api/src
  core/            cross-cutting: auth guards, rate limit, audit, outbox, queue, redis, storage,
                   business-config, transactions, errors, response envelope, Zod pipe
  modules/<name>/  one NestJS module per business area (schema + service + controllers,
                   usually in one <name>.module.ts; split into schemas.ts / domain/ when large)
  app.module.ts    HTTP root — modules registered here
  background.module.ts / worker.ts   outbox relay, BullMQ workers, scheduled jobs
apps/web/src
  app/router.tsx   all routes (lazy)        routes/portals.tsx  ADMIN_NAV etc. + portal shells
  routes/<portal>/ pages                    features/<domain>/api.ts  React Query hooks
  components/      data-table, forms, layout (shells, page-parts, confirm-dialog), ui
packages/contracts/src   shared Zod schemas and types (single source for API + web)
```

Key conventions that the ad module will follow:
- Responses wrapped as `{ success, data, meta? }`; errors as `DomainError(code)` → `{ success:false, error:{code,message,details} }`.
- Validation with Zod contracts (`createZodDto`), never hand-written DTOs.
- State changes via conditional `updateOne({_id, status: from, version}, …)`; 0 matches → `409 STATE_CONFLICT`.
- Every state change audited through `AuditService`; side effects through the outbox.
- Business values in the `business-config` registry, never hardcoded.
- Admin endpoints live under `/api/v1/admin/...`; public ones under `/api/v1/public/...`.

## 3. Database structure relevant to users and media

| Collection | Relevance |
|---|---|
| `users` | Single user collection, `userType` ∈ `ADMIN`, `COMPANY`, `PROFESSIONAL`, `VENDOR`, `VENDOR_WORKER`. Admin staff are `ADMIN`. **Reused** for `createdBy` / `updatedBy`. |
| `roles` | DB documents bundling permission codes; system roles seeded from `SYSTEM_ROLES`, non-deletable. |
| `role_assignments` | `(userId, roleId, scope)`; scope `PLATFORM` / `COMPANY` / `VENDOR`. Ad roles are `PLATFORM` scope. |
| `audit_logs` | Append-only audit trail with search UI. **Reused** (D-6). |
| `business_settings` | Typed business-config values. New keys `ads.*`. |
| `documents` + `document_types` | Private KYC uploads: presigned PUT → quarantine → magic-byte sniff + ClamAV scan → `clean/`. Downloads by 60 s presigned URL. |

**Media storage finding:** there is no public media store. All objects are private and only reachable through short-lived signed URLs; Helmet's default CSP allows `img-src 'self' data:` only. Ad creatives therefore need a **public, cacheable, same-origin** delivery path. Plan: reuse `StorageService` and the existing `public/<id>` key area (already allowed by `KEY_PATTERN` but unused), and serve creatives through `GET /api/v1/public/ads/creatives/:id` which streams from storage with long-lived cache headers. This keeps the S3 bucket private, works with both drivers, and needs no CSP change. Image bytes are never stored in MongoDB.

## 4. Existing authentication and role system

- **Auth:** access JWT (memory) + HttpOnly refresh cookie; admins sign in at `/admin/login` with password + TOTP MFA. Global `JwtAuthGuard` → `PermissionsGuard`; `@Public()` opts out.
- **Authorisation:** `@RequirePermissions('x.y')` (all listed codes required), `@PlatformOnly()` to keep portal users off admin routes, permissions resolved per request and cached by `userId:permVersion` (role edits take effect immediately).
- **Self-escalation:** assigning roles and editing roles require `role.manage`; the last Super Admin cannot be removed; Super Admin permissions cannot be edited. Ad roles will **not** receive `role.manage` / `user.manage`, which satisfies "Admins cannot manage Super Admins or change their own privileges" with no new code.
- **Frontend:** `useAuth().can(perm)` / `useCan`, `NavItem.permission` hides nav entries; the API remains the authority.
- **Rate limiting:** Redis fixed-window `RateLimitGuard` (300/min/IP default, `@RateLimit()` overrides, fails open).

### Proposed permissions (added to `PERMISSIONS`)

| Code | SUPER_ADMIN | AD_ADMIN | AD_ANALYST |
|---|:-:|:-:|:-:|
| `ad.read` (dashboard, lists, details, preview) | ✓ | ✓ | ✓ |
| `ad.manage` (create, edit, upload creative, submit, delete draft) | ✓ | ✓ | |
| `ad.approve` (approve / reject) | ✓ | | |
| `ad.publish` (activate / pause / bulk) | ✓ | ✓ | |
| `ad.campaign.manage` | ✓ | ✓ | |
| `ad.placement.manage` ("if granted" — editable on the role) | ✓ | optional, off by default | |
| `ad.analytics.read` | ✓ | ✓ | ✓ |
| `ad.analytics.export` ("if permitted") | ✓ | ✓ | optional, off by default |
| `ad.settings.manage` | ✓ | | |

Optional grants are toggled per role on the existing **Roles** page.

## 5. Existing admin dashboard structure

- `AdminPortal` → `AppShell` (sticky header, collapsible sidebar from `lg`) with a **flat** `ADMIN_NAV` list; `PageHeader`, `EmptyState`, `StatusBadge`, `DataTable` + `useListParams` (URL-synced paging/filters), `FormField`, `FileUpload`, `ConfirmDialog`, Radix `Dialog`, `Skeleton`, `Alert`, `DateRangePicker`.
- **Gaps:** no nav groups/sections, no toast notifications, no charts.
- **Plan:** add an optional `group` to `NavItem` so `SideNav` renders an "Advertisement Management" heading with its six child entries (Dashboard, Advertisements, Campaigns, Placements, Analytics, Settings) — the existing flat items are untouched. Add a small toast primitive in `components/ui` (reusable app-wide). Add hand-drawn SVG chart components (D-4).

## 6. Website pages suitable for placements

Public pages that exist today (`PublicLayout`): Home `/`, Service category `/services/:slug`, Request a quote, Become a provider, Login pages. There are **no article/blog detail pages** (home shows static blog cards only), so the `AD_ARTICLE_*` placements are **not created**. Login, password and request-a-quote pages are excluded (conversion/auth flows). Authenticated portals are excluded for the MVP.

| Placement ID | Integration point (file) | Devices | Formats | Default max ads |
|---|---|---|---|---|
| `AD_HOME_TOP` | Below the hero section — `routes/public/home.tsx` | all | IMAGE_BANNER | 1 |
| `AD_HOME_MIDDLE` | Between "Services" and "Projects" sections — `home.tsx` | all | IMAGE_BANNER, NATIVE | 1 |
| `AD_HOME_BOTTOM` | Between "Testimonials" and "Blog" sections — `home.tsx` | all | NATIVE, IMAGE_BANNER | 2 |
| `AD_CATEGORY_TOP` | Under the category heading — `CategoryPage` in `routes/provider/pages.tsx` | all | IMAGE_BANNER | 1 |
| `AD_CATEGORY_SIDEBAR` | Right column on `lg+` — `CategoryPage` | DESKTOP | IMAGE_BANNER, NATIVE | 1 |
| `AD_FOOTER` | Above the footer, every public page — `PublicLayout` in `components/layout/shells.tsx` | all | IMAGE_BANNER | 1 |
| `AD_MOBILE_STICKY` | Dismissible bottom bar — `PublicLayout` | MOBILE | IMAGE_BANNER | 1 |

`AD_HEADER` is not proposed: the header is a sticky nav bar and a banner there would push content on every page. (`AD_CATEGORY_*` replaces the brief's `AD_ARTICLE_*` as the real "content page" equivalent.)

Placements are **seeded from a code registry** (`AD_PLACEMENT_REGISTRY` in contracts); admins can configure but not create them (brief §9).

Page identifiers sent by the component: `home`, `category`, plus `pageCategory` = the service category slug (`electrical`, `plumbing`, …) on category pages.

## 7. Files to modify

| File | Change |
|---|---|
| `packages/contracts/src/permissions.ts` | Add the 9 `ad.*` codes |
| `packages/contracts/src/roles.ts` | Seed `AD_ADMIN`, `AD_ANALYST` |
| `packages/contracts/src/error-codes.ts` | `AD_*` codes (e.g. `AD_NOT_SERVABLE`, `AD_INVALID_CREATIVE`, `AD_INVALID_TRANSITION`, `AD_TOKEN_INVALID`) |
| `packages/contracts/src/business-config.ts` | `ads.approvalRequired`, `ads.maxCreativeBytes`, `ads.eventRetentionDays`, `ads.clickDedupeSeconds`, `ads.frequencyCapPerDay`, `ads.tokenTtlSeconds` |
| `packages/contracts/src/index.ts` | Export `ads.ts` |
| `apps/api/src/app.module.ts` | Register `AdsModule` |
| `apps/api/src/background.module.ts` | Scheduled jobs: `ads.expire` (every minute), `ads.rollup` (every 5 min), `ads.retention` (daily) |
| `apps/api/src/modules/documents/documents.service.ts` | Add GIF signature to `sniffMime` (export only — documents' own rules unchanged) |
| `apps/web/src/components/layout/shells.tsx` | `NavItem.group`, grouped `SideNav`; `AD_FOOTER` + `AD_MOBILE_STICKY` slots in `PublicLayout` |
| `apps/web/src/routes/portals.tsx` | Add the six ad nav entries |
| `apps/web/src/app/router.tsx` | Add `/admin/ads/*` routes |
| `apps/web/src/routes/public/home.tsx` | Insert three `<Advertisement>` slots |
| `apps/web/src/routes/provider/pages.tsx` (`CategoryPage`) | Insert two `<Advertisement>` slots |
| `docs/SRS.md`, `ARCHITECTURE.md`, `DATABASE.md`, `API.md`, `DEVELOPMENT_PLAN.md`, `TEST_PLAN.md` | Record the Phase 8a decision and the new collections/endpoints |

## 8. New files to create

```
packages/contracts/src/ads.ts                 enums, Zod schemas, view types, placement registry, targeting schema
apps/api/src/modules/ads/
  ads.module.ts                               module wiring
  schemas.ts                                  Mongoose schemas (6 collections)
  domain/ad-state.ts (+ .spec.ts)             status state machine
  domain/targeting.ts (+ .spec.ts)            AND/OR rule evaluator
  domain/selection.ts (+ .spec.ts)            eligibility, priority, round-robin, random, tie-break
  domain/image-probe.ts (+ .spec.ts)          magic bytes + width/height for JPEG/PNG/WebP/GIF
  domain/url-policy.ts (+ .spec.ts)           https-only destination URL validation
  domain/tokens.ts (+ .spec.ts)               HMAC-signed impression/click tokens
  ads.service.ts                              CRUD, transitions, creative upload/complete
  placements.service.ts  campaigns.service.ts
  serving.service.ts                          serving engine (cache + selection)
  tracking.service.ts                         impression/click ingest, dedupe, IVT filter
  analytics.service.ts                        roll-up, queries, CSV/XLSX export
  ads.controllers.ts                          admin + public controllers
apps/api/test/modules/ads.int-spec.ts         the 12 integration scenarios
apps/web/src/features/ads/api.ts              React Query hooks
apps/web/src/components/ads/advertisement.tsx (+ .test.tsx)   public <Advertisement placementId>
apps/web/src/components/charts/*.tsx          line + bar SVG charts
apps/web/src/components/ui/toast.tsx          toast provider
apps/web/src/routes/admin/ads/{dashboard,ads-list,ad-form,ad-detail,campaigns,placements,analytics,settings}.tsx (+ tests)
docs/ad-management/{architecture,database-schema,api-specification,advertisement-serving-flow,
                    placement-integration,analytics,testing,progress}.md
```

## 9. Proposed database schemas

All collections: `timestamps: true`, `versionKey: false`, `version: Number` (optimistic lock), `createdBy`/`updatedBy` → `users._id`. Soft delete with `deletedAt` where noted.

### `ad_advertisements`
| Field | Type | Notes |
|---|---|---|
| `adNo` | string | Human ID `AD-000123` from the `counters` sequence (the brief's `adId`) |
| `title`, `description`, `advertiserName?` | string | |
| `adType` | `IMAGE_BANNER` \| `NATIVE` \| `VIDEO` | `VIDEO` rejected by validation until supported |
| `creative` | `{ assetId, imageUrl, altText, width, height, fileSize, mimeType }` | `assetId` → `ad_assets` |
| `native?` | `{ headline, body, ctaLabel }` | required when `adType = NATIVE` |
| `destinationUrl` | string | https only, no credentials, no IP/localhost hosts |
| `callToAction?` | string | |
| `placementIds` | string[] | registry IDs |
| `campaignId?` | ObjectId | |
| `targeting?` | `{ operator: AND\|OR, conditions: [...] , groups?: [...] }` | max depth 2 |
| `schedule` | `{ startAt, endAt?, daysOfWeek?: number[], dailyStartMin?, dailyEndMin?, timezone: 'Asia/Kolkata' }` | |
| `priority` | int 0–100 | |
| `rotationWeight` | int 1–100 | used by weighted rotation |
| `status` | `DRAFT, PENDING_APPROVAL, APPROVED, ACTIVE, PAUSED, EXPIRED, REJECTED` | |
| `approvalStatus` | `NOT_REQUIRED, PENDING, APPROVED, REJECTED` + `approvedBy/At`, `rejectionReason` | |
| `deletedAt?` | Date | soft delete |

Indexes: `{status, placementIds, priority}`, `{"schedule.startAt":1}`, `{"schedule.endAt":1}`, `{campaignId:1}`, `{adNo:1}` unique, text index on `title`+`advertiserName`.

**State machine**
```
DRAFT ─submit→ PENDING_APPROVAL ─approve→ APPROVED ─activate→ ACTIVE ⇄ pause/resume ⇄ PAUSED
   └─(approval not required) submit→ APPROVED          └─reject→ REJECTED ─edit→ DRAFT
ACTIVE/PAUSED/APPROVED ─endAt passed (job or serve-time check)→ EXPIRED
Editing creative/URL/targeting of an APPROVED/ACTIVE/PAUSED ad → back to PENDING_APPROVAL (when approval is required)
```

### `ad_assets`
`{ storageKey: 'public/<id>' | 'quarantine/<id>', status: PENDING_UPLOAD|READY|REJECTED|ORPHANED, mimeType, fileSize, width, height, sha256, uploadedBy }`. Upload: presigned PUT to `quarantine/` → `complete` sniffs bytes, probes dimensions, ClamAV scan (existing scanner) → moved to `public/`. A daily job deletes assets not referenced by any ad for 24 h.

### `ad_placements`
`{ placementId (unique), name, description, location, allowedFormats[], supportedDevices[], maxAds, rotationStrategy: PRIORITY|ROUND_ROBIN|RANDOM, recommendedSize {w,h}, status: ACTIVE|INACTIVE, rrCursor }`. Seeded from the registry on boot (upsert of descriptive fields only; admin settings are preserved).

### `ad_campaigns`
`{ campaignNo, campaignName, description, startDate, endDate, status: DRAFT|ACTIVE|PAUSED|ENDED, advertiserId?: null (reserved for 8b), deletedAt? }`. An ad is served only if its campaign (when set) is `ACTIVE` and within dates. Only `DRAFT` campaigns can be deleted.

### `ad_events` (raw, TTL)
`{ eventId (unique), type: IMPRESSION|CLICK, adId, placementId, campaignId?, page, pageCategory?, device: MOBILE|TABLET|DESKTOP, at, eventDate: 'YYYY-MM-DD' (IST) }`. **No IP, no user agent, no fingerprint, no user ID stored.** Indexes: `{eventId:1}` unique, `{adId:1, eventDate:1}`, `{placementId:1, eventDate:1}`, TTL on `at` = `ads.eventRetentionDays` (default 90).

### `ad_daily_stats` (kept indefinitely)
`{ date, adId, placementId, device, campaignId?, impressions, clicks }`. Unique `{date, adId, placementId, device}`. Upserted by the roll-up job with `$inc` from un-aggregated events (watermark kept in `ad_settings`), so re-runs never double-count.

### `ad_settings`
Not a new collection — the `ads.*` keys live in the existing `business_settings` (business-config registry), edited from the Ad Settings screen.

## 10. Proposed API endpoints

Paths follow the repo convention (`/admin/...` for staff). All admin routes are `@PlatformOnly()`.

| Method & path | Permission |
|---|---|
| `GET /api/v1/admin/ads` (search, filters, sort, page) | `ad.read` |
| `POST /api/v1/admin/ads` | `ad.manage` |
| `GET /api/v1/admin/ads/:id` | `ad.read` |
| `PUT /api/v1/admin/ads/:id` (`If-Match`) | `ad.manage` |
| `DELETE /api/v1/admin/ads/:id` (soft; not while ACTIVE) | `ad.manage` |
| `PATCH /api/v1/admin/ads/:id/status` `{action: submit\|approve\|reject\|activate\|pause\|resume}` | per action: `ad.manage` / `ad.approve` / `ad.publish` |
| `POST /api/v1/admin/ads/bulk-status` `{ids, action: activate\|pause}` | `ad.publish` |
| `POST /api/v1/admin/ads/:id/preview` (renders against placements, returns warnings) | `ad.read` |
| `POST /api/v1/admin/ad-assets/upload-intent`, `POST /api/v1/admin/ad-assets/:id/complete` | `ad.manage` |
| `GET /api/v1/admin/ad-placements`, `GET /:id`, `PUT /:id`, `PATCH /:id/status` | read: `ad.read`; write: `ad.placement.manage` |
| `GET/POST /api/v1/admin/ad-campaigns`, `GET/PUT/DELETE /:id`, `PATCH /:id/status` | read: `ad.read`; write: `ad.campaign.manage` |
| `GET /api/v1/admin/ad-analytics/overview\|ads\|placements\|campaigns\|trends` | `ad.analytics.read` |
| `GET /api/v1/admin/ad-analytics/export?format=csv\|xlsx` | `ad.analytics.export` |
| `GET/PUT /api/v1/admin/ad-settings` | read `ad.read`, write `ad.settings.manage` |
| `GET /api/v1/public/ads/:placementId?page=&pageCategory=&device=&lang=&count=` | public, rate-limited |
| `GET /api/v1/public/ads/creatives/:assetId` | public, cached |
| `POST /api/v1/public/ads/impression` `{token}` | public, rate-limited |
| `GET /api/v1/public/ads/click/:token` → 302 | public, rate-limited |

The serve response returns, per ad, only render data plus a signed `impressionToken` and a `clickUrl` (`/api/v1/public/ads/click/<token>`). The destination URL is **never** taken from the request — the redirect looks it up from the ad named in the HMAC-signed token, so there is no open redirect.

## 11. Serving, tracking and analytics design (summary)

- **Serving** (in-process `AdServingService`): load placement → reject if inactive/unknown (empty result, never an error page) → candidates from an in-memory + Redis cache of ACTIVE, approved ads for that placement (invalidated on any ad/placement/campaign write, 60 s TTL safety net) → per-request filters: schedule window incl. day-of-week and daily hours (IST), campaign window, format allowed by placement, device, targeting rules → optional frequency cap → rotation:
  - `PRIORITY`: highest priority wins; ties broken by `rotationWeight` desc, then `createdAt` asc, then `_id` (deterministic).
  - `ROUND_ROBIN`: stable ordering as above; an atomic Redis `INCR` cursor per placement picks the next index (falls back to a Mongo `$inc` on `rrCursor` without Redis).
  - `RANDOM`: weighted by `rotationWeight`.
  - Returns up to `placement.maxAds`.
- **Frequency cap** without personal data: the browser keeps a per-day counter in `localStorage` and sends nothing identifying; the server-side cap is per-token only.
- **Tokens:** HMAC-SHA256 over `{serveId, adId, placementId, page, device, exp}` using a key derived from the existing `HASH_PEPPER`; TTL `ads.tokenTtlSeconds` (default 30 min).
- **Impressions:** recorded only when the component sees ≥ 50 % of the creative for 1 continuous second (IntersectionObserver), sent with `navigator.sendBeacon`. Server: verify token → `SETNX` dedupe (one impression per token) → bot UA filter (UA is inspected, not stored) → per-IP rate limit (IP used only as an in-memory/Redis rate-limit key, hashed, expires in a minute) → insert into `ad_events` with `eventId = hash(token)` (unique index is the final dedupe).
- **Clicks:** verify token → dedupe within `ads.clickDedupeSeconds` → record → `302` to the stored destination URL with `Referrer-Policy: no-referrer-when-downgrade`; links rendered with `rel="sponsored noopener noreferrer"`. Invalid/expired tokens still redirect to the ad's URL when the ad is resolvable, otherwise to `/`, but record nothing.
- **Non-blocking:** the component fetches after first paint, reserves the placement's box (no layout shift), and renders nothing on any error. Tracking failures are swallowed client-side and never affect the page.
- **Analytics:** dashboards and reports read `ad_daily_stats` (plus today's not-yet-rolled-up raw events for "Today"); CTR = clicks / impressions × 100, `0` when impressions = 0. Filters: date range, ad, campaign, placement, device. CSV and XLSX export from the same query.
- **Consent:** no cookies are set and no personal data is stored, so serving and counting do not depend on consent. The component still accepts a `consent` flag (future CMP) — when `false` it skips the localStorage frequency counter.

## 12. Risks and dependencies

| Risk | Mitigation |
|---|---|
| D-1 conflict with SRS §17 / Phase 8 | Decide before Phase 2; schema leaves room for the advertiser marketplace |
| Public creative route adds load to the Node process | Long `Cache-Control: public, max-age=31536000, immutable` (asset IDs are immutable); CDN-friendly |
| New dependencies (`exceljs`; `sharp` only if D-3a) | Pin versions; `sharp` affects Docker/hosting images |
| Redis outage | Serving falls back to Mongo; rate limiter already fails open; token dedupe falls back to the unique `eventId` index |
| Clock/timezone errors in schedules | All windows evaluated in `Asia/Kolkata` with unit tests around midnight and DST-free IST |
| Bot inflation | UA filter + per-token dedupe + per-IP rate limits; documented as "basic IVT", not certified |
| Touching shared shell/nav | Additive changes only (`NavItem.group` optional); existing web tests rerun |
| Plan currently says Phase 5A is next | This module is independent of 5A/5–7 (no finance), so it can proceed in parallel |

## 13. Implementation roadmap

Each phase ends with `quality-gates` (contracts build, typecheck, lint, format, API + web tests) and a `progress.md` update; I stop for your approval between phases.

| Phase | Deliverable |
|---|---|
| **1** | This analysis + `progress.md` ✅ |
| 2 | `contracts/ads.ts`, Mongoose schemas + indexes, placement registry + seeding, `AdsModule` skeleton registered; `database-schema.md`, `architecture.md` |
| 3 | Permissions, `AD_ADMIN` / `AD_ANALYST` roles, guards on all routes, RBAC integration tests |
| 4 | Ad CRUD, state machine, asset upload pipeline, public creative route, admin list/form/detail/preview screens, toast, grouped nav |
| 5 | Placement management API + screens + preview; campaign module |
| 6 | Serving engine (targeting, rotation, cache) + `<Advertisement>` component wired into Home, Category and PublicLayout; `advertisement-serving-flow.md`, `placement-integration.md` |
| 7 | Impression/click tokens, tracking endpoints, dedupe, IVT, roll-up, retention jobs |
| 8 | Analytics APIs, dashboard + analytics screens with charts, CSV/XLSX export; `analytics.md` |
| 9 | Full scenario suite (12 scenarios), performance check of the serve endpoint, docs pass (SRS/plan/API/DATABASE), deployment notes; `testing.md` |

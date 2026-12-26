# Advertisement Management Module — Progress

| Phase | Status | Notes |
|---|---|---|
| 1 Architecture analysis and design | ✅ Done (2026-11-29) | `architecture-analysis.md`. D-1 to D-7 approved as recommended. |
| 2 Database models and module foundation | ✅ Done (2026-11-29) | `architecture.md`, `database-schema.md` |
| 3 Authentication and RBAC integration | ✅ Done (2026-11-29) | `api-specification.md` |
| 4 Advertisement CRUD and creative upload | ✅ Done (2026-11-29) | `architecture.md` (lifecycle, creative pipeline, screens), `api-specification.md` |
| 5 Placement and campaign management | ✅ Done (2026-11-29) | `architecture.md` (placements and campaigns), `api-specification.md` |
| 6 Advertisement serving and rendering | ✅ Done (2026-11-29) | `advertisement-serving-flow.md`, `placement-integration.md` |
| 7 Impression and click tracking | ✅ Done (2026-12-26) | `advertisement-serving-flow.md` (Counting views and clicks). Browser frequency cap still open; see Phase 7 note |
| 8 Analytics dashboard and reports | ✅ Done (2026-11-29) | `analytics.md` |
| 9 Testing, optimisation and deployment | ✅ Done (2026-11-29) | `testing.md`, `architecture.md` (Deployment) |
| + Packages (subscription plans) | ✅ Done (2026-12-04) | `api-specification.md` (Packages), `database-schema.md` (`ad_packages`) |

## Phase 1 notes
- Repository inspected: NestJS 11 + Mongoose 8 API, React 18 + Vite 6 web, shared Zod contracts, Redis/BullMQ, S3/local `StorageService`.
- Findings that shape the design: no public media store (creatives will be served through a same-origin public route), no nav groups, toasts or charts in the admin UI, no article pages (no `AD_ARTICLE_*` placements).
- The existing SRS §17 / plan Phase 8 describes an advertiser marketplace; this module is proposed as Phase 8a (decision D-1).
- Build/tests not run: documentation-only change.

## Phase 2 notes
- **Contracts** (`packages/contracts/src/ads.ts`): enums, the 7-placement registry, the destination-URL policy, targeting (AND/OR, one nested level), schedule, ad, placement, campaign and serving schemas and view types. 5 `AD_*` error codes. 9 `ads.*` business-config keys (these appear on the existing Settings page under "Advertising").
- **Collections** (`apps/api/src/modules/ads/schemas.ts`): `ad_advertisements`, `ad_assets`, `ad_placements`, `ad_campaigns`, `ad_events` (per-row TTL), `ad_daily_stats`.
- **Placement seeding** (`placements.service.ts`): runs on start-up; refreshes code-owned fields and never overwrites admin settings.
- **Registration:** `AdsModule` in `app.module.ts` and `cli/cli.module.ts`.
- **Plan:** `DEVELOPMENT_PLAN.md` now shows Phase 8 split into 8a (this module) and 8b (advertiser marketplace).
- **Tests:** `contracts/src/ads.spec.ts` (28 tests: registry, URL policy, ad input, schedule, targeting, status, campaigns), `apps/api/test/modules/ads-foundation.int-spec.ts` (seeding, admin-edit preservation, ordering, unique event id, unique daily-stats key, indexes incl. TTL).
- **No HTTP endpoints yet:** they arrive with permissions in Phase 3.
- **Quality gates (2026-11-29):** contracts build ✅ · typecheck (all 3 packages) ✅ · ESLint ✅ · Prettier ✅ on all changed files (`db.js` was already unformatted) · contracts 89/89 ✅ · web 51/51 ✅ (the known `company/demand.test.tsx` timing flake failed once and passed on rerun) · API 203/204: the one failure is unrelated to this module — `phase2-units.spec.ts` › TOTP expects the issuer "Bijli Wala", but commit `c805278` renamed `APP_NAME` to "BijliWala360".

## Phase 3 notes
- **Permissions** (`packages/contracts/src/permissions.ts`): `ad.read`, `ad.manage`, `ad.approve`, `ad.publish`, `ad.campaign.manage`, `ad.placement.manage`, `ad.analytics.read`, `ad.analytics.export`, `ad.settings.manage`.
- **Roles** (`roles.ts`): `AD_ADMIN` (manage, publish, campaigns, analytics + export) and `AD_ANALYST` (read + analytics). Seeded on start-up into existing databases too (new codes are inserted; existing roles are not touched). `SUPER_ADMIN` picks the new codes up automatically. Optional grants (`ad.placement.manage` for admins, `ad.analytics.export` for analysts) are ticked on the existing Roles page.
- **Shared map** `AD_STATUS_ACTION_PERMISSIONS` (submit → manage, approve/reject → approve, activate/pause/resume → publish) and `AD_WRITE_PERMISSIONS`, used by the API in Phase 4 and by the web app for button visibility.
- **Guarded endpoints** (`apps/api/src/modules/ads/ads.controllers.ts`): `GET /admin/ad-placements`, `GET /admin/ad-placements/:placementId`, `GET /admin/ad-settings`, `PUT /admin/ad-settings/:key` (only `ads.*` keys; validated, versioned, audited through the existing BusinessConfigService). All `@PlatformOnly()`.
- **Guard rail:** `ads-rbac.spec.ts` reflects over `AD_ADMIN_CONTROLLERS` and fails if any admin ad route is public, not platform-only, or lacks an `ad.*` permission. New controllers must be added to that list (the module registers from it).
- **Tests:** contracts `ads.spec.ts` +6 (role matrix, analyst read-only, admin cannot approve/configure/manage users, action map); API `ads-rbac.spec.ts` (7) and `ads-rbac.int-spec.ts` (14: seeded role permissions; placements allowed for the 3 ad roles, 403 for Ops Admin and portal users, 401 anonymous, 404 unknown placement; settings readable by ad roles, writable only by Super Admin, validation, If-Match conflict, audit entry, other keys unreachable; Advertising Admin cannot grant itself roles, edit roles or list users).
- **Docs:** `api-specification.md` (permission matrix and endpoint status), `docs/API.md` §2 permission catalogue and seeded roles.
- **Quality gates (2026-11-29):** contracts build ✅ · typecheck ✅ · ESLint ✅ · Prettier ✅ (only the pre-existing `db.js`) · contracts 95/95 ✅ · web 51/51 ✅ (known flake passed on rerun) · API 224/225: the one failure is still the unrelated TOTP issuer test (`APP_NAME` rename in `c805278`).

## Phase 4 notes
- **Backend** (`apps/api/src/modules/ads/`):
  - `domain/ad-state.ts`: lifecycle state machine, edit rules (material changes go back to review, expired → draft), delete guard.
  - `domain/image-probe.ts`: JPEG, PNG, WebP (VP8, VP8L, VP8X) and GIF detection by bytes plus dimensions, bounded parsing, no native dependencies.
  - `assets.service.ts`: upload intent, complete (size, type, dimensions, virus scan, publish), public read, daily cleanup.
  - `ads.service.ts`: list/search/filter/sort, get, create (sequential `AD-000001` numbers), update (If-Match), soft delete, status actions with the per-action permission check, bulk activate/pause, preview, expiry. Every write is audited in the same transaction.
  - Controllers: `/admin/ads`, `/admin/ad-assets`, public `/public/ads/creatives/:id`. Jobs: `ads.expire` every minute, `ads.assets.cleanup` daily (`background.module.ts`).
- **Web** (`apps/web/src`):
  - Screens in `routes/admin/ads/`: list, new, edit, detail with preview and actions, settings.
  - New shared pieces: toast notifications (mounted in `main.tsx`), `AdCreative`, sidebar group headings.
  - Small changes to shared code: `FileUpload` takes a `hint`; `ConfigEditor` and `useSaveConfig` take an endpoint so ad settings reuse them; `ConfirmDialog` now keeps itself open on error without leaving an unhandled promise rejection (previously documented, not implemented); placeholder routes support nested paths.
- **Not in this phase:** campaign picker in the form (Phase 5 adds campaigns), performance numbers on the detail page (Phases 7–8), WebP conversion (decision D-3).
- **Tests:** API unit 72 in `modules/ads` (state machine incl. every invalid transition, image probe incl. hostile inputs, route guards over the 4 admin controllers); API integration `ads-crud.int-spec.ts` (19: upload happy path for PNG/JPEG/GIF and public serving with cache headers; type mismatch, PDF, tiny, oversized, SVG rejected and never served; analyst cannot upload; create/number/audit; format mismatch, missing image, unsafe link; native ad; search/filter/sort/pagination incl. regex-looking input; full lifecycle with per-action permissions and audit; reject reason and resubmit; approval switched off; bulk with partial failure; material vs minor edit and If-Match conflict; delete guard and soft delete; preview warnings; expiry job; image cleanup); web `routes/admin/ads/ads.test.tsx` (13: grouped nav visibility, placeholders, list + bulk activate, analyst read-only, URL filter, approve only for Super Admin, analyst sees preview but no actions, no delete on live ads, client-side contract validation, format-aware placements, payload mapping).
- **Quality gates (2026-11-29):** contracts build ✅ · typecheck ✅ · ESLint ✅ · Prettier ✅ (only the pre-existing `db.js`) · contracts 95/95 ✅ · web 63/64 ✅ when run alone (the one failure is the known `company/demand.test.tsx` flake, which passed on rerun; running the web and API suites at the same time causes extra timeouts in older tests) · API 308/309 (only the unrelated TOTP issuer test).
- **Not checked in the live app:** sign-in needs the admin's TOTP device. The HTTP flows are covered end to end by the integration tests.

## Phase 5 notes
- **Contracts:** `adCounts` on placement and campaign views; campaign list query, status actions (`AD_CAMPAIGN_ACTIONS`) and add/remove ads schema.
- **Backend:**
  - `placements.service.ts`: per-placement ad counts, `update` (If-Match) and `setStatus`, both audited.
  - `campaigns.service.ts` + `domain/campaign-state.ts`: list/search, create (`CMP-00001`), update, delete drafts (detaching ads), activate/pause/end, add/remove ads, `endDue` (run by the existing `ads.expire` job every minute).
  - Routes: `PUT`/`PATCH` on `/admin/ad-placements/:placementId`, all of `/admin/ad-campaigns` (now covered by the route-guard unit test).
- **Web:** `routes/admin/ads/placements.tsx`, `campaigns.tsx`, shared helpers in `shared.tsx`; campaign picker in the ad form; campaign link on the ad detail page. Sidebar entries for Campaigns and Placements now open real screens.
- **Tests:** API unit +10 (campaign state machine incl. every invalid action); API integration `ads-campaigns-placements.int-spec.ts` (12: counts; placement edit only with `ad.placement.manage`, If-Match, audit, validation, unknown placement 404; on/off with audit and preview effect; format change blocks new ads; campaign create/number/read-only analyst/date validation; add, count, remove, and assign through the ad form; activate/pause/end and closed after ending; no activation after the end date and automatic ending; If-Match and draft-only delete detaching ads; preview warning for an inactive campaign); web `campaigns-placements.test.tsx` (8) and updates to `ads.test.tsx`.
- **Quality gates (2026-11-29):** contracts build ✅ · typecheck ✅ · ESLint ✅ · Prettier ✅ (only the pre-existing `db.js`) · contracts 95/95 ✅ · web 71/72 ✅ (only the known `company/demand.test.tsx` flake, passed on rerun; the first test in `campaigns-placements.test.tsx` was given a 5 s first lookup after one cold-start timeout) · API 340/341 (only the unrelated TOTP issuer test).
- **Not checked in the live app** (admin sign-in needs the TOTP device).

## Phase 6 notes
- **Backend:**
  - Pure rules in `domain/eligibility.ts` (IST schedule incl. weekday and wrapping daily windows, campaign dates, targeting with AND/OR groups and language subtags), `domain/selection.ts` (deterministic order, PRIORITY, ROUND_ROBIN, weighted RANDOM) and `domain/tokens.ts` (HMAC-signed impression and click tokens).
  - `serving-cache.ts`: per-process snapshot of live ads, invalidated by every relevant admin write (12 call sites) and across instances via a Redis version key; 30 s fallback refresh.
  - `serving.service.ts`: the 14-step flow; round-robin counter in Redis with a MongoDB fallback.
  - Routes: `GET /public/ads/:placementId`, `GET /public/ads/click/:token` (redirect; counting was added in Phase 7).
  - Contract: `exclude` on the serve query and `frequencyCapPerDay` in the response.
- **Web:** `<Advertisement>` with lazy loading, reserved space, error boundary, broken-image handling, per-page duplicate guard and device detection; 7 placements wired into Home, service category pages and the public layout (footer and dismissible mobile sticky); ad-free sign-in pages. The category page lower section is now content + 300 px sidebar (Specialisations go from 4 to 3 columns on wide screens).
- **Tests:** API unit `serving-domain.spec.ts` (17); API integration `ads-serving.int-spec.ts` (14: scenarios 3–6 and 10; draft/approved/paused not served and immediate effect of pausing; placement, page and device; switched-off placement, unknown placement 404, bad query 400; future start, end before the job runs, expiry job; device/category targeting; campaign must be active; format no longer accepted; PRIORITY and maxAds; ROUND_ROBIN alternation; exclude list; click redirect to destination, forged/malformed/impression tokens and deleted ads go home); web `components/ads/advertisement.test.tsx` (12, incl. scenario 12: home page works with every ad request failing).
- **Quality gates (2026-11-29):** contracts build ✅ · typecheck ✅ · ESLint ✅ · Prettier ✅ (only the pre-existing `db.js`) · contracts 95/95 ✅ · web 83/84 on two consecutive full runs (only the known `company/demand.test.tsx` flake; the two site-level ad tests got a 5 s first lookup after one cold-start timeout) · API 371/372 (only the unrelated TOTP issuer test).
- **Not checked in the live app.** Public pages need no sign-in, but showing an ad needs an approved, active one, which needs an admin sign-in with the TOTP device.

## Phase 7 notes
Skipped on 2026-11-29, built on 2026-12-26 at the user's request.
- **Backend:** `tracking.service.ts` and `domain/traffic.ts`: `POST /public/ads/impression`, click recording in the redirect, duplicate, robot and per-visitor filtering.
- **Settings added:** `ads.repeatClickMinutes` (30) and `ads.maxViewsPerVisitorPerHour` (20), the SRS O-05 defaults.
- **Web:** `components/ads/ad-tracking.ts` reports a view after half the ad has been visible for one second.
- **Fixed on the way:** the advertiser click-through rate was multiplied by 100 twice.
- **Tests:** `domain/traffic.spec.ts`, `ads-tracking.int-spec.ts`, `ad-tracking.test.tsx`; scenarios 7 to 9 now run.
- **Still open:** the browser daily frequency cap. `ads.frequencyCapPerDay` is sent to the browser and the server honours `exclude`, but the browser does not count views per day yet, so the setting has no effect.
- **On deploy:** run `db:sync-indexes`. Counting is correct without it, but old raw events are only deleted once the `expiresAt` index exists.

## Phase 8 notes
- **Backend:** `analytics.service.ts`:
  - overview, trends (zero days filled), per-ad/placement/campaign reports, all from daily stats plus not-yet-rolled-up events;
  - the roll-up job (5 min, one transaction per 5,000-event batch, never double counts);
  - CSV/Excel export via `domain/report-export.ts` (formula-injection guard, BOM, Filters sheet).
- **Routes:** `/admin/ad-analytics/*` (read: `ad.analytics.read`; export: `ad.analytics.export`).
- **Dependency:** `exceljs` 4.4.0 (decision D-5).
- **Web:**
  - Dashboard: 8 tiles, 3 trend charts, top ads, placement performance, range presets.
  - Analytics page: filters in the URL, totals, trends, three tables, export.
  - Performance panels on the ad, campaign and placement pages.
  - Hand-written charts (`components/charts/charts.tsx`, decision D-4) following the repo's data-visualisation rules: one measure per axis, single hue, keyboard tooltip, table view, honest empty state.
- **Tests:** API unit `report-export.spec.ts` (4) and route guard now over the analytics controller; API integration `ads-analytics.int-spec.ts` (8); web `analytics.test.tsx` (8).

## Phase 9 notes
- **Scenarios:** `ads-scenarios.int-spec.ts` runs the brief's 12 scenarios in order with real roles: 11 pass, 3 recording steps are `todo` (Phase 7).
- **Optimisation check:** serving with 300 live ads, p50 5.7 ms / p95 8.6 ms over 200 HTTP requests (tripwire: p95 < 250 ms). No changes were needed: serving reads an in-memory snapshot, and the report queries use the declared indexes (`testing.md`).
- **Production build:** `pnpm build` passes (contracts, API, web).
- **Docs:**
  - `testing.md`, `analytics.md`, and a deployment checklist in `architecture.md`.
  - Design docs updated without renumbering: DEVELOPMENT_PLAN (8a row, gap analysis, delivery notes), SRS (§17.5 FR-ADM-01–06, AC-15–18 status, traceability), DATABASE §15.8, ARCHITECTURE T-20/T-21, API §4.36 and error codes (v0.4), TEST_PLAN §3.17 (ADM-01–10) and §3A.
- **Final quality gates (2026-11-29):** contracts build ✅ · typecheck (3 packages) ✅ · ESLint ✅ · Prettier ✅ (only the pre-existing `db.js`) · production `pnpm build` ✅ · contracts 95/95 ✅ · API 401 passed + 3 todo, 1 failed: the unrelated, pre-existing TOTP issuer test (`APP_NAME` renamed in commit `c805278`) · web 91/92 (only the known `company/demand.test.tsx` timing flake).
- **Not checked in a live browser:** admin sign-in needs the TOTP device.

## Packages notes (2026-12-04)
- **Scope (decided with the user):** package catalog only, tied to placements. No advertiser login or online payment yet (Phase 8b).
- **Contracts:** `AD_PACKAGE_PRICING_MODELS`, `adPackageInputSchema`, `adPackageEstimate`, `ad.package.manage`, `AD_PACKAGE_NOT_AVAILABLE`, `AD_PLACEMENT_NOT_IN_PACKAGE`, `ads.packagePrefix`. `adCampaignInputSchema` gains `packageId`; `AdCampaignView` gains `package` and `estimate`.
- **API:** `packages.service.ts`, `domain/packages.ts`, `AdPackagesAdminController` (in `AD_ADMIN_CONTROLLERS`, so the RBAC guard test covers it). Campaign create/edit and ad assignment check package availability and placement coverage.
- **Web:** `routes/admin/ads/packages.tsx` (list, create/edit dialog, switch off); package picker and estimate in `campaigns.tsx`; nav item "Packages".

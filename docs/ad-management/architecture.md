# Advertisement Management — Architecture

Approved design: `architecture-analysis.md` (decisions D-1 to D-7 accepted on 2026-11-29 as recommended).

## Position in the platform
- An ordinary NestJS business module, `apps/api/src/modules/ads`, inside the existing modular monolith. No new service, database or login system.
- It is **Phase 8a** of `docs/DEVELOPMENT_PLAN.md`: ads managed by Bijli Wala's own staff. The third-party advertiser marketplace (sign-up, portal, packages, payments) remains a later Phase 8b and will build on these collections (`ad_campaigns.advertiserId` is reserved for it).
- Shared rules (enums, Zod input schemas, placement registry, destination-URL policy, targeting shape) live in `packages/contracts/src/ads.ts`, so the API and the admin forms validate the same way.

## Components
```
packages/contracts/src/ads.ts         enums · placement registry · input schemas · view types
apps/api/src/modules/ads/
  ads.module.ts                       module wiring (registered in app.module and cli.module)
  schemas.ts                          6 collections + indexes
  placements.service.ts               registry seeding, placement reads          (Phase 2)
  ads.service.ts / campaigns.service  CRUD, state machine, creative upload       (Phases 4–5)
  serving.service.ts                  eligibility, targeting, rotation, cache    (Phase 6)
  tracking.service.ts                 tokens, impressions, clicks, de-dupe       (Phase 7)
  analytics.service.ts                roll-up, reports, CSV/XLSX export          (Phase 8)
apps/web/src
  components/ads/advertisement.tsx    <Advertisement placementId> on public pages (Phase 6)
  routes/admin/ads/*                  Advertisement Management screens            (Phases 4–8)
```

## Reused platform services
| Need | Existing service |
|---|---|
| Login, sessions, MFA | `auth` module; admins use `/admin/login` |
| Permissions | `PERMISSIONS` + DB roles + `@RequirePermissions` + `@PlatformOnly` |
| Audit trail | `AuditService` → `audit_logs` |
| Settings | Business-config registry (`ads.*` keys) and the existing Settings page |
| File storage | `StorageService` (S3 / local), new `public/<id>` area for creatives |
| Virus scan | Existing ClamAV client used by documents |
| Human-readable numbers | `SequenceService` |
| Cache, rate limits | Redis client and `RateLimitGuard` |
| Background jobs | `BackgroundService` scheduled queue (expiry, roll-up, retention, orphan cleanup) |

## Key rules (enforced in later phases)
- An ad is served only when: status `ACTIVE`, approved (when approval is required), inside its schedule, on an active placement that allows its format and the visitor's device, its campaign (if any) is active, and targeting matches.
- Ad endpoints are guarded on the server; the analyst role is read-only.
- Ad failures never break a page: the public component renders nothing on any error.
- Tracking stores no personal data.

## Lifecycle (Phase 4)
```
DRAFT / REJECTED --submit (ad.manage)--> PENDING_APPROVAL --approve (ad.approve)--> APPROVED
                 (ads.approvalRequired = false: submit goes straight to APPROVED)   \--reject (ad.approve, reason)--> REJECTED
APPROVED --activate (ad.publish)--> ACTIVE <--pause / resume (ad.publish)--> PAUSED
APPROVED / ACTIVE / PAUSED --schedule end passes (ads.expire job, every minute)--> EXPIRED
```
- Pure state machine in `domain/ad-state.ts`; persisted with conditional updates on `version` and `status`.
- Material edits (image, alt text, native text, link, CTA) of an approved or live ad send it back to PENDING_APPROVAL. Editing an expired ad makes it a DRAFT again.
- A live ad must be paused before it can be deleted (soft delete).

## Creative pipeline (Phase 4)
1. `upload-intent` → `ad_assets` row (PENDING_UPLOAD) and a presigned PUT to `quarantine/<id>`.
2. Browser uploads the file.
3. `complete` → size check → real type from the bytes and width/height from the header (`domain/image-probe.ts`, no native libraries) → 50 px minimum and `ads.maxCreativeDimension` maximum → virus scan → moved to `public/<id>` (READY). Any failure deletes the file and records the reason.
4. Served at `/api/v1/public/ads/creatives/<id>` with a one-year immutable cache.
5. `ads.assets.cleanup` (daily): deletes unfinished and rejected uploads after a day; marks READY images no live ad uses, and deletes them a day later.

Note: a READY image is reachable by its ID even before its ad is approved (the admin preview needs this, and `<img>` cannot send a token). IDs are not guessable in practice, uploads are staff-only, and unused images are removed by the cleanup job.

No WebP conversion or resizing (decision D-3): files are stored as uploaded. The probe/check step is the place to add `sharp` later.

## Admin screens (Phase 4)
`apps/web/src/routes/admin/ads/`: list (search, status/format/placement filters, sort, pagination, bulk activate/pause), create and edit form (upload with live preview per placement, native fields, placements filtered by format, schedule with days and daily hours, targeting rules), detail (status actions by permission, reject with reason, delete, per-placement preview with warnings), settings (the shared settings editor against `/admin/ad-settings`). Sidebar section "Advertisement Management"; Dashboard, Campaigns, Placements and Analytics show placeholders until their phases. Shared pieces added: `components/ui/toast.tsx`, `components/ads/ad-creative.tsx` (also used by the public slot in Phase 6), grouped `NavItem.group`.

## Placements and campaigns (Phase 5)
- **Placements** are configured, never created: name, description, accepted formats, devices, ads shown at once (1–5), rotation strategy, and an on/off switch. The page-owned size, location and pages come from the registry. Changing accepted formats does not change existing ads; the ad preview and the placement's ad list flag ads whose format is no longer accepted, and new saves are refused (`AD_PLACEMENT_FORMAT_MISMATCH`).
- **Campaigns** (`domain/campaign-state.ts`):
  ```
  DRAFT --activate--> ACTIVE <--pause / activate--> PAUSED
  ACTIVE / PAUSED --end, or the end date passes (ads.expire job)--> ENDED (final)
  ```
  An ad belongs to at most one campaign (`ad_advertisements.campaignId`). It is assigned from the campaign page (add/remove) or from the ad form. Changing an ad's campaign is not a material change, so it never sends the ad back for approval. Deleting a draft campaign detaches its ads. From Phase 6, an ad with a campaign is served only while the campaign is ACTIVE and today is between its dates.
- **Screens:** Placements (cards with a scaled outline of each slot, counts; detail with settings form, on/off switch with confirmation, live preview of what the slot shows, ad list) and Campaigns (list with create dialog; detail with status actions, edit dialog, add/remove ads, delete for drafts). The ad form has a campaign picker, and the ad detail page links to its campaign.

## Phase 2 deliverables
- Contracts: `ads.ts` (enums, registry of 7 placements, Zod schemas for ads, schedule, targeting, placements, campaigns, serving), 5 `AD_*` error codes, 9 `ads.*` business-config keys.
- Collections and indexes: `ad_advertisements`, `ad_assets`, `ad_placements`, `ad_campaigns`, `ad_events` (TTL), `ad_daily_stats` — see `database-schema.md`.
- `AdPlacementsService` seeds placements on start-up without overwriting admin settings.
- `AdsModule` registered in the HTTP app and in the CLI module (so `db:sync-indexes` creates its indexes in production).

## Deployment (Phase 9)

The module is additive: no new service, database, environment variable or CSP change. Checklist for a release that includes it:

1. **Build:** `pnpm install && pnpm build`. The API gains one dependency, `exceljs` (pure JavaScript).
2. **Indexes:** run `pnpm --filter @bijliwala/api db:sync-indexes` before switching traffic. Production runs with `autoIndex` off, and the ad collections rely on unique indexes (`adNo`, `campaignNo`, `placementId`, `eventId`, the daily-stats key) and the `ad_events` TTL index. `AdsModule` is registered in the CLI module for this. (Pre-existing gap, not ad-specific: the CLI module does not register the Companies, Enquiries, Quotations, Jobs or Dashboard modules, so their indexes are not synced by this command.)
3. **Worker:** in production `QUEUE_MODE=queue`, so scheduled jobs run only in the worker process (`node apps/api/dist/worker.js`). `server.js` starts the API only. Without a worker, ads would still stop serving at their end date (the serving engine checks dates), but would not be marked `EXPIRED`; campaigns would not end; daily roll-up and image cleanup would not run. Jobs: `ads.expire` (1 min, also ends campaigns), `ads.rollup` (5 min), `ads.assets.cleanup` (daily).
4. **Redis** (already required in production) holds the serving-cache version, the round-robin counters and the rate-limit buckets. If it is unavailable, serving falls back to a 30-second cache and MongoDB counters.
5. **Storage:** creatives go to the existing private bucket under `public/<id>` and are served by the API at `/api/v1/public/ads/creatives/<id>` with `Cache-Control: public, max-age=31536000, immutable`. No bucket policy change. A CDN may cache that path.
6. **First run:** placements and the `AD_ADMIN`/`AD_ANALYST` roles are seeded on start-up. A Super Admin then grants the roles on the Users page and reviews the `ads.*` settings (approval on, 2 MB limit, 90-day event retention).
7. **Turning ads off quickly:** switch placements off (Placements page). Nothing is shown and nothing else changes.
8. **Rollback:** the collections are new and unused by other modules; rolling back the code leaves them in place harmlessly.

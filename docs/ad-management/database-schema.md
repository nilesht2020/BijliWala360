# Advertisement Management — Database Schema

Source of truth: `apps/api/src/modules/ads/schemas.ts` (Mongoose) and `packages/contracts/src/ads.ts` (Zod input rules and enums). Indexes are declared on the schemas; production creates them with `pnpm --filter @bijliwala/api db:sync-indexes` (autoIndex is off in production).

All collections live in the existing MongoDB database. Users are the existing `users` collection (`createdBy`, `updatedBy`, `approvedBy`, `uploadedBy` hold `users._id`). Audit entries go to the existing `audit_logs`. Settings are `ads.*` keys in the existing `business_settings` (business-config registry). No image bytes are stored in MongoDB.

## Collections

### `ad_advertisements`
| Field | Type | Notes |
|---|---|---|
| `adNo` | string | Human ID, e.g. `AD-000123` (`counters` sequence, prefix `ads.adPrefix`). The brief's `adId`. |
| `title` | string | 2–120 chars |
| `description`, `advertiserName` | string? | |
| `adType` | `IMAGE_BANNER` \| `NATIVE` \| `VIDEO` | `VIDEO` is rejected on input until supported |
| `creative` | `{assetId, altText, width, height, fileSize, mimeType}` | Copied from the `ad_assets` row when saved; `imageUrl` is derived from `assetId` |
| `native` | `{headline, body, ctaLabel}`? | Required for `NATIVE` |
| `destinationUrl` | string | https, public domain, no credentials or custom port (`destinationUrlProblem`) |
| `callToAction` | string? | |
| `placementIds` | string[] | Values from `AD_PLACEMENT_IDS` |
| `campaignId` | ObjectId \| null | `ad_campaigns._id` |
| `targeting` | object \| null | `{operator, conditions[], groups[]}`, one nesting level (`adTargetingSchema`) |
| `schedule` | `{startAt, endAt\|null, daysOfWeek?, dailyStartMin?, dailyEndMin?}` | Day and time windows are in Asia/Kolkata |
| `priority` | int 0–100 | default 50 |
| `rotationWeight` | int 1–100 | default 1 |
| `status` | `DRAFT, PENDING_APPROVAL, APPROVED, ACTIVE, PAUSED, EXPIRED, REJECTED` | default `DRAFT` |
| `approvalStatus` | `NOT_REQUIRED, PENDING, APPROVED, REJECTED` | |
| `approvedBy`, `approvedAt`, `rejectionReason` | | |
| `createdBy`, `updatedBy` | ObjectId | |
| `deletedAt` | Date \| null | Soft delete |
| `version` | int | Optimistic concurrency |
| `createdAt`, `updatedAt` | Date | |

Indexes: `{adNo}` unique · `{status, placementIds, priority:-1}` (serving) · `{schedule.startAt}` · `{schedule.endAt}` · `{campaignId}` partial · `{deletedAt, createdAt:-1}` (admin list) · `{creative.assetId}` (orphan check) · text `{title, advertiserName, adNo}` (search).

### `ad_assets`
Uploaded creative images. Bytes are in `StorageService` (S3 in production, local disk in development) under `quarantine/<id>` until checked, then `public/<id>`.

| Field | Type | Notes |
|---|---|---|
| `storageKey` | string | `quarantine/<id>` or `public/<id>` |
| `status` | `PENDING_UPLOAD, CHECKING, READY, REJECTED, ORPHANED` | `CHECKING` is held while one `complete` call verifies the file (prevents double processing) |
| `fileName`, `mimeType`, `fileSize` | | `mimeType` ∈ JPEG, PNG, WebP, GIF (verified by magic bytes) |
| `width`, `height` | int \| null | Read from the file header on completion |
| `sha256` | string? | |
| `rejectionReason` | string? | |
| `uploadedBy` | ObjectId | |
| `orphanedAt` | Date \| null | Set when no ad references it; deleted after a grace period |

Indexes: `{status, orphanedAt}` · `{status, createdAt}`.

### `ad_placements`
Seeded from `AD_PLACEMENT_REGISTRY` on every start-up. Code-owned fields (`location`, `pages`, `recommendedSize`) are refreshed; admin-owned fields are set only on first insert.

| Field | Owner | Notes |
|---|---|---|
| `placementId` | code | Unique; one of `AD_PLACEMENT_IDS` |
| `location`, `pages`, `recommendedSize` | code | |
| `name`, `description` | admin | |
| `allowedFormats` | admin | Subset of `IMAGE_BANNER`, `NATIVE` |
| `supportedDevices` | admin | Subset of `MOBILE`, `TABLET`, `DESKTOP` |
| `maxAds` | admin | 1–5 |
| `rotationStrategy` | admin | `PRIORITY`, `ROUND_ROBIN`, `RANDOM` |
| `status` | admin | `ACTIVE`, `INACTIVE` |
| `rrCursor` | system | Round-robin fallback when Redis is down |
| `version`, `updatedBy`, timestamps | | |

Indexes: `{placementId}` unique.

### `ad_campaigns`
| Field | Type | Notes |
|---|---|---|
| `campaignNo` | string | Unique, prefix `ads.campaignPrefix` |
| `campaignName`, `description` | | |
| `startDate`, `endDate` | `YYYY-MM-DD` | |
| `status` | `DRAFT, ACTIVE, PAUSED, ENDED` | Only `DRAFT` can be deleted |
| `advertiserId` | null | Reserved for the advertiser marketplace (plan Phase 8b) |
| `packageSnapshot` | object \| null | `{packageId, code, name, pricingModel, placementIds, pricePaise, gstRateBp, minBudgetPaise?}` frozen when the package is attached |
| `createdBy`, `updatedBy`, `deletedAt`, `version`, timestamps | | |

Indexes: `{campaignNo}` unique · `{deletedAt, status, startDate}` · `{packageSnapshot.packageId}` sparse.

### `ad_packages` (subscription plans)
| Field | Type | Notes |
|---|---|---|
| `code` | string | Unique, prefix `ads.packagePrefix` (`PKG-0001`) |
| `name`, `description` | | |
| `pricingModel` | `FIXED_DAILY, FIXED_WEEKLY, FIXED_MONTHLY, CPC, CPM` | |
| `placementIds` | string[] | Placements the package covers; ads in a campaign on the package must stay inside them |
| `pricePaise` | int > 0 | Per day / week / 30-day month / click / 1,000 impressions, before GST. **Prices live only here** (BR-ADV-02) |
| `gstRateBp` | int 0–2800 | Default `tax.defaultGstRateBp` |
| `minBudgetPaise` | int, optional | Smallest campaign budget (CPC / CPM) |
| `effectiveFrom`, `effectiveTo?` | `YYYY-MM-DD` | On sale for campaigns starting inside this window |
| `status` | `ACTIVE, INACTIVE` | Never deleted |
| `createdBy`, `updatedBy`, `version`, timestamps | | |

Indexes: `{code}` unique · `{status, pricingModel}` · `{placementIds}`.

### `ad_events` (raw events, expire automatically)
One row per counted impression or click. **No IP address, user agent, fingerprint or user ID is stored.**

| Field | Notes |
|---|---|
| `eventId` | Hash of the counted view or click, unique. `_id` is derived from it, so an event is stored once |
| `type` | `IMPRESSION`, `CLICK` |
| `adId`, `placementId`, `campaignId` | |
| `page`, `pageCategory`, `device` | Normalised page identifier, category slug, device class |
| `at`, `eventDate` | Instant; site-local date `YYYY-MM-DD` |
| `aggregated` | False until rolled up into `ad_daily_stats` |
| `expiresAt` | `at + ads.eventRetentionDays`; TTL index deletes the row |

Indexes: `{eventId}` unique · `{adId, eventDate}` · `{placementId, eventDate}` · `{aggregated, at}` partial (roll-up queue) · `{expiresAt}` TTL 0.

Retention is stored per row (not a fixed TTL on the index) so changing `ads.eventRetentionDays` applies to new events without an index rebuild.

### `ad_daily_stats` (aggregates, kept permanently)
| Field | Notes |
|---|---|
| `date`, `adId`, `placementId`, `device` | Unique together |
| `campaignId` | For campaign reports |
| `impressions`, `clicks` | Incremented by the roll-up job |

Indexes: `{date, adId, placementId, device}` unique · `{adId, date}` · `{placementId, date}` · `{campaignId, date}` partial.

## Business-config keys (`business_settings`)
| Key | Default | Meaning |
|---|---|---|
| `ads.approvalRequired` | `true` | New and materially edited ads need approval |
| `ads.maxCreativeBytes` | 2 MB | Largest upload |
| `ads.maxCreativeDimension` | 4000 px | Largest width or height |
| `ads.eventRetentionDays` | 90 | Raw event retention |
| `ads.clickDedupeSeconds` | 30 | Repeat clicks on one served ad count once |
| `ads.frequencyCapPerDay` | 0 (off) | Per-browser daily cap (kept in the browser) |
| `ads.tokenTtlSeconds` | 1800 | Impression/click token validity |
| `ads.adPrefix`, `ads.campaignPrefix`, `ads.packagePrefix` | `AD`, `CMP`, `PKG` | Number prefixes |

## Not stored
- Image binaries (object storage only).
- Raw IPs, user agents or fingerprints (rate-limit keys in Redis are short-lived and not linked to events).
- A separate audit collection (the existing `audit_logs` is used) or a separate user/advertiser collection.

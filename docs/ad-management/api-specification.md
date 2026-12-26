# Advertisement Management — API Specification

Base URL `/api/v1`. Conventions (envelope, errors, pagination, `If-Match`) follow `docs/API.md` §1. Request bodies are validated by the Zod schemas in `packages/contracts/src/ads.ts`.

Status column: ✅ built · ⏳ planned (phase in brackets).

## Access rules
- Every `/admin/ad-*` route is `@PlatformOnly()` (staff accounts only; portal users get `403` even if a role somehow carried the permission) and requires the listed `ad.*` permission. A unit test (`apps/api/src/modules/ads/ads-rbac.spec.ts`) fails if any admin ad route is added without one.
- No sign-in → `401 UNAUTHENTICATED`. Signed in without the permission → `403 FORBIDDEN`.
- Public routes (`/public/ads/*`) need no sign-in and are rate-limited.

## Roles

| Permission | Grants | SUPER_ADMIN | AD_ADMIN | AD_ANALYST |
|---|---|:-:|:-:|:-:|
| `ad.read` | Dashboard, lists, details, preview, placements, settings (read) | ✓ | ✓ | ✓ |
| `ad.manage` | Create, edit, upload creatives, submit for approval, delete | ✓ | ✓ | |
| `ad.approve` | Approve or reject | ✓ | | |
| `ad.publish` | Activate, pause, resume, bulk activate/pause | ✓ | ✓ | |
| `ad.campaign.manage` | Create, edit, delete, activate and pause campaigns | ✓ | ✓ | |
| `ad.placement.manage` | Configure placements | ✓ | can be granted | |
| `ad.analytics.read` | Analytics screens and APIs | ✓ | ✓ | ✓ |
| `ad.analytics.export` | CSV and Excel export | ✓ | ✓ | can be granted |
| `ad.settings.manage` | Change `ads.*` settings | ✓ | | |
| `ad.package.manage` | Create, edit, switch off ad packages (prices) | ✓ | can be granted | |

- `SUPER_ADMIN` always holds every permission, including ones added later.
- "Can be granted": a Super Admin ticks it on the existing **Roles** page (permissions are grouped there under "Ad"). Changes apply immediately.
- Neither ad role holds `role.manage` or `user.manage`, so they cannot manage Super Admins or change their own access (covered by `ads-rbac.int-spec.ts`).
- Status action → permission: `submit` → `ad.manage`; `approve`, `reject` → `ad.approve`; `activate`, `pause`, `resume` → `ad.publish` (`AD_STATUS_ACTION_PERMISSIONS` in contracts).

## Endpoints

### Placements
| Method & path | Permission | Status |
|---|---|---|
| `GET /admin/ad-placements` | `ad.read` | ✅ Returns `AdPlacementView[]` in registry order, each with `adCounts {total, active}` |
| `GET /admin/ad-placements/:placementId` | `ad.read` | ✅ `404 NOT_FOUND` for an ID outside the registry |
| `PUT /admin/ad-placements/:placementId` (`If-Match`) `{name, description?, allowedFormats, supportedDevices, maxAds 1–5, rotationStrategy}` | `ad.placement.manage` | ✅ Code-owned fields (location, pages, size) cannot be changed. `409 VERSION_MISMATCH`. Audited `ad.placement.update` |
| `PATCH /admin/ad-placements/:placementId/status` `{status: ACTIVE\|INACTIVE}` | `ad.placement.manage` | ✅ Audited `ad.placement.activate` / `deactivate`. Ads keep their own status |

### Settings
| Method & path | Permission | Status |
|---|---|---|
| `GET /admin/ad-settings` | `ad.read` | ✅ Only `ads.*` business-config entries (`ConfigEntryView[]`) |
| `PUT /admin/ad-settings/:key` `{value}` (`If-Match: <version>`) | `ad.settings.manage` | ✅ Validated against the registry schema (`400 VALIDATION_FAILED`), versioned (`409 VERSION_MISMATCH`), audited as `config.update`. Keys outside `ads.*` → `404 CONFIG_KEY_UNKNOWN` |

### Advertisements
| Method & path | Permission | Status |
|---|---|---|
| `GET /admin/ads` (`search, status, adType, placementId, campaignId, page, pageSize, sort`) | `ad.read` | ✅ `sort` ∈ `createdAt, updatedAt, title, priority, schedule.startAt` (prefix `-` for descending); search is a case-insensitive match on title, number and advertiser |
| `POST /admin/ads` | `ad.manage` | ✅ `201` DRAFT. `422 AD_INVALID_CREATIVE` (image not READY), `422 AD_PLACEMENT_FORMAT_MISMATCH`, `400 VALIDATION_FAILED` (incl. unknown campaign) |
| `GET /admin/ads/:id` | `ad.read` | ✅ Deleted ads → `404` |
| `PUT /admin/ads/:id` (`If-Match`) | `ad.manage` | ✅ Full replace. Changing image, alt text, native text, link or CTA on an APPROVED/ACTIVE/PAUSED ad moves it to PENDING_APPROVAL (when approval is on). Editing an EXPIRED ad returns it to DRAFT. `409 VERSION_MISMATCH` |
| `DELETE /admin/ads/:id` | `ad.manage` | ✅ `204`, soft delete. `422 AD_NOT_EDITABLE` while ACTIVE |
| `PATCH /admin/ads/:id/status` `{action, reason?}` | per action (above) | ✅ `422 INVALID_STATE_TRANSITION` for a move the state machine does not allow (incl. activating after the schedule end); `reason` required for `reject` |
| `POST /admin/ads/bulk-status` `{ids, action}` | `ad.publish` | ✅ `action` ∈ `activate` (APPROVED → ACTIVE, PAUSED → ACTIVE) or `pause`. Returns `{updated[], failed[{id, code, message}]}`; one failure never stops the rest |
| `POST /admin/ads/:id/preview` | `ad.read` | ✅ `AdPreviewView`: the ad, reasons it would not show now, and per placement `canServe` + warnings (switched off, format not accepted, aspect ratio off by >25%) |
| `POST /admin/ad-assets/upload-intent` `{fileName, mimeType, sizeBytes}` | `ad.manage` | ✅ Presigned PUT (5 min). `422 UPLOAD_TOO_LARGE` over `ads.maxCreativeBytes` |
| `POST /admin/ad-assets/:id/complete` | `ad.manage` | ✅ Checks size, real type from the bytes, dimensions (50 px – `ads.maxCreativeDimension`), virus scan; READY or `422 AD_INVALID_CREATIVE` with the reason. Idempotent once finished |
| `GET /admin/ad-assets/:id` | `ad.read` | ✅ |

### Campaigns
| Method & path | Permission | Status |
|---|---|---|
| `GET /admin/ad-campaigns` (`search, status, page, pageSize, sort`), `GET /admin/ad-campaigns/:id` | `ad.read` | ✅ Each with `adCounts {total, active}`. `sort` ∈ `createdAt, campaignName, startDate, endDate` |
| `POST /admin/ad-campaigns` `{campaignName, description?, startDate, endDate, packageId?}` | `ad.campaign.manage` | ✅ `201` DRAFT, numbered `CMP-00001`. With `packageId` the package terms are frozen onto the campaign (`package`) and fixed-price packages get an `estimate`; `422 AD_PACKAGE_NOT_AVAILABLE` if the package is off or not on sale on `startDate` |
| `PUT /admin/ad-campaigns/:id` (`If-Match`) | `ad.campaign.manage` | ✅ `422 AD_NOT_EDITABLE` once ENDED. `packageId` left out or unchanged keeps the frozen terms; `null` removes the package; a different package must cover every placement the campaign's ads use (`422 AD_PLACEMENT_NOT_IN_PACKAGE`) |
| `DELETE /admin/ad-campaigns/:id` | `ad.campaign.manage` | ✅ `204`, DRAFT only (`422 AD_CAMPAIGN_NOT_DELETABLE`); its ads are detached, not deleted |
| `PATCH /admin/ad-campaigns/:id/status` `{action: activate\|pause\|end}` | `ad.campaign.manage` | ✅ DRAFT/PAUSED → ACTIVE (not after the end date), ACTIVE → PAUSED, ACTIVE/PAUSED → ENDED (final) |
| `POST /admin/ad-campaigns/:id/ads` `{adIds}` | `ad.campaign.manage` | ✅ Moves the ads into this campaign. `422` if ENDED, `400` for unknown ads, `422 AD_PLACEMENT_NOT_IN_PACKAGE` if an ad uses a placement the campaign's package does not cover (also checked when an ad is created or edited with `campaignId`) |
| `POST /admin/ad-campaigns/:id/ads/remove` `{adIds}` | `ad.campaign.manage` | ✅ |

### Packages (subscription plans)
| Endpoint | Permission | Status |
|---|---|---|
| `GET /admin/ad-packages` (`search, status, pricingModel, placementId, page, pageSize, sort`), `GET /admin/ad-packages/:id` | `ad.read` | ✅ Each with `campaignCount`. `sort` ∈ `createdAt, name, pricePaise, effectiveFrom` |
| `POST /admin/ad-packages` `{name, description?, pricingModel, placementIds, pricePaise, gstRateBp?, minBudgetPaise?, effectiveFrom, effectiveTo?}` | `ad.package.manage` | ✅ `201` ACTIVE, coded `PKG-0001` (`ads.packagePrefix`). `gstRateBp` defaults to `tax.defaultGstRateBp`. `pricingModel` ∈ `FIXED_DAILY, FIXED_WEEKLY, FIXED_MONTHLY, CPC, CPM` |
| `PUT /admin/ad-packages/:id` (`If-Match`) | `ad.package.manage` | ✅ Never re-prices existing campaigns (they hold a snapshot) |
| `PATCH /admin/ad-packages/:id/status` `{status: ACTIVE\|INACTIVE}` (`If-Match`) | `ad.package.manage` | ✅ Packages are never deleted; an inactive package cannot be attached to new campaigns |

Estimate (contracts `adPackageEstimate`): inclusive campaign days ÷ unit days (1, 7 or 30) rounded up × price, plus GST (half-up). CPC and CPM have no up-front estimate.

### Analytics
| Method & path | Permission | Status |
|---|---|---|
| `GET /admin/ad-analytics/overview \| trends \| ads \| placements \| campaigns` (`from, to, adId?, campaignId?, placementId?, device?`) | `ad.analytics.read` | ✅ See `analytics.md`. `400` for a backwards range or more than 366 days |
| `GET /admin/ad-analytics/export?report=daily\|ads\|placements\|campaigns&format=csv\|xlsx` (+ the filters) | `ad.analytics.export` | ✅ File download (`Content-Disposition: attachment`) |

### Public
| Method & path | Status |
|---|---|
| `GET /public/ads/:placementId?page=&pageCategory=&device=&lang=&exclude=` | ✅ `ServedPlacementView` (render data, `impressionToken`, `clickUrl`, `frequencyCapPerDay`); empty `ads` when nothing is eligible; `404` unknown placement; `400` bad query. See `advertisement-serving-flow.md` |
| `GET /public/ads/creatives/:assetId` | ✅ READY images only (else `404`). `Cache-Control: public, max-age=31536000, immutable`, `nosniff`, sandboxing CSP |
| `POST /public/ads/impression` `{token}` | ✅ Always `204`, counted or not; `400` for a malformed body; 120 per minute per IP |
| `GET /public/ads/click/:token` → `302` | ✅ Counts a valid click, then redirects |

## Error codes
`AD_INVALID_CREATIVE` (422), `AD_PLACEMENT_FORMAT_MISMATCH` (422), `AD_NOT_EDITABLE` (422), `AD_TOKEN_INVALID` (400), `AD_CAMPAIGN_NOT_DELETABLE` (422), `AD_PACKAGE_NOT_AVAILABLE` (422), `AD_PLACEMENT_NOT_IN_PACKAGE` (422), plus the platform codes (`VALIDATION_FAILED`, `NOT_FOUND`, `FORBIDDEN`, `STATE_CONFLICT`, `VERSION_MISMATCH`, `INVALID_STATE_TRANSITION`, `CONFIG_KEY_UNKNOWN`).

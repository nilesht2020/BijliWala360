# Advertisement Serving Flow

Code: `apps/api/src/modules/ads/serving.service.ts`, `serving-cache.ts`, `domain/eligibility.ts`, `domain/selection.ts`, `domain/tokens.ts`. It runs inside the existing API process (no separate service).

## Request

`GET /api/v1/public/ads/:placementId?page=&pageCategory=&device=&lang=&exclude=` (public, no sign-in, `Cache-Control: no-store`, global rate limit).

| Parameter | Source in the browser | Notes |
|---|---|---|
| `page` | `adPageFor(pathname)`: `home`, `category`, `request-a-quote`, `become-a-provider`, `other` | A normalised id, never the URL |
| `pageCategory` | Service category slug on `/services/:slug` | Lower-case slug |
| `device` | Viewport width: < 768 `MOBILE`, < 1024 `TABLET`, else `DESKTOP` | No user-agent parsing or fingerprinting |
| `lang` | `navigator.language` | Matched on the primary subtag (`hi-IN` → `hi`) |
| `exclude` | Ads the browser has already seen the daily cap times (the browser does not send it yet) | Comma-separated ids |

No cookies, IP address or user id are used to choose an ad.

## Processing sequence

| Step | Rule | Where |
|---|---|---|
| 1 | Placement id must be in `AD_PLACEMENT_REGISTRY`, otherwise `404` | `serve()` |
| 2 | Placement `ACTIVE`, page listed in its `pages`, device in its `supportedDevices`; otherwise an empty slot | `serve()` |
| 3–5 | Only `ACTIVE` ads with approval `APPROVED` or `NOT_REQUIRED`, not deleted | snapshot query |
| 6 | Format accepted by the placement | `serve()` |
| 7 | Campaign (if any) `ACTIVE` and today (IST) within its dates | `isWithinCampaignDates` |
| 8 | Schedule: `startAt` ≤ now < `endAt`, allowed IST weekday, inside the daily IST window (may wrap past midnight). This also stops an ad the moment it ends, before the expiry job marks it `EXPIRED` | `isWithinSchedule` |
| 9 | Targeting rules (page, page category, device, language, day of week; AND/OR with one nested level). Missing context: `IN` fails, `NOT_IN` passes | `matchesTargeting` |
| 10 | Browser frequency cap: ids in `exclude` are skipped | `serve()` |
| 11 | Up to the placement's `maxAds` | `selectAds` |
| 12–13 | Rotation strategy (below) | `selectAds` |
| 14 | Response: render data and two signed tokens per ad. The destination URL is never sent | `toServed()` |

### Rotation and tie-breaking
Every strategy starts from one deterministic order: priority (high first) → rotation weight (high first) → oldest first → id.
- **PRIORITY**: the first `maxAds` ads in that order.
- **ROUND_ROBIN**: a window into that order starting at a shared counter (`ads:rr:<placement>` in Redis, or an atomic `$inc` on `ad_placements.rrCursor` when Redis is down), advanced once per request, so equal ads take equal turns.
- **RANDOM**: weighted by rotation weight, without repeats.

### Tokens
`base64url(JSON).base64url(HMAC-SHA256)` with a key derived from `HASH_PEPPER`. Payload: type (`i` impression / `c` click), random serve id, ad, placement, page, category, device, campaign and expiry (`ads.tokenTtlSeconds`, default 30 min). The two tokens of one served ad share a serve id. See "Counting views and clicks".

## Cache
`AdServingCache` keeps one snapshot (placements, live ads, their campaigns) per API process.
- **Why:** every public page asks for up to five placements; the live-ad set is small and changes rarely.
- **Freshness:** every admin write that can change serving (ad edit, status change, delete, expiry; placement edit and on/off; campaign edit, status, delete, ad assignment, auto-end) calls `invalidate()`. This drops the local snapshot and increments `ads:serving:version` in Redis, so other API instances reload on their next request. Without Redis, snapshots expire after 30 seconds.
- Concurrent requests share one reload.

## Click redirect
`GET /api/v1/public/ads/click/:token` → `302`.
- Valid token → the ad's stored destination (re-checked against the URL policy).
- Expired but genuine token → still the destination (a visitor who left the tab open should arrive).
- Forged, malformed or impression tokens, deleted ads, unsafe URLs → `/`.
- Never errors; `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow`.
- The click is counted first when it is valid (next section). A failure to count never delays or blocks the visitor.

## Counting views and clicks
Code: `tracking.service.ts`, `domain/traffic.ts`; browser side `apps/web/src/components/ads/ad-tracking.ts`.

**View:** the browser waits until the image has loaded and at least half of the ad has been on screen for one second without a break, in a visible tab. It then sends `POST /api/v1/public/ads/impression` `{token}`. The answer is always `204`, so it does not reveal whether the view counted.

**Click:** counted inside the redirect above, `GET` only.

| Check | View | Click |
|---|---|---|
| Token genuine, right type, not expired | Yes | Yes (an expired one still redirects) |
| Not a robot, script, link preview or browser prefetch | Yes | Yes |
| Duplicates | Once per served ad | Once per served ad in `ads.clickDedupeSeconds` (30) |
| Per internet connection | `ads.maxViewsPerVisitorPerHour` per placement (20) | One per ad in `ads.repeatClickMinutes` (30) |

- **People who share a connection** (an office, or some mobile networks) share these limits, so busy shared connections are under-counted. Raise the limits, or set them to 0 to switch them off, in Advertising → Settings.
- **Counted once, always:** the event `_id` is derived from the served ad, so duplicates are refused even where secondary indexes have not been synced.
- **Privacy:** the IP address is used only as a keyed hash in a counter that expires with its window (Redis, or this process's memory when Redis is down). Events hold no IP address, user agent or user id.
- **Delay:** staff reports include events at once. Advertiser pages and CPC/CPM budgets read daily totals, which the `ads.rollup` job updates every 5 minutes; a campaign can therefore run a few minutes past its budget, but is never charged more than it.

## Failure behaviour
- Unknown placement → `404`; the slot treats any non-200 as "no ad".
- Redis down → round robin falls back to MongoDB; the cache falls back to its 30-second refresh.
- The web component catches every error and renders nothing (see `placement-integration.md`).

# Advertisement Analytics

Code: `apps/api/src/modules/ads/analytics.service.ts`, `domain/report-export.ts`; screens in `apps/web/src/routes/admin/ads/analytics.tsx`; charts in `apps/web/src/components/charts/charts.tsx`.

> **Data source status (2026-11-29):** impression and click recording (Phase 7) was skipped. Reports run against the real collections but show **zero** until tracking writes `ad_events`. The screens say so ("No impressions or clicks have been recorded yet") instead of showing sample numbers. Ad counts by status are live today.

## Where the numbers come from

```
ad_events (raw, one row per counted impression/click, TTL 90 days)
   │  ads.rollup job, every 5 minutes, one transaction per 5,000 events:
   │  $inc into ad_daily_stats + mark events aggregated
   ▼
ad_daily_stats (date × ad × placement × device, kept permanently)
```

Every report sums **`ad_daily_stats` in the range + raw events not yet rolled up** in the range, with the same filters. Reports are therefore up to date to the last recorded event, and an event is never counted twice: the roll-up marks events in the same transaction that adds them.

- **Dates** are inclusive IST calendar days (`eventDate` is the IST date of the event).
- **CTR** = clicks ÷ impressions × 100, rounded to 2 decimals; 0 when there are no impressions (`ctrPercent` in contracts, the same function on the API and in tests).
- **Retention:** raw events expire after `ads.eventRetentionDays` (default 90) through a TTL index; daily totals are kept, so long-range reports remain complete.

## Reports

| Endpoint (`/api/v1/admin/ad-analytics/…`) | Returns |
|---|---|
| `overview` | Ad counts now (total, active = live and started, paused, scheduled = approved/active with a future start, expired, pending approval, draft), totals for the range, `hasEvents` |
| `trends` | One point per day in the range, zero days included |
| `ads` | Per ad, most impressions first; deleted ads that had events are kept as `DELETED` |
| `placements` | Every placement in registry order, zeros included |
| `campaigns` | Campaigns with events in the range |
| `export?report=daily\|ads\|placements\|campaigns&format=csv\|xlsx` | The same rows as a file |

Filters on every report: `from`, `to` (≤ 366 days), `adId`, `campaignId`, `placementId`, `device`.

Permissions: `ad.analytics.read` for reports, `ad.analytics.export` for files (Advertising Admin yes; Analyst only if granted on the Roles page).

## Screens

- **Dashboard** (`/admin/advertising`): range presets (Today, Yesterday, Last 7 days, Last 30 days, Custom), 8 summary tiles, daily impressions, daily clicks, CTR trend, top 5 ads, and placement performance. All values come from the API.
- **Analytics** (`/admin/advertising/analytics`): range plus campaign, placement and device filters (and an ad filter from links); totals; daily impressions and clicks; tables by ad, placement and campaign; export. Filters live in the URL, so a view can be shared.
- **Performance panels** on the ad, campaign and placement detail pages: last 30 days of impressions, clicks, CTR and a daily chart, with a link to the filtered analytics page.

Chart rules followed:
- One measure and one axis per chart, never two scales.
- A single hue (brand primary), so no legend box; a hairline grid; text in text colours.
- 2px lines with a 10 % area wash and an end dot.
- Ranked bars with the value at the tip.
- Each line chart has a crosshair tooltip that also works with the arrow keys, and a **Table** toggle. No value depends on hover or colour.
- An all-zero series shows a "Nothing recorded" message, not a flat line.

## Export files

- **CSV:** RFC 4180, UTF-8 with BOM (Excel opens Hindi names correctly).
- **Excel:** one data sheet plus a "Filters" sheet recording exactly what the report covers; CTR formatted `0.00`.
- Text that a spreadsheet would run as a formula (`= + - @`, tab, carriage return) is prefixed with `'` (CSV/formula-injection guard), because titles and names are typed by staff.
- File name: `ad-report-<report>-<from>-to-<to>.<csv|xlsx>`.

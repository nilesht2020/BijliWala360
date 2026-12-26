# Advertisement Management — Testing

For step-by-step manual testing of every feature, with example data and end-to-end scenarios, see
[manual-test-guide.md](manual-test-guide.md).

Run with the repo's quality gates (`.claude/skills/quality-gates`). Counts as of 2026-11-29.

## Automated tests

| Layer | File | Tests | Covers |
|---|---|---|---|
| Contracts | `packages/contracts/src/ads.spec.ts` | 34 | Placement registry, destination-URL policy, ad/schedule/targeting/campaign validation, role matrix, action → permission map |
| API unit | `modules/ads/domain/ad-state.spec.ts` | 43 | Ad lifecycle incl. every invalid transition, edit rules, delete guard |
| API unit | `modules/ads/domain/campaign-state.spec.ts` | 10 | Campaign lifecycle incl. every invalid action |
| API unit | `modules/ads/domain/image-probe.spec.ts` | 9 | JPEG/PNG/WebP/GIF detection and dimensions, hostile inputs |
| API unit | `modules/ads/domain/serving-domain.spec.ts` | 17 | IST time, schedule windows, campaign dates, targeting, rotation and tie-breaking, signed tokens |
| API unit | `modules/ads/domain/report-export.spec.ts` | 4 | CTR, CSV quoting/BOM, formula-injection guard, Excel workbook |
| API unit | `modules/ads/ads-rbac.spec.ts` | 38 | Every admin ad route is platform-only and carries an `ad.*` permission (reflects over all controllers) |
| API integration | `test/modules/ads-foundation.int-spec.ts` | 6 | Seeding, admin edits preserved, unique and TTL indexes |
| API integration | `test/modules/ads-rbac.int-spec.ts` | 14 | Real roles and sign-in, settings, no self-escalation |
| API integration | `test/modules/ads-crud.int-spec.ts` | 19 | Upload pipeline, CRUD, lifecycle per permission, bulk, edits, delete, preview, expiry, cleanup |
| API integration | `test/modules/ads-campaigns-placements.int-spec.ts` | 12 | Placement configuration, campaigns, assignment |
| API integration | `test/modules/ads-serving.int-spec.ts` | 14 | Every eligibility rule, rotation, cache invalidation, click redirect |
| API integration | `test/modules/ads-tracking.int-spec.ts` | 11 | Views and clicks: duplicates, robots, tokens, visitor limits, failures, reports |
| API integration | `test/modules/ads-analytics.int-spec.ts` | 8 | Totals, daily series, groupings, filters, roll-up exactly once, CSV/Excel, permissions, validation |
| API integration | `test/modules/ads-scenarios.int-spec.ts` | 11 + 3 todo | The brief's scenarios, plus the load check |
| Web | `components/ads/advertisement.test.tsx` | 12 | Public slot behaviour, failure isolation, duplicates, ad-free pages, sticky dismiss |
| Web | `routes/admin/ads/ads.test.tsx` | 13 | Nav, list, bulk, permission-based actions, form validation and mapping |
| Web | `routes/admin/ads/campaigns-placements.test.tsx` | 8 | Placement and campaign screens |
| Web | `routes/admin/ads/analytics.test.tsx` | 8 | Dashboard tiles, empty-data notice, range presets, export, chart keyboard/table, IST ranges |

Events in `ads-analytics.int-spec.ts` are inserted directly, in the shape tracking stores, so reports can be checked over many days. `ads-tracking.int-spec.ts` covers recording through the public endpoints.

## The brief's scenarios (`ads-scenarios.int-spec.ts`)

| # | Scenario | Status |
|---|---|---|
| 1 | Admin creates advertisement | ✅ (an ad cannot exist without a checked image) |
| 2 | Admin uploads creative | ✅ |
| 3 | Admin assigns it to a homepage placement | ✅ |
| 4 | Admin activates it | ✅ (after Super Admin approval; the Advertising Admin cannot approve) |
| 5 | Visitor opens homepage | ✅ (API) and ✅ web (`advertisement.test.tsx`) |
| 6 | Advertisement appears | ✅ |
| 7 | Impression is recorded | ✅ |
| 8 | Visitor clicks advertisement | ✅ |
| 9 | Click recorded and visitor redirected | ✅ |
| 10 | Advertisement expires and is no longer displayed | ✅ |
| 11 | Analyst can view reports but cannot modify | ✅ |
| 12 | Website keeps working when the ad service fails | ✅ API (500 envelope, no internals leaked, rest of API and click redirect unaffected) and ✅ web (page renders, slots vanish) |

## Performance check (Phase 9)

The serving endpoint was measured through the full HTTP stack (in-memory MongoDB, mocked Redis, developer laptop) with **300 live ads** across two placements, a third of them targeted, over 200 sequential requests with alternating page and device:

| p50 | p95 |
|---|---|
| 5.7 ms | 8.6 ms |

The test asserts p95 < 250 ms as a regression tripwire, not a benchmark. Serving reads a cached in-memory snapshot, so cost is independent of MongoDB load between admin changes.

Indexes used by hot paths:
- Serving snapshot: `ad_advertisements {status, placementIds, priority}`.
- Reports: `ad_daily_stats {date, adId, placementId, device}` (unique; range on `date`), `{adId, date}`, `{placementId, date}`, `{campaignId, date}`; raw events by the partial index `ad_events {aggregated, at}` for `aggregated: false`.
- Admin lists: `ad_advertisements {deletedAt, createdAt}`.

## Not covered yet

- Live-browser checks: admin sign-in needs a TOTP device, so the screens were verified through component tests, not in a running browser.
- Browser daily frequency cap, when it is built.

# Test report

Release candidate: Phase 11 (branch `deployment_changes`, 2026-12-06). Test design and scenario
IDs: [TEST_PLAN.md](../TEST_PLAN.md). Re-run everything with:

```sh
pnpm build:contracts && pnpm typecheck && pnpm exec eslint apps/api/src apps/api/test apps/web/src packages/contracts/src && pnpm format:check
pnpm --filter @bijliwala/contracts test && pnpm --filter @bijliwala/web test && pnpm --filter @bijliwala/api test
```

## Automated results (2026-12-06)

| Gate | Result |
| --- | --- |
| Contracts build, typecheck (3 packages) | Pass |
| ESLint, Prettier | Pass |
| Contracts tests | 163 / 163 passed (4 suites) |
| Web tests | 144 / 144 passed (20 files) |
| API unit and integration tests | 585 passed, 3 todo (47 suites). In the full run one allocation test hit the 60 s limit while the machine was also building; the allocation suite on its own passed 15 / 15 in 19 s. |

The API integration tests run the real NestJS app against an in-memory MongoDB replica set
(transactions included) with real authentication: sign-in codes, passwords, authenticator codes
and permission checks. The 3 `todo` tests were ad impression and click recording, built later (2026-12-26).

### Phase 11 additions

| ID | What it proves | Result |
| --- | --- | --- |
| PRV-01–03 | DPDP consent history, export without secrets, erasure request lifecycle, blockers, staff queue permission | Pass (4 tests) |
| PRV-04 | Privacy page and staff queue behaviour in the browser UI | Pass (3 tests) |
| SEC-01 | IDOR sweep: 68 cross-tenant and cross-role attempts all refused; lists never leak another tenant's records | Pass (2 tests) |
| SEC-02 | Log redaction (credentials, codes, contact, bank, ID values; URL tokens; no message bodies in production) | Pass (5 tests) |
| SEC-03 | `launch:check` blockers and warnings | Pass (4 tests) |
| A11Y-01 | axe-core WCAG 2.1 A/AA (except contrast) on sign-in, technician privacy (mobile) and the admin queue, with a guard that axe reports violations | Pass (4 tests) |
| BKP-01 | Backup and restore drill (`apps/api/scripts/backup-drill.mjs`) | Pass (10 checks), see [BACKUP_RESTORE.md](BACKUP_RESTORE.md) |
| Dependency audit | `pnpm audit --prod` | 84 → 8 advisories; the 8 are accepted risks with mitigations ([SECURITY_REVIEW.md](SECURITY_REVIEW.md)) |

### Measured performance (from the automated suites)

| Check | Result |
| --- | --- |
| Ad serving over 200 requests with 300 live ads (in-process) | p50 4.6 ms, p95 7.3 ms |

## Still to run on staging (record results here)

| Check | Target | How | Result |
| --- | --- | --- | --- |
| NFR-PERF-01 public site | p95 < 300 ms at 100 users | `k6 run -e BASE_URL=… infra/k6/public-site.js` | |
| NFR-PERF-01 portal reads | p95 < 300 ms at 100 users | `infra/k6/portal-reads.js` | |
| NFR-PERF-01 writes | p95 < 600 ms | `infra/k6/portal-writes.js` | |
| NFR-PERF-02 matching over 50,000 providers | < 3 s | Seed providers on staging, run matching, read the match run's duration in the API log | |
| NFR-PERF-04 approve a 50-line proposal | < 2 s | Approve on staging and read the request duration in the API log | |
| Accessibility in a real browser | No serious or critical axe findings including colour contrast; keyboard-only pass | axe DevTools on each portal's main pages at 360 px and desktop | |
| Responsive check from 360 px | No horizontal scrolling, usable forms | Real Android and iOS phones during UAT | |
| UAT | All scripts pass | [UAT_SCRIPTS.md](UAT_SCRIPTS.md) | |
| Penetration test | No high findings open | External tester on staging | |
| Production restore drill | Restore within 4 hours, counts match | [BACKUP_RESTORE.md](BACKUP_RESTORE.md) | |

## Known limitations at release

- The daily limit on how often one browser sees the same ad is not built. View and click recording was added on 2026-12-26, after this report.
- Vendor worker logins are not built; vendors mark attendance on their workers' behalf.
- Razorpay settlement (payout) matching is not built; payment reconciliation is.
- Per-list automated tests for state and city scoped access cover companies, reports and dashboard tiles; the other lists use the same filter helper (TEST_PLAN RPT-05).

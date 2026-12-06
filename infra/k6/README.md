# Load tests (k6)

Phase 11 checks against **NFR-PERF-01**: p95 latency under 300 ms for reads and under 600 ms for
writes at 100 concurrent users, with under 1% failed requests. The thresholds live in `lib.js`;
k6 exits non-zero when one is missed.

Install k6 (https://grafana.com/docs/k6/latest/set-up/install-k6/), then run against **staging**,
never production:

| Script | What it does | Needs |
| --- | --- | --- |
| `public-site.js` | Anonymous visitors: CMS pages, menus, catalogue, states, the HTML shell | `BASE_URL` |
| `portal-reads.js` | A signed-in company browsing jobs, enquiries, invoices and notifications | `COMPANY_TOKEN` |
| `portal-writes.js` | Companies raising enquiries (creates records) | `COMPANY_TOKEN`, `SITE_ID`, `CATEGORY_ID`, `SKILL_ID` |

```sh
k6 run -e BASE_URL=https://staging.example.in infra/k6/public-site.js
# quick smoke: 10 users for 30 seconds
k6 run -e BASE_URL=http://localhost:3000 -e VUS=10 -e RAMP=10s -e STEADY=30s infra/k6/public-site.js
```

Notes
- Rate limits apply per IP. Sign-in and the public enquiry form are limited on purpose, so these
  scripts do not call them; load-test them from several machines if needed.
- Access tokens last 15 minutes. Keep authenticated runs within that or pass a fresh token.
- NFR-PERF-02 (matching over 50,000 providers) and NFR-PERF-04 (approving a 50-line proposal) are
  measured from the API logs and the match run's stored duration, not with k6. See
  `docs/handover/TEST_REPORT.md`.
- Record each run's summary (p95 per tag, failure rate) in `docs/handover/TEST_REPORT.md`.

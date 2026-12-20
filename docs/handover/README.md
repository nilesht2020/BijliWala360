# Handover pack

Everything the client's team needs to run, change and support the platform after handover
(requirement document §17, SRS §19.4). Start with the runbook.

| SRS §19.4 item | Where |
| --- | --- |
| Source code | This Git repository (`apps/api`, `apps/web`, `packages/contracts`, `infra`). Layout and conventions: root [README](../../README.md). |
| Index sync and data migration scripts | `pnpm --filter @bijliwala/api db:sync-indexes` (indexes from the schemas). One-off data migrations run as idempotent startup seeds and the `geo.backfill` job; see [RUNBOOK §Release](RUNBOOK.md#release-steps). Storage migration: `apps/api/scripts/upload-local-storage-to-mongo.mjs`. |
| API documentation | [docs/API.md](../API.md); live OpenAPI at `/api/docs` when `SWAGGER_ENABLED=true` (keep it off in production). |
| Environment documentation | [ENVIRONMENT.md](ENVIRONMENT.md) |
| Deployment scripts | `server.js` (single-process host), `infra/docker/*.Dockerfile`, `infra/nginx/web.conf`, `infra/compose/docker-compose.dev.yml`; procedure in [RUNBOOK](RUNBOOK.md). |
| Payment and third-party integration guides | [INTEGRATIONS.md](INTEGRATIONS.md) |
| Razorpay payment flow, step by step (registration fees) | [PAYMENT_GATEWAY_FLOW.md](PAYMENT_GATEWAY_FLOW.md) |
| Test reports | [TEST_REPORT.md](TEST_REPORT.md), [SECURITY_REVIEW.md](SECURITY_REVIEW.md), load tests in `infra/k6/` |
| Backup and restore runbook | [BACKUP_RESTORE.md](BACKUP_RESTORE.md) |
| Secure credentials handover | [CREDENTIALS_HANDOVER.md](CREDENTIALS_HANDOVER.md) |
| Recurring third-party costs | [THIRD_PARTY_COSTS.md](THIRD_PARTY_COSTS.md) |
| UAT scripts per role | [UAT_SCRIPTS.md](UAT_SCRIPTS.md) |
| Website pages: update and add pages (manual tests) | [../website/manual-test-guide.md](../website/manual-test-guide.md) |
| Builder / Contractor (company) flow (manual tests) | [../builder-contractor/manual-test-guide.md](../builder-contractor/manual-test-guide.md) |
| Role-based training | [TRAINING.md](TRAINING.md) |

Design documents: [SRS](../SRS.md), [ARCHITECTURE](../ARCHITECTURE.md), [DATABASE](../DATABASE.md),
[TEST_PLAN](../TEST_PLAN.md), [DEVELOPMENT_PLAN](../DEVELOPMENT_PLAN.md), manual checks in
[MANUAL_TESTING](../MANUAL_TESTING.md).

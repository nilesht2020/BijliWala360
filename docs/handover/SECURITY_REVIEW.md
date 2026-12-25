# Security review (Phase 11)

Review date: 2026-12-06. Scope: the API (`apps/api`), the web app (`apps/web`), `server.js` and
their dependencies. Method: OWASP ASVS 4.0 Level 2 checklist by chapter, an automated cross-tenant
(IDOR) sweep, a dependency audit and a log redaction check. An external penetration test before
launch is still recommended.

## Summary

| Area | Result |
| --- | --- |
| Cross-tenant access (IDOR) | **Pass.** 68 attempts (16 record endpoints probed by another company, a technician and a signed-out caller, and 10 staff endpoints probed by a company and a technician) on another company's enquiries, quotations, jobs, work orders, sites and invoices, plus staff endpoints: every one refused (401/403/404); lists never include another tenant's records. `apps/api/test/modules/tenant-isolation.int-spec.ts`. |
| Log redaction | **Fixed, then pass.** Found: the console SMS and WhatsApp adapters logged message bodies (including sign-in codes) in production. Bodies and template parameters are now logged only outside production, and emails are masked. The structured-log redaction list now also covers mobile, email, TOTP, MFA tokens, secrets, IFSC and the Razorpay signature header; signed tokens in URLs (invitation deep links, ad clicks) are masked. `apps/api/src/core/log-redaction.spec.ts`. |
| Dependencies | **84 advisories → 8.** Upgraded NestJS 11.1.6→11.2.12, Mongoose 8.18.0→8.24.12, AWS SDK 3.700→3.1185, Swagger 11.2→11.4.8, axios 1.7.9→1.22.0, React Router 6.28.1→6.30.6. Remaining 8 need major upgrades; see accepted risks. |
| Privacy (DPDP) | Consent history, self-service data export and erasure requests with a staff queue (SRS §10.4). |
| Configuration | `launch:check` lists unsafe production settings (test sign-in codes, test payment keys, console SMS…). Startup already refuses the worst ones. |

## ASVS Level 2 checklist (by chapter)

| Chapter | Status | Evidence / notes |
| --- | --- | --- |
| V1 Architecture | ✅ | Modular monolith; one shared contract package validates every request (Zod, `.strict()`); permissions declared per endpoint. ARCHITECTURE.md. |
| V2 Authentication | ✅ | Mobile OTP (attempt limit, cooldown, send limits per window) for companies, technicians, vendors and advertisers; staff use password (scrypt, N=2^15) **plus mandatory TOTP**; lockout after failed attempts (`auth.lockoutMinutes`). ⚠ Test shortcuts (`DEV_FIXED_OTP/TOTP`, `ALLOW_DEV_AUTH_IN_PRODUCTION`) are on the test site and must be removed before launch. |
| V3 Session management | ✅ | 15-minute access JWT; refresh token in an `httpOnly`, `secure`, `sameSite=strict` cookie, rotated on use, reuse revokes the whole family; suspension or a role change takes effect on the next request (`permVersion` checked on every request). |
| V4 Access control | ✅ | Deny by default (`@Public()` is explicit); permission + scope guard (PLATFORM / STATE / CITY / COMPANY / VENDOR / ADVERTISER); service-level tenant filters; separation of duties for allocation approval, offline payment verification, refunds and payroll (maker-checker). IDOR sweep above. |
| V5 Validation and encoding | ✅ | Zod schemas on every body and query (unknown fields rejected); 1 MB JSON limit; query operators cannot be injected because inputs are parsed into plain strings and numbers before any MongoDB query; React escapes output; CMS rich text is rendered from structured blocks, not raw HTML. |
| V6 Cryptography | ✅ | AES-256-GCM field encryption for bank and ID numbers with versioned keys; HMAC-SHA256 (peppered) for searchable hashes; secrets only in the environment. |
| V7 Errors and logging | ✅ | Uniform error envelope without stack traces; JSON logs with request ids; redaction (above); audit log of every administrative change with before/after (sensitive keys redacted). |
| V8 Data protection | ✅ | Masked identifiers in views and exports; provider contact details hidden from clients before confirmation; DPDP export excludes secrets and storage keys; erasure anonymises personal data and keeps financial and audit records. |
| V9 Communications | ⚠ | HTTPS is provided by the host (Hostinger / load balancer); HSTS from Helmet. Confirm TLS 1.2+ and a valid certificate on the production domain. |
| V10 Malicious code | ✅ | Lockfile with exact versions; dependency audit in the release steps. |
| V11 Business logic | ✅ | State machines in contracts; conditional updates and transactions for money and allocation; idempotency keys on money and allocation actions; amounts always computed on the server. |
| V12 Files | ⚠ | Uploads go to quarantine, are checked by magic bytes and ClamAV, then move to the clean area; downloads through short-lived authorised URLs; media served with `nosniff` and a sandbox CSP. ⚠ Scanning needs `SCANNER=clamav` with a reachable `clamd` in production (see RUNBOOK §1). |
| V13 API | ✅ | Versioned `/api/v1`; rate limits on sign-in, OTP, public forms, exports and privacy endpoints; webhook HMAC (Razorpay) and shared-token (delivery receipts) checks with timing-safe comparison; Swagger must be off in production. |
| V14 Configuration | ✅ | Helmet headers incl. CSP, `x-powered-by` off, `trust proxy` set; startup validation of the environment; production guards; `launch:check`. |

## Accepted risks (remaining audit findings)

| Package | Severity | Why accepted for now | Plan |
| --- | --- | --- | --- |
| `zod` 3.25 (memory use validating very large constrained arrays) | high | Request bodies are capped at 1 MB and array fields have maximum lengths. | Upgrade to Zod 4 after launch (touches every schema). |
| `react-router` 6.30 (open redirect via backslash or tab, ReDoS in `matchPath`, constructor injection in `deserializeErrors`) | high / moderate | The app has no user-controlled redirect targets, routes are static, and it does not use server-rendered data routers. | Migrate to React Router 7 after launch. |
| `uuid` (via bullmq, exceljs) | moderate | The vulnerable `buf` argument is not used. | Clears when those libraries update. |
| `glob` (via exceljs › archiver) | moderate | Only used internally when building XLSX files; no user-supplied patterns. | Clears when exceljs updates. |

Re-run `pnpm audit --prod` before each release; anything new and high must be fixed or added here.

## Website scripts (FR-CMS-05)

A Super Admin can add third-party code to public pages (Admin › Website › Scripts). Accepted risk, with these limits:

- Checked by role, not by a permission that could be granted to others. Every save is audited with the code before and after.
- Never served on the portals, sign-in or password pages. Moving between those and public pages loads a fresh document.
- Public pages with scripts use a per-response nonce with `'strict-dynamic'`; inline event handlers and `eval` stay blocked. Pages without scripts and all portals keep the strict default policy.
- Remaining risk: a malicious script on a public page could act for a visitor who is signed in. Only add trusted providers.
- Served by `server.js` only; the nginx setup in `infra/` does not add the scripts.

## Open items before launch

1. Remove the test sign-in shortcuts from the live environment (`launch:check` blocks them).
2. Production infrastructure: Redis + worker (`QUEUE_MODE=queue`) and ClamAV (`SCANNER=clamav`); shared Node hosting cannot run them.
3. External penetration test on staging (recommended before real payments).
4. Confirm TLS configuration and HSTS on the production domain.

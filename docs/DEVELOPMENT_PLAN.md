# Bijli Wala — Development Plan

| Field | Value |
|---|---|
| Version | 2.0 (Re-planned 2026-11-18 against the Bijli Wala requirement document) |
| Source | `docs/bijli wala .docx` (primary), docs/SRS.md v2.0, docs/ARCHITECTURE.md v0.2 |

## Approach (requirement document §19)
The requirement document asks for four things to be approved before development continues:
1. **UI/UX designs** for all dashboards, registration forms and website pages.
2. **A database ER diagram** of all tables and their relationships. Here that is the collection model in DATABASE.md, especially §15.
3. **Workflow diagrams** for employee registration, client booking, manpower deployment and advertising.
4. **A commercial proposal**: module-wise cost, timeline, hosting, API costs and annual maintenance.

The work is delivered **in phases**, but the database and architecture are designed for the **complete platform from day one**. The v2 collections, scopes and ledger books are already specified in DATABASE §15 and ARCHITECTURE §11, so later modules do not force a rebuild.

**Stack:** the existing React (Vite), NestJS and MongoDB stack is kept, not the document's Next.js and PostgreSQL recommendation (SRS §2.3, ARCHITECTURE T-17).

## Gap analysis vs `bijli wala .docx` (as of 2026-11-18)

| Requirement doc area | Already built (Phases 1–4) | Missing, and the phase that delivers it |
|---|---|---|
| §3 Employee registration and dashboard | OTP sign-up, six-step wizard (qualifications, experience, work preferences, emergency contact, declaration), Employee ID, derived employee statuses, zero-fee plans, skills, bank, documents, plan and fee payment, verification review (5A, 2026-12-04) | Work offers and My work (5), attendance, leave, complaints and performance (6) built 2026-12-05. Earnings tab (7, 2026-12-05). Geography-master city suggestions and PIN lookup in address forms built (9, 2026-12-06) |
| §3 Client registration and booking | Company signup and KYC, sites, team, extended requirement form with attachments, quotations (send, revise, accept, reject, revision request, clarification thread, PDF), jobs (5A, 2026-12-04) | Work orders and sign-off, assigned staff, daily operations, ratings and complaints built (5–6, 2026-12-05) |
| §3 Advertiser | Registration and approval, inventory, campaign wizard, review, online payment, scheduling, advertiser dashboard and analytics (8b, 2026-12-05) | Per-slot creative preview; city targeting; analytics data needs impression/click recording |
| §4 Super Admin | Users, custom roles, scoped assignments (platform, company, vendor), audit, settings, templates | Geography masters and CMS built (9, 2026-12-06). Departments, state and city scopes, extended reports built (10, 2026-12-06) |
| §5 Ad engine | Admin-managed engine (8a, 2026-11-29): placements, ads, approval, schedule, targeting, rotation, serving, click redirect, reports | Browser daily frequency cap. Impression and click recording built (2026-12-26); advertiser marketplace built (8b, 2026-12-05) |
| §6 Manpower operations | Jobs, work orders, matching, invitations, proposals, assignments, double-booking guard, replacements (5, 2026-12-05) | — (attendance-driven tracking built in 6) |
| §7 Attendance and payroll | Attendance, leave, corrections, no-show alerts, summaries (6, 2026-12-05); payroll runs, approval, payslips, vendor statements (7, 2026-12-05) | Statutory payroll rules beyond configured components; bank payout API |
| §8 Payments | Razorpay, webhooks, ledger and refunds for registration fees; invoices, client payments, refunds, reconciliation, ageing (7, 2026-12-05) | Settlement matching (advertiser payments built in 8b, 2026-12-05) |
| §9 Notifications | Templates, in-app inbox, preferences, console adapters | Built (9, 2026-12-06): HTTP SMS, WhatsApp Cloud API and SMTP adapters, web push, duty reminder. Provider accounts and DLT templates: launch step (setup guide in docs/handover/INTEGRATIONS.md, 2026-12-06) |
| §10 Website structure | Home, login, become-a-provider, request-a-quote, service pages | Built (9, 2026-12-06): CMS-driven pages for all of FR-WEB-01, portal sign-in pages, sitemap and robots (Advertise With Us and the advertiser portal built in 8b, 2026-12-05) |
| §13 Security | ASVS-style controls, MFA for admins, rate limits, IDOR guards, audit | Geo-scoped access and sensitive permission families built (10, 2026-12-06). Security review, IDOR sweep, log redaction, dependency upgrades and DPDP rights built (11, 2026-12-06); external penetration test before launch |
| §16 Acceptance | AC-01 to AC-09 built (AC-06 to AC-09 on 2026-12-05) | See SRS §19.3 |
| §17 Handover | Handover pack in docs/handover/ (11, 2026-12-06) | Handed over at sign-off with the credentials process |


## Context
`D:\Bijli Wala` is a new project with no git repository. It contains:
- `docs/SRS.md` v1.0: the requirements, with the Section 13 defaults accepted.
- `docs/ARCHITECTURE.md` v0.1: the proposed architecture. It covers the modular monolith (api and worker processes), the module map, the core infrastructure, the allocation concurrency design (§6.3), the payment flows (§6.5), the outbox, RBAC, the frontend structure, and the technical decisions T-01 to T-16.

The user wants a detailed implementation plan for building the platform described in the SRS. This plan sequences the work one module at a time, as the brief requires. Each module ships with: schemas and indexes, DTOs, services, controllers, authorisation, frontend screens, API integration, unit and integration tests, Swagger, and documentation.

There is no existing code to reuse. Everything below is new, and every module uses the shared core components defined in Phase 1.

---

## Progress

| Phase | Status | Notes |
|---|---|---|
| 0 Design docs | ✅ Done (2026-11-13) | SRS, ARCHITECTURE, DATABASE, API, DEVELOPMENT_PLAN, TEST_PLAN |
| 1 Foundation | ✅ Done (2026-11-13) | See "Phase 1 delivery notes" below |
| 2 Identity, access, platform | ✅ Done (2026-11-13) | See "Phase 2 delivery notes" below |
| 3 Catalogue & provider onboarding | ✅ Done (2026-11-13) | See "Phase 3 delivery notes" below |
| 4 Demand side | ✅ Done (2026-11-13) | See "Phase 4 delivery notes" below |
| Rename | ✅ Done (2026-11-18) | SkillConnect → Bijli Wala (packages `@bijliwala/*`, UI, messages, infra). Docs aligned to the requirement document. |
| 5A Requirement-doc catch-up | ✅ Done (2026-12-04) | See "Phase 5A delivery notes" below |
| 5 Allocation core + work orders | ✅ Done (2026-12-05) | See "Phase 5 delivery notes" below |
| 6 Execution | ✅ Done (2026-12-05) | See "Phase 6 delivery notes" below |
| 7 Finance + payroll | ✅ Done (2026-12-05) | See "Phase 7 delivery notes" below |
| 8a Ad management (admin-managed) | ✅ Done (2026-11-29); impression/click tracking added 2026-12-26 | Admin-managed ads, placements, campaigns, serving, reports. See `docs/ad-management/` and "Phase 8a delivery notes" |
| 8b Advertiser marketplace | ✅ Done (2026-12-05) | Advertisers, inventory, campaign wizard and review, payment, scheduling, advertiser portal. See "Phase 8b delivery notes" |
| 9 CMS, geography, public site, portals | ✅ Done (2026-12-06) | See "Phase 9 delivery notes" below |
| 10 Departments, scoped RBAC, reports | ✅ Done (2026-12-06) | See "Phase 10 delivery notes" below |
| 11 Hardening, UAT, launch, handover | ✅ Built (2026-12-06); launch steps open | See "Phase 11 delivery notes" below. UAT, staging load tests, production infrastructure and provider accounts remain |

### Phase 11 delivery notes (2026-12-06)
Everything that can be built and checked in the repository is done. The remaining launch steps need the client's accounts, staging and people, and are listed under "Open launch steps" below.

- **DPDP (SRS §10.4):** the privacy module (`modules/privacy`, contracts `privacy.ts`) with consent history, self-service JSON export and erasure requests, reviewed by staff with `privacy.manage` in **Admin › Privacy requests**. Every portal has a shield icon in the header that opens **Privacy and my data** (`routes/shared/privacy.tsx`). Erasure details: DATABASE §15.15. Endpoints: API §4.43.
  - Fixes made while finishing: the staff list now returns the standard paginated envelope; complete and reject return 200; a test enrolled an authenticator with a code from the future.
- **Security review:** `docs/handover/SECURITY_REVIEW.md` (OWASP ASVS L2 by chapter).
  - The IDOR sweep `tenant-isolation.int-spec.ts` makes 68 cross-tenant and cross-role attempts; all were refused.
  - **Log redaction fix:** the console SMS and WhatsApp adapters logged message bodies, including sign-in codes, in production. Bodies are now logged only outside production, emails are masked, the pino redaction list gained mobile, email, TOTP, MFA token, secret, IFSC and the Razorpay signature header, and signed URL tokens are masked.
  - **Dependency audit:** 84 advisories down to 8. Upgraded NestJS 11.2.12, Mongoose 8.24.12, AWS SDK 3.1185, Swagger 11.4.8, axios 1.22.0 and React Router 6.30.6. The 8 left need Zod 4 or React Router 7 (accepted risks with mitigations; plan after launch).
- **Accessibility:** axe-core runs in the Vitest page tests (`a11y.test.tsx`, WCAG 2.1 A/AA, colour contrast excluded in jsdom).
  - Deviation: the plan said axe in Playwright. Playwright is not installed, so the browser pass with colour contrast moves to UAT.
- **Load tests:** k6 scripts in `infra/k6/` with the NFR-PERF-01 thresholds (public site, portal reads, portal writes). They have not been run yet; they need staging.
- **Backup and restore:** `scripts/backup-db.mjs` and `scripts/restore-db.mjs` (also `db:backup` and `db:restore`). The backup is gzipped canonical EJSON per collection plus a manifest, and includes GridFS files. Restore checks `--confirm`, refuses non-empty collections without `--drop` and compares counts.
  - `scripts/backup-drill.mjs` passed every check on 2026-12-06. The runbook also covers Atlas Cloud Backup.
- **Release tooling:**
  - `launch:check` (`core/config/launch-readiness.ts`) lists blockers and warnings for go-live: test sign-in shortcuts, test Razorpay keys, console SMS, local storage, no scanner and a local base URL.
  - `scripts/seed-uat.mjs` seeds the UAT cast through the API and refuses non-staging hosts.
- **Public site polish:** CMS images decode asynchronously (they already lazy-load and are cached for a year). SEO tags, sitemap and robots were built in Phase 9.
- **Handover pack:** `docs/handover/`, with README, RUNBOOK, ENVIRONMENT, INTEGRATIONS, BACKUP_RESTORE, SECURITY_REVIEW, TEST_REPORT, UAT_SCRIPTS, TRAINING, THIRD_PARTY_COSTS and CREDENTIALS_HANDOVER.
- **Tests:** API `privacy.int-spec.ts` (4), `tenant-isolation.int-spec.ts` (2), `log-redaction.spec.ts` (5), `launch-readiness.spec.ts` (4); web `privacy.test.tsx` (3), `a11y.test.tsx` (4). Totals: see TEST_REPORT.
- **Open launch steps (need the client or staging):**
  - Remove the test sign-in shortcuts on the live host.
  - Production infrastructure: Redis plus the worker, and ClamAV. Shared Node hosting cannot run them.
  - Razorpay live keys and webhook.
  - DLT templates and SMS gateway, approved WhatsApp templates, SMTP.
  - Run the UAT scripts and k6 on staging.
  - An external penetration test.
  - Training sessions.
  - The credentials handover.
- **Still not built (carried over):**
  - Browser daily frequency cap for ads (view and click recording was built on 2026-12-26).
  - Vendor worker logins (T-10).
  - Vendor plan upgrades.
  - Razorpay settlement matching.
  - Complaint links to payments and invoices.
  - Per-list location tests (RPT-05).

### Phase 10 delivery notes (2026-12-06)
- **Departments (FR-DEP-01):** `departments` in `modules/users/departments.ts`, `packages/contracts/src/departments.ts`.
  - The ten requirement-document departments are seeded with starting role templates. Staff with `department.manage` can create, edit (with `If-Match`), deactivate and delete departments. Deletion is refused with 409 while a department has members; the seeded ones cannot be deleted.
  - Admin users belong to one or more departments (`users.departmentIds`).
  - "Apply department roles" grants every template role to a user in one transaction, either platform-wide or limited to one state or city.
  - Admin screens: a **Departments** page, plus membership and an apply-roles card on the user detail page.
- **State and city scopes (FR-DEP-02, FR-DEP-05, FR-GEO-02):**
  - Role assignments can be scoped `STATE` or `CITY`. Only seven location-scopable permissions survive in such an assignment (SRS §18.6).
  - `GeoScopeService` turns the caller's areas into query filters.
  - The admin professionals, vendors, companies, enquiries, jobs and work-orders lists and details, all reports and the dashboard KPIs use it. A detail page outside the caller's area returns 404.
  - Any route not marked `@GeoScoped()` refuses a location-limited permission, so new routes are closed by default.
  - The permission cache key moved to `acl2:` because the cached shape gained `geo`.
- **Sensitive permissions (FR-DEP-03):** contracts group the finance, document and export permissions (`SENSITIVE_PERMISSION_GROUPS`). The role editor flags them. Financial reports need their finance permission on top of `report.read`.
- **Users (FR-SAU-02):** the user list filters by role, department, state and city. Assignments show a location label (for example "Pune, Maharashtra").
- **Reports (FR-RPT-01 to FR-RPT-14):** `modules/reports`, `packages/contracts/src/reports.ts`.
  - There are 14 read-only reports with one filter: dates, company, category, state, city, provider type and grouping.
  - Results carry columns, totals, a truncation flag and a chart hint.
  - Exports (CSV or XLSX) are queued in `report_exports` and built by the `reports.export` job under the requester's access at run time. Files are stored through the storage driver and downloaded by a short-lived link, owner only.
  - A five-minute tick re-queues stuck exports and expires files after `report.exportRetentionDays`.
  - Admin **Reports** hub (`/admin/reports`): grouped report list, filters kept in the URL, a single-measure bar chart with a measure picker, a table with totals, export buttons and recent exports.
  - The admin dashboard gains live KPI tiles (`/admin/dashboard/kpis`).
- **Deviations:**
  - Departments are not an assignment scope (SRS §18.6).
  - A location scope holds one state or city, not a list.
  - Location-only admins cannot create enquiries or use allocation, execution or finance routes.
  - Website leads are placed by their typed city name.
  - KPI tiles are on the admin dashboard only; the company, provider and advertiser dashboards already show their own live figures (Phase 9 check).
  - Exports are kept as records marked `EXPIRED`, not TTL-deleted.
- **Follow-ups:**
  - Add a per-list location test for professionals, vendors, enquiries, jobs and work orders (TEST_PLAN RPT-05).
  - Link professionals' preferred states and cities to the masters (carried over from Phase 9).
  - ~~The advertising report shows zero impressions and clicks until ad tracking is built.~~ Built 2026-12-26.
  - Run `db:sync-indexes` on deploy for `departments`, `report_exports` and the new assignment and user indexes.
- **Tests:**
  - API: `test/modules/departments-reports.int-spec.ts` (11) and `src/modules/phase10-units.spec.ts`.
  - Web: `src/routes/admin/reports.test.tsx` (5).
  - Totals on 2026-12-06: API 570 passed (3 todo), contracts 160, web 137.

### Phase 9 delivery notes (2026-12-06)
- **Geography (FR-GEO-01, FR-GEO-03):** `modules/geography`, `packages/contracts/src/geography.ts`.
  - Collections `states`, `districts`, `cities` (2dsphere location, slug unique per state) and `pin_codes`. Seeded on start from a versioned dataset (`GEO_SEED_VERSION` 2026.12-1): all 36 states and UTs with GST codes and about 130 major cities with district, PIN and coordinates.
  - CSV import (`state_gst_code,district,city,pin_code,lat,lng`, up to 20,000 rows) with a dry run, row-level errors and idempotent upserts.
  - Public lookups (`/public/geo/*`, cached one hour). Admin CRUD under `/admin/geo` (`geo.manage`) and the admin **Locations** page.
  - Addresses gain optional `stateId`, `districtId` and `cityId`. Address forms suggest cities of the chosen state and fill the state from a known PIN code. A daily `geo.backfill` job links existing company, site, professional, vendor and advertiser addresses; unresolvable ones are marked and skipped.
- **CMS (FR-CMS-01..03):** `modules/cms`, `packages/contracts/src/cms.ts`.
  - `cms_pages` with separate draft and published content, `cms_page_versions` (one per publish, restorable), `cms_menus` (header, footer, footer legal) and `cms_media` (upload intent → PUT → complete, checked for type, size, dimensions and viruses, then served same-origin).
  - Ten block types: hero, rich text (allowlist sanitiser on save and on render), card grid, FAQ, CTA, image, ad slot, category list, city list and embeds (request-a-quote form, technician/vendor/advertiser sign-up, contact details).
  - Publish checks that referenced images are ready and that city pages have a city; publish, unpublish and restore are audited and write outbox events. Seeded pages linked from the site cannot be renamed or deleted. `cms.manage` edits drafts; `cms.publish` publishes. New role `CMS_EDITOR` (`cms.manage` only).
  - Admin **Website** section: pages list, block editor with preview, history and restore; menus editor; media library.
- **Public site (FR-WEB-01):** every FR-WEB-01 page is seeded as a CMS page (about, services and the six trade pages, industries, locations and six city pages, hire manpower, register as technician / vendor, advertiser registration, contact, FAQs, privacy, terms). Any public path without a coded route renders the published CMS page or "Page not found". Header and footer come from the CMS menus. The coded home and `/services/:slug` pages stay, and a published CMS page at the same path replaces them (home is seeded as an unpublished draft so the designed home stays live). SEO: see ARCHITECTURE T-24.
- **Portals (FR-WEB-02):** `/login/employee`, `/login/client`, `/login/vendor` and `/login/advertiser` with a portal switcher and an Admin link; sign-up on a portal page is limited to that portal's account type. Dashboards were checked against live data (AC-21).
- **Notifications (requirement document §9):**
  - Real adapters: generic HTTP SMS gateway (URL template with DLT template id and sender), Meta WhatsApp Cloud API (template messages) and SMTP email (465 TLS, 587 STARTTLS). Each is selected by env and falls back to the console adapter. See `.env.example`.
  - Web push: `push_subscriptions`, subscribe/unsubscribe endpoints, a service worker (`apps/web/public/sw.js`) and a browser toggle on the notifications page. Keys from `apps/api/scripts/generate-vapid-keys.mjs`. Dead subscriptions (404/410, or 5 failures) are removed.
  - New `assignment.duty_reminder`: an hourly job after `notification.dutyReminderHour` (18:00 IST) reminds staff of tomorrow's duty, once per assignment and day, skipping people on leave.
- **Deviations:**
  - No Chromium prerender (ARCHITECTURE T-24).
  - Media is served from the API with a one-year immutable cache, not a CDN bucket.
  - FR-GEO-02 (city managers and HR by location) needs state and city scopes, so it moves to Phase 10.
  - Address forms keep a free-text city with suggestions instead of strict cascading selects, so unknown towns can still be entered.
- **Follow-ups:**
  - Load the full India Post PIN dataset through the CSV import before launch.
  - Set the SMS, WhatsApp, SMTP and VAPID variables on Hostinger, and register DLT templates with the SMS provider.
  - Run `db:sync-indexes` on deploy for the new collections.
  - Professionals' preferred states and cities are still free text; link them to the masters with the Phase 10 location scopes.
- **Tests:**
  - API: `test/modules/cms-geography.int-spec.ts` (9), `test/modules/push.int-spec.ts` (2), the duty reminder in `test/modules/execution.int-spec.ts`, and `src/modules/phase9-units.spec.ts` (CSV parser, SEO rendering, sitemap, web-push crypto, SMS URL and MIME builders).
  - Contracts: `src/cms.spec.ts` (sanitiser, safe links, slugs, blocks).
  - Web: `src/routes/cms.test.tsx` (CMS page rendering and sanitising, CMS menus, not found, coded home fallback, vendor portal sign-in, draft save with If-Match, publish permission, menu link validation, hidden nav, locations and CSV check).
  - Totals on 2026-12-06: API 547 passed (3 todo), contracts 156, web 132.

### Phase 8b delivery notes (2026-12-05)
- **Delivered:** the third-party advertiser marketplace (SRS §17.1–17.3, FR-CAMP-05/06/07), built on the 8a engine. Code is in `apps/api/src/modules/ads/marketplace`, `packages/contracts/src/advertisers.ts`, `apps/web/src/routes/advertiser`, `apps/web/src/routes/admin/ads/marketplace.tsx` and `apps/web/src/routes/public/advertise.tsx`.
  - **Advertisers (8.1):** OTP sign-up as `ADVERTISER`, then a business profile (`PENDING`). Staff approve, reject (with a reason), suspend or reactivate. A rejected advertiser re-applies by saving the profile. The legal name is locked after approval. Product categories are managed by staff. Roles: `ADVERTISER_ADMIN` (profile, campaigns, billing) and `ADVERTISER_USER` (campaigns). `AD_ADMIN` reviews advertisers and `AD_ANALYST` reads them.
  - **Inventory and packages (8.2):** each placement has a daily booking capacity (`dailyCapacity`, default `ads.marketplace.defaultDailyCapacity`) and packages can be **exclusive**. `ad_slot_inventory` reserves each day with a conditional `$inc`. Days are reserved at approval and released on rejection, lapse, stop, expiry or budget exhaustion. Two approvals racing for the last booking: exactly one wins (`AD_INVENTORY_UNAVAILABLE`).
  - **Campaigns (8.3):** a five-step advertiser wizard (details → package and dates with live availability → states and devices → desktop/mobile creative upload through the checked asset pipeline → review with price). The package terms and price are frozen at save. Staff review (`ad.approve`: start review, approve, ask for changes with a note, reject) and operations (`ad.publish`: pause, resume, stop).
  - **Payment and scheduling (8.4):** after approval the days are held for `ads.marketplace.paymentHoldHours` (72). Razorpay order and checkout verification; **only the webhook** settles payment (FR-CAMP-05). On settlement, in one transaction: GST invoice (own series, PDF), balanced `ADVERTISING` ledger entries, advertiser `ACTIVE`, and an 8a `ad_campaigns` record with its ads so the serving engine is unchanged. A payment that arrives after the hold lapsed is kept with `needsRefund`. Refunds need two people (`refund.request`, then `refund.approve` by someone else). A one-minute scheduler job (`ads.marketplace.tick`) lapses unpaid holds, starts campaigns on their start date, expires them after the end date, and stops CPC/CPM campaigns when their prepaid budget is spent.
  - **Analytics (8.5, advertiser side):** dashboard and per-campaign impressions, clicks, CTR, spend and remaining budget, by day, placement and device. These read the 8a event store, filled since tracking was built on 2026-12-26.
  - **Screens:** the public "Advertise With Us" page (`/advertise`, live price list) and `/login?as=ADVERTISER`. The advertiser portal (`/advertiser`: dashboard and registration, campaigns, wizard, campaign detail with pay, pause and resume, billing with invoices, profile). Admin: Advertisers, Product categories, Advertiser campaigns (review), Inventory, Ad payments and refunds. A "bookings per day" field on placements and an "exclusive" option on packages.
- **Fixes made while finishing (2026-12-05):** `webhook_events.domain` now accepts `ADVERTISING` (advertising webhooks failed validation before). A paused campaign that had already gone live resumes to `ACTIVE` regardless of the clock. Tests now expect the repo-wide statuses (400 `VALIDATION_FAILED`, 422 `INVALID_STATE_TRANSITION`).
- **Deviations:**
  - Creatives are not reviewed separately from the campaign. Staff review the campaign with its creative, and a change request sends the whole campaign back.
  - No per-slot preview renderer (FR-CAMP-03). The wizard and review screens show the uploaded images with their real sizes.
  - Location targeting is by state only (no city). The visitor's state comes from the page context, so state-targeted ads show only where a page supplies it.
  - There is no priority control for advertiser campaigns yet. They run on the 8a engine at default priority.
- **Follow-ups:**
  - ~~Impression and click recording (8a step 7).~~ Built 2026-12-26; spend, CPC/CPM budget exhaustion and advertiser analytics now use real events.
  - The admin advertising revenue report (Phase 10 reports).
  - Run `db:sync-indexes` on deploy for the new unique and partial indexes.
- **Tests:**
  - API: `test/modules/ads-marketplace.int-spec.ts` (5 scenarios, below) and `src/modules/ads/marketplace/domain.spec.ts` (state machine, inventory, GST and refund split).
  - Web: `src/routes/advertiser/advertiser.test.tsx` (registration, pay with idempotency, billing permission hidden, staff review and a permission-hidden review).

### Phase 7 delivery notes (2026-12-05)
Business finance and payroll are built: invoices from milestones or approved attendance, client payments online and offline with allocations and refunds, reconciliation, receivables ageing and payroll (AC-10, AC-11). Finance lives in `modules/finance` (`FinanceOpsModule`); payroll in `modules/payroll`. Both reuse the global gateway, webhook ingestion and ledger from the registration payments work.

- **Invoices** (FR-INVC-01..05, FR-BIL-01..03).
  - A draft is generated for a job either from a quotation milestone (`ADVANCE` or a milestone label; the percentage of each quotation line) or from **company-confirmed attendance** in a period, priced per position from the bill rate: day rates per day, month rates per `billing.monthDays`, hour rates per worked hour, fixed-price lines in proportion to days, and overtime at `billing.overtimeMultiplierBp`.
  - Attendance days are reserved with `attendance_records.billedInvoiceId` in the same transaction as the draft (conditional on not already billed), so a day is billed once. Discarding a draft or voiding an unpaid invoice releases them. One active invoice per job milestone (unique index).
  - A billing run creates the attendance drafts for every job with billable days in a period (optionally one company).
  - Issuing assigns the next gap-free number (`invoice.prefix`/FY/000001 from the `invoice:<FY>` counter inside the issue transaction), sets the due date from the company's credit days, posts Dr receivable / Cr revenue and GST output, and notifies the company. GST split (CGST+SGST or IGST) by the supplier and place-of-supply states; totals round to the rupee with an explicit round-off.
  - Credit notes (`creditNote.prefix`, own sequence) reduce the balance, never below zero, with a reversing ledger entry. PDFs are rendered on demand with the built-in PDF writer (not Playwright, see ARCHITECTURE T-12).
  - Every 6 hours, issued invoices past due turn `OVERDUE` and reminders go out `invoice.reminderDaysBeforeDue` days before and every `invoice.reminderEveryDaysOverdue` days after the due date.
- **Client payments** (FR-BPAY-01..09).
  - Online: the server sets the amount from the chosen invoices' balance (never more), creates a Razorpay order, verifies the checkout signature (`PENDING_CONFIRMATION`) and settles only from the webhook (`notes.domain = BUSINESS`). Duplicate or late events change nothing; the captured amount must equal the order amount.
  - Offline: company users or finance record NEFT/RTGS/IMPS/UPI/cheque/cash with a proof document (company-owned or, for staff, `PLATFORM`-owned). Duplicate references (normalised reference + bank) are refused (`DUPLICATE_PAYMENT_REFERENCE`). Verification is maker-checker; cheques go `RECEIVED → DEPOSITED → CLEARED / BOUNCED`, and clearing applies the money.
  - Applied money is allocated to the chosen invoices, else oldest due first; the rest stays **unapplied**. Allocations are explicit records; finance can allocate unapplied money later or reverse an allocation (the invoice reopens).
  - Ledger: Dr gateway clearing or bank / Cr receivable and Cr unapplied cash.
- **Refunds** (FR-RFD-01..05): refunds come out of **unapplied** money only, capped atomically. Up to `refund.secondApprovalThresholdPaise` they are approved on request; above it a second person approves. Online refunds go through Razorpay and settle from the refund webhooks; offline ones are completed with a bank reference.
- **Reconciliation** (FR-REC-01..05).
  - Gateway: compares Razorpay payments for a period with both business and registration payments (separate books, one view). Results: matched, missing locally, missing at the gateway, amount mismatch, status mismatch. Runs daily for the previous day and on demand.
  - Bank: upload a CSV or XLSX (`BANK_STATEMENT` document type), map its columns and date format; credits auto-match verified offline payments by reference, else by a unique amount within `reconciliation.dateToleranceDays`. Statement lines are de-duplicated on the raw row, so re-importing adds nothing.
  - Exceptions are matched manually or resolved with a note. Receivables ageing (current, 1–30, 31–60, 61–90, 90+) and unapplied payments.
- **Payroll** (FR-PAY-01..06, BR-FIN-06).
  - A run takes approved (company-confirmed) attendance in a period that no run has paid, reserving each day with `payrollRunId` in the same transaction (a concurrent second run fails), and computes one line per person and payee. Wages come from the assignment's pay rate and unit only (`payrollViewsByIds` projection; a unit test fails the build if payroll code mentions bill rates).
  - Pay: day rate × days; month rate / `payroll.monthDays` × days; hour rate × worked hours; overtime at `payroll.overtimeMultiplierBp`; then the configured `payroll.components` (allowances and deductions, per day or % of wage; deductions capped at gross).
  - Vendor workers' lines are payable to the vendor (FR-PAY-04), with a per-worker statement for the vendor.
  - Approval by someone other than the preparer posts the `PAYROLL` book (Dr wages expense / Cr wages payable and deductions). Lines are marked paid with a date and bank reference (Dr wages payable / Cr bank), held or released; the run becomes partially paid or paid. Cancelling a calculated run releases its days.
  - Payslip PDF; payees see lines only once the run is approved.
- **New roles and permissions:** `payroll.read`, `payroll.prepare`, `payroll.approve`, `payroll.pay`; system roles `PAYROLL_ADMIN` and `PAYROLL_APPROVER`. Finance Admins gain `job.read`, `payroll.read` and `document.upload` (proofs and statements).
- **New settings:** `payment.prefix`, `reconciliation.prefix`, `payroll.prefix`, `invoice.reminderDaysBeforeDue`, `invoice.reminderEveryDaysOverdue`, `billing.monthDays`, `billing.overtimeMultiplierBp`, `reconciliation.dateToleranceDays`, `payroll.monthDays`, `payroll.overtimeMultiplierBp`, `payroll.components`. **New error codes:** `NOTHING_TO_BILL`, `INVOICE_LOCKED`, `STATEMENT_UNREADABLE`, `NOTHING_TO_PAY`, `PAYROLL_NOT_APPROVED` (422), `ATTENDANCE_ALREADY_PAID` (409).
- **Notifications:** `invoice.issued`, `invoice.due_soon`, `invoice.overdue`, `payment.received`, `payment.awaiting_verification` (admins), `payroll.paid`.
- **Scheduled jobs:** `invoices.overdue` (6 h), `reconciliation.daily` (6 h, idempotent per day).
- **Web.** Company: Invoices (choose and pay online, or record a bank transfer/cheque with proof), invoice detail with PDF, Payments history. Admin: Invoices (billing run, filters), invoice detail (issue, edit draft, credit note, void, record payment, PDF), job **Invoices** tab, Client payments (verification queue, cheque steps, allocations, refunds with second approval), Receivables (ageing, unapplied), Reconciliation (Razorpay run, statement import with column mapping, exceptions), Payroll (calculate, approve, mark paid, hold, payslips). Provider: Earnings (professionals) or Payroll statement (vendors). The existing registration-fee finance page is now labelled "Registration fees".
- **Other fixes:** the dashboard's "Jobs to staff" queue now needs `allocation.propose` (Finance Admins' new `job.read` made it appear for them). File sniffing recognises CSV and XLSX; document-type seeding now adds new owner types to existing databases.
- **Tests:** API unit `finance-units.spec.ts` (GST split and round-off, credit-note tax, attendance billing per unit, FIFO allocation, ageing, CSV/amount/date parsing, bank matching, wage and component calculation, the no-bill-rate guard); API integration `finance.int-spec.ts` (6 scenarios: attendance and milestone invoices with gap-free numbers, ledger, tenant isolation and credit notes; online payment settled once by duplicate webhooks and a late failure, gateway reconciliation with a planted mismatch; offline payments with maker-checker, duplicate references, allocation, refund cap, allocation reversal and bank-statement import; second refund approver; payroll from wage rates with approval, payment, payslip and earnings; concurrent payroll runs); web `routes/company/finance.test.tsx` (3). Totals at delivery: API 506 passed (3 todo), web 117, contracts 127.
- **Deviations and follow-ups:**
  - Overtime is billed and paid from recorded overtime minutes at a flat multiplier; statutory rules (PF/ESI slabs) are expressed as configured components only.
  - Payroll payouts are recorded manually (bank reference); no bank payout API.
  - Razorpay settlement (payout) matching is not built; gateway reconciliation matches payments.
  - Vendor bills for vendor workers are represented by payroll lines payable to the vendor, not a separate vendor-invoice document.
  - Complaint links to payments and invoices are still not built.

### Phase 6 delivery notes (2026-12-05)
Execution is built in one module, `modules/execution`: attendance, complaints, ratings and performance, leave and the client's daily operations view (AC-09).

- **Attendance** (FR-ATT-01..07, FR-EMP-04).
  - One `attendance_records` row per assignment and **shift date** (the date the shift starts, in the site's time zone), so a night shift's check-in after midnight belongs to the previous day.
  - Check-in (🔁) uses server time and either GPS (distance to the site; outside the geofence is flagged, never blocked) or the **rotating site code** shown as a QR on the site (FR-PRJ-04 v2). The code is an HMAC of the site and a time window (`attendance.siteCodeRotateSeconds`, current or previous window accepted); the QR encodes `/provider/check-in?site=…&code=…`, so scanning it with the phone camera opens check-in. An optional selfie uses the new `ATTENDANCE_SELFIE` document type.
  - `late` when the check-in is more than `attendance.lateAfterMinutes` after the shift start. Check-out (🔁) within `attendance.checkOutWindowHours` computes worked and overtime minutes.
  - The first check-in moves the assignment `CONFIRMED → ACTIVE` and a staffed job to `IN_PROGRESS` (FR-ASG-02, FR-PRJ-03). Approved leave refuses check-in (`ON_LEAVE`); a day off returns `NOT_SCHEDULED_TODAY`.
  - Vendor admins mark proxy attendance for workers (🔁, tagged `PROXY`, past or today only).
  - Companies confirm or dispute a day (`attendance.review`), or confirm all present at once. A dispute opens a complaint in the same transaction (FR-ATT-04).
  - Providers ask for a correction; admins correct with a reason (before/after kept on the record and audited). Paid days (`payrollRunId`, Phase 7) cannot change.
  - No-show sweep every 5 minutes: a live assignment due today with no check-in after `attendance.noShowGraceMinutes` gets a no-show placeholder (once, by the unique index) and alerts Ops and the provider. A later check-in fills the placeholder.
  - `GET /admin/attendance/summary` gives scheduled, present, confirmed, disputed, no-show and late days plus worked and overtime minutes per assignment; it is the input for attendance billing in Phase 7.
  - Raw GPS coordinates are shown to admins only; others see the distance and the geofence flag.
- **Daily operations** (FR-PRJ-04): per date, every live assignment with its state (present, late, checked out, absent, on leave, not yet due, day off), totals, attendance awaiting the company's approval, disputes and open cancellation requests. Company page `/company/operations` with the site QR; admin job tab "Attendance" with the board and a period summary.
- **Complaints** (FR-CMPL-01..04): raised by companies, providers or admins on a job, assignment or attendance day the user can see (others get 404). The target party is derived (company → the assigned person; provider → the company). SLA from `complaint.slaHours`; a 15-minute job escalates breached complaints (level +1, Ops alerted, Super Admins from level 2, clock restarted). Admin start, assign, reply, internal notes (never shown to the raiser), resolve with an outcome, close; the raiser can reopen a resolved complaint. Payment and invoice references wait for Phase 7.
- **Ratings and performance** (FR-PERF-01/02): the company rates a completed assignment once (1–5 stars). The score uses `performance.weights` over rating, attendance reliability, no-shows, valid complaints and approved provider cancellations, with neutral values for people without history. It is recomputed nightly and right after a rating, written onto professionals, workers (new `performance` field) and vendors, and kept in `performance_snapshots` (one year). Matching now uses worker ratings too. Provider home shows the score.
- **Leave** (FR-EMP-03): professionals request leave for themselves, vendor admins for a worker; overlapping requests are refused (`LEAVE_OVERLAP`). Admins approve or reject, and see the live assignments the leave clashes with so they can replace the person. Approved leave blocks matching (new exclusion `ON_LEAVE`, never overridable), allocation validation and check-in, and shows in daily operations.
- **System role permissions (fix for existing databases):** system roles were seeded with `$setOnInsert` only, so a database created before a phase never received that phase's new permissions (for example Phase 5's `work_order.sign` for Company Admins on the live database). Seeding now adds newly introduced permissions once and remembers them in `roles.seededPermissions`, so a permission a Super Admin removes later is not re-added. Affected users' `permVersion` is bumped so the change applies at once.
- **New settings:** `attendance.lateAfterMinutes`, `attendance.siteCodeRotateSeconds`, `attendance.checkOutWindowHours`, `complaint.prefix`, `performance.weights`. **New error codes:** `NOT_SCHEDULED_TODAY`, `ON_LEAVE`, `SITE_CODE_INVALID`, `ATTENDANCE_ALREADY_REVIEWED`, `RATING_EXISTS` (409), `ASSIGNMENT_NOT_COMPLETED`, `LEAVE_OVERLAP` (409).
- **Scheduled jobs:** `attendance.no_show` (5 min), `complaints.sla` (15 min), `performance.recompute` (daily).
- **Web.** Provider: check-in/out card on each assignment (GPS, site code, optional selfie; vendors get proxy entry), attendance history with correction requests, QR check-in page, Leave, Complaints, performance card on Home. Company: Daily operations with confirm/dispute and the site QR, Complaints, ratings on Assigned staff, job page links. Admin: Attendance (corrections and requests), Leave queue, Complaints queue with SLA countdown and detail, job Attendance tab.
- **Tests:** API unit `execution-units.spec.ts` (shift date across midnight, lateness, worked/overtime, site codes, performance score); API integration `execution.int-spec.ts` (8 scenarios: check-in/out lifecycle with geofence, idempotent replay, activation and job start, confirm and dispute → complaint, summary; site code; no-show sweep and late fill; vendor proxy; corrections; leave end to end with matching and check-in blocks; complaint lifecycle with internal notes, SLA escalation and tenant isolation; rating and performance incl. valid complaint), shared fixtures in `test/support/allocation-fixtures.ts`; `users-rbac.int-spec.ts` covers the role-permission migration; web `routes/execution.test.tsx` (6). Totals at delivery: API 489 passed (3 todo), web 114, contracts 116.
- **Test infrastructure:** the web Vitest run is capped at 4 workers; with 14 jsdom files, 8 parallel workers made cold lazy-route loads exceed their waits.
- **Deviations and follow-ups:**
  - Complaint attachments are accepted by the API (documents the user can read) but the forms do not offer uploads yet.
  - Overtime is counted against the shift length; overtime rules and pay are Phase 7 (payroll).
  - Vendor worker logins (T-10) are still not built, so vendors mark proxy attendance.
  - The no-show sweep alerts; it does not change the assignment to `NO_SHOW` (an admin decides, as before).

### Phase 5 delivery notes (2026-12-05)
The full allocation lifecycle (SRS §6.1, stages 1–11) now runs end to end, from an accepted quotation to confirmed assignments, with the three concurrency guards of ARCHITECTURE §6.3 enforced in the database.

- **5.0 Work orders** (`modules/work-orders`, FR-WO-01..04, AC-06).
  - Accepting a quotation creates the job **and** a `DRAFT` work order in the same transaction. The order snapshots the lines (billing rate, headcount, duty hours from the shift), the contract period, payment terms and a tax summary. `QuotationAcceptResult` now also returns `workOrderId` and `workOrderNo`.
  - Admin: edit terms while `DRAFT` (`If-Match` on `rev`), issue (🔁, renders the PDF), amend (version n+1 supersedes the current one, which becomes `AMENDED`), cancel. `POST /admin/jobs/:jobId/work-order` creates a draft from the job for manual jobs and jobs accepted before Phase 5.
  - Company: list and view (drafts hidden), PDF, and sign (🔁, `work_order.sign`, Company Admin), which records the signer's name, designation, user, time, IP and user agent.
  - BR-WO-01: proposal approval requires the job's current work order to be `CLIENT_SIGNED` or `ACTIVE` (`WORK_ORDER_NOT_SIGNED`). The first approval moves it to `ACTIVE`; job completion moves it to `COMPLETED`.
  - Version semantics follow quotations: `version` is the amendment number and `rev` the concurrency token (DATABASE §15.4 left this ambiguous).
- **5.1 Commitments and assignments** (`modules/allocation`).
  - `commitments` (`HELD → CONFIRMED → RELEASED`) with a pure `overlaps()` that handles weekdays, excluded dates and shifts crossing midnight. Every hold or confirmation first bumps `persons.scheduleVersion` (`PersonsService.lockSchedules`), so concurrent scheduling of one person conflicts and is retried.
  - `assignments` with a partial unique index (one live assignment per person per job). Admin cancel, complete and no-show release the commitment and (except completion) free the position place, moving a staffed job back to `PARTIALLY_STAFFED`.
  - `assignment_change_requests`: providers ask to cancel (FR-ASG-05); an admin approves (cancels the assignment, audited with a reliability flag for Phase 6) or declines.
  - Views per audience (FR-ASG-03): providers get the site address and contact (mobile per `assignment.revealSiteContactToProvider`) and their pay rate; companies get name, skill, experience and a verified badge (mobile per `assignment.revealMobileToCompany`), never rates.
  - FR-VWK-06: a vendor worker with a live assignment that has not ended cannot be deactivated (`WORKER_HAS_FUTURE_ASSIGNMENTS`).
- **5.2 Matching** (FR-MAT-01..06). `$geoNear` over professionals' service locations and vendors' operating locations, filtered by status, matchability and verified skill; then distance against the provider's own radius, experience, required certificates valid through the job end, the `availableForWork` flag, the weekly calendar and blocked dates, overlapping commitments and the company's block list. A pure `score()` uses `matching.weights`. Vendors are ranked by their best eligible worker and show the eligible worker count. Runs are stored in `match_runs` with inputs, the weights' config version, candidates with breakdowns and exclusions with reasons. Overrides need a justification and are allowed only for the rules in `matching.overridableRules` (never calendar, availability, commitment, block or documents). The first run moves an `OPEN` job to `MATCHING`.
- **5.3 Invitations** (FR-INV-01..10). Bulk send from a match run (🔁, one active invitation per provider per position by partial unique index, skipped ones reported). Messages carry a signed deep link (`/api/v1/i/:token`, HMAC, expires at the deadline). The provider view hides the company's rates and exact address. Responses are `PUT` with an Idempotency-Key, append a version (an identical answer is a no-op), record an availability snapshot, and are conditional on the deadline, status and `lockedByProposal`. Vendors offer a headcount (at most their eligible, free workers) and may name workers. Withdraw, and a 5-minute expiry job for unanswered invitations past their deadline. **The invitations service has no path to assignments or commitments**; a unit test checks the imports.
- **5.4 Allocation proposals** (FR-ALC-01..09, BR-ALC-01..07). Draft from interested responses (vendor lines name a worker); validation (a)–(f) as blocking errors plus `LOW_RATING`, `PARTIAL_AVAILABILITY` and `MATCH_OVERRIDE` warnings that must be acknowledged. Submit (🔁) reserves position places, vendor places and `HELD` commitments in one transaction. Approve (🔁) follows the nine steps of ARCHITECTURE §6.3, including separation of duties (`SELF_APPROVAL_FORBIDDEN`), work order check, full revalidation, commitment confirmation, counters, invitation locking, assignment creation, job status and outbox events. Reject and cancel release every hold; rejected or cancelled proposals can be cloned. Replacement proposals (FR-ASG-04) mark the old assignment `REPLACED` and release its time in the approval transaction. Inviting moves the job to `ALLOCATING`; approval to `PARTIALLY_STAFFED` or `STAFFED`.
- **FR-JOB-06:** a `job.cancelled` event withdraws open invitations, cancels open proposals (releasing holds) and cancels live assignments in one transaction.
- **Notifications:** templates for `work_order.issued/signed`, `invitation.sent/withdrawn/responded`, `allocation.submitted/rejected`, `assignment.confirmed/staffed/cancelled/change_requested/change_rejected`.
- **New business settings:** `workOrder.prefix`, `proposal.prefix`, `assignment.prefix`, `matching.maxCandidates`, `allocation.lowRatingThreshold`, `assignment.revealMobileToCompany`, `assignment.revealSiteContactToProvider`. **New permissions:** `work_order.read/manage/sign`, `allocation.override_offer` (reserved for FR-OFR-03, no endpoint yet).
- **Web.**
  - Admin job page: Work order, Matching (ranked table with score breakdown, exclusions and overrides, bulk invite with a deadline), Invitations (response history, withdraw), Proposals (builder from interested responses, vendor worker picker) and Assignments (complete, no-show, cancel, replace) tabs.
  - Admin pages: Work orders, Approvals (queue and proposal screen with per-line checks, acknowledge, submit, approve or reject, clone, and a reload offer on 409), Assignments with the cancellation request queue.
  - Company: Work orders (view, PDF, sign), Assigned staff, and assigned people on the job page.
  - Provider (mobile first): Offers inbox and detail with the interested/declined answer (vendors offer a headcount and name workers), My work with the site address, timings and a cancellation request.
- **Tests:** contracts 111; API unit `allocation-units.spec.ts` (overlap incl. overnight shifts, scoring, validator rules, deep links, module boundaries); API integration `allocation.int-spec.ts` (15 scenarios: the full lifecycle, BR-WO-01, separation of duties, concurrent approvals → one 409, concurrent submits for one person → one `COMMITMENT_CONFLICT`, concurrent submits over capacity → one `ALLOCATION_CAPACITY_EXCEEDED`, rejection releases holds and clone, warnings, revalidation, replacement, change requests, job cancel cascade, expiry, RBAC/tenant scope, deep links); web `routes/allocation.test.tsx` (7). Totals at delivery: API 470 passed (3 todo), web 108, contracts 111.
- **Test infrastructure:** the web Vitest `testTimeout` is now 15 s, because the first test in each file cold-loads lazy route chunks and exceeded the 5 s default under a full parallel run. Two cold-load waits in older tests got the 5 s timeout their siblings already used.
- **Deviations and follow-ups:**
  - Matching scores vendor workers without ratings (worker ratings arrive with Phase 6 performance) and uses neutral values for providers with no history.
  - Vendor worker logins (T-10) are still not built, so vendor assignments notify the vendor admins.
  - FR-OFR-03 (direct proposal lines without an offer) has its permission but no endpoint yet.
  - `IN_PROGRESS` and `ACTIVE` assignments start with attendance check-in (Phase 6).
  - Partial availability is entered as a list of dates; a calendar picker can come later.

### Phase 5A delivery notes (2026-12-04)
- **Technician wizard (FR-TEC-01..08).** The provider onboarding page now follows the requirement document's six steps: basic information, professional information, work availability, documents and verification (plan, payment and uploads), declaration, submission. Each step saves on its own, so it doubles as a draft.
  - `professionals` gains `currentAddress`, `qualifications[]`, `experience`, `workPreferences`, `emergencyContact`, `declarations[]` and `employeeNo`. Vendor workers gain `qualifications[]`.
  - `GET /public/policies/current` and `PUT /professionals/me/declaration` record each policy version with time, IP and user agent. Versions live in business config `policy.versions`. Raising a version asks for acceptance again.
  - The Employee ID (`employee.prefix`, default `BWE`) is issued once, on first submission, inside the submit transaction. Resubmitting after a correction keeps it.
  - Employee statuses are derived by `employeeStatusOf()` (contracts) and returned as `employeeStatus`.
  - A plan whose total is zero skips payment. Readiness reports `paymentRequired: false`, submission goes straight to verification, and online payment is refused.
  - Notifications: `registration.submitted` (Employee ID, to the employee, in-app and SMS) and `registration.awaiting_verification` (to Verification Officers, as HR, when the registration enters the queue).
  - New document types: `RESUME`, `QUALIFICATION_CERT`, `EXPERIENCE_CERT`.
- **Requirement form (FR-CLR-02, FR-CLR-03).** Enquiries take optional `project`, `manpower` and `commercial` sections, a `specialisation` per line, and `attachmentDocIds[]` of the company's own `REQUIREMENT_DOC` uploads. The company page is titled "Hire technical manpower" and the form opens the extra sections on demand. Views add `totalHeadcount`. A new `SALES_EXECUTIVE` role is notified with `OPS_ADMIN`, and the company user gets an `enquiry.submitted` confirmation.
- **Quotation decisions (FR-CLR-05).** New status `REVISION_REQUESTED` and `POST /quotations/:id/revision-request`. The enquiry goes back to `IN_REVIEW` and Sales is notified. **Revise** supersedes the revision-requested version as version n+1. The clarification thread uses `POST /quotations/:id/comments` and `/admin/quotations/:id/comments`, and comments do not bump `rev`. Admins see a "Revision requests" queue on the enquiries inbox.
- **Deviations:**
  - The wizard fields reuse `PATCH /professionals/me` instead of the four separate PUTs designed in API §4.26.
  - Preferred states and cities are free text until the geography masters (Phase 9).
  - Email confirmation waits for a real email provider; in-app and SMS templates are seeded.
  - `UNDER_REVIEW` and `ON_ASSIGNMENT` are defined but not yet fed: the review-started signal and assignments arrive with Phase 5.
- **Tests:** contracts `contracts.spec.ts` (status mapping, declarations); API `onboarding.int-spec.ts` (wizard, declaration, Employee ID, zero fee), `demand.int-spec.ts` (requirement fields, attachments, revision request, thread), `phase3-units.spec.ts`; web `provider/onboarding.test.tsx`, `company/demand.test.tsx`.
- **Follow-ups:** an Employee ID for vendor workers (Phase 5), and policy pages at `/legal/*` (CMS, Phase 9; built 2026-12-06 as `/privacy-policy` and `/terms-and-conditions`).

### Ad packages delivery notes (2026-12-04)
- **Delivered ahead of 8b (step 8.2, packages only):** the advertising price list ("subscription plans") managed by staff.
  - `ad_packages` with FIXED_DAILY / FIXED_WEEKLY / FIXED_MONTHLY / CPC / CPM pricing, the placements each package covers, price in paise, GST (default `tax.defaultGstRateBp`), optional minimum budget and an on-sale window. Never deleted, only switched off.
  - New permission `ad.package.manage` (Super Admin; can be granted to `AD_ADMIN`). Reading needs `ad.read`.
  - Staff attach a package to a campaign: its terms are frozen in `ad_campaigns.packageSnapshot`, fixed-price packages show a cost estimate, and ads in the campaign must stay inside the package's placements.
  - Admin screen **Advertising → Packages**, and a package picker with estimate on the campaign form and detail.
- **Not included (still 8b):** advertiser accounts, self-serve purchase, Razorpay payment, invoices, slot inventory and budget enforcement for CPC/CPM.
- **Tests:** contracts `ads.spec.ts` (package schema, estimate), API `domain/packages.spec.ts` and `ads-packages.int-spec.ts`, web `packages.test.tsx`.

### Phase 8a delivery notes (2026-11-29)
- **Delivered:** the Advertisement Management Module in `apps/api/src/modules/ads` and `apps/web/src/routes/admin/ads`, built in the nine steps tracked in `docs/ad-management/progress.md`. It covers:
  - 9 `ad.*` permissions with the `AD_ADMIN` and `AD_ANALYST` roles;
  - ads with creative upload, approval and lifecycle;
  - 7 placements built into the public site;
  - campaigns, targeting, scheduling, PRIORITY/ROUND_ROBIN/RANDOM rotation, the public serving endpoint and the click redirect;
  - dashboard and analytics with CSV/Excel export.
- **Deviations:**
  - Admin-managed only. No advertiser accounts, packages or payments; those are Phase 8b and will build on these collections (`ad_campaigns.advertiserId` is reserved).
  - `ad_placements` replaces the designed `ad_slots`, and daily roll-ups replace the designed `ad_stats_hourly` (DATABASE §15.8).
  - **Impression and click recording (step 7) was skipped at first and built on 2026-12-26.** See `docs/ad-management/progress.md`, Phase 7 notes.
- **Follow-ups:**
  - ~~Build tracking (`POST /public/ads/impression`, recording in `/public/ads/click/:token`, de-duplication, bot and rate filters, browser frequency cap).~~ Built 2026-12-26, except the browser frequency cap.
  - Phase 8b marketplace.
  - Run `db:sync-indexes` on deploy (TTL and unique indexes).

### Phase 1 delivery notes
- **Delivered:** pnpm monorepo; strict TypeScript; ESLint 9 flat config (with a module-boundary rule), Prettier;
  `packages/contracts`; all `apps/api/src/core/*` components listed in §1.3; api and worker entry points;
  Swagger at `/api/docs`; web foundation (router with lazy route groups and portal guards, API client with
  single-flight refresh, design tokens, shared UI and form components, DataTable, FileUpload); Docker Compose
  for dev dependencies; API and web Dockerfiles; GitHub Actions CI.
- **Tests:** 34 contracts, 77 API (unit + integration against an in-memory MongoDB replica set), 28 web.
- **Deviations from the plan, and why:**
  - *Index creation* uses `db:sync-indexes` (indexes declared once on the Mongoose schemas) instead of
    `migrate-mongo` index migrations, which would duplicate every index definition. `migrate-mongo` will be
    added for data/seed migrations when Phase 2 needs them.
  - *Zod bridge* is a small in-house `createZodDto` + `ZodValidationPipe` + Swagger helpers instead of the
    `nestjs-zod` package (fewer moving parts, same outcome as decision D-01).
  - *Rate limiting* is an in-house Redis fixed-window guard instead of `@nestjs/throttler`; it fails open if
    Redis is down so the API degrades instead of hanging.
  - *`exactOptionalPropertyTypes`* is not enabled: it conflicts with Mongoose and Nest typings. All other
    strict flags (including `noUncheckedIndexedAccess`) are on.
  - *Module boundaries* are enforced with ESLint `no-restricted-imports` patterns rather than
    `eslint-plugin-boundaries`; this is revisited when the first business modules land in Phase 2.
  - Pinned to proven major versions (NestJS 11, Zod 3, Mongoose 8, React 18, Vite 6, Tailwind 3) rather than
    the newest majors.
- **Not verified locally:** Docker is not installed on the development machine, so the compose file and
  Dockerfiles have not been run here; CI builds the images.

### Phase 4 delivery notes
- **Delivered (API):**
  - Companies (FR-CMP-01..04):
    - Self-registration by a company account. The creator becomes Company Admin and primary contact in one transaction.
    - The PAN is stored encrypted, with a hash for uniqueness. The GSTIN must match the billing state and the PAN.
    - States `PENDING_VERIFICATION → ACTIVE ⇄ SUSPENDED`. Enquiries are allowed while pending; jobs and quotation acceptance are not.
    - Sites with a GeoJSON location (2dsphere index), timezone, contact and optional geofence. Sites are deactivated, never deleted.
    - Team invites by mobile with the Company Admin or Company User role, optionally limited to sites. Invited people sign in with the normal OTP flow and land in the account created for them. Site limits are enforced in every company list and lookup.
    - Admin: list, detail, activate or reinstate, suspend with a reason, commercial terms, blocked providers, add sites, team view.
  - Enquiries (FR-ENQ-01..04):
    - Intake from companies, from admins on a company's behalf, and from public leads. Public intake is rate limited to 5 per hour per IP, has a honeypot field and accepts a `captchaToken`.
    - Numbering `ENQ-000001`. Assigning an enquiry moves it from `NEW` to `IN_REVIEW`. Internal notes, manual decline and cancel.
    - Lead conversion to a new company (the lead contact becomes Company Admin) or to an existing one, with an optional first site.
  - Quotations (FR-QUO-01..06):
    - A shared GST engine in `packages/contracts/src/tax.ts`, also used by the web builder:
      - line amount = rate × headcount × quantity
      - the discount is spread over lines by largest remainder, and GST is charged on the discounted value
      - CGST + SGST at half the rate each for intra-state supply, IGST for inter-state, rounded half-up per line
      - place of supply = the company's billing state; supplier details come from the `tax.supplier` setting
    - SAC and GST rate default from the skill and the `tax.*` settings.
    - Versioning: `revise` creates version n+1 as a DRAFT and marks a SENT version SUPERSEDED. A partial unique index guarantees one current version per enquiry.
    - Sending notifies the Company Admins. The PDF is rendered in the background (`quotation.sent` outbox event) and on demand, stored privately under `exports/` and served through a short-lived signed URL.
    - Accepting (🔁 Idempotency-Key) records the user, time, IP and user agent, and creates the job **in the same transaction**. A unique index on `jobs.quotationId` backs this up; concurrent accepts create one job.
    - Rejection with a reason. An hourly job moves overdue SENT quotations, and their enquiries, to EXPIRED.
  - Jobs (FR-JOB-01..06):
    - Created OPEN from an accepted quotation (positions from the lines, minimum experience from the enquiry), or manually as a DRAFT for an ACTIVE company.
    - The state machine lives in contracts (`JOB_TRANSITIONS`). Resuming returns a job to the status it was held from. Completion is allowed only after the end date.
    - Edits (`If-Match`) never drop `required` below held + confirmed, and never remove or re-skill a position with allocations. The update is guarded on unchanged held and confirmed counts, so it cannot race Phase 5 reservations. Schedule, shift and headcount changes return `impact[]`.
    - Outbox events `job.created`, `job.updated`, `job.put_on_hold`, `job.cancelled` and `job.status_changed` for the Phase 5 cascades, plus company notifications.
  - A `@PlatformOnly()` guard: `/admin/*` routes behind permissions that portal roles also hold (`job.read`, …) refuse portal users.
  - A small dependency-free PDF writer (`core/pdf/simple-pdf.ts`) for quotations, reusable for invoices.
  - Notification templates for company, enquiry, quotation and job events. New business settings: `tax.supplier`, `tax.defaultGstRateBp`, `tax.defaultSacCode`, `quotation.defaultValidityDays`, `quotation.prefix`, `enquiry.prefix`, `job.prefix`.
- **Delivered (web):**
  - Company portal: registration; dashboard with a verification banner; sites (address with GST state, "use my location"); team with site limits; enquiries (list, create, detail, cancel); quotations (list, detail with the GST breakdown, PDF, accept or reject with one idempotency key per decision); jobs (list, detail with staffing).
  - Admin: companies (list, KYC detail, activate or suspend, commercial terms, sites, team); enquiry inbox (filters, assign to me, notes, decline or cancel, lead conversion); quotation builder (lines, schedule, milestones, live CGST/SGST or IGST totals, PDF preview, send, revise); jobs (list, manual creation, a workspace with tabs, hold, resume, cancel, complete, and a headcount and end-date edit that shows the impact).
  - A public "Request a quote" page, linked from the header and the home page.
- **Tests:** see the gate results in the Phase 4 report. New suites: `packages/contracts/src/demand.spec.ts`, `apps/api/src/modules/phase4-units.spec.ts`, `apps/api/test/modules/demand.int-spec.ts` (10 scenarios, including 5 concurrent accepts → 1 job), `apps/web/src/routes/company/demand.test.tsx`.
- **Deviations / deferred:**
  - *Quotation PDF* is stored as `quotations.pdf {key, rev}` rather than as a `documents` record (`pdfDocId`), and is regenerated whenever a draft changes. Email and WhatsApp delivery of the PDF waits for real channel templates; in-app and SMS notifications are sent.
  - *Withdraw* of a sent quotation is not offered: revising supersedes it.
  - *Enquiry attachments* and *blocked-provider editing in the UI* (the API exists) are deferred.
  - *Captcha verification* is not enforced yet (the token is accepted); the rate limit and honeypot are active.
  - *Map picker*: sites use latitude/longitude with "use my location", as for providers.

### Phase 3 delivery notes
- **Delivered (API):**
  - Service catalogue: category tree up to 3 levels, skills, public catalogue endpoints, and a starter catalogue on first run.
  - Documents:
    - Signed uploads to private storage, a check of the real file type from its first bytes, and a virus scan.
    - Versions, where a new upload supersedes the old one.
    - Download links that only the owner and reviewers can get, with each download of a sensitive document audited.
    - Review by a verification officer, and an expiry job.
    - Each owning module registers its own access check, so Documents never depends on provider modules.
  - Registration plans, with three starter plans.
  - The person registry: one active provider identity per person, matched on ID number or mobile, with an admin queue for conflicts.
  - Professionals: profile, skills, availability and bank details, with rules on which states allow edits.
  - Vendors: the creator automatically becomes the vendor's admin, and more admins can be added.
  - Vendor workers:
    - The plan's worker limit holds even when workers are added at the same moment.
    - Each worker claims a unique identity.
    - Workers are verified, and can be deactivated.
  - Registrations:
    - Plan choice and a readiness checklist.
    - Submission: professionals claim their identity at this point.
    - Online payment through Razorpay, where the webhook is the source of truth, plus offline payments verified by a second person.
    - Fee waivers, and approve, reject or request-changes decisions.
    - Refunds on rejection according to the plan: approved by a second person, capped at the amount received, and posted to the ledger.
  - Payments core:
    - The webhook endpoint stores each event once and hands it to background processing through the outbox.
    - An append-only double-entry ledger with its own registration book.
    - Razorpay over its REST API, or a fake gateway with a simulator endpoint for development.
  - Notification templates for registration events.
  - `BackgroundModule` and `CliModule`.
- **Delivered (web):**
  - Provider registration page for both professionals and vendors: profile, skills, plan cards, online or offline payment, document checklist with uploads, submission and status messages.
  - Vendor workers page, provider home, and a public category page.
  - Admin screens: the verification queue (registrations, workers and identity conflicts), the registration review page (profile, documents with open, verify and reject, fee, waiver, decisions), catalogue and plans, and finance (offline verification, payment history and refunds).
- **Tests:** 34 for contracts, 171 for the API (including 11 Phase 3 integration tests: the full professional journey, webhook signature and duplicate handling, out-of-order failure events, offline payments verified by a second person and duplicate references, refunds, the worker limit under concurrent adds, identity conflicts, and upload security), and 36 for the web app. The live app was also driven end to end through the web server's API proxy.
- **Fixed during the phase:**
  - Registration upsert conflict: `providerName` was set in both `$set` and `$setOnInsert`.
  - The command-line tools hung: they started background processing and never exited because the Redis client kept retrying. They now use their own `CliModule` and exit explicitly.
- **Development fallbacks (all refused when `NODE_ENV=production`):**
  - `QUEUE_MODE=inline`: jobs and events run in-process inside the API, with the same retry and de-duplication behaviour.
  - `STORAGE_DRIVER=local`: files are stored on disk behind HMAC-signed URLs.
  - `SCANNER=none`: file-type checks only, plus detection of the EICAR test file.
  - A fake Razorpay gateway is used when no Razorpay keys are configured.
- **Deviations / deferred:**
  - *Document scanning* runs when the upload is completed (one request) rather than as a queued job. This is fine for files of 20 MB or less, and the queue name `DOCUMENT_SCAN` is reserved if scanning needs to move to the worker.
  - *Vendor plan upgrades*: paying the difference to move to a larger plan is deferred. Plans can still be changed before payment.
  - *Logins for vendor workers* (decision T-10) and the check that blocks deactivating a worker with future assignments (FR-VWK-06) come with Assignments in Phase 5.
  - *Document expiry reminders*: the expiry job marks documents expired, but the reminder notifications sent before expiry are not yet sent.
  - *Map picker*: locations are entered as latitude/longitude, with a "use my location" button. A map widget can come later.

### Phase 2 delivery notes
- **Delivered (API):**
  - Users & RBAC: users, roles, role assignments with a scope, seeding of the system roles, admin user management with invitation emails, and protection of the last Super Admin.
  - Auth:
    - Mobile OTP sign-in, with sign-up on first use.
    - Admin email + password + TOTP. Authenticator setup is enforced, and each code works only once.
    - Password login for company users, plus password reset and change.
    - Rotating refresh cookies with reuse detection, logout, force logout, and account lockout.
  - A permission resolver whose role lookups are cached in Redis.
  - Audit-log search and the settings API.
  - Notifications:
    - Transactional `notification.requested` events and an in-app inbox.
    - Channel fallback, preferences and mutes, and quiet hours.
    - Templates with preview, and a delivery-receipt webhook.
  - The `cli:create-admin` command for creating the first admin.
- **Delivered (web):**
  - OTP sign-in and sign-up, admin sign-in with authenticator setup by QR code, and forgot/reset password.
  - Admin screens: Users (list, create, and a detail page with roles and account actions), the Roles editor, the Audit log explorer, the Settings editor and the Message templates editor.
  - A notification bell and a notifications page with preferences.
  - Navigation filtered by permission.
- **Tests:** 34 for contracts, 145 for the API (including the RFC 6238 TOTP test vectors and 22 auth, 9 RBAC and 10 platform/notification integration tests), and 32 for the web app.
- **Fixed during the phase:**
  - Error responses from the input sanitiser now carry `requestId`.
  - The permission resolver now re-checks the user's status and `permVersion` on every request. Before, a cache hit could keep a suspended user's token working for up to 10 minutes.
  - The unique index on active role assignments used a `$exists: false` filter, which MongoDB does not support in partial indexes. It now filters on an `active` flag.
  - The Redis client now fails fast when disconnected. Before, every request took several seconds while Redis was down.
- **Deviations:**
  - *Password hashing* uses scrypt (N=2^15, r=8, p=1) from Node's standard library instead of Argon2id or bcrypt (SRS §10.3). This avoids a native build dependency, and scrypt is a memory-hard KDF that OWASP recommends. The parameters are stored with each hash, so they can be raised later.
  - *TOTP* is implemented in-house (RFC 6238) and checked against the RFC test vectors, rather than taken from a library.
  - *Admin MFA setup* happens during sign-in using the short-lived MFA step token (API.md §4.1), not after a session is issued. An admin therefore never holds a session without MFA.
  - *Vendor and company users* get no role at sign-up. Their admin role, scoped to their organisation, is granted when the organisation is created (Phases 3–4).

## Phase 0 — Finish design docs (approval gate)
Write the remaining design documents, then stop for approval before writing code.
- `docs/DATABASE.md`: every collection, with its fields, enums, embedded or referenced choice, and indexes (unique, partial, TTL, 2dsphere, compound). It also gives the transaction boundaries per use case and the money and date conventions: integer paise, `YYYY-MM-DD` site-local dates, minutes from midnight for shifts.
- `docs/API.md`: conventions (envelope, errors, pagination, `Idempotency-Key`), the error-code catalogue and the permission catalogue. Then every endpoint, grouped by module, with method, path, permission, scope, request and response schema names, and status codes. Full examples for: OTP login, invitation response, proposal submit and approve, online and offline payment, refund, and the Razorpay webhook.
- `docs/DEVELOPMENT_PLAN.md`: this plan, in repo form.
- `docs/TEST_PLAN.md`: the strategy and tools, the critical scenario catalogue (concurrency, idempotency, webhooks, state machines, RBAC and IDOR, upload security) and a traceability matrix from FR to test.

---

## Phase 1 — Foundation (no business features)

### 1.1 Workspace and tooling
- Set up a pnpm workspace: `apps/api`, `apps/web`, `packages/contracts`, `packages/tsconfig`.
- Strict TypeScript (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`). ESLint with `@typescript-eslint/strict`, `eslint-plugin-boundaries` for module boundaries (ARCHITECTURE §1), Prettier, Husky and lint-staged, and commitlint.
- Run `git init`. Branching: `main` plus feature branches.
- `infra/compose/docker-compose.dev.yml` runs: mongo (single-node replica set `rs0` with an init script), redis, minio (with the bucket created), clamav and mailpit.
- Multi-stage Dockerfiles for `api`, `worker` and `web`, running as a non-root user.
- CI in GitHub Actions: install, lint, typecheck, unit tests, integration tests (compose services), build and Docker build.

### 1.2 `packages/contracts`
- `error-codes.ts`, `permissions.ts`, `roles.seed.ts`, `business-config.ts` (Zod registry plus defaults), `enums/` (all statuses), `common.ts` (pagination, money, `ObjectId` string, envelope), and one folder per module for the Zod schemas as they are built.

### 1.3 Backend core: `apps/api/src/core/*`
These are the components described in ARCHITECTURE §5. Build them in this order:
1. `config`: Zod environment schema, fail fast at boot.
2. `logging`: nestjs-pino with redaction and a request ID.
3. `http`: `ResponseEnvelopeInterceptor`, `AllExceptionsFilter`, `RequestIdMiddleware`, Helmet, CORS, `ZodValidationPipe` (global), key sanitiser, Redis throttler.
4. `errors`: `DomainError` and the mapping from errors to HTTP statuses.
5. `database`: Mongoose connection and `TransactionRunner.withTransaction(fn)`, with retries for transient errors and unknown commit results.
6. `redis` and `queue`: BullMQ registry, default options, dead-letter queue.
7. `outbox`: `OutboxService.add(evt, session)` and `OutboxRelay` (a lease-claim poller in the worker).
8. `idempotency`: `@Idempotent()` interceptor and the `idempotency_keys` collection (TTL 24 hours).
9. `audit`: `AuditService.record` and the `audit_logs` collection. This module is append-only; its repository has no update or delete.
10. `crypto`: AES-256-GCM field encryption with versioned keys, and HMAC hashing.
11. `sequence`: `counters` collection with `next(name, session)`.
12. `business-config`: `BusinessConfigService.get/set`, a Redis cache, pub/sub invalidation and `business_settings` versions.
13. `storage`: S3 presigned PUT and GET, head, copy and delete.
14. `scanning`: clamd client.
15. `channels`: `SmsProvider`, `WhatsAppProvider`, `EmailProvider` interfaces, plus console or Mailpit adapters for development.
16. `health`: terminus checks, `/health/live` and `/health/ready`.
17. `auth` guards (skeleton): `JwtAuthGuard`, `PermissionsGuard`, `ScopeGuard`, `@CurrentUser`, `@RequirePermissions`, `@Public`.
- Swagger at `/api/docs`, generated from nestjs-zod, with a bearer auth scheme.
- `migrate-mongo`: migration framework and the first migration (indexes for core collections).
- `worker.ts` bootstrap with health checks only, no HTTP API.

### 1.4 Web foundation: `apps/web`
- Vite, React, TypeScript strict, Tailwind with design tokens (ARCHITECTURE §8.3), and shadcn/ui initialised.
- `lib/apiClient.ts`: axios with envelope unwrapping, a `ApiError` type carrying `code` and `details`, and a single-flight refresh on 401. Also `lib/queryKeys.ts`, `lib/format.ts` (INR from paise, IST dates) and `lib/permissions.ts` (`useCan`).
- `app/router.tsx` with the lazy route groups `public`, `company`, `provider` and `admin`. Route guards check authentication and permissions.
- Layouts: `PublicLayout`, `AppShell` (sidebar, topbar, notification bell placeholder) and `ProviderMobileLayout` (bottom navigation).
- Reusable components: `DataTable` (server pagination, URL-synced filters), `PageHeader`, `StatusBadge` (enum to colour map), `EmptyState`, `ConfirmDialog`, `FormField`, `MoneyInput`, `PhoneInput`, `OtpInput`, `DateRangePicker`, `FileUpload` (presigned three-step flow) and `ServiceCategoryCard`.
- Testing setup: Vitest and React Testing Library, MSW for API mocks, Playwright scaffold.

**Exit criteria:**
- `docker compose up` brings up the dependencies.
- `pnpm dev` runs the api, worker and web.
- `/health/ready` reports green, and Swagger loads.
- CI passes.
- Unit tests cover the envelope, exception filter, idempotency, outbox relay, transaction runner retry and crypto.

---

## Per-module Definition of Done (applies to every module below)
1. Zod contracts in `packages/contracts/<module>`.
2. Mongoose schema(s) and indexes, plus a migration that creates the indexes.
3. A pure `domain/` layer: state machine and policies, at least 90% unit test coverage.
4. A repository that is session-aware and always applies a scope filter.
5. An application service, with transactions where the operation is multi-document or financial, audit records and outbox events.
6. A controller with `@RequirePermissions`, scope guard, `@Idempotent` where required, and Swagger decorators.
7. Frontend: feature hooks in `features/<module>/api.ts`, plus screens and forms using the contract schemas.
8. Tests: unit tests for domain and service logic (mocked repositories), integration tests (supertest against a real replica set, covering auth, RBAC denial, validation and state transitions), and component tests for complex forms.
9. Updates to `API.md`, `DATABASE.md` and the module README section.
10. A demo script or seed data for the module.

---

## Phase 2 — Identity, access and platform services

| Module | Backend scope | Frontend scope |
|---|---|---|
| **Users & RBAC** | `users`, `roles`, `role_assignments` (scoped). Seed system roles and permissions. A permission resolver with a Redis cache keyed by `permVersion`. Admin CRUD for users and roles, suspending and deactivating users. | Admin: users list, user detail, roles editor (permission checklist). |
| **Auth** | `otp_challenges` (hashed OTP, attempts, TTL index), `refresh_tokens` (hashed, family, TTL). Endpoints: OTP request and verify (providers and companies), admin password login and TOTP enrolment and verification, refresh (rotation and reuse detection), logout, force logout, password reset. Lockout and rate limits. | Login (OTP and admin password + TOTP), MFA enrolment (QR), password reset, auth context and bootstrap refresh. |
| **Audit Logs** | Search API (entity, actor, action, date) with cursor pagination. | Admin: audit log explorer with a diff viewer. |
| **Business Config** | `GET/PUT /admin/config/:key`, validated against the contract registry, versioned and audited. | Admin: settings page grouped by domain, with forms generated from the schemas. |
| **Notifications (core)** | `notification_templates`, `notifications` (in-app and delivery log), `notification_preferences`. An event-to-template router, a channel fallback chain, BullMQ senders with retry, delivery webhooks (WhatsApp and SMS status), quiet hours. Template CRUD. In-app inbox API. | Notification bell and inbox, preferences page, admin template editor with variable preview. |

**Exit criteria:** OTP login works end to end with the dev SMS adapter. Admin login with TOTP works. An RBAC denial returns 403. Changing a config value invalidates the cache.

---

## Phase 3 — Catalogue and provider onboarding

| Order | Module | Key backend items | Frontend |
|---|---|---|---|
| 3.1 | **Service Categories** | `service_categories` (tree up to 3 levels, slug unique, `ancestors[]`), `skills` (categories, required doc types). Public read endpoints with a cache. A category in use is deactivated rather than deleted. | Public home with a hero search and a category grid of large image cards. Category detail page. Admin category tree and skills CRUD with image upload. |
| 3.2 | **Documents** | `document_types` (configurable rules), `documents` (versions, status, expiry, encrypted number and its hash). The ARCHITECTURE §6.7 flow: upload intent, presigned PUT to quarantine, complete, scan worker (`file-type` magic bytes plus clamd), move to the clean area. Download URL with authorisation. Expiry reminder and expiry scheduled jobs. | `FileUpload` wired to the real API. Document checklist component (reused for professionals, vendors, workers and companies). Admin document types. |
| 3.3 | **Registration Plans** | `registration_plans` (provider type, fee in paise, GST, maximum workers, mandatory docs, offline allowed, refund policy, effective dates). Admin CRUD. Public active plans by type. | Admin plans CRUD. Plan selector cards in onboarding. |
| 3.4 | **Person Registry** | `persons` (`idHash` and `mobileHash` with partial unique indexes on active persons, `activeRole`, `scheduleVersion`). `claim(personInput, roleRef, session)` and `release`. A conflict raises `PERSON_ALREADY_ACTIVE`, which goes into an admin resolution queue. | Admin: identity conflict queue. |
| 3.5 | **Professionals** | `professionals` (profile, a GeoJSON `serviceLocation` with a 2dsphere index, `radiusKm`, skills with proficiency, availability rules and blocked dates, lifecycle, denormalised `eligibility` flags, encrypted bank details). Completion percentage calculator. Lifecycle state machine (FR-PRO-04). Re-verification on edits to verified fields (FR-PRO-06). | A **mobile-first onboarding wizard**: type, profile, skills, location (map pin with radius), documents, plan, pay, submit. Availability calendar editor. Profile page. |
| 3.6 | **Vendors** | `vendors` (legal details, GSTIN and PAN, operating locations array with a 2dsphere index, contacts, lifecycle). Vendor Admin user management (scoped role assignments). | Vendor onboarding wizard and vendor profile. Vendor users. |
| 3.7 | **Vendor Workers** | `vendor_workers` (`personId`, skills, base location, status, availability). Worker-cap enforcement uses the registration plan snapshot, with a conditional `$inc` on `vendor.activeWorkerCount`. Deactivation is blocked while future assignments exist. Optional worker user account with OTP login (T-10). | Vendor: workers list and detail, add or edit worker, bulk CSV import (phase 2 option). Worker documents. |
| 3.8 | **Payment Gateway and Ledger (core/finance)** | Razorpay adapter (orders, payments fetch, refunds, settlements) with an injectable test fake. `POST /webhooks/razorpay`: verify the raw-body HMAC, insert into `webhook_events` (unique on `eventId`), return 200, enqueue. Worker router by `notes.domain`. `ledger_entries` (`book`, accounts, debit and credit, balanced per `journalId`, append-only). | — |
| 3.9 | **Registration Payments** | `provider_registrations` (plan snapshot, status, verification checklist and decisions), `registration_payments`, `registration_refunds`. Online flow per ARCHITECTURE §6.5 with `Idempotency-Key`. Offline record and maker-checker verify. Waiver (`registration.waive`). Upgrade by paying the difference. Verification endpoints: queue, checklist, approve, reject, request changes. On approval: provider `APPROVED` plus an outbox event. Refund on rejection per the plan's policy. Stuck-payment sweeper. | Provider payment step (Razorpay Checkout script, processing state, polling status). Admin **verification queue** (filters, side-by-side document viewer, per-item checklist and comments). Admin registration payments list, offline verification, refunds. |

**Exit criteria:** a professional and a vendor can each complete onboarding, pay in Razorpay test mode or record an offline payment that is then verified, and be approved by a verification officer. A duplicate webhook is ignored. A duplicate identity is blocked.

---

## Phase 4 — Demand side

| Order | Module | Key backend items | Frontend |
|---|---|---|---|
| 4.1 | **Companies** | `companies` (KYC fields, state, commercial terms, blocked providers list), `company_sites` (GeoJSON, contact, timezone). Company signup through OTP. Admin activation. Company user invitations with site-scoped roles. | Company signup and profile, sites management (map picker), users. Admin companies list and detail with KYC activation. |
| 4.2 | **Enquiries** | `enquiries` (lines of skill and headcount, site, schedule, shift, attachments, state, assignee, internal notes). Public lead intake (rate-limited, captcha-ready). Conversion of a lead to a company. | Public enquiry form. Company enquiries list and create. Admin enquiry inbox (assign, notes, status). |
| 4.3 | **Quotations** | `quotations` (versioned with `quotationNo` plus `version`, line items, discounts, terms, payment milestones, validity). Tax engine in `core/finance/tax` (SAC rules, intra-state vs. inter-state CGST, SGST and IGST, half-up rounding per line). PDF through a worker (T-12). Send through outbox and notifications. Accept and reject with IP and user captured. **Accepting creates the job in the same transaction**, through `JobsService.createFromQuotation(session)`. Validity expiry scheduled job. | Admin quotation builder (line editor, live tax totals, preview PDF). Company quotation view and accept or reject. |
| 4.4 | **Jobs** | `jobs` (number from `sequence`, company, site, positions embedded with `required/held/confirmed/available`, `billRate`, `payRate`, shift minutes, schedule date range plus weekdays plus exclusions, state machine per FR-JOB-03, `version`). Manual creation by an admin. Hold, resume and cancel (cascading through outbox events to invitations, proposals and assignments). Editing headcount and schedule triggers re-validation (FR-JOB-05). | Admin jobs list and **job detail workspace** (tabs: Overview, Matching, Invitations, Proposals, Assignments, Attendance, Invoices). Company jobs list and detail. |

---

## Phase 5A — Requirement-document catch-up on built modules (SRS §14, §15.1)
| Item | Backend | Frontend |
|---|---|---|
| Technician wizard | Add `qualifications`, `experience`, `workPreferences` and `emergencyContact` to `professionals` (and qualifications to `vendor_workers`). `employeeNo` from `counters` on submit. `declarations[]` with policy versions (`GET /public/policies/current`). Map the extended statuses (FR-TEC-07). A zero-fee plan skips payment (FR-TEC-08). | The onboarding wizard is restructured into the six requirement-doc steps, mobile first. Each step can be saved as a draft. The Employee ID is shown after submission. |
| Requirement form | Extend the enquiry schema with the project, manpower, commercial and document fields (FR-CLR-02). Show `enquiryNo` as the Requirement ID. Notify Sales and Operations on submission. | Multi-section "Hire Technical Manpower" form, and a requirement detail view. |
| Quotation decisions | Add `REVISION_REQUESTED` and `POST /quotations/:id/revision-request`. Add a clarification comment thread. | Company quotation detail gets "Request revision" and "Ask a question" actions, and the admin side shows the revision queue. |

**Exit criteria:** AC-01, AC-03 and AC-05 fully pass.

---

## Phase 5 — Allocation core + work orders (highest risk, most tests)

| Order | Module | Key backend items | Frontend |
|---|---|---|---|
| 5.0 | **Work Orders** | `work_orders` created in the quotation-accept transaction. Issue, sign, amend and cancel, with a PDF. Allocation approval requires a signed work order (BR-WO-01). | Admin work order editor and issue. Company work order view and sign. |
| 5.1 | **Assignments (commitments first)** | `commitments` (`personId`, `proposalId`, `assignmentId?`, status `HELD/CONFIRMED/RELEASED`, date range, weekdays, shift minutes; index `{personId, status, startDate, endDate}`). A pure `overlaps(a, b)` function that handles crossing midnight, weekdays and excluded dates. `CommitmentService.hold/confirm/release(session)`, each of which first writes `persons.scheduleVersion` (ARCHITECTURE §6.3). `assignments` (partial unique index `{jobId, personId}` where the assignment is active). States per FR-ASG-02. `assignment_change_requests` for provider cancellation requests. The ability to create assignments is exported **only** to Allocation Proposals. | Provider: my assignments (mobile cards with site address revealed). Company: assigned staff per job. Admin: assignments tab, cancellation requests queue. |
| 5.2 | **Matching** | Aggregation per position: `$geoNear` then status, skill and eligibility `$match`, then a batched commitment and availability filter in the application, then a pure `score()` with config weights. Vendors are grouped by eligible workers. `match_runs` snapshot (inputs, weights version, candidates with breakdown, exclusions with reasons, overrides with justification). Overrides allowed per FR-MAT-05; availability conflicts are never overridable. | Admin matching tab: run matching per position, ranked table with score breakdown popover, filters, manual add with justification, select candidates and invite. |
| 5.3 | **Invitations** | `invitations` (unique active per `{positionId, providerRef}`, deadline, status, `responses[]` with versions, `lockedByProposal`, `offeredHeadcount`, `reservedCount`, `confirmedCount`, proposed workers, availability snapshot). Bulk send (outbox, WhatsApp deep link with a signed short token). Mark viewed. `PUT /invitations/:id/response` with `@Idempotent`, version append and conditional update (ARCHITECTURE §6.4). Vendor validation of named workers. Withdraw. Expiry scheduled job. **There is no import path to assignment creation.** | Provider (mobile-first): invitation inbox, invitation detail, respond (availability confirmation; vendors choose a headcount and optionally pick workers). Admin invitations tab with response status and response history. |
| 5.4 | **Allocation Proposals** | `allocation_proposals` (lines: position, person, invitation reference, and worker for vendor lines; status; `version`; validation results; `createdBy`, `approvedBy`; reason). A pure `capacity-validator` returning blocking errors and warnings for FR-ALC-04 (a) to (f). **Submit transaction**: reserve position places, vendor places and `HELD` commitments. **Approve transaction**: the 9 steps in ARCHITECTURE §6.3, with `@Idempotent` and separation of duties (BR-ALC-07). Reject or cancel releases the holds. Clone a rejected proposal. A replacement proposal type (FR-ASG-04) marks the old assignment `REPLACED` and releases it in the same transaction. Outbox `allocation.approved` and `assignment.confirmed` events go to the notification fan-out (provider, worker and company). | Admin: proposal builder (choose from interested responses, live validation panel with errors and warnings, acknowledge warnings), proposals list, **approval screen** (diff of lines, validation recheck, approve or reject with reason). The 409 conflict UX offers a refresh and shows what changed. |

**Exit criteria:** the full 11-stage flow (SRS §6.1) runs end to end in the UI. The concurrency test suite passes (see Verification).

---

## Phase 6 — Execution

| Module | Backend | Frontend |
|---|---|---|
| **Attendance** | `attendance_records` (assignment, date, check-in and check-out time, GPS, geofence distance and flag, selfie document reference, proxy flag, company confirmation and dispute, corrections history). Check-in sets the assignment to `ACTIVE`. No-show scheduled job (grace period from config). A dispute raises a complaint event. Summary aggregation used for invoicing. | Provider mobile check-in and check-out (geolocation, camera capture). Vendor proxy attendance. Company daily confirmation grid. Admin corrections. |
| **Complaints** | `complaints` (link reference, category, severity, SLA due date, state, comment thread with an internal flag, escalation level). SLA breach scheduled job with escalation. Resolution outcome feeds performance. | Raise complaint (all portals), complaint thread, admin complaints queue with SLA countdown. |
| **Ratings & Performance** | `ratings` (one per assignment, unique), `performance_snapshots`. Nightly recompute with config weights. Writes the denormalised `performanceScore` onto professionals and workers for matching. | Company rating prompt on completion. Provider performance card. |
| **Leave (v2)** | `leave_requests` with approval. Approved leave blocks matching for those dates and is shown in attendance. | Employee leave request form. HR leave queue. |
| **Daily operations (v2)** | Read model per job and date: present, absent, late, pending approval, replacements (FR-PRJ-04). QR-code attendance as an alternative to GPS (a signed, rotating site QR). | Company daily operations dashboard. Site QR display for supervisors. |

---

## Phase 7 — Finance

| Order | Module | Backend | Frontend |
|---|---|---|---|
| 7.1 | **Invoices** | `invoices` (number from a gap-free `sequence` per financial year, allocated inside the issue transaction; lines; tax split; place of supply; `totalPaise`, `paidPaise`, `balancePaise`; due date; states per FR-INVC-04), `credit_notes` (separate series). Generation from milestones or from the attendance summary for a period. Issuing is immutable and posts to the ledger (receivable). PDF. Overdue scheduled job. | Admin invoice generator and list. Invoice detail with PDF. Company invoices list and detail. |
| 7.2 | **Business Payments** | `business_payments` (online or offline, method, reference, unique partial index on `{method, reference, bank}` for offline, status, `capturedPaise`, `refundedPaise`, `recordedBy`, `verifiedBy`, cheque sub-states), `payment_allocations`. Online flow per §6.5 (amount computed on the server from the invoices). Offline record by the company or finance. Verify with maker-checker. Cheque lifecycle. Webhook handler for the BUSINESS domain. Allocation and invoice balance updates with conditional `$inc`. Ledger postings. **Refunds**: `business_refunds`, threshold approval, Razorpay refund from the worker, webhook outcome, guard `refunded <= captured`. | Company: pay invoices (select invoices, Razorpay checkout), record offline payment with a proof upload, payment history. Admin finance: payments list, offline verification queue (maker-checker), cheque status actions, refunds (initiate and approve). |
| 7.3 | **Payment Reconciliation** | `reconciliation_runs`, `reconciliation_items`, `bank_statement_lines`. Daily gateway reconciliation job (Razorpay payments and settlements against local records, separate books). Bank statement upload (CSV or XLSX through presigned upload, configurable column mapping, parsing in the worker). Auto-match by reference, amount and date tolerance. Manual match. Exception resolution. Receivables ageing and unapplied payments. | Admin: reconciliation runs, run detail (matched, unmatched and exceptions tabs), manual matching UI, statement upload with a column-mapping wizard. |

| 7.4 | **Payroll (v2)** | `payroll_runs` and `payroll_lines` (ARCHITECTURE §11.3). Calculation from approved attendance, with attendance records marked paid. Maker-checker approval. Mark paid with a transaction reference. Payslip PDFs. Vendor payroll paid to the vendor. PAYROLL ledger book. Configurable allowance and deduction types. | Admin payroll runs (create, review lines, approve, mark paid). Employee earnings and payslips tab. Vendor payroll statement. |
| 7.5 | **Client billing (v2)** | Daily billing records from client-approved attendance × work order rate. Weekly or monthly invoice generation per contract billing model. Automated payment reminders. | Company invoices and payments pages (replaces the current placeholder). Admin outstanding tracker. |

**Exit criteria:** an invoice can be paid online, with a duplicate webhook doing nothing. An offline payment verified by a second user updates the balance. A partial refund is capped. The reconciliation run flags a planted mismatch. A payroll run never pays the same attendance day twice, and payroll figures never read billing rates (AC-10).

---

## Phase 8 — Advertising (SRS §17, ARCHITECTURE §11.4)

> **Split (2026-11-29).** Advertising is delivered in two parts. **8a** is an admin-managed Advertisement Management Module (no advertiser accounts or billing), designed and tracked in `docs/ad-management/`. It covers the delivery engine, signed impression and click tracking, and analytics from 8.5, plus admin-side slots (placements), campaigns and creatives. **8b** adds the third-party marketplace from the table below (8.1 advertisers, 8.2 packages, 8.3 advertiser wizard, 8.4 payment) on top of the 8a collections.

| Order | Module | Backend | Frontend |
|---|---|---|---|
| 8.1 | **Advertisers** | `advertisers`, `ad_product_categories`, `ADVERTISER_ADMIN` and `ADVERTISER_USER` roles, signup after OTP, admin approve, reject and suspend. | "Advertise With Us" and advertiser registration. Advertiser portal shell. Admin advertiser queue. |
| 8.2 | **Slots and packages** | `ad_slots`, `ad_slot_inventory` (per-day capacity guard), `ad_packages` (all prices from the database). Exclusive reservations. | Admin slot editor (page, section, dimensions, devices, formats, priority, limits) and package editor. Advertiser inventory browser. |
| 8.3 | **Campaigns and creatives** | `ad_campaigns` state machine (FR-CAMP-04), `ad_creatives` through the quarantine and scan pipeline with dimension and URL validation, preview, admin review (approve, request changes, reject), priority and pause. | Campaign wizard (objective → placements → targeting → package → creative → preview → submit). Admin review screen with a creative preview. |
| 8.4 | **Payment and scheduling** | ADVERTISING payment domain: Razorpay order, webhook-only success, receipt and invoice, ADVERTISING ledger book, refunds. Scheduler for `SCHEDULED → ACTIVE → EXPIRED / BUDGET_EXHAUSTED`, with inventory release and notifications. | Pay step, payment and invoice history. |
| 8.5 | **Delivery and analytics** | Public `GET /public/ads`, signed impression and click tokens, the `/ad/click/:token` redirect, Redis frequency caps and dedupe, bot filtering, batched `ad_events`, hourly `ad_stats_hourly` roll-up with a capped spend debit. | `<AdSlot>` component on public pages and selected dashboards. Advertiser analytics (impressions, clicks, CTR, spend, remaining budget by day, slot, state and device). Admin advertising revenue. |

**Exit criteria:** AC-12 to AC-18. No unpaid or unapproved campaign is ever served (integration test). A campaign expires at its end date and when its budget runs out. Duplicate impression and click tokens are not counted.

---

## Phase 9 — CMS, geography, public site and portals (SRS §18.3, §18.4, §19.1)
- **Geography:** `states`, `districts`, `cities` and `pin_codes`, seeded from a versioned dataset with CSV import. Addresses are migrated to geo IDs. Public lookup endpoints feed cascading pickers in every address form.
- **CMS:** `cms_pages` (block model, draft and published, versions), `cms_menus`, `cms_media`. Admin page builder with block editors, preview and publish. Public `CmsPage` renderer. Prerendering of published pages, `sitemap.xml` and `robots.txt` (ARCHITECTURE §11.6).
- **Public pages:** every page in FR-WEB-01 built as a CMS page with seed content: Home, About, Services, the per-trade service pages, Industries, Locations/Cities, Hire Manpower, Register as Technician, Register as Vendor, Advertise With Us, Contact, FAQs, Privacy and Terms. Ad slots are placed through CMS `adSlot` blocks.
- **Portals:** login entry points for Employee, Client, Vendor, Advertiser and Admin, all redirecting by role. Replace the dashboard placeholders (admin dashboard, company invoices, provider invitations and assignments) with live data (AC-21).
- **Notifications:** real SMS (DLT), WhatsApp Cloud API and email adapters. Web push with `push_subscriptions`. Templates for every event in requirement document §9.

---

## Phase 10 — Departments, scoped RBAC and reports (SRS §18.1, §18.2, §18.5)
- **Departments:** `departments` with ten seeded entries, user membership, and department role templates.
- **Scopes:** add `STATE` and `CITY` scope types and a `scopedQuery()` helper applied in every admin list and report. Sensitive permission families for finance, document download and export. IDOR and scope tests for every admin list.
- **Reports:** query services per module (read-only). Aggregations for FR-RPT-01 to FR-RPT-14 with a common filter DTO, including state and city. `report_exports` runs CSV and XLSX generation asynchronously (exceljs) and delivers a presigned download link. Admin reports hub, charts, and dashboard KPI tiles for each portal.

---

## Phase 11 — Hardening, UAT, launch and handover (requirement document §15 milestone 8, §17)
- **Public site polish**: SEO meta, image optimisation, responsive QA from 360 px.
- **DPDP**: consent records, data export and anonymisation endpoints.
- **Hardening**:
  - Security review (OWASP ASVS L2 checklist; IDOR tests per scoped endpoint; dependency audit).
  - k6 load tests against the NFR-PERF targets.
  - Accessibility audit with axe in Playwright.
  - Backup and restore drill.
  - Log redaction check.
- **Release**: staging deployment, seed data, UAT scripts per role, production runbook (secrets, Razorpay live keys, WhatsApp templates approved, DLT templates registered, index migrations).
- **Handover pack** (SRS §19.4):
  - source code
  - index sync and data migration scripts
  - API documentation
  - environment documentation
  - deployment scripts
  - payment and third-party integration guides
  - test reports
  - backup and restore runbook
  - a secure credentials handover
  - a disclosure of every recurring third-party cost
- **Training**: role-based walkthroughs for HR, Operations, Finance, Advertising and the Super Admin.

---

## Critical files (representative)
- `apps/api/src/core/database/transaction-runner.ts`: the retrying transaction wrapper used by all financial and allocation flows.
- `apps/api/src/core/outbox/{outbox.service,outbox.relay}.ts`
- `apps/api/src/core/idempotency/idempotency.interceptor.ts`
- `apps/api/src/core/finance/{payment-gateway,ledger,tax}/`
- `apps/api/src/modules/assignments/domain/overlap.ts` and `commitment.service.ts`
- `apps/api/src/modules/allocation-proposals/domain/capacity-validator.ts` and `allocation-proposals.service.ts` (submit and approve transactions)
- `apps/api/src/modules/invitations/invitations.service.ts` (idempotent response)
- `apps/api/src/modules/matching/domain/score.ts` and `matching.repository.ts` (`$geoNear` pipeline)
- `apps/web/src/lib/apiClient.ts`, `apps/web/src/components/data-table/DataTable.tsx`, `apps/web/src/components/forms/FileUpload.tsx`
- `packages/contracts/src/{permissions,error-codes,business-config}.ts`

---

## Verification
- **Unit tests** (Jest on the API, Vitest on the web): state machines (every allowed and forbidden transition), `overlaps()` edge cases (crossing midnight, weekdays, exclusions), `score()`, `capacity-validator`, tax rounding, and invoice numbering format.
- **Integration tests** (Jest and supertest against a real MongoDB replica set and Redis from compose or Testcontainers, with Razorpay, SMS and WhatsApp faked at the adapter):
  - RBAC: every endpoint returns 403 for a wrong role and 404 or 403 for another tenant's resource.
  - **Concurrency**: approve two proposals at once that compete for the same person or the last remaining place, using `Promise.all` × 20 runs. Exactly one succeeds, the other gets 409, and the counters are consistent.
  - Approving the same proposal twice with the same `Idempotency-Key` returns the same response and creates a single set of assignments.
  - Invitation response replay is idempotent, and a response never creates an assignment (assert the `assignments` count stays 0).
  - Webhooks: an invalid signature returns 401. A duplicate `eventId` is processed once. `failed` arriving after `captured` causes no downgrade. An amount mismatch raises an exception.
  - Refund over-cap attempts fired in parallel: the total refunded never exceeds the captured amount.
  - Upload: a spoofed MIME type and the EICAR test file are rejected, and a download needs authorisation.
- **End-to-end tests** (Playwright, against `docker compose` with seed data): provider onboarding → payment (Razorpay test-mode fake) → verification approval. Company enquiry → quotation → acceptance → job. Matching → invitations → responses → proposal → approval → assignments visible in the provider and company portals. Check-in. Invoice → online payment and offline payment → reconciliation.
- **Manual check per module:** run `pnpm dev`, exercise the module's screens on desktop and at 360 px, and check the Swagger examples at `/api/docs`.
- **Non-functional checks:** k6 scripts for p95 latency, matching over 50,000 seeded providers in under 3 seconds, and approving a 50-line proposal in under 2 seconds. Accessibility with axe.

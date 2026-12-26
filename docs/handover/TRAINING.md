# Role-based training walkthroughs

One session per team (about 45 minutes each), run on staging with the UAT data
([UAT_SCRIPTS.md](UAT_SCRIPTS.md)). Each trainee should do the "hands-on" steps themselves. The
staff portal is at `/admin/login`; everyone signs in with email, password and an authenticator app.

## Everyone (10 minutes, start of every session)

- Sign in, enrol the authenticator, and what to do if the phone is lost (ask a Super Admin to **reset MFA**).
- The sidebar shows only what your role allows. If something is missing, ask for the permission rather than sharing a login.
- Errors show a request id: include it when reporting a problem.
- Every change you make is in the audit log with your name.
- Personal data: download only what the task needs; never forward exports by personal email or WhatsApp.

## HR and Verification (roles: `VERIFICATION_OFFICER`, `OPS_ADMIN` for leave)

1. **Verification queue** (Admin › Verification): filters, the document viewer, the per-item checklist, approve / reject with a reason / request changes. Hands-on: approve one technician, reject one with a reason.
2. What the statuses mean for a technician (pending, approved, suspended, expired documents) and why an expired certificate removes them from matching.
3. **Leave** (Admin › Leave): approving blocks those dates; clashes list assignments that need a replacement.
4. **Attendance corrections** (Admin › Attendance): correcting a record and the reason field.
5. Registration fees: waivers and refunds for rejected applicants (Admin › Registration fees).

## Operations (roles: `OPS_ADMIN`, `ALLOCATION_APPROVER`, `SUPPORT_AGENT`)

1. **Companies**: activate after checking PAN/GSTIN; suspend.
2. **Jobs** › Matching: run matching, read the score breakdown and exclusion reasons, manual add with a justification (and which rules can never be overridden).
3. **Invitations**: send, watch responses, deadlines and expiry.
4. **Approvals**: build a proposal, read errors and warnings, acknowledge warnings, submit. The approver approves; the same person cannot do both. What a 409 "someone changed this" means: reload and review.
5. **Assignments**: replacements and cancellation requests.
6. **Daily operations** board and no-show alerts.
7. **Complaints**: assign, internal notes, SLA badges, resolve, reopen.

## Sales and Client Relations (role: `SALES_EXECUTIVE`)

1. **Enquiries** inbox: assign, notes, status, converting a public lead into a company.
2. **Quotations**: create (rates, pay rates, payment terms, validity), send, the clarification thread, revision requests, revising as a new version.
3. **Work orders**: issue for signature and track signing.

## Finance (roles: `FINANCE_ADMIN`, `FINANCE_APPROVER`, `PAYROLL_ADMIN`, `PAYROLL_APPROVER`)

1. **Invoices**: generate from confirmed attendance or milestones, issue, credit notes, cancel.
2. **Client payments**: online payments arrive by webhook; offline payments need a second person to verify (maker-checker); cheque states; allocation to invoices and unapplied money.
3. **Refunds**: start, approval above the threshold, never more than captured.
4. **Receivables** ageing and reminders.
5. **Reconciliation**: the daily gateway check, bank statement import and matching; what each mismatch type means and how to resolve it (never edit payments directly).
6. **Payroll**: create a run, review lines, approve (a different person), mark paid with a reference, payslips.
7. **Registration fees** (technician and vendor plans).

## Advertising (roles: `AD_ADMIN`, `AD_ANALYST`)

1. **Advertisers**: review and approve, reject with a reason, suspend.
2. **Inventory**: placements and packages (prices live here only).
3. **Campaign review**: creative checks, approve or reject, scheduling, pause.
4. Admin-managed ads and campaigns for the company's own promotions.
5. Reports: impressions, clicks and click-through rate. Repeat clicks from one connection count once in 30 minutes.

## Website (role: `CMS_EDITOR`)

1. **Website** › Pages: edit blocks, SEO title and description, preview, publish and unpublish.
2. Menus, city pages, FAQs, media library (image sizes and alt text).
3. Policy pages (privacy policy, terms): publish edits through the same page editor; legal review before publishing.

## Super Admin (role: `SUPER_ADMIN`)

1. **Users**: invite staff, assign roles with scopes (platform, state, city), suspend, reset MFA.
2. **Roles** and **Departments**: role templates, custom roles, why least privilege matters.
3. **Settings**: business configuration (GST, prefixes, fees, matching weights, SLAs, `privacy.grievanceEmail`); every change is audited.
4. **Message templates**: SMS (DLT template ids), WhatsApp (approved template names), email; preview variables.
5. **Privacy requests**: respond-by dates, blockers, erase or reject with a legal reason.
6. **Audit log**: finding who changed what.
7. **Reports** hub and exports.
8. Operations hand-off: the launch checklist and the runbook ([RUNBOOK.md](RUNBOOK.md)).

## Training record

| Team | Date | Trainer | Attendees | Notes |
| --- | --- | --- | --- | --- |
| HR and Verification | | | | |
| Operations | | | | |
| Sales | | | | |
| Finance | | | | |
| Advertising | | | | |
| Website | | | | |
| Super Admin | | | | |

# User acceptance test scripts

For the client's testers on **staging**. Each script is a sequence of steps with the expected
result; mark every step Pass or Fail and note the request id (shown with errors) for any failure.
The scripts build on each other in order (the job created in D is staffed in E and billed in G).

## 0. Setup (development team)

1. Staging runs the release build with a fixed sign-in code (`DEV_FIXED_OTP=123456`; on a production-mode server also `ALLOW_DEV_AUTH_IN_PRODUCTION=true`). Payments use Razorpay **test** keys.
2. Seed the external users: `node apps/api/scripts/seed-uat.mjs --base https://<staging host> --otp 123456`.
   This creates three technicians (`+919800000101`–`103`), a vendor (`+919800000301`), two companies (`+919800000201`, `+919800000202`) and an advertiser (`+919800000401`).
3. The Super Admin (created with `cli:create-admin`) invites one tester per staff role from **Admin › Users › Invite**: `OPS_ADMIN`, `VERIFICATION_OFFICER`, `SALES_EXECUTIVE`, `ALLOCATION_APPROVER`, `FINANCE_ADMIN`, `FINANCE_APPROVER`, `PAYROLL_ADMIN`, `PAYROLL_APPROVER`, `AD_ADMIN`, `CMS_EDITOR`, `SUPPORT_AGENT`. Each tester sets a password and enrols an authenticator app.
4. Testers sign in at `/login` (mobile + code `123456`) or `/admin/login` (staff).

## A. Technician registration and verification

| # | Who | Step | Expected |
| --- | --- | --- | --- |
| A1 | Technician 101 | Sign in; open **Registration**; complete the six steps (personal, qualifications, experience, work preferences, emergency contact, declaration) and upload ID and certificate. | Each step saves as a draft; after submitting, an Employee ID is shown. |
| A2 | Technician 101 | Choose a plan; pay with the Razorpay test card (or choose a zero-fee plan). | Payment shows "processing" then "paid" within a minute. Zero-fee plans skip payment. |
| A3 | Verification officer | **Admin › Verification**: open the technician, check each document, approve. | The technician becomes Approved and gets a notification. |
| A4 | Verification officer | Reject technician 102 with a reason "Blurred ID". | Technician 102 sees the reason and can re-upload. |

## B. Vendor and workers

| # | Who | Step | Expected |
| --- | --- | --- | --- |
| B1 | Vendor 301 | Complete the business profile, plan and documents; get verified (as in A3). | Vendor Approved. |
| B2 | Vendor 301 | **Workers › Add** three workers with skills. | Workers listed; the plan's worker cap is enforced (a fourth over the cap is refused). |

## C. Company onboarding

| # | Who | Step | Expected |
| --- | --- | --- | --- |
| C1 | Company 201 | Sign in; complete the company profile (PAN, GSTIN) and add a site with its location. | Company "Pending verification"; enquiries allowed, jobs not yet. |
| C2 | Ops admin | **Admin › Companies**: activate company 201. | Company Active. |
| C3 | Company 201 | **Team**: invite a colleague as Company user. | The colleague can sign in and sees the same company only. |

## D. Enquiry, quotation and work order

| # | Who | Step | Expected |
| --- | --- | --- | --- |
| D1 | Company 201 | **Enquiries › New**: 2 electricians at the site, next Monday for 2 weeks, day shift. Attach a drawing. | Enquiry created; Sales notified. |
| D2 | Sales | **Admin › Enquiries**: assign to self, add a note, create a quotation (rate, pay rate, advance 0%), send. | Company receives the quotation with a PDF. |
| D3 | Company 201 | **Quotations**: request a revision ("lower rate"). | Status "Revision requested"; Sales notified. |
| D4 | Sales | Revise and send version 2. | Version 1 superseded. |
| D5 | Company 201 | Accept version 2; open **Work orders**; sign. | Work order Signed; a job appears under **Jobs**. |

## E. Matching, invitations and allocation

| # | Who | Step | Expected |
| --- | --- | --- | --- |
| E1 | Ops admin | **Admin › Jobs** › the job › Matching: run matching. | Technician 101 and the vendor are ranked with a score breakdown; ineligible ones list a reason. |
| E2 | Ops admin | Invite technician 101 and the vendor. | Both receive an offer (WhatsApp/SMS on staging providers, and in-app). |
| E3 | Technician 101 | **Offers**: accept. Vendor 301: offer 1 worker and name them. | Responses recorded; the company's rates and exact address are hidden. |
| E4 | Ops admin | **Approvals**: build a proposal from both responses; submit. | Validation panel shows no blocking errors. |
| E5 | Ops admin | Try to approve the proposal they submitted. | Refused: separation of duties. |
| E6 | Allocation approver | Approve. | Job "Staffed"; assignments created; technician and vendor notified; company sees **Assigned staff**. |
| E7 | Ops admin | Try to invite technician 101 to another job with overlapping dates. | Technician excluded from matching with "commitment overlap". |

## F. Execution

| # | Who | Step | Expected |
| --- | --- | --- | --- |
| F1 | Technician 101 (on the job date, at the site) | **Work** › Check in (GPS); later check out. | Check-in recorded; outside the geofence it is flagged, not blocked. |
| F2 | Vendor 301 | Mark proxy attendance for their worker. | Recorded as proxy. |
| F3 | Company 201 | **Daily operations**: confirm today's attendance; dispute one record. | Confirmed records billable; the dispute opens a complaint. |
| F4 | Technician 101 | **Leave**: request a day during the job. HR/Ops approves in **Admin › Leave**. | Approved; the clashing assignment is flagged for replacement. |
| F5 | Company 201 | **Complaints**: raise one; Support agent resolves with a note; company closes or reopens. | SLA badge shown; internal notes hidden from the company. |
| F6 | Company 201 | Rate technician 101 after the job. | Rating appears in the technician's performance. |

## G. Finance

| # | Who | Step | Expected |
| --- | --- | --- | --- |
| G1 | Finance admin | **Admin › Invoices**: generate an invoice from confirmed attendance; issue. | Gap-free invoice number; GST split by state; PDF. |
| G2 | Company 201 | **Invoices › Pay** with the Razorpay test card. | Paid after the webhook; balance zero; receipt. |
| G3 | Company 201 | Record an offline NEFT payment with a proof upload on a second invoice. | "Awaiting verification". |
| G4 | Finance admin (same person who recorded it, if staff) / another Finance admin | Verify the offline payment. | The recorder cannot verify their own entry; another person can. |
| G5 | Finance admin | Start a refund above the approval threshold; Finance approver approves. | Refund processed; refunded never exceeds captured. |
| G6 | Finance admin | **Reconciliation**: run for today; import a bank statement CSV. | No mismatches for G2; statement lines matched or listed. |

## H. Payroll

| # | Who | Step | Expected |
| --- | --- | --- | --- |
| H1 | Payroll admin | **Admin › Payroll**: create a run for the period; review lines. | Lines from approved attendance at the pay rate. |
| H2 | Payroll approver | Approve; payroll admin marks paid with a reference. | Attendance marked paid; nobody approves their own run. |
| H3 | Technician 101 | **Earnings**: open the payslip. | Payslip PDF with the amounts from H1. |

## I. Advertising

| # | Who | Step | Expected |
| --- | --- | --- | --- |
| I1 | Advertiser 401 | Complete the business profile. AD_ADMIN approves the advertiser. | Advertiser Approved. |
| I2 | Advertiser 401 | **Campaigns › New**: pick a package and placement, upload desktop and mobile images, dates; submit and pay. | Campaign "In review". |
| I3 | AD_ADMIN | Approve the campaign. | It goes live on its start date and the ad shows in its placement on the public site. |
| I4 | Advertiser 401 | Pause and resume. | Ad hidden while paused. (Impression and click counts stay at zero: tracking is not built.) |

## J. Website (CMS)

| # | Who | Step | Expected |
| --- | --- | --- | --- |
| J1 | CMS editor | **Admin › Website**: edit the About page text and SEO title; publish. | The public `/about` shows the change; the page source has the new title and description. |
| J2 | CMS editor | Add a city page and a header menu link. | Appears on the site and in `/sitemap.xml`. |

## K. Reports and scoped access

| # | Who | Step | Expected |
| --- | --- | --- | --- |
| K1 | Super Admin | Give a tester the Ops role scoped to one state (e.g. Karnataka) in **Users**. | That tester sees only Karnataka companies, jobs and report rows. |
| K2 | Ops admin | **Reports**: open three reports; export CSV and Excel. | Files download; totals match the screen. |

## L. Privacy (DPDP)

| # | Who | Step | Expected |
| --- | --- | --- | --- |
| L1 | Technician 103 | Shield icon › **Privacy and my data**: see consents; **Download my data**. | A JSON file with the profile; bank and ID numbers only as last four digits. |
| L2 | Technician 103 | **Ask to delete my account** (tick the confirmation). | Request number and respond-by date shown. |
| L3 | Super Admin | **Admin › Privacy requests**: erase. | Request Completed; technician 103 can no longer sign in; their name shows as removed in old records. |
| L4 | Super Admin | Record a request for technician 101 (who has a live assignment). | "Erase" is disabled with the blocker "live assignment". Reject with a reason; the technician sees it. |

## M. Administration

| # | Who | Step | Expected |
| --- | --- | --- | --- |
| M1 | Super Admin | **Roles**: create a custom role from a department template; assign it. | The user's menu changes on their next page load. |
| M2 | Super Admin | **Settings**: change an invoice prefix. | Next invoice uses it; the change is in **Audit log** with before and after. |
| M3 | Super Admin | Suspend Company user (C3). | Their session stops working on the next request. |

## Sign-off

| Area | Tester | Date | Result | Open defects |
| --- | --- | --- | --- | --- |
| A–C Onboarding | | | | |
| D–E Demand and allocation | | | | |
| F Execution | | | | |
| G–H Finance and payroll | | | | |
| I–J Advertising and website | | | | |
| K–M Reports, privacy, administration | | | | |

UAT is accepted when every step passes or each failure has an agreed fix date.

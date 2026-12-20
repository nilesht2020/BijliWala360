# Builder / Contractor (Company) — Manual Test Guide

Step-by-step manual tests for the **Builder / Contractor** side of BijliWala360: a business that
hires verified technical manpower for its sites. Written for testers who have not used the company
portal before, with worked examples, end-to-end scenarios and "try to break it" checks.

In the code and the admin screens this account type is called **Company** (`userType: COMPANY`).
On the website and sign-in page it is shown as **Builder/Contractor**.

---

## Contents

1. [The flow at a glance](#1-the-flow-at-a-glance)
2. [Before you start](#2-before-you-start)
3. [Who can do what](#3-who-can-do-what)
4. [Part A — Sign-up and company registration](#part-a--sign-up-and-company-registration)
5. [Part B — Sites and team](#part-b--sites-and-team)
6. [Part C — Enquiries](#part-c--enquiries)
7. [Part D — Quotations](#part-d--quotations)
8. [Part E — Work orders and jobs](#part-e--work-orders-and-jobs)
9. [Part F — Assigned staff and daily operations](#part-f--assigned-staff-and-daily-operations)
10. [Part G — Complaints and ratings](#part-g--complaints-and-ratings)
11. [Part H — Invoices and payments](#part-h--invoices-and-payments)
12. [Part I — Security, privacy and tenant isolation](#part-i--security-privacy-and-tenant-isolation)
13. [Part J — Worked end-to-end scenarios](#part-j--worked-end-to-end-scenarios)
14. [Known gaps (do not report as bugs)](#known-gaps-do-not-report-as-bugs)
15. [Results log](#results-log)

---

## 1. The flow at a glance

```
Sign up (Builder/Contractor) ─► Register company ─► Staff verify company
        │
        ▼
Add sites ─► Add team ─► Raise enquiry ─► Sales sends quotation ─► Accept / revise / reject
                                                                        │
                                                                        ▼
                         Job + draft work order created ─► Ops issues work order ─► Company signs
                                                                        │
                                                                        ▼
                    Ops matches & invites technicians ─► Approver approves ─► Assigned staff
                                                                        │
                                                                        ▼
              Technicians check in daily ─► Company confirms or disputes attendance (Daily operations)
                                                                        │
                                                                        ▼
                Finance issues invoices (advance / attendance) ─► Company pays online or offline
                                                                        │
                                                                        ▼
                                  Complaints any time ─► Rate staff after completion
```

| Stage | Company does | BijliWala360 staff do |
|---|---|---|
| Onboarding | Sign up, register company, add sites and team | Verify and activate the company, set credit terms |
| Demand | Raise enquiries; accept, revise or reject quotations | Sales prepares and sends quotations |
| Contract | Sign the work order | Operations issues the work order |
| Staffing | See assigned staff | Matching, invitations, proposals, approval |
| Execution | Confirm or dispute daily attendance, raise complaints, rate staff | Attendance corrections, leave, support |
| Money | Pay invoices online or record bank/cheque payments | Issue invoices, verify payments, refunds |

---

## 2. Before you start

### 2.1 Environment

- Run the app locally (`docs/MANUAL_TESTING.md` › *Run the app locally*) or use a staging server.
  **Do not test on the live site.**
- **The repository's `.env` points `MONGO_URI` at the live database.** Override it with a local
  database before starting the API.
- Locally, payments go through the **dev payment simulator** (online payment succeeds at once and
  is settled a second or two later), and emails/SMS are printed in the API console.
- Sign-in code: with `DEV_FIXED_OTP=123456` the code is always **123456** and the page offers
  **Use it**.

### 2.2 Windows

Each sign-in replaces the previous one in the same browser, so use separate windows:

| Window | Who |
|---|---|
| Normal browser | Staff (`/admin/login`) — Super Admin, Sales, Operations, Allocation Approver, Finance, Support |
| Incognito window | Company Admin, then Company User |
| Second browser | Technician (to check in) |

### 2.3 Test data

| Account | Mobile / email | Notes |
|---|---|---|
| **Company Admin** (Builder) | `+919800000401` | Signs up as Builder/Contractor |
| **Company User** | `+919800000402` | Added by the Company Admin under **Team** |
| **Second company** (isolation tests) | `+919800000411` | Another Builder/Contractor |
| Technician | `+919800000201` | Approved technician near the site |
| Super Admin | your dev admin | Verifies the company |
| Sales Executive | `sales@test.local` | Quotations |
| Operations Admin | `ops@test.local` | Work order, matching |
| Allocation Approver | `alloc@test.local` | Approves staffing |
| Finance Admin | `finance@test.local` | Invoices, payment verification |
| Support Agent | `support@test.local` | Complaints |

**Company details that pass validation** (Maharashtra, state code 27):

| Field | Company 1 | Company 2 |
|---|---|---|
| Legal name | Shree Ganesh Builders Pvt Ltd | Skyline Infra Contractors |
| Company PAN | `ABCDE1234F` | `PQRSX6789K` |
| GSTIN | `27ABCDE1234F1Z5` | `27PQRSX6789K1Z5` |
| Billing address | Plot 12, MIDC, Andheri East, Mumbai 400093, Maharashtra | Sector 5, Vashi, Navi Mumbai 400703, Maharashtra |

The GSTIN is: state code (27) + PAN + `1Z5`. Its state code must match the billing address state.

**Example site:** "Andheri Tower B", Andheri East, Mumbai 400069, location `19.1136, 72.8697`,
**Attendance radius (m)** 200.

**Dates:** start jobs **today** — check-in only works on a scheduled working day, so a job starting
next week cannot be tested end to end today.

**Shortcut:** the `dev-test-data` skill, or `node apps/api/scripts/seed-uat.mjs --base http://localhost:5173 --otp 123456`,
creates a company and technicians through the API (seed numbers differ from the table above).

---

## 3. Who can do what

| Menu item | Company Admin | Company User |
|---|---|---|
| Dashboard | ✅ | ✅ |
| Enquiries (view, raise, cancel) | ✅ | ✅ |
| Quotations (view, accept, revise, reject) | ✅ | ❌ |
| Jobs | ✅ | ✅ |
| Work orders — view | ✅ | ✅ |
| Work orders — **Sign work order** | ✅ | ❌ (no button) |
| Assigned staff, Rate | ✅ | ✅ |
| Daily operations (confirm / dispute) | ✅ | ✅ |
| Complaints | ✅ | ✅ |
| Invoices, Payments | ✅ | ❌ |
| Sites | ✅ | ✅ (view) |
| Team | ✅ | ❌ |

A Company User added with **Limit to sites** sees only those sites' enquiries, jobs and staff.

---

## Part A — Sign-up and company registration

### A1. Sign up as Builder/Contractor

1. Signed out, open `/login/builder-contractor` (or `/login` and pick **Builder/Contractor**).
2. Enter `+919800000401`, request the code, enter `123456`.
3. New number: choose **A business** ("I want to hire skilled people for my company or sites"),
   accept the terms, finish sign-up.

**Expect:** you land in the company portal (`/company`) with a prompt to **Register your company**.

**Try to break it:**
- Use a number already registered as a technician — it signs in to the technician portal; the
  account type cannot be changed.
- Invalid mobile (9 digits, letters) — field error, no code sent.
- Wrong code three times — refused with a clear message.

### A2. Register the company

1. Click **Register company**. Fill **Legal name**, **Company PAN**, **GSTIN**, **Industry**,
   **Company size** and **Billing address** (Company 1 data). Submit.

**Expect:**
- Typing PIN `400093` fills the state; the city field suggests Maharashtra cities.
- The company status is **Pending verification**. The dashboard says so.
- Enquiries can already be raised; a quotation cannot be accepted until verification.

**Try to break it:**

| Input | Expected |
|---|---|
| GSTIN `29ABCDE1234F1Z5` with a Maharashtra address | Refused: state code mismatch |
| PAN `ABCD1234F` (9 characters) | "Enter a valid PAN" |
| GSTIN whose middle part differs from the PAN | Refused |
| Empty legal name / billing address | Field messages |
| Register twice (second tab) | Second attempt refused |

### A3. Staff verify the company

1. Super Admin: **Admin › Companies**, open Shree Ganesh Builders, **Verify & activate**.
2. Set commercial terms, e.g. **credit period** 30 days, **credit limit** ₹5,00,000. **Save terms**.

**Expect:** company **Active**; the Company Admin gets a notification (bell). Invoice due dates later
follow the 30-day credit period.

---

## Part B — Sites and team

### B1. Add a site

1. **Sites → Add site**: **Site name** `Andheri Tower B`, address, location, **Attendance radius (m)**
   `200`. **Save site**.
2. Add a second site `Thane Warehouse` (Thane, `19.2183, 72.9781`).

**Expect:** both listed. Each site is a place where staff check in; the radius decides whether a
check-in counts as "on site".

**Try to break it:** radius `0` or negative; missing location; PIN with 5 digits — field errors.

### B2. Add a team member

1. **Team → Add member**: name `Priya Shah`, mobile `+919800000402`, role **Company User**,
   **Limit to sites**: Andheri Tower B. Save.
2. In the incognito window, sign in as `+919800000402`.

**Expect:**
- Priya lands in `/company` for **the same company**.
- Menu matches the Company User column in section 3 — no Quotations, Invoices, Payments or Team.
- She sees Andheri Tower B data only.
- Pasting `/company/quotations` or `/company/users` is refused.

### B3. Remove a member

1. Company Admin: **Team**, remove Priya (confirm: "They will lose access to your company on
   BijliWala360.").
2. Priya refreshes.

**Expect:** Priya loses access to the company on her next request. Adding her again restores it.

### B4. Deactivate and reactivate a site

1. **Sites**: **Deactivate** Thane Warehouse.

**Expect:** the site is marked inactive and its button changes to **Reactivate**; the change is
recorded in the audit log. Also note whether the inactive site is still offered on **New enquiry**
and record what you see (the expected behaviour is not yet specified).

---

## Part C — Enquiries

### C1. Raise an enquiry (worked example)

**Enquiries → New enquiry** ("Hire technical manpower"):

| Field | Example |
|---|---|
| Site | Andheri Tower B |
| Service | Electrical |
| People needed | Skill **Electrician**, People **2**, Min. experience **3** yrs; add a second line **Helper**, People **1** |
| Start date / End date | today / today + 30 days |
| Working days | Mon–Sat (include today) |
| Shift starts / ends | 09:00 / 18:00 |
| Describe the work | "LT panel wiring and DB installation for floors 5–12." |
| Budget (optional) | ₹1,50,000 |
| Project | Project name "Tower B fit-out", Expected completion |
| Manpower | Duty hours a day 8, Shifts a day 1, Weekly off Sunday |
| Commercial | Billing preference, Special conditions "Safety shoes mandatory" |
| Documents | Attach a drawing (PDF) |

Click **Send enquiry**.

**Expect:**
- Enquiry status **New**; it appears in **Recent enquiries** on the dashboard.
- Sales Executive sees it in **Admin › Enquiries** and is notified.

**Try to break it:**

| Case | Expected |
|---|---|
| No sites yet (fresh company) | "Add a site first" with **Go to sites** |
| End date before start date | Refused |
| People `0` | Refused |
| Shift ends before it starts (day shift) | Refused |
| Attachment over the size limit / wrong type | Refused with a message |

### C2. Cancel an enquiry

1. Raise a second enquiry, open it, **Cancel enquiry**, give a reason.

**Expect:** status **Cancelled**; a reason is required; a cancelled enquiry cannot be quoted.

### C3. Website enquiry (signed out)

1. Signed out, open `/request-a-quote` or `/service-enquiry`, submit a request with your company name
   and contact details.

**Expect:** the request reaches **Admin › Enquiries** as a **lead** (with the contact details you
typed). It does not appear in any company portal until staff convert the lead to a registered
company.

---

## Part D — Quotations

Staff side first: the Sales Executive opens the enquiry, builds a quotation with **Bill rate**,
**Pay rate (internal)**, **Per** (day / month / hour) and **Units / person**, an **Advance (%)**
milestone, terms and **Valid until**, then **Send to company**.

**Worked example:**

| Line | Bill rate | Per | People | Units / person |
|---|---|---|---|---|
| Electrician | ₹1,200 | day | 2 | 26 |
| Helper | ₹800 | day | 1 | 26 |

Subtotal = (1,200 × 2 × 26) + (800 × 1 × 26) = 62,400 + 20,800 = **₹83,200**.
GST 18% (CGST 9% + SGST 9% for a Maharashtra company and supplier) = ₹14,976.
**Total incl. GST = ₹98,176.** Advance 20% = ₹19,635.20.

### D1. View the quotation

Company Admin: **Quotations**, open it.

**Expect:**
- Lines, GST split, **Total incl. GST**, payment milestones, terms, **Valid until**, **View PDF**.
- The **pay rate is never shown** to the company (only bill rates).
- Enquiry status **Quoted**; notification received.

### D2. Request a revision

1. **Request revision**, note "Please revise the electrician rate to ₹1,100/day". Confirm.
2. Sales edits and re-sends.

**Expect:** status **Revision requested**, Sales notified. After re-sending, the old version shows
**Superseded** and cannot be accepted; the new version is open.

### D3. Accept

1. On the new version, **Accept quotation** → confirm.

**Expect:**
- Quotation **Accepted**, enquiry **Accepted**.
- A **job** (status Open) appears under **Jobs**, and a **draft work order** is created on admin side.

**Try to break it:**
- Accept while the company is still **Pending verification** — refused.
- Accept after **Valid until** has passed — refused.
- Accept a superseded version — refused.
- Company User opens the quotation URL — refused.

### D4. Reject

1. On another quotation, **Reject** with a reason.

**Expect:** status **Rejected**; a reason is required; no job is created.

---

## Part E — Work orders and jobs

### E1. Sign the work order

1. Operations Admin: open the job › **Work order** tab › **Issue to client**.
2. Company Admin: **Work orders**, open it, check the **PDF**, click **Sign work order**.
3. Enter **Your full name** (`Rakesh Mehta`), **Designation** (`Project Manager`), tick
   **Accept the terms**, sign.

**Expect:** work order **Issued → Client signed**; signer name, designation and time are recorded.
Staff can now be approved for the job.

**Try to break it:**
- Sign without ticking the terms or without a name — refused.
- Company User opens the work order — sees it, **no Sign button**.
- Staffing approval before signing (staff side) — refused.

### E2. Jobs

**Jobs** lists work at your sites: status **Open → Matching → Allocating → Partially staffed /
Staffed → In progress → Completed**. Open a job to see positions, dates and the site.

**Expect:** the company never sees technicians' pay rates, matching scores or other companies'
data.

---

## Part F — Assigned staff and daily operations

Staff side: Operations runs matching, invites the technician, creates a proposal; the Allocation
Approver approves it.

### F1. Assigned staff

1. Company Admin: **Assigned staff**.

**Expect:** each person with name, skill, site, dates and a **Verified** tick — **no rates**. The job
shows **Staffed** (or **Partially staffed**).

### F2. Show the site QR for check-in

1. **Daily operations** › **Site for QR**: choose Andheri Tower B. Show the QR to the technician.
2. Technician checks in with the site code (or GPS) and later checks out.

**Expect:** the technician appears as **present** (or **late** if after the late-after minutes).
A check-in outside the 200 m radius is flagged, not blocked.

### F3. Confirm or dispute attendance (worked example)

On **Daily operations** for today, two technicians are listed:

| Person | State | Action | Expected result |
|---|---|---|---|
| Ravi (Electrician) | Present, checked out 18:05 | **Confirm** | Day confirmed — becomes billable |
| Suresh (Electrician) | Present, checked in 10:40 (late) | **Dispute** with reason "Left site at 13:00" | Day disputed; a **complaint is opened automatically** |

**Also check the states:** present, late, checked out, absent, on leave, not yet due, day off.

**Try to break it:** confirm the same day twice — refused; dispute without a reason — refused;
Company User limited to Andheri cannot see Thane Warehouse staff.

---

## Part G — Complaints and ratings

### G1. Raise a complaint

1. **Complaints → Raise a complaint**: pick the job or a person, severity **High**, describe:
   "Technician not wearing safety harness at height on floor 9."

**Expect:** complaint **Open** with an SLA badge. Support is notified.

### G2. Support handles it

Support Agent: **Start work**, reply to the company, add an **internal note**, **Resolve** with an
outcome.

**Expect:** the company sees the reply but **never the internal note**. The company can **Close**
or **Reopen** a resolved complaint.

### G3. Rate staff

After Operations **completes** the assignment: **Assigned staff** › **Rate** (1–5 stars, optional
comment).

**Expect:** rating saved; shows as **Rated**. It feeds the technician's performance.

**Try to break it:** rate twice — refused; rate an assignment that is not completed — no **Rate**
button.

---

## Part H — Invoices and payments

Staff side: Finance creates drafts from **A quotation milestone** (Advance) and from **Confirmed
attendance** for a period, checks GST, and **Issues** them.

**Worked example (attendance invoice):** Ravi has 5 confirmed days at ₹1,100/day (revised rate).
Subtotal ₹5,500 + GST 18% (₹990) = **₹6,490**. Suresh's disputed day is **not** billed.

### H1. View invoices

Company Admin: **Invoices**.

**Expect:** invoice number (prefix / financial year / 000001), issue date, due date = issue date +
30 days (credit period), status **Issued**, **PDF** download. Only confirmed attendance days are
billed, each only once.

### H2. Pay online

1. Select one or more invoices, click **Pay ₹… online**.

**Expect:** toast "Payment received — We are confirming it with the bank…". After a moment the
invoice becomes **Paid** (or **Partially paid**); **Payments** › **Payment history** shows it with
**Applied to** the invoice.

### H3. Record a bank / cheque payment

1. On another invoice, **I paid by bank / cheque**: method NEFT, bank "HDFC Bank", reference
   `UTR123456789`, date, upload proof, amount = balance.

**Expect:** payment **Pending verification** until Finance verifies it; then the invoice is paid.

**Try to break it:**
- Same reference and bank again — refused as a duplicate.
- Proof file of the wrong type — refused.
- Company User opens `/company/invoices` — refused.

### H4. Credit note

Finance issues a credit note of ₹500 on an invoice.

**Expect:** the company sees the reduced balance; a credit note larger than the balance is refused.

---

## Part I — Security, privacy and tenant isolation

| ID | Step | Expected |
|---|---|---|
| I1 | Company 2 (`+919800000411`) pastes Company 1's enquiry, job, invoice or quotation URL | "Not found" — never the data |
| I2 | Company user opens `/admin` or `/provider` | Redirected back to `/company` |
| I3 | Signed out, open `/company/jobs` | Sent to the sign-in page; after sign-in, returned to the page |
| I4 | Refresh any company page | Still signed in |
| I5 | Header shield icon › **Privacy and my data** | Consents listed; data-export / erasure request needs confirmation |
| I6 | Phone-width window | No sideways scrolling; tables usable |
| I7 | Keyboard only (Tab) | Every menu item and button reachable, focus visible |
| I8 | Notifications bell after: quotation sent, work order issued, staff assigned, invoice issued, complaint reply | A new item each time |

---

## Part J — Worked end-to-end scenarios

### J1. Happy path — "Tower B fit-out"

1. Shree Ganesh Builders signs up, registers, gets verified (credit 30 days).
2. Adds site Andheri Tower B; raises an enquiry for 2 electricians + 1 helper, 30 days.
3. Sales quotes ₹98,176 incl. GST with 20% advance; company accepts.
4. Ops issues the work order; Rakesh Mehta signs it.
5. Ops matches and invites; technician accepts; approver approves → **Assigned staff** shows 2–3
   people.
6. Technicians check in with the site QR; company confirms each day.
7. Finance issues the advance invoice (₹19,635.20) and a weekly attendance invoice; company pays
   online.
8. After completion, company rates each technician.

**Expect:** every status moves forward as described in Parts C–H; payments show **Applied to** the
right invoices; nothing is billed twice.

### J2. Negotiation — revise then accept

Enquiry → quotation v1 at ₹1,200/day → **Request revision** → v2 at ₹1,100/day → accept v2.
**Expect:** v1 **Superseded**, cannot be accepted; the job uses v2 rates; invoices use ₹1,100.

### J3. Dispute flow

Technician checks in late and leaves early → company **Disputes** the day → complaint opens
automatically → Ops corrects attendance with a reason → company confirms the corrected day.
**Expect:** the day is billed only after confirmation, once, at the corrected hours.

### J4. Offline payment that overpays

Company records an NEFT payment ₹1,000 more than the balance → Finance verifies → invoice **Paid**,
₹1,000 **unapplied** → Finance refunds part of it with a reason.
**Expect:** a refund never exceeds the unapplied amount.

### J5. Restricted team member

Priya (Company User, limited to Andheri) raises an enquiry for Andheri, confirms Andheri attendance,
and cannot see Thane Warehouse, quotations, invoices or the Team page.

### J6. Unverified company

A newly registered company (not yet verified) raises an enquiry and receives a quotation.
**Expect:** **Accept quotation** is refused until the Super Admin verifies the company.

---

## Known gaps (do not report as bugs)

- **Website enquiries** from signed-out visitors arrive as leads in Admin › Enquiries; they are not
  attached to a company account automatically.
- **Online payments locally** go through the dev simulator (no Razorpay window). On staging with
  Razorpay test keys, use Razorpay's published test cards.
- **Emails and SMS** are printed in the API console locally, not delivered.
- **Ratings** can only be given once per completed assignment and cannot be edited.
- The quotation PDF and invoice PDF are generated by the server; layout differences between them
  are not bugs unless figures differ.

---

## Results log

| ID | Tester | Date | Environment | Result (Pass / Fail) | Notes / bug link |
|---|---|---|---|---|---|
| A1–A3 | | | | | |
| B1–B4 | | | | | |
| C1–C3 | | | | | |
| D1–D4 | | | | | |
| E1–E2 | | | | | |
| F1–F3 | | | | | |
| G1–G3 | | | | | |
| H1–H4 | | | | | |
| I1–I8 | | | | | |
| J1 | | | | | |
| J2 | | | | | |
| J3 | | | | | |
| J4 | | | | | |
| J5 | | | | | |
| J6 | | | | | |

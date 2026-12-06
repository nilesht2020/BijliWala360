# Manual testing by role

A step-by-step guide to testing Bijli Wala by hand, one role at a time. Written 2026-12-05 after Phase 8b, expanded 2026-12-06.

The steps follow the business flow, because most roles need data created in an earlier step. Do them in order the first time. Steps 2 to 6 were written from the code and have not yet been clicked through in a browser. If a screen does not match this guide, note it in the [results log](#results-log).

The 19 built-in roles are defined in `packages/contracts/src/roles.ts`. The menus come from `apps/web/src/routes/portals.tsx`.

**How to read each step**

- **Do:** the actions to take.
- **Expect:** what should happen, including the status the record moves to.
- **Try to break it:** checks that should be refused. A refusal should show a readable error message, never a blank page or raw JSON.

---

## Before you start

### Run the app locally

Follow the `run-app` skill. It serves the web app at http://localhost:5173 and the API at http://localhost:3000.

The root `.env` `MONGO_URI` points at the **live** Atlas database. For testing, start the API against the local replica set instead:

```bash
MONGO_URI='mongodb://127.0.0.1:27117/bijliwala?replicaSet=testset' STORAGE_DRIVER=local DEV_FIXED_OTP=123456 DEV_FIXED_TOTP=123456 pnpm dev:api
```

If mongod fails with "Invalid featureCompatibilityVersion", the existing data was written by mongod 7.0. Start it with the 7.0 binary:

```bash
MONGOD=$(ls ~/.cache/mongodb-binaries/mongod-x64-win32-7.0.24.exe) bash .claude/skills/run-app/start-mongo.sh
```

On an empty database the API seeds a starter service catalogue (Electrical, HVAC, Carpentry, security and others, each with a skill) and the default registration plans. You do not need to create these by hand.

### Sign-in

- **Mobile sign-in** (`/login`): for companies, professionals, vendors and advertisers. Use any `+91` number.
  - With `DEV_FIXED_OTP=123456` no SMS is needed. The code is always **123456**, and the sign-in page shows it with a **Use it** button.
  - Without it, a random code is printed in the API console.
  - A new number is asked "What best describes you?": **A business**, **A professional**, **A vendor or contractor** or **An advertiser**. This choice cannot be changed later, so use a fresh number for each account type.
- **Staff sign-in** (`/admin/login`): email and password, then an authenticator code.
  - With `DEV_FIXED_TOTP=123456`, the code screen still appears, and `123456` is accepted both when setting up the authenticator (scan the QR code or skip it, then type `123456`) and at every sign-in.
  - Or skip the code screen entirely with `DEV_SKIP_ADMIN_MFA=true` instead.
  - Keep both out of `.env`. The API refuses to start in production if either is set.
- **Create the first Super Admin** with `cli:create-admin`, as described in the `run-app` skill.

### Things that do not really happen locally

- **Emails and SMS are not sent** (`EMAIL_PROVIDER=console`, `SMS_PROVIDER=console`). They are printed in the API console. Staff invite links appear there too.
- **Payments** go through the dev payment simulator. Clicking **Pay online** succeeds at once, with no Razorpay window and no real money. The payment is then settled by a simulated webhook, so the status can take a second or two to change. Refresh if it does not.
- **Ad views and clicks** are not recorded yet, so every ad report shows zero.

### Testing several roles at once

Each sign-in replaces the previous one in the same browser. Use a normal window, an incognito window, and a second browser or browser profile. A practical split:

| Window | Who |
|---|---|
| Normal Chrome | Staff (switch between staff accounts here) |
| Incognito Chrome | Company Admin / Company User |
| Second browser | Professional / Vendor Admin / Advertiser |

Use the phone-sized view (DevTools → device toolbar) for the provider portal. It is designed for mobile first.

### What to check on every screen, for every role

1. **Menu:** compare the sidebar with the [menu table](#what-each-role-should-see) below. Extra or missing items are bugs.
2. **Buttons:** buttons for actions the role cannot do should be hidden, not just fail when clicked.
3. **Direct URLs:** paste the URL of a page the role should not reach (for example `/admin/payroll` as a Support Agent). You should get an error or a redirect, not the data.
4. **Other portals:** a company user who opens `/admin` or `/provider` is sent back to `/company`. Signed out, any portal sends you to the sign-in page.
5. **Other tenants:** with two companies, Company A must never see Company B's enquiries, jobs or invoices, even by pasting the URL. Expect "not found".
6. **Forms:** submit empty and invalid values. Each field should show its own message.
7. **Notifications:** the bell icon should show new items after actions that concern this user (quotation sent, offer received, invoice issued and so on).
8. **Phone width:** no sideways scrolling, and tables are usable.

### Suggested test data

| Account | Mobile | Sign up as |
|---|---|---|
| Professional | +919800000201 | A professional |
| Vendor Admin | +919800000301 | A vendor or contractor |
| Company Admin | +919800000401 | A business |
| Company User | +919800000402 | (added by the Company Admin under Team) |
| Advertiser Admin | +919800000501 | An advertiser |
| Advertiser User | +919800000502 | An advertiser |
| Second company (tenant checks) | +919800000411 | A business |

| Staff account | Email |
|---|---|
| Operations Admin | `ops@test.local` |
| Sales Executive | `sales@test.local` |
| Allocation Approver | `alloc@test.local` |
| Verification Officer | `verify@test.local` |
| Finance Admin | `finance@test.local` |
| Finance Approver | `finapprove@test.local` |
| Payroll Admin | `payroll@test.local` |
| Payroll Approver | `payapprove@test.local` |
| Support Agent | `support@test.local` |
| Advertising Admin | `ads@test.local` |
| Advertising Analyst | `analyst@test.local` |

**Company details that pass validation** (Maharashtra, state code 27):

- PAN: `ABCDE1234F`
- GSTIN: `27ABCDE1234F1Z5` (the state code, then the PAN, then `1Z5`). The state code must match the billing address state.
- For the second company, use a different PAN, for example `PQRSX6789K` and `27PQRSX6789K1Z5`.

**Locations:** matching only finds providers within their travel radius of the site. Give the site and the professional nearby coordinates, for example Mumbai `19.0760, 72.8777`, and a radius of 15 km or more.

**Dates:** set the job's start date to **today**. Check-in is only allowed on a scheduled working day of the assignment, so a job starting next week cannot be tested end to end today.

**Shortcut:** the `dev-test-data` skill can create the Professional, Company (with a registered company) and Vendor through the API, if you want to skip sign-up and start at step 3.

---

## What each role should see

### Staff portal (`/admin`)

Every staff role sees **Dashboard**. ✔ means the menu item should appear.

| Menu item | Super | Ops | Sales | Alloc. appr. | Verif. | Fin. admin | Fin. appr. | Payroll admin | Payroll appr. | Support | Ad admin | Ad analyst |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Verification | ✔ | | | | ✔ | | | | | | | |
| Enquiries | ✔ | ✔ | ✔ | | | | | | | | | |
| Companies | ✔ | ✔ | ✔ | | ✔ | ✔ | | | | ✔ | | |
| Jobs | ✔ | ✔ | ✔ | ✔ | | ✔ | | ✔ | | ✔ | | |
| Work orders | ✔ | ✔ | ✔ | ✔ | | ✔ | | | | | | |
| Approvals | ✔ | ✔ | | ✔ | | | | | | | | |
| Assignments | ✔ | ✔ | | ✔ | | | | | | ✔ | | |
| Attendance, Leave | ✔ | ✔ | | | | | | | | | | |
| Complaints | ✔ | ✔ | | | | | | | | ✔ | | |
| Invoices, Receivables | ✔ | | | | | ✔ | ✔ | | | | | |
| Client payments, Registration fees | ✔ | | | | | ✔ | ✔ | | | ✔ | | |
| Reconciliation | ✔ | | | | | ✔ | | | | | | |
| Payroll | ✔ | | | | | ✔ | | ✔ | ✔ | | | |
| Reports | ✔ | ✔ | ✔ | | | ✔ | | | | | | |
| Catalogue, Users, Roles, Audit log, Message templates, Settings | ✔ | | | | | | | | | | | |
| Advertising: Dashboard, Advertisements, Campaigns, Packages, Advertiser campaigns, Inventory, Placements, Analytics, Settings | ✔ | | | | | | | | | | ✔ | ✔ |
| Advertising: Advertisers | ✔ | | | | | ✔ | | | | | ✔ | ✔ |
| Advertising: Ad payments | ✔ | | | | | ✔ | ✔ | | | ✔ | | |

Points worth checking:

- Only the **Super Admin** can verify a company (**Verify & activate**). No other built-in role has `company.activate`.
- The **Advertising Admin** reviews advertisers but cannot review advertiser campaigns or approve ads (no `ad.approve`). Only the Super Admin can, unless the permission is added on **Roles**.
- The **Advertising Admin** has no **Ad payments** menu. Ad refunds are requested by the Super Admin or Finance Admin.
- **Finance Admin** sees **Advertisers** (read only) but none of the other advertising pages.
- Permissions shown on a menu are not the whole story. For example, the Allocation Approver sees **Approvals** but should only have **Approve** and **Reject**, never **Create draft proposal**.

### Company portal (`/company`)

| Menu item | Company Admin | Company User |
|---|---|---|
| Dashboard, Enquiries, Jobs, Work orders, Assigned staff, Daily operations, Complaints, Sites | ✔ | ✔ |
| Quotations, Invoices, Payments, Team | ✔ | |

The Company User can see work orders but has no **Sign work order** button.

### Provider portal (`/provider`)

| Menu item | Professional | Vendor Admin |
|---|---|---|
| Home, Registration, Offers, Work, Earnings, Leave | ✔ | ✔ |
| Workers | | ✔ |

Vendor Workers cannot sign in yet (see [known gaps](#known-gaps-not-bugs-to-report)).

### Advertiser portal (`/advertiser`)

| Menu item | Advertiser Admin | Advertiser User |
|---|---|---|
| Dashboard, Campaigns, Business profile | ✔ | ✔ |
| Billing | ✔ | |

---

## Step 1: Super Admin setup

**Do:**

1. Sign in at `/admin/login` as the Super Admin.
2. Open **Roles**. Click **Edit** on a few roles and compare their permissions with the menu table above. Do not save changes to system roles.
3. Open **Users → Add administrator** and create one account per staff role from the table in [suggested test data](#suggested-test-data). Click **Create and send invite**.
4. For each account, copy its invite link from the API console. Open it in the staff window, choose a password, sign in at `/admin/login` and set up the authenticator with `123456`.
5. Advertising setup, still as Super Admin:
   - **Advertising → Placements:** open a placement and set **Advertiser bookings per day** (for example 3). Save.
   - **Advertising → Packages → New package:** create at least one active package on that placement. Create a second one marked **exclusive**.
   - **Advertising → Advertisers → Product categories:** add a few (for example Electrical goods, Tools). Path: `/admin/advertising/product-categories`.
6. **Catalogue:** check that the starter categories and skills are there. Optionally add a sub-category.
7. **Settings:** look through the business settings (invoice prefix, credit days, attendance late minutes and so on). Change nothing yet.

**Expect:**

- The Super Admin sees every menu item.
- Each new staff user shows in **Users** with the right role and status **Active** after accepting the invite.
- The new package appears on the public `/advertise` price list.

**Try to break it:**

- Create an administrator with an email that already exists. It should be refused.
- Open an invite link a second time after using it. It should be refused.
- Sign in with a wrong authenticator code (`000000`). It should be refused.
- Open a user under **Users** and try **Suspend**, then sign in as that user. Sign-in should fail. **Reactivate** them afterwards.
- **Sign out everywhere** on a user who is signed in elsewhere. Their next click should send them to the sign-in page.
- **Audit log:** each of the actions above should appear with the actor and time.

---

## Step 2: Sign up the partners

### 2a. Professional (+919800000201)

**Do:** at `/login`, choose **A professional**. Open **Registration** and complete the six steps. Each step saves on its own, so you can leave and come back.

1. **Basic information:** name, date of birth, addresses, emergency contact.
2. **Professional information:** add at least one skill (for example Electrician) with years of experience, and a qualification. Click **Save skills** and **Save professional information**.
3. **Work availability:** work location (use the Mumbai coordinates above) and a travel radius of at least 15 km. Working days must include today. Click **Save work availability**.
4. **Documents and verification:** choose a plan, upload the required documents (any small PDF or JPG), and click **Pay online**.
5. **Declaration:** accept the policies.
6. **Submit for verification.**

**Expect:**

- Status moves **Draft → Pending payment → Pending verification**.
- After payment, an Employee ID (prefix `BWE`) is issued on first submission.
- The payment appears under **Registration fees** for the Finance Admin.

**Try to break it:**

- Submit before paying or before uploading required documents. It should be refused with a clear message.
- Upload a file that is not a PDF or image (for example a `.txt` renamed to `.pdf`). It should be rejected.
- Open **Offers** and **Work** before approval. They should be empty, not broken.

### 2b. Vendor Admin (+919800000301)

**Do:** at `/login`, choose **A vendor or contractor**. Open **Registration → Start** and click **Create vendor profile**. Fill in business details, an operating location (Mumbai, radius 50 km), business documents and the plan. Pay and submit. Then open **Workers → Add worker** and add two workers with the Electrician skill.

**Expect:**

- The vendor shows as **Pending verification**.
- Workers show as **Pending verification** until the Verification Officer approves them.

**Try to break it:**

- Add a worker before the vendor profile exists. **Add worker** should be disabled.
- Deactivate a worker. It should work now. Later, once a worker has a live assignment, deactivating should be refused.

### 2c. Verification Officer

**Do:** sign in as `verify@test.local`. Open **Verification**.

1. Open the Professional's registration. Click **Verify** on each document, then **Approve**.
2. Open the Vendor's registration and **Approve** it.
3. Switch to the workers tab and **Approve** both workers.
4. Optionally, on a third test account, try **Request changes** (the provider can edit and resubmit) and **Reject** (with a reason).

**Expect:**

- Professional and Vendor status: **Approved**. Their skills become verified, which matching needs.
- The provider gets a notification. Their **Home** shows them as approved.
- The menu shows only **Dashboard**, **Verification** and **Companies**. There are no Jobs or Finance menus.

**Try to break it:**

- Paste `/admin/jobs` and `/admin/invoices`. Both should be refused.
- Approve without verifying the documents. Note what happens (either refused or a warning).

---

## Step 3: Company, enquiry and quotation

### 3a. Company Admin (+919800000401)

**Do:**

1. At `/login`, choose **A business**. Click **Register company** and enter the legal name, PAN, GSTIN, industry, size and billing address (state Maharashtra).
2. **Sites → Add site:** site name, address, location (Mumbai coordinates), and **Attendance radius (m)** (for example 200). **Save site**.
3. **Team → Add member:** add +919800000402 with the **Company User** role. Optionally use **Limit to sites**.
4. **Enquiries → New enquiry** ("Hire technical manpower"): choose the site, service Electrical, skill Electrician, **People** 2, start date today, shift times, working days including today and duty hours. Submit.

**Expect:**

- The company is **Pending verification**. Enquiries are allowed while pending, but a quotation cannot be accepted until the company is verified.
- The enquiry is **New** and appears for the Sales Executive.

**Try to break it:**

- A GSTIN whose state code does not match the billing state (for example `29ABCDE1234F1Z5` with Maharashtra). It should be refused.
- Raise an enquiry before adding a site. You should see "Add a site first".

### 3b. Super Admin: verify the company

**Do:** **Companies**, open the company, click **Verify & activate**. Fill in the commercial terms (credit period, credit limit) and **Save terms**.

**Expect:** company status **Active**. The company gets a notification.

### 3c. Company User (+919800000402)

**Do:** sign in. Browse every menu item.

**Expect:**

- You can see enquiries, jobs, work orders, assigned staff, daily operations and complaints, and raise an enquiry.
- There are no **Quotations**, **Invoices**, **Payments** or **Team** menus. Pasting `/company/quotations` or `/company/users` should be refused.

### 3d. Sales Executive

**Do:**

1. **Enquiries:** filter by status and by **Assigned to me / Unassigned**. Open the enquiry and **Add note**.
2. Build a quotation: add lines with **Bill rate**, **Pay rate (internal)**, **Per** (day, month or hour) and **Units / person**. Add an **Advance (%)** milestone, terms and **Valid until**. Click **Save draft**.
3. Click **Send to company** and confirm.

**Expect:**

- Enquiry status **New → In review → Quoted**. Quotation status **Draft → Sent**.
- GST is split as CGST + SGST for a Maharashtra company with a Maharashtra supplier.
- The Company Admin gets a notification.

**Try to break it:**

- **Decline** or **Cancel** an enquiry without a reason. A reason should be required.
- Valid-until date in the past. It should be refused.

### 3e. Company Admin: decide on the quotation

**Do:**

1. **Quotations**, open it. Check that the **pay rate is not shown** to the company.
2. First try **Request revision** with a note. Sales Executive edits and re-sends. The old version becomes **Superseded**.
3. Then **Accept quotation**.

**Expect:**

- Quotation **Accepted**, enquiry **Accepted**.
- A **job** (status Open) and a **draft work order** are created automatically.

**Try to break it:** as the Company User, open the quotation URL directly. It should be refused.

---

## Step 4: Job, staffing and work

### 4a. Operations Admin: work order

**Do:** sign in as `ops@test.local`. Open **Jobs** and the new job. The job page has tabs: **Overview, Work order, Matching, Invitations, Proposals, Assignments, Attendance, Invoices**.

1. **Work order** tab: **Edit terms** if needed, then **Issue to client**.
2. Company Admin: **Work orders**, open it, check the PDF, click **Sign work order**.

**Expect:** work order **Draft → Issued → Client signed**. The signer's name and time are recorded.

**Try to break it:** the Company User should see the work order but no **Sign work order** button.

### 4b. Operations Admin: matching and offers

**Do:**

1. **Matching** tab: pick the position and click **Run matching**.
2. Look at the ranked list and the score breakdown. Check the **exclusions** list for providers that were left out and why (Distance, Experience, Documents, Calendar, Not available, On leave, Commitment, Blocked, No eligible workers).
3. Select the Professional and the Vendor, set a response deadline, and click **Invite selected**.

**Expect:**

- Job status **Open → Matching → Allocating**.
- Both providers appear on the **Invitations** tab as **Sent**.

**Try to break it:**

- If the Professional is missing, check the exclusion reason. Usually the location or working days do not fit.
- Try **Override and add** on an excluded provider. It needs a justification, and is not offered for calendar, availability, leave, commitment, block or document reasons.

### 4c. Professional and Vendor Admin: answer the offer

**Do:**

- Professional: **Offers**, open the offer, answer interested for the whole period (or **Only some dates**).
- Vendor Admin: open the offer, offer a headcount of 2 and name the two workers.
- Optionally, on a second offer, click **Not interested**.

**Expect:**

- The offer does not show the company's bill rate or the exact site address.
- Invitation status **Viewed → Responded interested**.

### 4d. Operations Admin: propose

**Do:** **Proposals** tab. Under **Interested candidates**, tick the Professional and one vendor worker. Click **Create draft proposal**. On the proposal page, **Acknowledge** any warnings (low rating, partial availability, match override), then submit.

**Expect:** proposal **Draft → Pending approval**. The places are held for those people.

### 4e. Allocation Approver: approve

**Do:** sign in as `alloc@test.local`. **Approvals**, open the proposal, click **Approve**.

**Expect:**

- Proposal **Approved**. Assignments are created with status **Confirmed**.
- Job **Partially staffed** or **Staffed**. Work order **Active**.
- The company sees the people under **Assigned staff**, without their rates.

**Try to break it:**

- As the Super Admin, create a proposal and then try to approve it yourself. It should be refused (self-approval is not allowed).
- Approve a proposal for a job whose work order is not signed. It should be refused.
- **Reject** a second proposal with a reason. The held places should be released, and the proposal can be cloned.

### 4f. Professional: work, attendance and leave

**Do:**

1. **Work:** open the assignment. Check the site address, timings and your pay rate.
2. Check in. Either allow GPS, or use the **Site code** (the Company Admin can show the site's QR code on **Daily operations** with **Site for QR**). Optionally add a selfie.
3. Later, check out.
4. **Leave:** request leave for a future date with a type and reason. Try a second request that overlaps it.
5. Optionally, on the assignment, click **I can't do this work** to ask for a cancellation.

**Expect:**

- The first check-in moves the assignment to **Active** and the job to **In progress**.
- Checking in more than the late-after minutes after shift start marks the day **late**. Outside the attendance radius it is flagged, not blocked.
- The overlapping leave request is refused.

**Try to break it:**

- Check in on a day that is not a working day. You should see "not scheduled today".
- Type a wrong site code. It should be refused.

### 4g. Vendor Admin: proxy attendance

**Do:** open the worker's assignment and mark attendance for today on their behalf. Request leave for a worker.

**Expect:** the record is tagged as proxy. Future dates are refused.

### 4h. Company Admin or Company User: daily operations, complaint, rating

**Do:**

1. **Daily operations:** choose today. Check each person's state (present, late, checked out, absent, on leave, not yet due, day off).
2. **Confirm** the Professional's day. **Dispute** the vendor worker's day with a reason.
3. **Complaints → Raise a complaint:** pick the job or a person, choose a severity, describe the issue.
4. After the Operations Admin completes an assignment (4i), **Rate** it on **Assigned staff** (1 to 5 stars).

**Expect:**

- Disputing a day opens a complaint automatically.
- A day cannot be confirmed twice.
- Rating a second time is refused. Rating an assignment that is not completed is refused.

### 4i. Operations Admin: leave, attendance and assignments

**Do:**

- **Leave:** approve the professional's leave. Note the clashing assignments shown.
- **Attendance:** correct a record with a reason. The before and after values should be kept.
- **Assignments:** handle the cancellation request (**Approve cancellation** or **Decline**). **Complete** the Professional's assignment so it can be rated.

**Expect:** approved leave blocks check-in on those days and excludes the person from matching.

### 4j. Support Agent: complaints

**Do:** sign in as `support@test.local`. **Complaints**, open the complaint. **Start work**, reply, add an internal note, then **Resolve** with an outcome and **Close**.

**Expect:**

- The SLA countdown shows on the queue.
- The company sees the reply but **never the internal note**.
- The raiser can **Reopen** a resolved complaint.
- Jobs, assignments and payments are visible but read only: no edit, approve or pay buttons.

---

## Step 5: Money

### 5a. Finance Admin: invoices

**Do:** sign in as `finance@test.local`.

1. Open the job's **Invoices** tab. Choose **A quotation milestone** with `ADVANCE`, click **Create draft**.
2. Choose **Confirmed attendance**, set the period that covers the confirmed day, click **Create draft**.
3. Or, on **Invoices**, use **Billing run** for a period to create drafts for every job.
4. Open a draft, check the lines and GST, then **Issue** it. Download the **PDF**.
5. Issue a **Credit note** for a small amount on one invoice.

**Expect:**

- Issued invoices get a gap-free number (prefix / financial year / 000001).
- The due date follows the company's credit period.
- Only **confirmed** attendance days are billed, and each day only once.
- The company gets a notification.

**Try to break it:**

- Create a second attendance draft for the same period. Nothing should be billed twice ("nothing to bill").
- Credit note larger than the balance. It should be refused.
- Edit an issued invoice. It should be locked.

### 5b. Company Admin: pay

**Do:**

1. **Invoices:** pick an invoice and pay online. The simulator succeeds at once.
2. On another invoice, click **I paid by bank / cheque**. Enter the method, bank, reference, date and a proof file, and pay **more** than the balance (this leaves unapplied money for the refund test).
3. **Payments:** check the history.

**Expect:**

- The online payment becomes **Success** and the invoice **Paid** (or **Partially paid**).
- The offline payment is **Pending verification** until finance verifies it.

**Try to break it:** record a second offline payment with the same reference and bank. It should be refused as a duplicate.

### 5c. Finance Admin: payments, refunds, reconciliation

**Do:**

1. **Client payments:** open the offline payment and verify it. For a cheque, click **Deposited** then **Cleared** (or **Bounced**).
2. Check the allocation to the invoice and the leftover **unapplied** amount. Try **Reverse** on an allocation.
3. **Refund** part of the unapplied money with a reason.
4. **Receivables:** check the ageing buckets and unapplied payments.
5. **Reconciliation:** run a gateway reconciliation for today. Import a small bank statement CSV, map the columns, and **Match** or **Resolve** the exceptions.

**Expect:**

- Small refunds are approved on request. Refunds above `refund.secondApprovalThresholdPaise` wait for a second person.
- A refund can never exceed the unapplied amount.
- Importing the same statement twice adds nothing.

### 5d. Finance Approver: second approval

**Do:** request a refund above the threshold (change the setting temporarily if needed). Sign in as `finapprove@test.local` and **Approve** it. For an offline refund, **Mark paid back** with a bank reference.

**Try to break it:** the Finance Admin who requested the refund tries to approve it. It should be refused.

### 5e. Payroll

**Do:**

1. **Payroll Admin** (`payroll@test.local`): **Payroll**, set the period covering the confirmed day, click **Calculate**.
2. Open the run. Check one line per person, days, wage and components. **Hold** one line, then **Release** it.
3. **Payroll Approver** (`payapprove@test.local`): **Approve** the run.
4. **Payroll Admin:** **Mark paid** each line with a date and bank reference.
5. **Professional:** **Earnings**, download the **Payslip**. **Vendor Admin:** check the statement for the worker's line.

**Expect:**

- Wages use the **pay rate**, never the bill rate.
- Run status **Calculated → Approved → Partially paid → Paid**.
- Payees see their lines only after approval.
- The vendor worker's line is payable to the vendor.

**Try to break it:**

- The Payroll Admin tries to approve their own run. It should be refused.
- Calculate a second run over the same period. The already-reserved days should not be paid again.
- Correct attendance on a paid day (as Operations Admin). It should be refused.

---

## Step 6: Advertising

### 6a. Advertiser Admin (+919800000501): register

**Do:** go to `/advertise`, check the price list, click **Start advertising**. Sign up as **An advertiser**. On the dashboard, **Register** the business: legal name, contact, website (must start with `http` or `https`), product categories.

**Expect:** advertiser status **Pending**. **Campaigns → New campaign** is not allowed yet.

### 6b. Advertising Admin: approve the advertiser

**Do:** sign in as `ads@test.local`. **Advertisers**, open the business, approve it. On a second test advertiser, try **Reject** with a reason.

**Expect:**

- Status **Approved**. The legal name is now locked on the advertiser's profile.
- A rejected advertiser can edit the profile and save it to re-apply.

### 6c. Advertiser Admin: create a campaign

**Do:** **Campaigns → New campaign**. Go through the five steps with **Next**:

1. Details.
2. Package and dates. Availability is shown live.
3. States and devices.
4. Creative: upload a desktop image and a mobile image (JPG, PNG, WebP or GIF).
5. Review the price, then **Save and send for review**.

Also try **Save draft** half-way, leave, and come back to finish it.

**Expect:** campaign status **Submitted**.

**Try to break it:**

- Upload a non-image file as the creative. It should be rejected.
- Choose dates on the exclusive package that overlap another booking. They should show as unavailable.

### 6d. Super Admin: review

Reviewing advertiser campaigns needs `ad.approve`, which only the Super Admin has by default. The Advertising Admin can pause, resume and stop campaigns (`ad.publish`) but not review them.

**Do:** as Super Admin, **Advertiser campaigns**, open the campaign. **Start review**, then **Approve**. On other test campaigns, try **Ask for changes** (with a note) and **Reject**.

**Try to break it:** as the Advertising Admin, open the same campaign. **Start review**, **Approve**, **Ask for changes** and **Reject** should be hidden, or refused if clicked. If they are shown, report it.

**Expect:**

- **Submitted → Under review → Approved / Payment pending**. The days are reserved in **Inventory**.
- **Ask for changes** sends it back to the advertiser as **Changes required**, editable again.
- Rejecting releases the reserved days.

### 6e. Advertiser Admin: pay and run

**Do:** open the campaign and pay. Then try **Pause** and **Resume**.

**Expect:**

- Status **Scheduled**, or **Active** if it starts today.
- **Billing** shows the GST invoice. Its **PDF** downloads.
- The ad appears on the site in its placement while active.
- An unpaid approved campaign lapses after the payment hold (72 hours by default) and its days are released.

### 6f. Refunds

**Do:** as the Super Admin or Finance Admin, open **Ad payments**, find the payment, **Refund** part of it with a reason. Sign in as the Finance Approver and **Approve** it (or **Reject**).

**Try to break it:** the person who requested the refund tries to approve it. It should be refused.

### 6g. Advertising Analyst

**Do:** sign in as `analyst@test.local`. Open every advertising page.

**Expect:** everything is visible, but there are no **Approve**, **Edit**, **New** or **Pause** buttons. Pasting an edit URL such as `/admin/advertising/ads/new` should be refused when saving.

### 6h. Advertiser User (+919800000502)

**Do:**

1. Sign up as **An advertiser** but do not register a business.
2. Super Admin: **Users**, find that user, **Add role** → **Advertiser User** for the advertiser from 6a.
3. Sign in again as +919800000502.

**Expect:** the user can create and edit campaigns, but has no **Billing** menu and cannot pay. Pasting `/advertiser/billing` should be refused.

### 6i. Admin-managed ads (Phase 8a)

**Do:** as Advertising Admin, **Advertisements → New advertisement**. Go through Basics, Creative, Destination, Placements, Schedule, Targeting and Delivery. Submit it. Then, as Super Admin, approve and activate it. Group ads under **Campaigns**.

**Expect:** the Advertising Admin cannot approve their own ad (no `ad.approve`). Once active, it shows on the site in its placement.

---

## Known gaps (not bugs to report)

- Ad views and clicks show **zero**, because tracking is not built yet. Spend and CPC/CPM budget exhaustion depend on it.
- Limiting staff access to a state or city comes in Phase 10.
- **Vendor Workers cannot sign in.** Workers are records the Vendor Admin manages, and nothing creates login accounts for them. The Vendor Admin marks their attendance instead.
- Complaint forms do not offer attachments yet, and complaints cannot link to invoices or payments.
- Payroll payouts are recorded by hand (bank reference). There is no bank payout.
- No preview of how an advertiser's creative will look in each slot. The wizard shows the uploaded images.
- Ad location targeting is by state only, not city.

## Results log

Copy this table into the test session notes, one row per check.

| Date | Tester | Step | Role | Result (pass / fail / blocked) | What happened | Screenshot or issue link |
|---|---|---|---|---|---|---|
| | | | | | | |

When reporting a failure, include the URL, the account used, what you clicked, the error message shown, and the time (so the API console log can be matched).

## Testing on the live server

The live server can use the same codes while it is used for testing only (decided 2026-12-05). In the Hostinger environment variables, set:

| Variable | Value |
|---|---|
| `ALLOW_DEV_AUTH_IN_PRODUCTION` | `true` |
| `DEV_FIXED_OTP` | `123456` |
| `DEV_FIXED_TOTP` | `123456` |

Then redeploy or restart. The startup log prints a warning while the codes are on.

Before paying anything on the live server, check whether its payment settings use the simulator or real Razorpay keys.

**Remove all three before real users arrive.** Until then, anyone who knows a mobile number can sign in as that user.

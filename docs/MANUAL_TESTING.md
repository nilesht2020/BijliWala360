# Manual testing by role

A step-by-step guide to testing Bijli Wala by hand, one role at a time. Written 2026-12-05, after Phase 8b.

The steps follow the business flow, because most roles need data created in an earlier step. Steps 2 to 6 were written from the code and have not yet been clicked through in a browser. If a screen does not match, note it.

The 19 built-in roles are defined in `packages/contracts/src/roles.ts`.

## Before you start

- **Run the app locally.** Follow the `run-app` skill. It serves the web app at http://localhost:5173.
  - The root `.env` `MONGO_URI` points at the **live** Atlas database. For testing, start the API against the local replica set instead:
    ```bash
    MONGO_URI='mongodb://127.0.0.1:27117/bijliwala?replicaSet=testset' STORAGE_DRIVER=local DEV_FIXED_OTP=123456 DEV_FIXED_TOTP=123456 pnpm dev:api
    ```
  - If mongod fails with "Invalid featureCompatibilityVersion", the existing data was written by mongod 7.0. Start it with the 7.0 binary:
    ```bash
    MONGOD=$(ls ~/.cache/mongodb-binaries/mongod-x64-win32-7.0.24.exe) bash .claude/skills/run-app/start-mongo.sh
    ```
- **Mobile sign-in:** use any `+91` number. With `DEV_FIXED_OTP=123456` (in the commands above) no SMS is needed: the code is always **123456**, and the sign-in page shows it with a **Use it** button. Without it, a random code is printed in the API console.
- **Staff sign-in:** at `/admin/login` with an email and password, then an authenticator app code.
  - **Dummy authenticator code:** start the API with `DEV_FIXED_TOTP=123456`. The code screen still appears, and `123456` is accepted both when setting up the authenticator (scan the QR code or skip it, then type `123456`) and at every sign-in:
    ```bash
    MONGO_URI='mongodb://127.0.0.1:27117/bijliwala?replicaSet=testset' STORAGE_DRIVER=local DEV_FIXED_OTP=123456 DEV_FIXED_TOTP=123456 pnpm dev:api
    ```
  - Or skip the code screen entirely with `DEV_SKIP_ADMIN_MFA=true` instead.
  - Keep both out of `.env`. The API refuses to start in production if either is set.
- **Emails and SMS are not really sent** (`EMAIL_PROVIDER=console`, `SMS_PROVIDER=console`). They are printed in the API console, and staff invite links appear there.
- **Several roles at once:** each sign-in replaces the previous one in the same browser. Use a normal window, an incognito window and a second browser or profile.
- **Payments** go through the dev payment simulator. No real money moves.
- **What to check for every role:**
  - which menu items appear;
  - what the buttons do;
  - that pasting the URL of a page the role should not reach shows an error, not the data.

### Suggested test numbers

| Account | Mobile |
|---|---|
| Professional | +919800000201 |
| Vendor Admin | +919800000301 |
| Company Admin | +919800000401 |
| Company User | +919800000402 |
| Advertiser Admin | +919800000501 |
| Advertiser User | +919800000502 |

## Step 1: Super Admin setup

1. Sign in at `/admin/login` as the Super Admin. You should see every menu item.
2. Open **Roles** and look through what each role is allowed to do.
3. Open **Users → Add administrator** and create one account per staff role. Any email works, for example `ops@test.local`:
   - Operations Admin, Sales Executive, Allocation Approver, Verification Officer
   - Finance Admin, Finance Approver, Payroll Admin, Payroll Approver
   - Support Agent, Advertising Admin, Advertising Analyst
4. For each account, copy its invite link from the API console. Open it, choose a password, then sign in at `/admin/login` and set up the authenticator.
5. While signed in as Super Admin, do the advertising setup:
   - **Advertising → Placements:** set "Advertiser bookings per day".
   - **Advertising → Packages:** create at least one package.
   - **Advertising → Product categories:** add a few.

## Step 2: Sign up the partners (`/login`, pick the account type)

6. **Professional (…201):** open Registration, fill in the profile, upload documents, pay the fee and submit.
7. **Vendor Admin (…301):** register the vendor, add workers under **Workers**, then submit.
8. **Verification Officer:** open **Verification** and open each registration. Verify the documents and approve or reject.
   - Check that the Jobs and Finance menus are hidden for this role.

## Step 3: Company, enquiry and quotation

9. **Company Admin (…401):**
   - Register the company and add a **Site**.
   - Under **Team**, add …402 as a Company User.
   - Raise an **Enquiry**.
10. **Company User (…402):** sign in. You should see enquiries, jobs and daily operations, but no Quotations, Invoices, Payments or Team.
11. **Sales Executive:** open **Enquiries**, then the enquiry, then build and send a **quotation**.
12. **Company Admin:** open **Quotations** and accept it.

## Step 4: Job, staffing and work

13. **Operations Admin:**
    - Create the **Job** and **Work order**. Send the work order to the company, and have the Company Admin sign it.
    - Run matching, send offers, and propose who to allocate.
14. **Professional or Vendor Admin:** open **Offers** and accept.
15. **Allocation Approver:** open **Approvals** and approve the proposal.
    - Also check that a proposal cannot be approved by the same person who proposed it.
16. **Professional:** open **Work**, check in for attendance, and request leave.
    - The **Vendor Admin** marks attendance for their workers.
    - **Vendor Worker cannot sign in yet.** Workers are records the Vendor Admin manages, and nothing creates login accounts for them, so this role cannot be tested directly.
17. **Company Admin or Company User:** open **Daily operations** and review the attendance. Raise a **Complaint** and give a rating.
18. **Support Agent:** handle the complaint. Check that jobs and payments are read-only.
    - The Operations Admin's **Leave** and **Attendance** queues handle the leave request.

## Step 5: Money

19. **Finance Admin:**
    - Open **Invoices** and issue the invoice.
    - Record an offline payment under **Client payments**.
    - Request a refund.
    - Look at **Receivables** and **Reconciliation**.
20. **Company Admin:** open **Invoices** and pay online through the simulator.
21. **Finance Approver:** approve the refund. It must be a different person from whoever requested it, so a self-approval should be blocked.
22. **Payroll Admin:** open **Payroll** and prepare a run.
    - Then the **Payroll Approver** approves it, and the Payroll Admin pays it.
    - The Professional checks **Earnings**.

## Step 6: Advertising

23. **Advertiser Admin (…501):** go to `/advertise`, click **Start advertising** and register the business. It shows as Pending.
24. **Advertising Admin:** open **Advertisers** and approve the business.
25. **Advertiser Admin:** open **Campaigns → New**, go through the five-step form, and submit.
26. **Advertising Admin:** open **Advertiser campaigns**, start the review and approve.
    - Also try asking for changes, and rejecting.
27. **Advertiser Admin:** pay for the campaign.
    - The status moves to Scheduled, or to Active if it starts today.
    - **Billing** shows the GST invoice.
    - Try pausing and resuming the campaign.
28. **Refunds:** the Super Admin or Finance Admin requests a refund under **Ad payments**, and the Finance Approver approves it.
29. **Advertising Analyst:** can see everything in advertising but has no approve or edit buttons.
30. **Advertiser User (…502):** sign up as an advertiser but do not register a business.
    - The Super Admin then opens **Users**, finds that user and adds the **Advertiser User** role for that advertiser.
    - That user can manage campaigns but sees no **Billing** menu.

## Known gaps (not bugs to report)

- Ad views and clicks show **zero**, because tracking is not built yet.
- Limiting staff access to a state or city comes in Phase 10.
- Vendor workers have no sign-in (see step 16).

## Testing on the live server

The live server can use the same codes while it is used for testing only (decided 2026-12-05). In the Hostinger environment variables, set:

| Variable | Value |
|---|---|
| `ALLOW_DEV_AUTH_IN_PRODUCTION` | `true` |
| `DEV_FIXED_OTP` | `123456` |
| `DEV_FIXED_TOTP` | `123456` |

Then redeploy or restart. The startup log prints a warning while the codes are on.

**Remove all three before real users arrive.** Until then, anyone who knows a mobile number can sign in as that user.

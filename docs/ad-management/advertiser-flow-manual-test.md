# Advertiser Flow — Manual Test Guide (end to end)

How to check the **whole advertiser journey** by hand: a business finds the "Advertise" page, signs up, gets approved, books a slot, is reviewed, pays, sees the ad go live, manages it, gets an invoice, and (if needed) a refund.

Every stage gives you **what to do**, **example data** to type, **what you should see**, and **what to try to break**. A complete worked run with times is in [Part 5](#part-5--one-complete-worked-run).

> The broader guide `docs/ad-management/manual-test-guide.md` also covers staff-made ads, analytics and every permission. This guide covers only the advertiser marketplace, in more depth.

---

## Contents

- [Part 1 — The flow at a glance](#part-1--the-flow-at-a-glance)
- [Part 2 — Before you start](#part-2--before-you-start)
- [Part 3 — One-time setup (Super Admin)](#part-3--one-time-setup-super-admin)
- [Part 4 — The advertiser journey, stage by stage](#part-4--the-advertiser-journey-stage-by-stage)
  - [Stage 1 — Find the Advertise page](#stage-1--find-the-advertise-page)
  - [Stage 2 — Sign up](#stage-2--sign-up)
  - [Stage 3 — Register the business](#stage-3--register-the-business)
  - [Stage 4 — Staff approve the business](#stage-4--staff-approve-the-business)
  - [Stage 5 — Create a campaign (5-step wizard)](#stage-5--create-a-campaign-5-step-wizard)
  - [Stage 6 — Staff review the campaign](#stage-6--staff-review-the-campaign)
  - [Stage 7 — Pay](#stage-7--pay)
  - [Stage 8 — The ad goes live](#stage-8--the-ad-goes-live)
  - [Stage 9 — Pause, resume, stop](#stage-9--pause-resume-stop)
  - [Stage 10 — Billing and GST invoice](#stage-10--billing-and-gst-invoice)
  - [Stage 11 — The campaign ends](#stage-11--the-campaign-ends)
  - [Stage 12 — Refunds](#stage-12--refunds)
  - [Stage 13 — A second person at the advertiser](#stage-13--a-second-person-at-the-advertiser)
- [Part 5 — One complete worked run](#part-5--one-complete-worked-run)
- [Part 6 — Extra scenarios](#part-6--extra-scenarios)
- [Part 7 — Security checks](#part-7--security-checks)
- [Part 8 — Troubleshooting](#part-8--troubleshooting)
- [Part 9 — Known gaps (do not report)](#part-9--known-gaps-do-not-report)
- [Part 10 — Results checklist](#part-10--results-checklist)

---

## Part 1 — The flow at a glance

```
 ADVERTISER                         STAFF                              SYSTEM (timers)
 ──────────                         ─────                              ───────────────
 /advertise → Start advertising
 Sign up (mobile + code)
 Register business ──────────────▶ Advertising Admin: Approve
   status: Pending                   status: Approved
 New campaign (5 steps)
 Save and send for review ───────▶ Super Admin: Start review
   status: Submitted                 status: Under review
                                    Approve  (days reserved)
                                     status: Approved
 Pay ₹…  (Razorpay / simulator)
   status: Payment pending ─────────────────────────────────────▶ payment confirmed (webhook)
                                                                   status: Scheduled (future start)
                                                                        or Active (starts today)
                                                                   start date reached → Active
 Ad shows on the website
 Pause / Resume (optional)
                                                                   end date passed → Expired
 Billing: invoice PDF
```

### Advertiser (business) statuses

| Status | Meaning | Can send campaigns for review? |
|---|---|---|
| **Pending** | Registered, waiting for staff. | No (drafts only) |
| **Approved** | Staff approved the business. | Yes |
| **Active** | Has had at least one paid campaign. | Yes |
| **Rejected** | Staff refused. The advertiser can fix the profile and save to apply again. | No |
| **Suspended** | Staff blocked the account. Its campaigns are not shown. | No |

### Campaign statuses

| Status | Meaning | Who moves it on |
|---|---|---|
| **Draft** | Saved, not sent. Editable. | Advertiser: **Send for review** |
| **Submitted** | Waiting for staff. | Super Admin: **Start review** / **Approve** / **Ask for changes** / **Reject** |
| **Under review** | Staff are looking at it. | Super Admin: **Approve** / **Ask for changes** / **Reject** |
| **Changes required** | Staff sent it back with a note. Editable. | Advertiser: edit, **Send for review** |
| **Approved** | Placement days are reserved. Waiting for payment. | Advertiser: **Pay** |
| **Payment pending** | The advertiser has started paying. Days still reserved. | The payment is confirmed (webhook) |
| **Scheduled** | Paid, starts on a future date. | Timer, on the start date |
| **Active** | Paid and showing on the website. | Pause, or the timer at the end date |
| **Paused** | Paid, hidden for now. | **Resume** |
| **Expired** | Ended: end date passed, stopped by staff, or never paid in time. | — |
| **Rejected** | Refused by staff. Days released. | — |

Edits are allowed only in **Draft** and **Changes required**. Days are reserved in **Approved, Payment pending, Scheduled, Active, Paused**.

---

## Part 2 — Before you start

### 2.1 Where to test

Test **locally** or on a **staging** server. **Never on the live site**: the steps create businesses, campaigns and payments.

### 2.2 Run the app locally (safely)

The root `.env` points `MONGO_URI` at the **live** database. Always override it when you start the API (see `docs/MANUAL_TESTING.md` › *Run the app locally* for starting MongoDB):

```bash
MONGO_URI='mongodb://127.0.0.1:27117/bijliwala?replicaSet=testset' \
STORAGE_DRIVER=local DEV_FIXED_OTP=123456 DEV_FIXED_TOTP=123456 \
pnpm dev:api
```

Web: http://localhost:5173 · API: http://localhost:3000

### 2.3 Choose a payment mode

Paying behaves differently depending on whether the API has Razorpay keys.

| Mode | How to get it | What happens when you click **Pay** |
|---|---|---|
| **A. Simulator (recommended for local)** | Start the API with the three Razorpay values blank (command below). | No Razorpay window. The payment succeeds at once and the campaign moves to **Scheduled** / **Active** within a second or two. No money moves. |
| **B. Razorpay test mode** | Keys starting `rzp_test_` plus a webhook secret, **and** a tunnel so Razorpay's webhook can reach your API (see `docs/handover/INTEGRATIONS.md` › Razorpay). | The real Razorpay window opens. Use test card `4111 1111 1111 1111` (any future expiry, any CVV) or UPI `success@razorpay`. The campaign is marked paid only when the webhook arrives. |
| **C. Razorpay live keys** | — | **Real money. Do not use for testing.** If you must, use a ₹1 package and refund it afterwards. |

> The local `.env` already has Razorpay values set. Check whether the key is `rzp_test_…` or `rzp_live_…` before paying. To force the simulator, start the API like this:

```bash
MONGO_URI='mongodb://127.0.0.1:27117/bijliwala?replicaSet=testset' \
STORAGE_DRIVER=local DEV_FIXED_OTP=123456 DEV_FIXED_TOTP=123456 \
RAZORPAY_KEY_ID= RAZORPAY_KEY_SECRET= RAZORPAY_WEBHOOK_SECRET= \
pnpm dev:api
```

Check: with the simulator, clicking **Pay** does **not** open a Razorpay window.

### 2.4 Sign-in

| Who | Where | How |
|---|---|---|
| Staff | `/admin/login` | Email + password, then authenticator code `123456` (local/test only). |
| Advertisers | `/login/advertiser`, or `/login?as=ADVERTISER` (what **Start advertising** opens) | Mobile number, then code `123456` (local/test only). |

**Use a fresh mobile number for every new advertiser.** The account type chosen at first sign-in cannot be changed.

### 2.5 Test people

Staff accounts are created as in `docs/MANUAL_TESTING.md` › *Step 1*.

| Person | Sign-in | Plays |
|---|---|---|
| Super Admin | your admin email | Setup; **reviews campaigns** (only role with `ad.approve` by default) |
| Advertising Admin | `ads@test.local` | Approves/rejects/suspends advertisers; pauses/resumes/stops campaigns. **Cannot review campaigns.** |
| Finance Admin | `finance@test.local` | Requests refunds |
| Finance Approver | `finapprove@test.local` | Approves refunds (must be a different person) |
| **Sharma Electricals** (Advertiser A) | `+919800000501` | The main advertiser |
| Sharma's colleague (Advertiser User) | `+919800000502` | Second person at Sharma; no billing |
| **Verma Tools** (Advertiser B) | `+919800000503` | Rejection, changes-requested and capacity tests |
| **Patil Solar** (Advertiser C) | `+919800000504` | Suspension, exclusive and lapse tests |
| **Rao Cables** (Advertiser D, Karnataka) | `+919800000505` | IGST invoice test |

Tip: use three browser windows: a normal one for staff, a private one for the advertiser, and a second browser for a second advertiser.

### 2.6 Images to prepare

Accepted: **JPEG, PNG, WebP, GIF**; at least 50 × 50 px; at most **4000 px** on either side and **2 MB** (both are settings). Write the size and a big label on each image ("SHARMA HOME TOP") so you can spot it on the site.

| File | Size (px) | Use |
|---|---|---|
| `sharma-970x250.png` | 970 × 250 | Desktop banner for the home page slots |
| `sharma-mobile-320x50.png` | 320 × 50 | Optional mobile image |
| `verma-728x90.png` | 728 × 90 | Category top / footer |
| `patil-300x250.png` | 300 × 250 | Category sidebar (desktop only) |
| ❌ `tiny-40x40.png` | 40 × 40 | Must be refused: too small |
| ❌ `huge-5000x500.png` | 5000 × 500 | Must be refused: too wide |
| ❌ `big-3mb.jpg` | over 2 MB | Must be refused: too large |
| ❌ `logo.svg` | — | Must be refused: SVG not allowed |
| ❌ `notes.pdf` | — | Must be refused: not an image |
| ❌ `fake.png` | a text file renamed `.png` | Must be refused: content is checked, not the name |

### 2.7 Website slots (placements)

| Slot name on screen | Code | Where | Size | Devices |
|---|---|---|---|---|
| Home — below hero | `AD_HOME_TOP` | Home page, under the big hero | 970 × 250 | All |
| Home — services spotlight | `AD_HOME_MIDDLE` | Home page, under Services | 970 × 250 | All |
| Home — after blog | `AD_HOME_BOTTOM` | Home page, after the blog (up to 2 cards) | 600 × 314 | All |
| Service category — top | `AD_CATEGORY_TOP` | e.g. `/services/electrical`, under the heading | 728 × 90 | All |
| Service category — sidebar | `AD_CATEGORY_SIDEBAR` | Category page, beside Specialisations | 300 × 250 | Desktop only |
| Site footer | `AD_FOOTER` | Above the footer on public pages | 728 × 90 | All |
| Mobile sticky bar | `AD_MOBILE_STICKY` | Bottom of the screen on phones | 320 × 50 | Mobile only |

### 2.8 Timers (things that are not instant)

| Timer | Runs | Does |
|---|---|---|
| Marketplace tick | every minute | Releases unpaid reservations after the payment hold; starts campaigns on their start date; expires them after the end date |
| Ad cache | instantly, 30-second fallback | The website picks up changes (allow up to 30 s) |

All dates are **IST**.

---

## Part 3 — One-time setup (Super Admin)

Sign in at `/admin/login` as the Super Admin.

### 3.1 Settings that make testing faster

**Advertising → Settings** (`/admin/advertising/settings`). Note the current values first so you can restore them.

| Setting | Default | Set for testing | Why |
|---|---|---|---|
| Earliest start (min lead days) | 1 | **0** | Lets a campaign start **today**, so you can see it go live without waiting a day |
| Payment hold hours | 72 | **1** | Lets you test the "approved but never paid" lapse in an hour |
| Longest campaign (days) | 180 | 180 | Keep; used in a negative test |
| Bookings per placement per day (default) | 3 | 3 | Keep |
| Largest creative (bytes) | 2 MB | 2 MB | Keep |
| Largest width or height (px) | 4000 | 4000 | Keep |

### 3.2 Placement capacity

**Advertising → Placements** → open **Home — below hero** → set **Advertiser bookings per day** to **2** → Save.

Expect: saved. With capacity 2, a third booking for the same day must be refused (used in [Scenario 6.3](#63-two-advertisers-fill-a-slot-a-third-is-refused)).

### 3.3 Packages (the price list)

**Advertising → Packages → New package.** Create these. Prices are before GST; GST 18%.

| Package name | Pricing | Price | Placements | Exclusive | Min budget | Used for |
|---|---|---|---|---|---|---|
| Home banner — daily | Fixed daily | ₹500 / day | Home — below hero | No | — | Main happy path |
| Category banner — weekly | Fixed weekly | ₹3,000 / week | Service category — top, Site footer | No | — | Rounding example |
| Home takeover | Fixed daily | ₹2,000 / day | Home — below hero | **Yes** | — | Exclusive test |
| Clicks — category | CPC | ₹5 / click | Service category — top | No | ₹1,000 | Budget example |
| Payment test ₹1 | Fixed daily | ₹1 / day | Site footer | No | — | Cheap real-payment test (mode B/C) |

Make sure each is **Active** and its "effective from" date is today or earlier.

### 3.4 Product categories

**Advertising → Advertisers → Product categories** (`/admin/advertising/product-categories`). Add: **Electrical goods**, **Lighting**, **Tools**, **Solar**, **Cables and wires**.

### 3.5 How prices are worked out (use these to check every screen)

**Fixed packages** charge whole units over the dates (rounded **up**), then add GST.

| Example | Calculation | Subtotal | GST 18% | **Total** |
|---|---|---|---|---|
| Home banner — daily, 7 days | 7 × ₹500 | ₹3,500 | ₹630 | **₹4,130** |
| Home banner — daily, 1 day | 1 × ₹500 | ₹500 | ₹90 | **₹590** |
| Category banner — weekly, 10 days | 10 ÷ 7 = 1.43 → **2 weeks** × ₹3,000 | ₹6,000 | ₹1,080 | **₹7,080** |
| Category banner — weekly, 7 days | 1 week × ₹3,000 | ₹3,000 | ₹540 | **₹3,540** |
| Home takeover, 3 days | 3 × ₹2,000 | ₹6,000 | ₹1,080 | **₹7,080** |
| Payment test ₹1, 1 day | 1 × ₹1 | ₹1.00 | ₹0.18 | **₹1.18** |

A "month" package counts 30 days: 31 days on a monthly package = 2 months.

**CPC / CPM packages** charge a **prepaid budget** the advertiser types in (at least the package minimum), plus GST.

| Example | Budget | GST 18% | **Total** |
|---|---|---|---|
| Clicks — category, budget ₹2,000 | ₹2,000 | ₹360 | **₹2,360** |
| Clicks — category, budget ₹500 | below the ₹1,000 minimum | — | **No price shown; cannot submit** |

**Expect after setup:** signed out, `/advertise` lists every active package with its price.

---

## Part 4 — The advertiser journey, stage by stage

### Stage 1 — Find the Advertise page

| # | Do | Expect |
|---|---|---|
| 1.1 | Signed out, open the home page and click **Advertise** in the footer. | Opens `/advertise`, heading "Advertise on BijliWala360". |
| 1.2 | Scroll to the packages section. | The live price list from 3.3: each package's name, price per unit, GST note; "minimum budget ₹1,000" on the CPC package; an exclusive note on **Home takeover**. |
| 1.3 | Click the placement preview buttons (e.g. **In-Feed Card**). | The preview changes. No errors. |
| 1.4 | Fill in the campaign inquiry form (Name: Rohit Sharma, Company: Sharma Electricals, Contact: 9800000501, a placement, a duration) and submit. | A "Campaign Inquiry Ready" message. If a support email is configured, your email app opens with the inquiry filled in. **The inquiry is not saved in the app.** It only opens an email. |
| 1.5 | Click **Start advertising** (or **Create your advertiser account**). | Goes to `/login?as=ADVERTISER`. |
| 1.6 | Deactivate one package in admin, reload `/advertise`. | It disappears from the list. Re-activate it. |

### Stage 2 — Sign up

| # | Do | Expect |
|---|---|---|
| 2.1 | On `/login?as=ADVERTISER`, enter `+919800000501`, request the code, enter `123456`. | Because you came from **Start advertising**, **An advertiser** is already chosen. Confirm it. |
| 2.2 | — | You land on the advertiser portal (`/advertiser`) with "Advertise on BijliWala360" and the registration form. |
| 2.3 | Before registering, open **Campaigns** in the menu. | "Register your business first" with a **Register** button. |
| 2.4 | Enter a wrong code (`000000`). | Refused. |
| 2.5 | Sign out and sign in again with the same number at `/login`. | Goes straight to the advertiser portal. You are not asked the account type again. |

### Stage 3 — Register the business

Fill in the form on the dashboard. **Example (Sharma Electricals):**

| Field on screen | Example value | Rules |
|---|---|---|
| Registered business name | Sharma Electricals Private Limited | 2–150 characters. **Locked after approval.** |
| Brand name | Sharma Electricals | 2–100 |
| Contact person | Rohit Sharma | 2–100 |
| Designation | Proprietor | optional |
| Email | rohit@sharmaelectricals.example.in | valid email |
| Website | `https://sharmaelectricals.example.in` | optional; must start `http://` or `https://` |
| GSTIN | `27AAPFU0939F1ZV` | optional; first 2 digits must match the address state (27 = Maharashtra) |
| Business address | 12 MG Road, Shivajinagar, Pune, Maharashtra, 411005 | 6-digit pincode; state required |
| Product categories | Electrical goods, Lighting | at least 1, at most 10 |
| About your business | Wholesale and retail electrical goods in Pune since 1998. | 10–1000 characters |
| Logo | any PNG | optional |

| # | Do | Expect |
|---|---|---|
| 3.1 | Fill in the example and click **Send for approval**. | Toast "Registration sent". Header shows a number like `ADV-…` and status **Pending**. Banner: "Our team is reviewing your business. You can prepare campaigns meanwhile…" |
| 3.2 | While Pending, open **Campaigns → New campaign**, fill it in and **Save draft**. | Allowed: saved as **Draft**. **Save and send for review** is disabled with "You can save this draft now and send it for review once your business is approved." |
| 3.3 | Register Verma Tools (`+919800000503`), Patil Solar (`+919800000504`) and Rao Cables (`+919800000505`, address in Bengaluru, Karnataka, GSTIN `29AAACR5055K1ZJ`) the same way. | All **Pending**. |

**Try to break it** (use a fresh number, or edit before approval):

| Input | Expect |
|---|---|
| Website `sharmaelectricals.example.in` (no `http`) | "Enter a full web address" |
| Website `ftp://sharma.example.in` | "Use an http or https address" |
| GSTIN `29AAACR5055K1ZJ` with a **Maharashtra** address | "The GSTIN does not belong to the address state" |
| GSTIN `ABC123` | Refused (bad format) |
| Email `rohit@` | "Enter a valid email address" |
| No product category | "Choose at least one product category" |
| About = "Shop" | "Tell us a little about your business" |
| Pincode `4110` | "Must be a 6-digit pincode" |

### Stage 4 — Staff approve the business

Sign in as the **Advertising Admin** (`ads@test.local`). Open **Advertising → Advertisers**.

| # | Do | Expect |
|---|---|---|
| 4.1 | Filter by status **Pending**; search "Sharma". | Sharma Electricals is listed. |
| 4.2 | Open it, check the details, click **Approve**. | **Approved**. The advertiser gets a notification (bell). |
| 4.3 | As Sharma, reload the dashboard and open **Business profile**. | Status **Approved**; the Pending banner is gone; **Registered business name** can no longer be changed. Other fields can. |
| 4.4 | Open Verma Tools, click **Reject**, leave the reason empty. | Refused: "Give a reason". |
| 4.5 | Reject Verma with reason "GSTIN does not match the legal name". | **Rejected**. As Verma: a red banner "Your registration was not approved…" with the reason. |
| 4.6 | As Verma, correct the details and **Save profile**. | Back to **Pending**. As staff, **Approve** it. |
| 4.7 | Approve Patil Solar and Rao Cables. | **Approved**. |
| 4.8 | Try to approve Sharma again. | Not offered, or refused ("An advertiser that is approved cannot be approved"). |

Suspension is tested in [Scenario 6.5](#65-suspended-advertiser).

### Stage 5 — Create a campaign (5-step wizard)

Sign in as **Sharma Electricals**. Click **New campaign** (dashboard) or **Campaigns → New campaign**. The steps are shown at the top: **Details → Package and dates → Audience → Creative → Review**. Move with **Next** / **Back**. **Save draft** is available on every step.

**Example campaign: "Sharma — summer fans"** (with min lead days = 0)

**Step 1 — Details**

| Field | Example |
|---|---|
| Campaign name | Sharma — summer fans |
| Objective | Product promotion |

Other objectives: Brand awareness, Dealer promotion, Website traffic, Lead generation, Product launch.

**Step 2 — Package and dates**

| Field | Example |
|---|---|
| Package | Home banner — daily (₹500 per day) |
| Start date | today |
| End date | today + 6 days (7 days in all) |
| Where your ad shows | Home — below hero (ticked automatically) |

Expect on this step:
- An **Availability** grid for your dates: each day shows free places (2 per day on Home — below hero).
- The price: **₹3,500 + ₹630 GST = ₹4,130**.
- Changing the end date to today + 9 (10 days) changes it to **₹5,000 + ₹900 = ₹5,900**. Set it back.
- Choosing **Clicks — category** shows a **Budget (before GST)** box with the hint "At least ₹1,000". Budget ₹2,000 → **₹2,360**. Switch back to **Home banner — daily**.

**Step 3 — Audience**

| Field | Example | Meaning |
|---|---|---|
| States | Maharashtra | Empty = all India |
| Devices | leave empty | Empty = all devices |

For the first run, **leave States empty** so the ad is certain to show (see [known gaps](#part-9--known-gaps-do-not-report)).

**Step 4 — Creative**

| Field | Example |
|---|---|
| Banner for desktop and tablet | `sharma-970x250.png` |
| Mobile image (optional) | `sharma-mobile-320x50.png` |
| Image description | Sharma Electricals ceiling fans, summer offer |
| Headline (optional) | Summer fan sale: up to 25% off |
| Link opens | `https://sharmaelectricals.example.in/fans?utm_source=bijliwala` |
| Button text (optional) | Shop fans |

**Step 5 — Review**

Expect: name, objective, package and price label, dates, placements, audience ("All India · all devices"), link, the uploaded banner, and **₹3,500 + ₹630 GST = ₹4,130**. Note under it: "Our team reviews every campaign. Once approved, you pay online and your placement days are held for you until payment."

| # | Do | Expect |
|---|---|---|
| 5.1 | Click **Save and send for review**. | Toast "Campaign sent for review". The campaign page opens: number `ACM-…`, status **Submitted**. |
| 5.2 | **Campaigns** list. | Row: name, dates, "Home — below hero", total **₹4,130**, **Submitted**. Filter by status works. |
| 5.3 | Dashboard. | "In review" tile shows 1. |
| 5.4 | Open the campaign. | No **Edit** button (Submitted is not editable). No **Pay** yet. |
| 5.5 | Go back to the draft from 3.2. Click **Send for review** (now the business is approved). | **Submitted**. |
| 5.6 | Create another draft and click **Delete** → confirm. | Gone from the list. Only drafts show **Delete**. |

**Try to break it** (on a new campaign):

| Input | Expect |
|---|---|
| Campaign name "A" | Refused (at least 2 characters); the wizard jumps back to step 1 and shows "Some details need attention. The step with the first problem is open." |
| No package chosen | "Choose a package" |
| End date before start date | "End date is before start date" |
| Start today with **min lead days = 1** (restore the setting for this check) | "The campaign can start on <tomorrow> at the earliest." |
| 181 days long | "A campaign can run for at most 180 days." |
| Untick every placement | "Pick at least one placement" |
| CPC budget ₹500 | No price; cannot submit |
| Image description "ab" | "Describe the image for screen readers" |
| Link `http://sharma.example.in` | Must start with `https://` |
| Link `https://192.168.1.10/offer` or `https://localhost/x` | Must use a public domain name |
| Link `https://user:pass@shop.example.com` | Must not contain a user name or password |
| Link `https://shop.example.com:8443/` | Must not use a custom port |
| Each ❌ image from 2.6 | Refused with a clear message |
| Headline longer than 90 characters / button text longer than 30 | Refused |

### Stage 6 — Staff review the campaign

**Only the Super Admin** can review campaigns by default (it needs `ad.approve`).

**First, check the Advertising Admin cannot:** sign in as `ads@test.local` → **Advertising → Advertiser campaigns** → open "Sharma — summer fans". **Start review**, **Approve**, **Ask for changes** and **Reject** must not be shown. (Report it if they are.)

Now sign in as the **Super Admin** → **Advertising → Advertiser campaigns** (`/admin/advertising/bookings`).

| # | Do | Expect |
|---|---|---|
| 6.1 | Filter by **Submitted**; open "Sharma — summer fans". | Number, advertiser link, status, all details and the creative image. |
| 6.2 | Click **Start review**. | Toast "Campaign updated". Status **Under review**. As Sharma the campaign also shows **Under review**. |
| 6.3 | Click **Approve**. | Status **Approved**. |
| 6.4 | **Advertising → Inventory**, dates today to today + 6. | Home — below hero shows **1 of 2** used on each of the 7 days. |
| 6.5 | As Sharma, open the campaign. | Status **Approved** and a **Pay ₹4,130** button. Dashboard shows it under **Waiting for payment** with a "pay by" time (now + payment hold). |

Changes requested and rejection are in [Scenario 6.1](#61-changes-requested) and [6.2](#62-campaign-rejected).

### Stage 7 — Pay

As **Sharma** (Advertiser Admin), open the approved campaign.

**Mode A (simulator):**

| # | Do | Expect |
|---|---|---|
| 7.1 | Click **Pay ₹4,130**. | No Razorpay window. Toast "Payment received — We are confirming it with the bank. Your campaign is scheduled in a moment." |
| 7.2 | Reload after a second or two. | Status **Active** (it starts today) or **Scheduled** (future start). A **Payments** card shows `ADP-…`, ₹4,130, **Success**, with an **Invoice** button. |
| 7.3 | Dashboard. | The business status is now **Active**. "Live or scheduled" tile shows 1. "Waiting for payment" no longer lists the campaign. |

**Mode B (Razorpay test).** Use a campaign on **Payment test ₹1** (₹1.18) to keep it small.

| # | Do | Expect |
|---|---|---|
| 7.4 | Click **Pay ₹1.18**. | The Razorpay window opens with ₹1.18 and the campaign description. Status becomes **Payment pending**. |
| 7.5 | Close the window without paying. | Nothing charged. Still payable; **Pay** can be clicked again. |
| 7.6 | Pay with UPI `failure@razorpay`. | Payment **Failed**; the campaign is still payable. |
| 7.7 | Pay with card `4111 1111 1111 1111` or UPI `success@razorpay`. | Window closes, "Payment received". Within seconds of the webhook: **Success**, campaign **Scheduled** / **Active**. |

> The site now asks Razorpay directly after checkout, so 7.7 usually settles at once even without the webhook. If the campaign stays **Payment pending**, see 7.8.

| # | Do | Expect |
|---|---|---|
| 7.8 | As **Finance Admin** or **Super Admin**: **Advertising → Ad payments** → the stuck payment → **Check with Razorpay**. | Captured at Razorpay: "ADP-… is paid", payment **Success** with invoice, campaign **Scheduled** / **Active**. Not captured: "…is not paid at Razorpay yet" with what Razorpay reports. Clicking again: "…was already settled". |
| 7.9 | As **Advertising Admin** or **Advertising Analyst**, open **Ad payments**. | No **Check with Razorpay** button (needs `payment.verify`). |

**As staff:** **Advertising → Ad payments** lists `ADP-…` with status, amount and invoice.

### Stage 8 — The ad goes live

Open the website **signed out** in a private window.

| # | Check | Expect |
|---|---|---|
| 8.1 | Home page (desktop width) | The Sharma banner is under the hero, labelled "Advertisement". Allow up to 30 seconds after payment. |
| 8.2 | Click the banner. | Opens `https://sharmaelectricals.example.in/fans?utm_source=bijliwala` in a **new tab**. |
| 8.3 | Narrow the window to phone width. | The mobile image (`sharma-mobile-320x50.png`) is used instead of the desktop banner. |
| 8.4 | Open `/login`, `/admin/login`, or any signed-in portal. | **No ads** on these pages. |
| 8.5 | As staff: **Advertising → Campaigns**. | A staff campaign record was created for the paid booking (the ad engine uses it). |
| 8.6 | Future start date (if you used one): wait until that date (or set the start to tomorrow and check the next day). | It turns **Active** within about a minute after midnight IST, and the banner shows. |

### Stage 9 — Pause, resume, stop

| # | Who | Do | Expect |
|---|---|---|---|
| 9.1 | Sharma | **Pause** the Active campaign. | **Paused**. The banner leaves the home page (allow 30 s). Days stay reserved. |
| 9.2 | Sharma | **Resume**. | **Active** again; banner back. |
| 9.3 | Sharma | **Pause** a **Scheduled** campaign, then **Resume**. | Paused → back to **Scheduled** (start date in the future). |
| 9.4 | Advertising Admin | On **Advertiser campaigns**, **Pause** then **Resume** Sharma's campaign. | Same as 9.1–9.2. |
| 9.5 | Advertising Admin | **Stop** with an empty note. | Refused: "Tell the advertiser why". |
| 9.6 | Advertising Admin | **Stop** another paid test campaign with "Advertiser request". | **Expired** for good. Remaining days released in Inventory. The advertiser sees the note. No **Resume**. |

Stopping does **not** refund automatically. Refunds are a separate step ([Stage 12](#stage-12--refunds)).

### Stage 10 — Billing and GST invoice

As **Sharma** → **Billing** (`/advertiser/billing`): "Your payments and GST invoices for advertising."

| # | Do | Expect |
|---|---|---|
| 10.1 | Look at the payments table. | `ADP-…`, date/time, campaign link, ₹4,130, **Success**. |
| 10.2 | **Invoices** → open the PDF. | Invoice number in its own series `ADI/…`, SAC **998363**, Sharma's legal name, address and GSTIN `27AAPFU0939F1ZV`. |
| 10.3 | Check the GST split (Sharma is in Maharashtra). | If the platform's GST state is also Maharashtra: **CGST ₹315 + SGST ₹315** on a subtotal of ₹3,500, total ₹4,130. |
| 10.4 | Pay a campaign as **Rao Cables** (Karnataka) on Home banner — daily, 1 day, and open its invoice. | **IGST ₹90** on ₹500, total ₹590 (different state). |
| 10.5 | The campaign page's **Payments** card → **Invoice**. | The same PDF. |

### Stage 11 — The campaign ends

| # | Do | Expect |
|---|---|---|
| 11.1 | Wait until the day after the end date (or book a 1-day campaign for today and check tomorrow). | Within about a minute after midnight IST: **Expired**. Gone from the website. Days released. |
| 11.2 | Open the expired campaign as Sharma. | No Pay, Pause, Resume or Edit buttons. History shows each status change. |
| 11.3 | Dashboard. | "Live or scheduled" goes down by one. |

### Stage 12 — Refunds

Refunds need **two different people**: one requests, another approves.

| # | Who | Do | Expect |
|---|---|---|---|
| 12.1 | Finance Admin | **Advertising → Ad payments** → Sharma's payment → **Request refund**: amount ₹4,130, reason "Campaign stopped by us". | Toast "Refund requested". Refund **Requested**. |
| 12.2 | Finance Admin | Try to approve their own request. | Refused: needs a second person. |
| 12.3 | Finance Admin | Request more than was paid (₹5,000). | Refused. |
| 12.4 | Finance Admin | Reason "test" (under 5 characters). | "Give the reason for the refund". |
| 12.5 | Finance Approver (or Super Admin) | **Approve refund**. | **Processing**, then **Processed** (instant with the simulator; after Razorpay's webhook in mode B). Payment shows **Refunded**. |
| 12.6 | Sharma | **Billing**. | The payment shows "₹4,130 refunded" and status **Refunded**. |
| 12.7 | Finance Admin + Approver | On another payment of ₹590, refund ₹100 and approve. | **Partially refunded**; up to ₹490 can still be refunded. |
| 12.8 | Finance Approver | **Reject** a requested refund with a reason. | Refund **Rejected**; the payment is unchanged. |

### Stage 13 — A second person at the advertiser

| # | Do | Expect |
|---|---|---|
| 13.1 | Sign up `+919800000502` as **An advertiser** but **do not** register a business. | — |
| 13.2 | Super Admin: **Users** → find that user → **Add role → Advertiser User** for Sharma Electricals. | The user now belongs to Sharma. |
| 13.3 | Sign in as `+919800000502`. | Menu: **Dashboard, Campaigns, Business profile**. **No Billing.** |
| 13.4 | Create, edit and send a campaign for review. | Allowed. |
| 13.5 | Open an **Approved** campaign. | **No Pay button.** |
| 13.6 | Paste `/advertiser/billing` in the address bar. | Refused. |
| 13.7 | Pause and resume an Active campaign. | Allowed. |

---

## Part 5 — One complete worked run

A full run on a local machine in **simulator mode**, with min lead days = 0. Times are examples (IST, 23 Dec 2026). Tick each line.

| Time | Who | Action | Result to check | ✓ |
|---|---|---|---|---|
| 10:00 | Super Admin | Settings: min lead days 0, payment hold 1 h. Home — below hero capacity 2. Package "Home banner — daily" ₹500. Categories added. | Saved. `/advertise` shows the package. | |
| 10:05 | Visitor | `/advertise` → **Start advertising** | `/login?as=ADVERTISER` | |
| 10:06 | Rohit (Sharma) | `+919800000501`, code `123456`, An advertiser | Advertiser portal, registration form | |
| 10:08 | Rohit | Registers Sharma Electricals (Stage 3 data) | `ADV-…`, **Pending** | |
| 10:10 | Rohit | Drafts "Sharma — summer fans", 23–29 Dec, Home banner — daily | **Draft**; send is disabled | |
| 10:12 | Advertising Admin | Advertisers → Sharma → **Approve** | **Approved**; Rohit notified | |
| 10:13 | Rohit | Opens the draft → **Send for review** | **Submitted**, `ACM-…`, ₹4,130 | |
| 10:15 | Advertising Admin | Opens it on Advertiser campaigns | No review buttons | |
| 10:16 | Super Admin | **Start review** → **Approve** | **Approved**; Inventory 23–29 Dec: 1 of 2 | |
| 10:17 | Rohit | Dashboard → Waiting for payment → campaign → **Pay ₹4,130** | "Payment received" | |
| 10:17 | — | Reload | **Active** (starts today); Payments: `ADP-…` Success; business **Active** | |
| 10:18 | Visitor | Home page, private window | Sharma banner under the hero, "Advertisement"; click opens the fans page in a new tab | |
| 10:20 | Rohit | Billing → Invoice PDF | `ADI/…`, SAC 998363, ₹3,500 + CGST ₹315 + SGST ₹315 = ₹4,130 | |
| 10:22 | Rohit | **Pause** | **Paused**; banner gone within 30 s | |
| 10:24 | Rohit | **Resume** | **Active**; banner back | |
| 10:30 | Super Admin | Audit log, filter advertising | Registration, approval, submit, review, approve, payment, pause, resume all listed with who and when | |
| 30 Dec 00:01 | — | Timer | **Expired**; banner gone; days released | |

**Pass if** money, invoice, inventory, statuses and the website agree at every line.

---

## Part 6 — Extra scenarios

### 6.1 Changes requested

1. **Verma Tools** submits "Verma — power drills" on Category banner — weekly, 10 days (expect **₹7,080**), with a deliberately blurry image.
2. **Super Admin**: **Ask for changes** with an empty note → refused ("Tell the advertiser why"). Then with "Please use a sharper image and add your logo."
3. **Expect:** **Changes required**. As Verma: a yellow box "Our team asked for changes: Please use a sharper image and add your logo." **Edit** and **Send for review** are back.
4. Verma replaces the image and sends it again → **Submitted** → Super Admin approves → Verma pays.

**Pass if** the note reached the advertiser and editing was possible only while **Changes required**.

### 6.2 Campaign rejected

1. Verma submits "Verma — cheap imports".
2. Super Admin **Reject** with "Content not allowed".
3. **Expect:** **Rejected**; red box with the reason; no days reserved; no edit, no pay.
4. Also: reject a campaign that is already **Approved** (unpaid). Its reserved days are released in Inventory.

### 6.3 Two advertisers fill a slot; a third is refused

Home — below hero takes **2** per day.

1. Sharma (from Part 5) holds 23–29 Dec.
2. Verma books Home banner — daily for 25–27 Dec; Super Admin approves → Inventory 25–27 Dec: **2 of 2**.
3. Patil Solar starts a campaign for 26–28 Dec. **Expect** on step 2: "Home — below hero is fully booked on some of these days. Choose other dates or placements." The grid shows 26–27 Dec full.
4. If Patil sends it anyway, Super Admin **Approve** → refused (no space on those days).
5. Staff **Stop** Verma's campaign (or Reject it if unpaid). **Expect:** 25–27 Dec back to 1 of 2, and Patil can now be approved.

### 6.4 Exclusive takeover

1. Patil books **Home takeover** (exclusive) on days that already have a booking. **Expect:** unavailable (an exclusive booking needs an empty day).
2. Patil books it on free days (e.g. 5–7 Jan) → approved.
3. Sharma tries Home banner — daily on 6 Jan. **Expect:** unavailable.

### 6.5 Suspended advertiser

1. Advertising Admin **Suspend** Patil with empty reason → refused; then with "Unpaid dues on another account".
2. As Patil: red banner "Your advertiser account is suspended. Your campaigns are not shown." with the reason. **Send for review** is disabled. Any active Patil ad leaves the site.
3. **Reactivate** → Patil is **Approved** and can send campaigns again.

### 6.6 Approved but never paid (payment hold)

With **Payment hold hours = 1**:

1. Patil's campaign is approved at 11:00. Nobody pays.
2. Dashboard shows "pay by 12:00".
3. After 12:00 (allow 1 more minute) → **Expired**, days released, no **Pay** button.

**Pass if** the days are released automatically and no payment can be taken.

### 6.7 Paid after the hold expired / paid twice (mode B)

1. Open a campaign's Razorpay window just before the hold ends; pay after it ends. **Or** open the same Approved campaign in two tabs and pay in both.
2. **Expect:** the campaign is never booked twice. The extra payment is kept, marked **Needs refund** in **Ad payments**, and Finance refunds it as in Stage 12.

### 6.8 Price change does not affect booked campaigns

1. Sharma submits a campaign on Home banner — daily (₹500).
2. Super Admin edits the package to ₹600.
3. **Expect:** the submitted campaign still costs ₹500/day (**₹4,130** for 7 days). New campaigns use ₹600. Restore ₹500.

### 6.9 Approval after the start date has passed

1. With min lead days 0, Verma submits a campaign starting today. Do not review it until tomorrow.
2. Next day Super Admin **Approve**. **Expect:** refused: "The start date has passed. Ask the advertiser to change the dates." **Ask for changes** so Verma can move the dates.

---

## Part 7 — Security checks

| # | As | Do | Expect |
|---|---|---|---|
| 7.1 | Sharma | Paste another advertiser's campaign URL (`/advertiser/campaigns/<Verma's id>`; copy the id from the admin page). | Not found. One advertiser never sees another's data. |
| 7.2 | Advertiser User | Paste `/advertiser/billing`. | Refused. |
| 7.3 | Advertising Admin | Open a Submitted advertiser campaign. | No review buttons. |
| 7.4 | Advertising Admin | Open **Settings** and change a value. | Refused. |
| 7.5 | Finance Admin | Open advertising pages. | Only **Advertisers** (read only) and **Ad payments**. |
| 7.6 | Company or professional account | Paste `/advertiser` or `/admin/advertising`. | Refused. |
| 7.7 | Advertiser | Paste `/admin/advertising/bookings`. | Refused / sent to the admin sign-in. |
| 7.8 | Advertiser | Try editing a **Submitted** or **Active** campaign by pasting `/advertiser/campaigns/<id>/edit` and saving. | Refused on save. |
| 7.9 | Anyone | Open `/api/v1/public/ads/click/abc`. | Goes to the home page, no error page. |
| 7.10 | Super Admin | **Audit log**, advertising actions. | Every registration, approval, rejection, suspension, campaign status change, payment and refund is recorded with who and when. |

---

## Part 8 — Troubleshooting

| Problem | Likely cause | What to do |
|---|---|---|
| Campaign stays **Payment pending** after paying | Razorpay had not captured it yet at checkout, and its webhook cannot reach your API | Click **Check with Razorpay** on **Ad payments** (7.8). For a permanent fix set up the webhook (`docs/handover/INTEGRATIONS.md` › Razorpay). |
| **Pay** opens a real Razorpay window locally | The API picked up the Razorpay keys from `.env` | Restart the API with blank Razorpay values (2.3). Check the key is not `rzp_live_…`. |
| **Save and send for review** is greyed out | The business is not Approved/Active | Approve it as the Advertising Admin. |
| "The campaign can start on … at the earliest" | Min lead days is 1 or more | Choose a later start, or set min lead days to 0 for testing. |
| Days show as full but no campaign is visible | An Approved/unpaid campaign is holding them | Check **Inventory** and **Advertiser campaigns** filtered by **Approved**; wait for the hold to lapse or reject it. |
| Ad not on the site after payment | Start date is in the future, cache delay, state targeting, or wrong device width | Check status is **Active**; wait 30 s; clear **States** on the campaign; check the slot's devices (sidebar is desktop only, sticky bar is mobile only). |
| Image refused | Type, size, pixel limits | See 2.6. Use PNG/JPEG/WebP/GIF, 50–4000 px, under 2 MB. |
| Wrong account type at sign-in | The number was used before | Use a fresh mobile number. |

---

## Part 9 — Known gaps (do not report)

| Gap | What you will see |
|---|---|
| Impressions and clicks are not recorded yet | All performance figures (impressions, clicks, CTR, spend, remaining budget) are **0**. CPC/CPM budgets never run out. |
| Location targeting is by **state** only | A state-targeted ad shows only on pages that know the visitor's state. Leave States empty to see it reliably. |
| No in-page preview of the advertiser's creative | Wizard and review show the image on its own, not inside the page. |
| No priority control for advertiser campaigns | They run at the default priority. |
| The `/advertise` inquiry form is not stored | It opens an email; nothing appears in the admin. |
| Paying twice is not blocked | The extra payment is flagged **Needs refund** (Scenario 6.7). |
| Stopping a campaign does not refund automatically | Finance must request and approve a refund. |

---

## Part 10 — Results checklist

Copy into your test report.

| ID | Area | Result (Pass / Fail / Blocked) | Tester | Date | Notes / bug link |
|---|---|---|---|---|---|
| Setup | 3.1–3.4 | | | | |
| Stage 1 | Advertise page | | | | |
| Stage 2 | Sign up | | | | |
| Stage 3 | Register business + break tests | | | | |
| Stage 4 | Approve / reject advertiser | | | | |
| Stage 5 | Wizard + break tests | | | | |
| Stage 6 | Staff review | | | | |
| Stage 7 | Payment (mode A / B), Check with Razorpay | | | | |
| Stage 8 | Live on website | | | | |
| Stage 9 | Pause / resume / stop | | | | |
| Stage 10 | Billing, invoice, CGST/SGST and IGST | | | | |
| Stage 11 | Expiry | | | | |
| Stage 12 | Refunds | | | | |
| Stage 13 | Advertiser User | | | | |
| Part 5 | Complete worked run | | | | |
| 6.1–6.9 | Extra scenarios | | | | |
| 7.1–7.10 | Security | | | | |

**When reporting a bug**, give: the stage/ID, who was signed in, the exact data used, what this guide says should happen, what happened, a screenshot, and the time (IST).

**After testing:** restore min lead days (1) and payment hold (72 h), set Home — below hero capacity back, deactivate the test packages (especially **Payment test ₹1**), and refund any real payments.

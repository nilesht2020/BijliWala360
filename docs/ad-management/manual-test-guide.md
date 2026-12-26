# Ad Management — Manual Test Guide

Step-by-step manual tests for the whole advertising feature, from setup to an ad showing on the
website, plus worked examples. Written for testers who have not seen the module before.

Two parts of advertising are covered:

| Part | Who uses it | What it does |
|---|---|---|
| **Admin-managed ads** (Phase 8a) | Staff (Super Admin, Advertising Admin) | Staff create banner or native ads themselves, get them approved and switch them on in a website slot. |
| **Advertiser marketplace** (Phase 8b) | Outside businesses (advertisers) and staff | A business signs up, books a slot from the price list, staff review it, the advertiser pays online, and the ad runs on the chosen dates. |

Both end the same way: the ad appears in its slot on the public website.

> For a deeper, advertiser-only walk-through with worked examples, see `advertiser-flow-manual-test.md`.

---

## Contents

1. [Words used in this guide](#1-words-used-in-this-guide)
2. [Before you start](#2-before-you-start)
3. [Who can do what](#3-who-can-do-what)
4. [Part A — Setup (Super Admin)](#part-a--setup-super-admin)
5. [Part B — Admin-managed ads](#part-b--admin-managed-ads)
6. [Part C — Advertiser marketplace, end to end](#part-c--advertiser-marketplace-end-to-end)
7. [Part D — Payments, invoices and refunds](#part-d--payments-invoices-and-refunds)
8. [Part E — Ads on the public website](#part-e--ads-on-the-public-website)
9. [Part F — Analytics and reports](#part-f--analytics-and-reports)
10. [Part G — Permissions and security](#part-g--permissions-and-security)
11. [Part H — Worked end-to-end scenarios](#part-h--worked-end-to-end-scenarios)
12. [Known gaps (do not report as bugs)](#known-gaps-do-not-report-as-bugs)
13. [Results log](#results-log)

---

## 1. Words used in this guide

| Word | Meaning | Example |
|---|---|---|
| **Placement** (slot) | A fixed place on the website where ads can show. There are 7. | `AD_HOME_TOP`, the wide banner under the home page hero. |
| **Advertisement** (ad) | One creative (image, or image + text) with a link. | "Diwali LED sale" banner linking to `https://brightspark.example.com/diwali`. |
| **Format** | `IMAGE_BANNER` (picture only) or `NATIVE` (picture + headline + text + button). | A native card: image, "Save 20% on wiring", "Free site visit", **Book now**. |
| **Admin campaign** | A staff grouping of ads with dates, optionally sold on a package. | "Festive season 2026", 1–31 October. |
| **Package** | A price list entry: what a slot costs. | "Home banner — daily", ₹500 per day + 18% GST. |
| **Advertiser** | An outside business that buys ads. | Sharma Electricals, Pune. |
| **Advertiser campaign** | A booking made by an advertiser in their portal. | "Sharma — summer fans", 10–16 May, home top banner. |
| **Inventory** | How many advertiser bookings a placement can take per day. | Home top: 3 per day. A 4th booking for the same day is refused. |
| **Exclusive package** | A booking that takes the whole slot for each of its days. | "Home takeover": no other advertiser on those days. |
| **Payment hold** | After approval, the days stay reserved while the advertiser pays. Default 72 hours. | Approved Monday 10:00 → unpaid by Thursday 10:00 → days released. |
| **Rotation** | How a slot picks between several eligible ads. | `PRIORITY` (highest first), `ROUND_ROBIN` (take turns), `RANDOM` (weighted). |

Times are **Indian Standard Time (IST)**. Money is in rupees, and GST is added on top of package prices.

---

## 2. Before you start

### 2.1 Environment

- Run the app as described in `docs/MANUAL_TESTING.md` › *Run the app locally*, or use a test or staging server.
- **Do not test on the live site with real users.** Some steps create test businesses, ads and payments.

### 2.2 Sign-in

| Who | Where | How |
|---|---|---|
| Staff | `/admin/login` | Email and password, then the code from your authenticator app. |
| Advertisers | `/login/advertiser` (or `/login`, then choose **An advertiser**) | Mobile number, then the one-time code. On local and test servers the code is `123456`. |

Use a **fresh mobile number** for each new advertiser account. The account type cannot be changed later.

### 2.3 Test accounts

Create the staff accounts as in `docs/MANUAL_TESTING.md` › *Step 1*.

| Role | Sign-in | Used for |
|---|---|---|
| Super Admin | your admin email | Setup, approving ads, reviewing advertiser campaigns |
| Advertising Admin | `ads@test.local` | Creating ads, campaigns, packages; approving advertisers; pause/resume/stop |
| Advertising Analyst | `analyst@test.local` | Read-only checks and reports |
| Finance Admin | `finance@test.local` | Requesting refunds |
| Finance Approver | `finapprove@test.local` | Approving refunds (second person) |
| Advertiser Admin (A) | `+919800000501` | Main advertiser: profile, campaigns, payment, billing |
| Advertiser User | `+919800000502` | Second person at advertiser A: campaigns only, no billing |
| Advertiser Admin (B) | `+919800000503` | Second business, for rejection and capacity tests |
| Advertiser Admin (C) | `+919800000504` | Third business, for capacity and exclusive tests |

### 2.4 Test images to prepare

Accepted: **JPEG, PNG, WebP, GIF**. Size: at least **50 × 50 px**, at most **4000 px** on either side and **2 MB** (both are settings). Make these files before you start:

| File | Size (px) | Use |
|---|---|---|
| `home-top-970x250.png` | 970 × 250 | Home top, home middle |
| `home-bottom-600x314.jpg` | 600 × 314 | Home bottom (native cards) |
| `category-top-728x90.png` | 728 × 90 | Category top, footer |
| `sidebar-300x250.png` | 300 × 250 | Category sidebar (desktop only) |
| `mobile-320x50.png` | 320 × 50 | Mobile sticky bar; advertiser "mobile" image |
| `animated-728x90.gif` | 728 × 90 | GIF check |
| **Bad:** `tiny-40x40.png` | 40 × 40 | Must be refused (too small) |
| **Bad:** `huge-5000x500.png` | 5000 × 500 | Must be refused (too wide) |
| **Bad:** `big-3mb.jpg` | any, over 2 MB | Must be refused (too large) |
| **Bad:** `document.pdf` | — | Must be refused (not an image) |
| **Bad:** `logo.svg` | — | Must be refused (SVG not allowed) |
| **Bad:** `fake.png` | a text file renamed to `.png` | Must be refused (content is checked, not the name) |

Tip: put the size and a big colour or number on each image (for example "HOME TOP #1"). That makes it easy to see which ad is showing.

### 2.5 Destination links (examples)

Ad links must be public **https** addresses.

| Link | Expected |
|---|---|
| `https://brightspark.example.com/diwali-sale` | ✅ Accepted |
| `https://www.sharmaelectricals.example.in/fans?utm_source=bijliwala` | ✅ Accepted (query strings are fine) |
| `http://brightspark.example.com` | ❌ "Must start with https://" |
| `https://user:pass@shop.example.com` | ❌ "Must not contain a user name or password" |
| `https://192.168.1.10/offer` | ❌ "Must use a public domain name" |
| `https://localhost/offer` or `https://intranet` | ❌ "Must use a public domain name" |
| `https://shop.example.com:8443/` | ❌ "Must not use a custom port" |
| `javascript:alert(1)` | ❌ Refused |

> The advertiser **business website** on the profile is different: it may be `http` or `https`.

### 2.6 Payments

Advertiser payments go through **Razorpay**.

- **If the server has Razorpay keys, payments are real money.** Use a package priced at **₹1** (₹1.18 with GST) for payment tests, and refund afterwards.
- **If the server has no Razorpay keys**, a built-in simulator approves the payment straight away and no money moves.
- **Advertising payments are only marked paid when Razorpay's webhook arrives.** Locally, Razorpay cannot reach `localhost`, so you need a tunnel and a webhook set up in the Razorpay dashboard (see `docs/handover/INTEGRATIONS.md` › Razorpay). Without them the campaign stays **Payment pending** after paying.

### 2.7 Things that take time

Background jobs run on a timer, so some results are not instant:

| Job | Runs every | What it does |
|---|---|---|
| Ad expiry | 1 minute | Ends ads whose schedule has finished; ends admin campaigns after their end date |
| Marketplace tick | 1 minute | Releases unpaid holds after the hold time, starts advertiser campaigns on their start date, expires them after the end date |
| Ad cache | instant, 30 s fallback | The website picks up ad changes; on very rare occasions allow up to 30 seconds |

To test date-based behaviour without waiting days, change the settings in [A1](#a1-advertising-settings). For example, set **minimum lead days** to 0 so a campaign can start today.

---

## 3. Who can do what

| Action | Super Admin | Advertising Admin | Advertising Analyst | Finance Admin | Advertiser Admin | Advertiser User |
|---|---|---|---|---|---|---|
| See advertising pages | ✔ | ✔ | ✔ (read only) | Advertisers, Ad payments only | — | — |
| Change advertising settings | ✔ | — | — | — | — | — |
| Edit placements | ✔ | only if granted on **Roles** | — | — | — | — |
| Create/edit packages, ads, admin campaigns | ✔ | ✔ | — | — | — | — |
| **Approve / reject ads** | ✔ | **— (cannot)** | — | — | — | — |
| Activate / pause / resume ads | ✔ | ✔ | — | — | — | — |
| Approve / reject / suspend advertisers | ✔ | ✔ | — | — | — | — |
| **Review advertiser campaigns** (start review, approve, ask for changes, reject) | ✔ | **— (cannot)** | — | — | — | — |
| Pause / resume / stop advertiser campaigns | ✔ | ✔ | — | — | — | — |
| Analytics export (CSV/Excel) | ✔ | ✔ | only if granted | — | — | — |
| Request a refund | ✔ | — | — | ✔ | — | — |
| Approve a refund | ✔ (not their own request) | — | — | — | — | — |
| Business profile, campaigns | — | — | — | — | ✔ | ✔ |
| Pay, see invoices (**Billing**) | — | — | — | — | ✔ | **—** |

The two key rules to remember: **the Advertising Admin cannot approve**, and **the Advertiser User cannot pay**.

---

## Part A — Setup (Super Admin)

### A1. Advertising settings

**Where:** **Advertising → Settings** (`/admin/advertising/settings`).

| # | Do | Example | Expect |
|---|---|---|---|
| A1.1 | Open the page and read every setting. | — | Settings and their current values are listed. |
| A1.2 | Check **Ads need approval** is on. | `ads.approvalRequired` = on | Leave it on for Part B. |
| A1.3 | For quicker testing, set **Payment hold hours** to 1. | `ads.marketplace.paymentHoldHours` = 1 | Saved. Restore to 72 at the end. |
| A1.4 | For same-day campaigns, set **Minimum lead days** to 0. | `ads.marketplace.minLeadDays` = 0 | Saved. Restore to 1 at the end. |
| A1.5 | Try an invalid value. | Payment hold hours = 0, or creative max size = 20 MB | Refused with a message; the old value stays. |
| A1.6 | Sign in as Advertising Admin and open Settings. | — | Values are visible, but saving is refused (only the Super Admin can change them). |

### A2. Placements

**Where:** **Advertising → Placements**.

| # | Do | Example | Expect |
|---|---|---|---|
| A2.1 | Open the list. | — | 7 placements: Home below hero, Home services spotlight, Home after blog, Category top, Category sidebar, Site footer, Mobile sticky bar. Each shows its recommended size and ad counts. |
| A2.2 | Open **Home — below hero** and set **Advertiser bookings per day** to 2. Save. | `AD_HOME_TOP` capacity = 2 | Saved; the change appears in **Audit log**. |
| A2.3 | Set **Max ads** to 2 and **Rotation** to Round robin on **Site footer**. Save. | `AD_FOOTER`: max 2, ROUND_ROBIN | Saved. Used in [B10](#b10-rotation-and-several-ads-in-one-slot). |
| A2.4 | Invalid input: max ads 9, or no device ticked. | — | Refused. |
| A2.5 | Two tabs: edit the same placement in both, save tab 1, then save tab 2. | — | Tab 2 is refused because the record changed ("someone else changed this"); reload and retry works. |

### A3. Packages (the price list)

**Where:** **Advertising → Packages → New package**.

Create these four packages:

| Name | Pricing | Placements | Price (before GST) | GST | Exclusive | Valid from |
|---|---|---|---|---|---|---|
| Home banner — daily | Fixed daily | Home below hero | ₹500 | 18% | No | today |
| Footer — weekly | Fixed weekly | Site footer, Mobile sticky bar | ₹3,000 | 18% | No | today |
| Home takeover | Fixed daily | Home below hero | ₹2,000 | 18% | **Yes** | today |
| Payment test ₹1 | Fixed daily | Home below hero | ₹1 | 18% | No | today |

| # | Do | Expect |
|---|---|---|
| A3.1 | Create the four packages. | Each gets a code (`PKG-…`) and status **Active**. |
| A3.2 | Signed out, open `/advertise`. | All four appear in the public price list with their prices. |
| A3.3 | Price 0, no placement, or an end date before the start date. | Refused with a message for each. |
| A3.4 | Switch **Footer — weekly** off, then on again. | When off, it disappears from `/advertise` and from the advertiser's package list. |
| A3.5 | Edit the price of **Home banner — daily** to ₹600, then set it back to ₹500. | Existing campaigns keep the price they were booked at (checked in [C4](#c4-advertiser-creates-a-campaign-the-wizard)). |

**Price examples** (fixed packages round partial weeks and months *up*):

| Package | Dates | Units | Subtotal | GST 18% | Total |
|---|---|---|---|---|---|
| ₹500 per day | 7 days | 7 days | ₹3,500 | ₹630 | **₹4,130** |
| ₹3,000 per week | 10 days | 2 weeks | ₹6,000 | ₹1,080 | **₹7,080** |
| ₹10,000 per month (30 days) | 31 days | 2 months | ₹20,000 | ₹3,600 | **₹23,600** |
| ₹1 per day | 1 day | 1 day | ₹1.00 | ₹0.18 | **₹1.18** |

### A4. Product categories

**Where:** **Advertising → Advertisers → Product categories** (`/admin/advertising/product-categories`).

| # | Do | Expect |
|---|---|---|
| A4.1 | Add: *Electrical goods*, *Tools*, *Lighting*, *Solar*. | Listed and offered on the advertiser registration form. |
| A4.2 | Add a duplicate (*Tools* again). | Refused. |

---

## Part B — Admin-managed ads

Sign in as the **Advertising Admin** (`ads@test.local`) unless a step says otherwise.

### B1. Create a banner ad (happy path)

**Where:** **Advertising → Advertisements → New advertisement**. The form has 7 sections.

**Example ad:** "BrightSpark Diwali LED sale".

| Section | Field | Example value |
|---|---|---|
| Basics | Title | BrightSpark Diwali LED sale |
| | Advertiser | BrightSpark Lighting |
| | Notes | Test ad for B1 |
| Creative | Format | Image banner |
| | Image | `home-top-970x250.png` |
| | Image description (alt text) | BrightSpark LED bulbs, 20% off this Diwali |
| Destination | Link | `https://brightspark.example.com/diwali-sale` |
| | Call to action | Shop now |
| Placements | | Home — below hero |
| Schedule | Start | today, 00:00 |
| | End | 30 days from today |
| Targeting | | none (show to everyone) |
| Delivery | Priority / weight | 50 / 1 (defaults) |

| # | Do | Expect |
|---|---|---|
| B1.1 | Fill the form as above and save. | Saved as **Draft** with a number such as `AD-000001`. |
| B1.2 | Open the ad. Click **Preview**. | The banner shows at its real size, with warnings such as "Not live: the ad is draft." |
| B1.3 | Click **Submit**. | Status **Pending approval**. The Advertising Admin has **no Approve button**. |
| B1.4 | Sign in as **Super Admin**, open the ad, click **Approve**. | Status **Approved**. |
| B1.5 | Click **Activate** (either role). | Status **Active**. |
| B1.6 | Signed out, open the home page. | The banner appears under the hero, labelled "Advertisement". |
| B1.7 | Click the banner. | A new tab opens at `https://brightspark.example.com/diwali-sale`, via a `/api/v1/public/ads/click/…` link. The real link is never in the page source. |
| B1.8 | **Audit log** | Create, submit, approve and activate are each recorded with who did them and when. |

### B2. Create a native ad

**Example:** "Sharma wiring offer", native card in **Home — after blog**.

| Field | Example value |
|---|---|
| Format | Native |
| Image | `home-bottom-600x314.jpg` |
| Headline | Save 20% on house wiring |
| Text | Licensed electricians, free site visit across Pune. |
| Button label | Book now |
| Link | `https://sharmaelectricals.example.in/wiring` |
| Placements | Home — after blog |

| # | Do | Expect |
|---|---|---|
| B2.1 | Save without headline, text or button label. | Refused: "Native ads need a headline, body and button label". |
| B2.2 | Complete it, then submit, approve and activate it. | On the home page after the blog, a card with the image, headline, text, the **Book now** button and a "Sponsored" label. |
| B2.3 | Try to put a native ad in **Home — below hero**. | Not allowed: that placement accepts banners only. |

### B3. Image upload checks

Upload each "bad" file from [2.4](#24-test-images-to-prepare) in the Creative section.

| File | Expect |
|---|---|
| `tiny-40x40.png` | "The image must be at least 50 × 50 pixels." |
| `huge-5000x500.png` | Refused (too wide). |
| `big-3mb.jpg` | Refused (too large). |
| `document.pdf`, `logo.svg` | Refused (type not allowed). |
| `fake.png` | Refused (content is not an image). |
| `animated-728x90.gif` | ✅ Accepted. |

Also check that a refused image cannot be used and never appears on the site.

### B4. Destination link checks

Enter each link from [2.5](#25-destination-links-examples). Expect the message shown there, both on the form and if the request is sent anyway.

### B5. Editing: minor vs material changes

Use the **Active** ad from B1.

| # | Edit | Type | Expect |
|---|---|---|---|
| B5.1 | Change the **Title** or **Notes**. | Minor | Stays **Active**. Still on the site. |
| B5.2 | Change **Priority** or **Schedule end**. | Minor | Stays **Active**. |
| B5.3 | Change the **image**, **alt text**, **link**, **call to action**, **format** or native text. | **Material** | Goes back to **Pending approval** and leaves the site until the Super Admin approves again and it is activated. |
| B5.4 | Turn **Ads need approval** off (Super Admin, Settings), then make a material change. | — | Stays **Active**. Turn the setting back on afterwards. |
| B5.5 | Edit an **Expired** ad. | — | Returns to **Draft**; it must be submitted, approved and activated again. |

### B6. Pause, resume, delete

| # | Do | Expect |
|---|---|---|
| B6.1 | **Pause** the active ad. | **Paused**; gone from the website at the next page load. |
| B6.2 | **Resume**. | **Active**; back on the website. |
| B6.3 | Try **Delete** on an **Active** ad. | Not possible: "Pause the ad before deleting it." |
| B6.4 | Pause, then delete. | Gone from the list (soft delete; still in the audit log). |
| B6.5 | Try to **Activate** an approved ad whose end date has passed. | Refused: "The schedule has already ended. Change the end date first." |

### B7. Reject and resubmit

| # | Do | Expect |
|---|---|---|
| B7.1 | Create and submit a second ad: "Test reject". | **Pending approval**. |
| B7.2 | Super Admin: **Reject** with reason "Image text unreadable". | **Rejected**; the reason is shown on the ad. |
| B7.3 | Advertising Admin: change the image and **Submit** again. | Back to **Pending approval**. |

### B8. List, search, filter, sort, bulk

| # | Do | Example | Expect |
|---|---|---|---|
| B8.1 | Search by title. | `Diwali` | Only matching ads. |
| B8.2 | Search with special characters. | `.*` or `(` | No error; nothing unexpected matches. |
| B8.3 | Filter by status, placement, campaign. | Status = Active | List and URL update; reloading keeps the filter. |
| B8.4 | Sort by title, priority, start date. | — | Order changes as expected. |
| B8.5 | Tick 3 ads (2 Approved, 1 Draft), click **Activate**. | — | The 2 approved ones activate; the draft is reported as failed with a reason. Nothing else changes. |
| B8.6 | Tick active ads, click **Pause**. | — | All paused. |

### B9. Schedule and expiry

Times are IST.

| # | Setup | Expect on the website |
|---|---|---|
| B9.1 | Start **tomorrow**. Approve and activate. | Not shown today. Preview warns "Scheduled to start on …". |
| B9.2 | End **3 minutes from now**. Activate, then wait 3–4 minutes. | Disappears after the end time. Status becomes **Expired** within about a minute (expiry job). |
| B9.3 | **Days of week**: weekdays only (Mon–Fri). | Shown Monday to Friday only (check on a weekend, or use a day that excludes today). |
| B9.4 | **Daily window**: from 1 hour before now until 1 hour after now. | Shown now. Change it to a window that excludes now: hidden. |
| B9.5 | Overnight window: Daily from 22:00, until 06:00. | Shown at night and early morning only. |
| B9.6 | End before start, or only one of "Daily from/until". | Refused with a message. |

### B10. Rotation and several ads in one slot

Placement: **Site footer**, set in A2.3 to max 2 ads with round robin. Use `category-top-728x90.png` with different labels (FOOTER #1, #2, #3).

| # | Setup | Expect |
|---|---|---|
| B10.1 | Three active ads in Site footer. | Each page load shows up to 2 of them; reloading cycles through all three. |
| B10.2 | Change the footer to **Max ads** 1 and **Priority**. Give the ads priority 90, 50 and 10. | Only the priority-90 ad shows. |
| B10.3 | **Random** with weights 5, 1, 1. | Over about 20 reloads, the weight-5 ad shows most often. |
| B10.4 | Put the same ad in **Home below hero** and **Site footer**. | On the home page it shows in only one of the two slots (no duplicates on one page). |

### B11. Targeting

| # | Targeting | Expect |
|---|---|---|
| B11.1 | Device is Mobile. | Only on a phone-sized window (use the browser's device mode). |
| B11.2 | Page is Category **and** page category is Electrical. | Only on `/services/electrical`, not on other categories. |
| B11.3 | Two groups joined by **OR**: (device = Desktop) OR (day = Sunday). | Shown on desktop every day, and on mobile only on Sundays. |
| B11.4 | Language is Hindi (`hi`). | Shown only when the browser language is Hindi. |

### B12. Admin campaigns

**Where:** **Advertising → Campaigns**.

**Example:** "Festive season 2026", today to 30 days from now, package *Home banner — daily*.

| # | Do | Expect |
|---|---|---|
| B12.1 | Create the campaign. | **Draft**, number `CMP-00001`, with the price estimate from the package. |
| B12.2 | Add the B1 ad to the campaign. | The campaign shows 1 ad. The ad's preview warns "The campaign … is not active." |
| B12.3 | Add an ad whose placement is not in the package (for example a footer ad). | Refused: the placement is not in the package. |
| B12.4 | **Activate** the campaign. | **Active**; its ads can show. |
| B12.5 | **Pause** the campaign. | Its ads stop showing, even though each ad is still Active. |
| B12.6 | **End** the campaign. | **Ended**; cannot be reactivated. |
| B12.7 | Set a campaign end date in the past, then try to activate it. | Refused. Campaigns past their end date end automatically within about a minute. |
| B12.8 | Delete a **Draft** campaign that has ads. | Deleted; its ads stay but are no longer linked. Only drafts can be deleted. |

### B13. Switching a placement off and changing its formats

| # | Do | Expect |
|---|---|---|
| B13.1 | Super Admin: switch **Home — below hero** off. | Its ads stop showing at once; the slot disappears from the home page. |
| B13.2 | Switch it back on. | Ads return. |
| B13.3 | Change **Home — after blog** to accept Banner only. | New native ads can no longer be placed there; existing native ads stop being served there. |

---

## Part C — Advertiser marketplace, end to end

### C1. Public "Advertise With Us" page

| # | Do | Expect |
|---|---|---|
| C1.1 | Signed out, open `/advertise`. | The live price list with the active packages from A3, prices and GST. |
| C1.2 | Click **Start advertising**. | Goes to the advertiser sign-in. |

### C2. Advertiser signs up and registers the business

**Example business:** Sharma Electricals.

| Field | Example |
|---|---|
| Legal name | Sharma Electricals Private Limited |
| Brand / display name | Sharma Electricals |
| Contact person | Rohit Sharma |
| Email | rohit@sharmaelectricals.example.in |
| Website | `https://sharmaelectricals.example.in` |
| GSTIN (if asked) | a valid test GSTIN for Maharashtra, starting `27` |
| Product categories | Electrical goods, Lighting |

| # | Do | Expect |
|---|---|---|
| C2.1 | Sign in with `+919800000501`, code `123456`, choose **An advertiser**. | Lands on the advertiser dashboard with a **Register** prompt. |
| C2.2 | Try **Campaigns → New campaign** before registering. | Not allowed yet. |
| C2.3 | Register the business with the example data. | Status **Pending**. Number such as `ADV-…`. |
| C2.4 | Website `sharmaelectricals` (no `http`). | Refused: "Enter a full web address". |
| C2.5 | Repeat C2.1–C2.3 for advertiser B (`+919800000503`, "Verma Tools") and C (`+919800000504`, "Patil Solar"). | All three **Pending**. |

### C3. Staff review the advertisers

Sign in as the **Advertising Admin**. Go to **Advertising → Advertisers**.

| # | Do | Expect |
|---|---|---|
| C3.1 | Open Sharma Electricals, click **Approve**. | **Approved**. The advertiser gets a notification. On their profile, the legal name is now locked. |
| C3.2 | Open Verma Tools, click **Reject** without a reason. | Refused: "Give a reason". |
| C3.3 | Reject Verma Tools with "GSTIN does not match the legal name". | **Rejected**. |
| C3.4 | As Verma Tools, fix the profile and save. | Back to **Pending** (re-applied). Approve it as staff. |
| C3.5 | Approve Patil Solar. | **Approved**. |
| C3.6 | **Suspend** Patil Solar with a reason, then sign in as Patil Solar and try to create a campaign. | Not allowed while suspended. |
| C3.7 | **Reactivate** Patil Solar. | Can create campaigns again. |

### C4. Advertiser creates a campaign (the wizard)

Sign in as **Sharma Electricals** (`+919800000501`). Go to **Campaigns → New campaign**. The wizard has 5 steps: **Details → Package and dates → Audience → Creative → Review**.

**Example campaign:** "Sharma — summer fans".

| Step | Field | Example |
|---|---|---|
| 1 Details | Name | Sharma — summer fans |
| | Objective | Product promotion |
| 2 Package and dates | Package | Home banner — daily (₹500/day) |
| | Placement | Home — below hero |
| | Dates | tomorrow to 6 days after (7 days); today if min lead days is 0 |
| 3 Audience | States | Maharashtra (leave empty for all India) |
| | Devices | leave empty (all) |
| 4 Creative | Banner for desktop and tablet | `home-top-970x250.png` |
| | Mobile image (optional) | `mobile-320x50.png` |
| | Image description | Sharma ceiling fans, summer offer |
| | Link | `https://sharmaelectricals.example.in/fans` |
| | Call to action | Shop fans |
| 5 Review | — | Shows **₹3,500 + ₹630 GST = ₹4,130** |

| # | Do | Expect |
|---|---|---|
| C4.1 | In step 2, look at the availability for your dates. | Each day shows as available (capacity 2 on this placement, from A2.2). |
| C4.2 | Go through all steps and **Submit**. | "Campaign sent for review". Status **Submitted**, number `ACM-…`. |
| C4.3 | Instead click **Save draft** on another campaign. | **Draft**, editable later. |
| C4.4 | Start date earlier than allowed (today when min lead days is 1). | Refused. |
| C4.5 | Campaign longer than 180 days. | Refused (maximum length setting). |
| C4.6 | End date before start date. | Refused: "End date is before start date". |
| C4.7 | Bad link (`http://…`) or alt text of 1 character. | Refused with the messages from 2.5 and "Describe the image for screen readers". |
| C4.8 | Bad image files from 2.4. | Refused as in B3. |
| C4.9 | After A3.5 (price edited to ₹600 and back), check the submitted campaign. | Its price stays what it was when saved. Later price edits never change it. |

### C5. Staff review the campaign

**Only the Super Admin** can review (it needs `ad.approve`). Go to **Advertising → Advertiser campaigns** (bookings).

| # | Do | Expect |
|---|---|---|
| C5.1 | As the **Advertising Admin**, open the campaign. | **Start review / Approve / Ask for changes / Reject** are hidden. |
| C5.2 | As **Super Admin**, click **Start review**. | **Under review**. |
| C5.3 | Click **Approve**. | **Approved / Payment pending**. In **Inventory**, its 7 days are reserved on Home below hero (1 of 2 used each day). |
| C5.4 | On a second campaign, click **Ask for changes** with "Please use a sharper image". | **Changes required**. The advertiser sees the note and can edit and resubmit. |
| C5.5 | On a third campaign, click **Reject** with "Content not allowed". | **Rejected**, with the reason shown to the advertiser. No days reserved. |
| C5.6 | **Ask for changes** or **Reject** without a note. | Refused (a note of at least 3 characters is needed). |

### C6. Inventory and capacity

Home below hero takes **2** bookings per day (A2.2).

| # | Do | Expect |
|---|---|---|
| C6.1 | Advertiser B books the same 7 days on *Home banner — daily*; Super Admin approves. | Approved. Inventory shows 2 of 2 for those days. |
| C6.2 | Advertiser C books the same days; Super Admin tries to approve. | The wizard already showed those days as unavailable. If submitted, approval is refused: no space left on those days. |
| C6.3 | Advertiser C books **Home takeover** (exclusive) on days that already have a booking. | Unavailable: an exclusive booking needs the whole slot. |
| C6.4 | Advertiser C books **Home takeover** on free days; Super Admin approves. Then advertiser A tries any Home below hero booking on those days. | A's days show unavailable. |
| C6.5 | Reject, stop or let lapse one of the approved campaigns. | Its days are released; inventory goes down by one. |

### C7. Payment hold lapses

With **Payment hold hours** set to 1 (A1.3):

| # | Do | Expect |
|---|---|---|
| C7.1 | Approve a campaign and do not pay. Wait just over 1 hour. | The campaign lapses; the days are released in Inventory; the advertiser can no longer pay for it. |

### C8. Pay and go live

See [Part D](#part-d--payments-invoices-and-refunds) for the payment itself. After a successful payment:

| # | Check | Expect |
|---|---|---|
| C8.1 | Campaign status | **Scheduled** if the start date is in the future, **Active** if it is today. |
| C8.2 | Advertiser status | Changes from **Approved** to **Active** after the first paid campaign. |
| C8.3 | On the start date (or today if min lead days is 0) | The campaign turns **Active** within about a minute and the banner shows on the home page. |
| C8.4 | Targeting: states = Maharashtra | Shown only where the page knows the visitor's state (see known gaps). |
| C8.5 | Mobile image | On a phone-sized window, the mobile image is used; on desktop, the desktop banner. |
| C8.6 | After the end date | **Expired** within about a minute; gone from the site. |

### C9. Pause, resume, stop

| # | Who | Do | Expect |
|---|---|---|---|
| C9.1 | Advertiser | **Pause** an Active campaign. | **Paused**; hidden from the site. |
| C9.2 | Advertiser | **Resume**. | **Active**; back on the site. |
| C9.3 | Advertising Admin | **Pause**, then **Resume** from Advertiser campaigns. | Same as above. |
| C9.4 | Advertising Admin | **Stop** with a note "Advertiser request". | Ended for good; remaining days released. Note required. |

### C10. Advertiser User (second person)

| # | Do | Expect |
|---|---|---|
| C10.1 | Sign up `+919800000502` as an advertiser but **do not** register a business. | — |
| C10.2 | Super Admin: **Users**, find the user, **Add role → Advertiser User** for Sharma Electricals. | The user now belongs to Sharma Electricals. |
| C10.3 | Sign in as `+919800000502`. | Sees Dashboard, Campaigns and Business profile. **No Billing menu.** |
| C10.4 | Create and edit a campaign. | Allowed. |
| C10.5 | Open a campaign waiting for payment. | No Pay button. |
| C10.6 | Paste `/advertiser/billing` into the address bar. | Refused. |

---

## Part D — Payments, invoices and refunds

### D1. Advertiser pays

Use a campaign on **Payment test ₹1** (1 day, ₹1.18 total).

| # | Do | Expect |
|---|---|---|
| D1.1 | As Sharma Electricals, open the approved campaign and click **Pay**. | The Razorpay window opens with the amount (₹1.18) and the campaign description. |
| D1.2 | Pay with UPI or a card. (Test mode: card `4111 1111 1111 1111`, any future date, any CVV, or UPI `success@razorpay`.) | Window closes. The page says the payment was received and is being confirmed. |
| D1.3 | Within a few seconds of Razorpay's webhook | Payment **Success**; campaign **Scheduled** or **Active**. |
| D1.4 | Close the Razorpay window without paying. | Nothing is charged; the campaign stays **Payment pending**; Pay can be clicked again. |
| D1.5 | Pay with UPI `failure@razorpay` (test mode). | Payment **Failed**; the campaign stays payable. |
| D1.6 | Open the campaign in two tabs and pay in both. | The first payment schedules the campaign. The second is kept but marked **Needs refund** in **Ad payments**, for Finance to refund (see D3.6). The campaign is not booked twice. |

> If D1.3 never happens: the webhook is not reaching the server. See 2.6. A Super Admin or Finance Admin can click **Check with Razorpay** on the payment in **Advertising → Ad payments** to settle it from Razorpay directly.

### D2. Invoice

| # | Do | Expect |
|---|---|---|
| D2.1 | Advertiser: **Billing → Invoices**. | A GST invoice numbered in its own series (`ADI/…`), with SAC code 998363. |
| D2.2 | Open the PDF. | Correct business name, GSTIN, amount, GST split: **CGST + SGST** if the advertiser is in the same state as the platform, otherwise **IGST**. |
| D2.3 | Staff: **Advertising → Ad payments**. | The payment is listed with its number (`ADP-…`), status and invoice. |

### D3. Refunds (two people)

| # | Who | Do | Expect |
|---|---|---|---|
| D3.1 | Finance Admin | **Ad payments**, the ₹1.18 payment, **Request refund** of ₹1.18 with reason "Test refund". | Refund **Requested**. |
| D3.2 | Finance Admin | Try to approve their own request. | Not allowed (needs a second person). |
| D3.3 | Super Admin or Finance Approver | Approve it. | **Processing**, then **Processed** when Razorpay confirms. The payment shows **Refunded**. |
| D3.4 | Finance Admin | Request more than was paid. | Refused. |
| D3.5 | Finance Admin | Request ₹0.50 (partial), approve it. | Payment **Partially refunded**; up to ₹0.68 can still be refunded. |
| D3.6 | — | A payment that arrived after the hold had lapsed (C7, with the Razorpay window already open), or a second payment from D1.6. | Shown with a **Needs refund** badge. Refund it with D3.1–D3.3. |

---

## Part E — Ads on the public website

Test signed out, in a normal and a private window.

| # | Check | Expect |
|---|---|---|
| E1 | Home page | Up to three slots: below the hero, under Services, after the blog (up to 2 cards side by side). |
| E2 | A service category page, for example `/services/electrical` | A banner under the heading; on wide screens a sidebar ad beside Specialisations. No sidebar on phones. |
| E3 | Any public page | A footer banner above the site footer. |
| E4 | Phone-sized window | A sticky bar at the bottom. Click **✕**: it stays hidden while browsing in that tab. |
| E5 | Sign-in pages (`/login`, `/admin/login`, `/forgot-password`) and every signed-in portal | **No ads at all.** |
| E6 | Labelling | Each ad says "Advertisement" (native cards: "Sponsored"). |
| E7 | Click | Opens in a new tab; the link has `rel="sponsored"`. |
| E8 | No space wasted | A slot with no ad shows nothing (no empty box, no layout jump while scrolling). |
| E9 | Ads failing | In DevTools › Network, block `*/api/v1/public/ads/*` and reload. The page works normally; ad slots are simply empty. |
| E10 | Broken image | If a creative fails to load, that ad hides; the rest of the page is fine. |
| E11 | Privacy | In DevTools, ad requests send no cookies or sign-in token. |

---

## Part F — Analytics and reports

> **How to create data:** open the public site in a normal browser window, keep a live ad on screen for a second, then click it. Repeat clicks from one connection count once in 30 minutes. Staff pages update at once; advertiser pages within about 6 minutes.

| # | Where | Do | Expect |
|---|---|---|---|
| F1 | **Advertising** (dashboard) | Open it; try the range presets (7 days, 30 days, …). | 8 tiles, 3 charts and tables, matching the views and clicks you made. A notice shows only while nothing has ever been recorded. No errors. |
| F2 | **Advertising → Analytics** | Filter by ad, placement, campaign, device and dates. | Filters stay in the URL; reload keeps them. |
| F3 | Same | **Export CSV** and **Export Excel**. | Files download; the Excel file has a Filters sheet; columns are correct. |
| F4 | Charts | Use the keyboard (Tab, arrows) on a chart, and switch to table view. | Values are readable without a mouse. |
| F5 | Ad / campaign / placement detail pages | Open the Performance panel. | Views, clicks and CTR match what you made for that ad, campaign or placement. |
| F6 | Advertiser portal dashboard and campaign page | Open Performance. | Impressions, clicks, CTR, spend and remaining budget match your views and clicks after a few minutes. |
| F7 | **Reports → Advertising** | Open it. | Impressions and clicks for advertiser campaigns; revenue reflects settled payments if shown. |
| F8 | As Advertising Analyst | Try export. | Allowed only if the export permission was granted on **Roles**. |

---

## Part G — Permissions and security

| # | As | Do | Expect |
|---|---|---|---|
| G1 | Advertising Analyst | Open every advertising page. | Everything visible; no New, Edit, Approve, Activate, Pause, Delete or Export (unless granted) buttons. |
| G2 | Advertising Analyst | Paste `/admin/advertising/ads/new`, fill it in and save. | Refused when saving. |
| G3 | Advertising Admin | Open a Pending approval ad. | No **Approve** or **Reject**. |
| G4 | Advertising Admin | Open an advertiser campaign that is Submitted. | No review buttons. |
| G5 | Advertising Admin | Open **Settings**, change a value. | Refused. |
| G6 | Advertising Admin | Open **Roles** and try to give themselves `ad.approve`. | Not allowed. |
| G7 | Operations Admin, Support Agent, CMS Editor | Look for the Advertising menu; paste `/admin/advertising`. | No menu; the page refuses access. |
| G8 | Finance Admin | Open advertising. | Only **Advertisers** (read only) and **Ad payments**. |
| G9 | Advertiser A | Paste the URL of advertiser B's campaign (`/advertiser/campaigns/<B's id>`). | Not found. One advertiser never sees another's data. |
| G10 | Advertiser User | Paste `/advertiser/billing`. | Refused. |
| G11 | Company or provider user | Paste `/advertiser` or `/admin/advertising`. | Refused. |
| G12 | Anyone | Open a made-up click link, such as `/api/v1/public/ads/click/abc`. | Goes to the home page; no error page. |
| G13 | Super Admin | **Audit log**, filter by advertising actions. | Every create, edit, status change, approval, setting change, payment and refund is recorded. |

---

## Part H — Worked end-to-end scenarios

Run these as complete stories after the individual checks. Each one names the people involved, the data, and what should happen at each step.

### Scenario 1 — Staff run a festive banner

*BrightSpark Lighting has paid the sales team offline for a 10-day Diwali banner on the home page. Staff set it up themselves.*

1. **Advertising Admin** creates the campaign "BrightSpark Diwali 2026" on the *Home banner — daily* package, 10 days → estimate ₹5,000 + ₹900 GST = **₹5,900**.
2. Creates the ad "BrightSpark Diwali LED sale" (B1 data) and picks the campaign.
3. Submits it. Status **Pending approval**. They cannot approve it.
4. **Super Admin** approves it. **Advertising Admin** activates the ad and the campaign.
5. **Visitor** opens the home page: the banner is under the hero. Clicking opens BrightSpark's page in a new tab.
6. Day 3: BrightSpark sends a new image. **Advertising Admin** swaps it in. The ad goes back to **Pending approval** and leaves the site.
7. **Super Admin** approves; it is activated again; the new image shows.
8. After day 10, the campaign ends and the ad expires within a minute; the slot is empty.

**Pass if:** every step shows the expected status, the ad is only on the site while Active, and the audit log shows the whole story.

### Scenario 2 — A local shop books and pays online

*Sharma Electricals wants a one-week home banner for summer fans.*

1. Rohit opens `/advertise`, sees *Home banner — daily* at ₹500/day, and clicks **Start advertising**.
2. Signs up with `+919800000501` and registers Sharma Electricals → **Pending**.
3. **Advertising Admin** approves the business → **Approved**.
4. Rohit creates "Sharma — summer fans" for 7 days → Review shows **₹4,130** → **Submit**.
5. **Super Admin** starts the review and approves → **Payment pending**; 7 days reserved in Inventory.
6. Rohit pays ₹4,130 (or use the ₹1 package to keep it cheap) → the webhook settles → **Scheduled**; invoice `ADI/…` in Billing; Sharma Electricals becomes **Active**.
7. On the start date the campaign turns **Active** and the banner shows on the home page.
8. Mid-week Rohit pauses for a day, then resumes.
9. After the end date the campaign is **Expired** and the slot is free again.

**Pass if:** money, invoice, inventory and website all agree at every step.

### Scenario 3 — Changes requested

*Verma Tools submits a blurry banner.*

1. Verma Tools submits "Verma — power drills" with a low-quality image.
2. **Super Admin**: **Ask for changes**, "Please use a sharper image and add your logo".
3. Verma sees **Changes required** with the note, uploads a new image and resubmits.
4. **Super Admin** approves. Verma pays.

**Pass if:** the campaign could only be edited while Draft or Changes required, and the note reached the advertiser.

### Scenario 4 — Two advertisers want the same days

*Home below hero takes 2 bookings per day.*

1. Sharma and Verma both book 10–16 May; both are approved → 2 of 2 used.
2. Patil Solar tries 12–14 May → those days show **unavailable** in the wizard.
3. Verma's campaign is stopped by staff on 13 May → the remaining days are released.
4. Patil Solar can now book 14–16 May.

**Pass if:** capacity is never exceeded and released days become bookable at once.

### Scenario 5 — Approved but never paid

*Payment hold set to 1 hour for the test.*

1. Patil Solar's campaign is approved; nobody pays.
2. After an hour it lapses; its days return to Inventory; Pay is no longer offered.
3. Patil Solar creates a new campaign to try again.

**Pass if:** the days are released automatically and no payment can be taken for the lapsed campaign.

### Scenario 6 — Refund after a mistake

*Sharma was charged for a campaign that staff then had to stop.*

1. **Advertising Admin** stops the campaign with the note "Placement withdrawn".
2. **Finance Admin** requests a refund of the full amount.
3. **Finance Approver** (a different person) approves it.
4. The refund reaches **Processed**; the payment shows **Refunded**; the advertiser sees it in Billing.

**Pass if:** one person alone could not complete the refund, and the amounts match.

---

## Known gaps (do not report as bugs)

| Gap | Effect while testing |
|---|---|
| The browser daily frequency cap is not built | The setting "Maximum times one browser sees the same ad per day" has no effect yet. |
| No per-slot preview for advertiser creatives | The wizard and review show the uploaded images at their real size, not inside the page. |
| Location targeting is by **state** only, not city | State-targeted ads show only on pages that supply the visitor's state. |
| No priority control for advertiser campaigns | They run at the default priority. |
| Video ads | Not supported (banner and native only). |
| Locally, advertising payments need a webhook | Usually settled straight after checkout now. If one stays **Payment pending**, use **Check with Razorpay** on **Ad payments**. |
| Paying twice for one campaign is not blocked | The second payment is flagged **Needs refund** and must be refunded by Finance (D1.6). |

---

## Results log

Copy this table into your test report.

| ID | Result (Pass / Fail / Blocked) | Tester | Date | Notes / bug link |
|---|---|---|---|---|
| A1–A4 Setup | | | | |
| B1–B13 Admin ads | | | | |
| C1–C10 Marketplace | | | | |
| D1–D3 Payments and refunds | | | | |
| E1–E11 Website | | | | |
| F1–F8 Analytics | | | | |
| G1–G13 Permissions | | | | |
| Scenario 1 | | | | |
| Scenario 2 | | | | |
| Scenario 3 | | | | |
| Scenario 4 | | | | |
| Scenario 5 | | | | |
| Scenario 6 | | | | |

**When reporting a bug**, include: the test ID, the role signed in, the exact data used, what you expected (from this guide), what happened, a screenshot, and the time (IST).

**After testing**, restore the settings changed in A1 (payment hold 72 hours, minimum lead days 1), switch off the ₹1 package, and refund any real payments.

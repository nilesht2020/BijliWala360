# BijliWala360 User Guide

BijliWala360 supplies verified technicians, such as electricians, plumbers and HVAC technicians, to companies. It also sells advertising space on its website.

This guide shows each type of user what to do, step by step. You only need to read the basics and your own part.

| I am… | What I do here | Where I sign in | Read |
|---|---|---|---|
| A company, builder or contractor hiring people | Ask for people, approve attendance, pay invoices | `/login/builder-contractor` | [Part 3](#part-3-companies) |
| A technician | Register, accept work, mark attendance, see pay | `/login/technician` | [Part 4](#part-4-technicians) |
| A vendor with a team of workers | Offer my workers for jobs, mark their attendance | `/login` | [Part 5](#part-5-vendors) |
| An advertiser | Book and pay for banner ads | `/login/advertiser` | [Part 6](#part-6-advertisers) |
| BijliWala360 staff | Run everything behind the scenes | `/admin/login` | [Part 7](#part-7-staff) |

Add these addresses after the website name, for example `https://bijliwala360.com/login/technician`.

> The people, companies, phone numbers and amounts in this guide are made up. Fees, time limits and rates are the standard settings. Staff can change them, so follow what you see on your screen.

---

## Part 1: How it works, in one example

Asha runs **Asha Facilities**. She needs **2 electricians** at her Chakan plant for a month. This is what happens from start to finish.

| Step | Who | What they do | Result |
|---|---|---|---|
| 1 | Asha (company) | Sends an **enquiry**: 2 electricians, Monday to Saturday, 9 am to 6 pm | Enquiry `ENQ-000001` |
| 2 | Sales staff | Send a **quotation**: ₹1,200 per person per day | Quotation `QT-000001` |
| 3 | Asha | Accepts the quotation | Job `JOB-000001` is created |
| 4 | Operations staff, then Asha | Staff issue a **work order** and Asha signs it online | Work order `WO-000001` |
| 5 | Operations staff | Find suitable people near the plant and send them **offers** | Ravi (technician) and Kumar Contractors (vendor) are invited |
| 6 | Ravi and Kumar Contractors | Answer "interested" | Their answers reach staff |
| 7 | Two staff members | One proposes the people, another approves | Ravi and Kumar's worker Sunil are confirmed |
| 8 | Ravi | **Checks in** on his phone at the site | Today's attendance is recorded |
| 9 | Asha | **Confirms** the attendance | The day can now be billed and paid |
| 10 | Finance staff, then Asha | Staff issue an **invoice** and Asha pays online | Invoice `SC/2026-27/000002` is paid |
| 11 | Payroll staff | Pay Ravi for the confirmed day | Ravi sees ₹900 and a payslip |

**Remember step 9.** Only days that the company confirms are billed to the company and paid to the worker.

---

## Part 2: Basics for everyone

### Sign in or register

Companies, technicians, vendors and advertisers use a mobile number and a one-time code. There is no password.

1. Open the website and choose **Sign In**.
2. Choose your type at the top: **Builder/Contractor**, **Technician** or **Advertiser**.
3. New here? Choose **Register**, then enter your name and accept the terms. Already registered? Stay on **Sign in**.
4. Enter your 10-digit mobile number and choose **Send code**.
5. Type the 6-digit code from the SMS and choose **Verify and continue**.

![Sign-in page with the three account types at the top](user-guide/login.jpg)

**Good to know**

- The code works for 5 minutes. Wait 30 seconds before you ask for a new one.
- One mobile number has one account type, and you cannot change it later. To be both a company and an advertiser, use two numbers.
- Never share your code, even with someone who says they are from BijliWala360.

### Icons at the top of every page

| Icon | What it does |
|---|---|
| Shield | **Privacy and my data**: download your data or ask to delete your account |
| Bell | **Notifications**: quotations, offers, invoices and other updates. The red number shows how many are unread |
| Door with an arrow | Sign out |

### Useful habits

- A red star (`*`) marks a field you must fill in.
- Coloured labels show the status of a record. [Part 8](#part-8-what-each-status-means) explains them.
- On a phone, open the menu with the three-line button. Technicians and vendors use the bar at the bottom.

---

## Part 3: Companies

### 3.1 Set up your company (once)

1. Register as a **Builder/Contractor** and choose **Register company**.
2. Enter the legal name, PAN, GSTIN and billing address, then save.
3. Open **Sites** and choose **Add site**. Add every place where people will work.
4. Open **Team** and choose **Add member** to let colleagues in.

**Example**

| Field | Example |
|---|---|
| Legal name | Asha Facilities Pvt Ltd |
| Company PAN | `ABCDE1234F` |
| GSTIN | `27ABCDE1234F1Z5` (starts with the state code, here 27 for Maharashtra, then the PAN) |
| Site name | Chakan plant |
| Attendance radius | `200` metres. Check-ins further away are marked "Outside the site area" |

Your company first shows as waiting for verification. You can send enquiries straight away, but you can accept a quotation only after our team verifies you.

**Admin or User?** When you add a colleague, choose a role:

| Can they… | Admin | User |
|---|---|---|
| Send enquiries, follow jobs, confirm attendance, raise complaints, rate people | Yes | Yes |
| Accept quotations and sign work orders | Yes | No |
| See and pay invoices | Yes | No |
| Manage sites and the team | Yes | No |

Use **Limit to sites** if a colleague should see only some sites.

### 3.2 Ask for people

1. Open **Enquiries** and choose **New enquiry**.
2. Choose the service and the site.
3. Under **People needed**, choose the skill and the number of people. Use **Add another skill** if you need a mix.
4. Enter the dates, working days and shift times.
5. Describe the work and choose **Send enquiry**.

![New enquiry form](user-guide/c-enq-new.jpg)

**Example of a good description:** "Two electricians for panel wiring and daily maintenance. Day shift. Safety shoes needed. Report to the site manager at Gate 2."

Not a customer yet? Use **Request a Quote** on the public website. You do not need an account for that.

### 3.3 Accept the quotation

You get a notification when the quotation is ready. Open **Quotations** and check the rate, dates, GST and terms. Then choose one:

- **Accept quotation** if you agree. A job is created and we start finding people.
- **Request revision** if something should change. For example, "Please quote for 3 people instead of 2."
- **Reject** if you do not want to go ahead.

Use **Questions** to ask something without changing the quotation. A quotation can be accepted only until its **Valid until** date.

![Quotation waiting for the company's decision](user-guide/c-quote-sent.jpg)

**How the total is worked out**

| | |
|---|---|
| 2 people × 26 days × ₹1,200 | ₹62,400 |
| GST at 18% | ₹11,232 |
| **Total** | **₹73,632** |

### 3.4 Sign the work order

People can be sent to your site only after you sign.

1. Open **Work orders** and open the one marked **Issued**.
2. Read the terms. Choose **PDF** to keep a copy.
3. Enter your full name and designation, tick the box, and choose **Sign work order**.

![Signing a work order](user-guide/c-wo-sign.jpg)

When the people are confirmed, their names appear under **Assigned staff**.

### 3.5 Check attendance every day

1. Open **Daily operations** and choose the date.
2. Look at each person's state, such as Present, Late or Absent.
3. Choose **Confirm** if the record is right, or **Confirm all present** to do everyone at once.
4. Choose **Dispute** if it is wrong, and say why. A complaint opens automatically.

![Daily operations with one person confirmed and one waiting](user-guide/c-ops.jpg)

**Example:** Sunil is shown as present, but he left at noon. Choose **Dispute** and write "Left the site at 12 noon." That day is not billed unless it is confirmed.

**QR code for check-in:** choose your site under **Show site QR…** and show the code on a screen at the gate. Do not print it, because it changes every 2 minutes.

### 3.6 Pay an invoice

1. Open **Invoices**. Tick one or more invoices, or open a single one.
2. Pay online by UPI, card, net banking or wallet.

Already paid by bank transfer or cheque? Choose **I paid by bank / cheque**, enter the bank reference and upload the proof. The invoice changes after our finance team checks it.

![Invoices list](user-guide/c-inv.jpg)

**Example of a one-day invoice:** 1 person × 1 confirmed day × ₹1,200 = ₹1,200. Add 18% GST of ₹216. The total is **₹1,416**.

Everything you have paid is listed under **Payments**.

### 3.7 Raise a complaint or rate someone

- **Complaint:** open the job and choose **Report a problem with this job**. Choose how serious it is and describe what happened. Follow the replies under **Complaints**. If the problem is not solved, choose **Reopen**.
- **Rating:** when someone's work is marked Completed, open **Assigned staff** and choose **Rate**. Give 1 to 5 stars. You can rate each assignment once.

---

## Part 4: Technicians

The pages work well on a phone. You need to be at least 18.

### 4.1 Before you start

Keep these ready. Registration takes about 10 minutes.

- A clear photo of your face
- Aadhaar card with the first digits hidden (masked Aadhaar)
- PAN card
- Training certificates, if you have them
- Bank account number and IFSC code
- ₹1,178.82 for the registration fee (₹999 + 18% GST), paid once

### 4.2 Register

Sign in as a **Technician** and complete the six sections. Save each one before you move on. You can stop and come back later.

| Section | What to enter | Example |
|---|---|---|
| **Profile** | Name, date of birth, ID, address, work location and how far you will travel | Pune, 25 km |
| **Professional** | Qualification, skills and experience | ITI Electrician, 6 years |
| **Work Preferences** | Shift, expected pay, emergency contact | Day shift, ₹900 a day |
| **Documents** | Photo, ID, PAN and bank details | |
| **Consents** | Read and accept the policies | |
| **Payment** | Pay the fee online, or report a bank transfer | UPI |

When the fee is paid, choose **Submit Application** in the summary panel. **Paying does not submit your form for you.** If the button is grey, the panel lists what is missing.

You then get an Employee ID, such as `BWE-000001`. Quote it when you contact us.

<table><tr>
<td><img src="user-guide/p-reg.jpg" width="250" alt="Registration page on a phone"></td>
<td><img src="user-guide/p-offer-new.jpg" width="250" alt="A work offer with the two answer buttons"></td>
<td><img src="user-guide/p-asg.jpg" width="250" alt="Confirmed work with the site address and attendance"></td>
</tr><tr><td>Registration</td><td>A work offer</td><td>Confirmed work</td></tr></table>

**What happens next?** Our team checks your documents.

- **Approved:** you can now get work offers.
- **Changes requested:** read the message, fix the problem and submit again. For example, "Photo is blurred."
- **Not approved:** you see the reason. On the standard plan, the fee is refunded in full.

### 4.3 Answer a work offer

1. Open **Offers** and open the offer.
2. Check the place, dates and shift.
3. Choose **I'm interested and available** or **Not interested**. If you can work only on some dates, say which ones.

Answer before the **Reply by** time, usually 24 hours.

**"Interested" does not mean confirmed.** Our team chooses from everyone who answered. If you are selected, the job appears under **Work** with the full address, the site contact and your pay.

### 4.4 Mark your attendance

1. When you reach the site, open **Work** and open the job.
2. Choose **Check in here** and allow location. You can add a selfie.
3. When you leave, choose **Check out**.

| Problem | What to do |
|---|---|
| Location does not work | Scan the site QR code, or type the 6-digit site code |
| "Outside the site area" | Your check-in is still saved, and the company can see the note |
| You were marked late | This happens more than 15 minutes after the shift starts |
| A time is wrong, or you forgot | Choose **Ask for a correction** on that day and explain |

**Example:** your shift starts at 9:00 am. Checking in at 9:12 is on time. Checking in at 9:20 is late.

### 4.5 See your pay

Open **Earnings**. **Coming** is approved but not yet sent. **Paid** has been sent. Choose **Payslip** to download the details.

**Example:** Ravi's rate is ₹900 a day. The company confirmed 26 days. His pay is 26 × ₹900 = **₹23,400**, before any allowances or deductions.

### 4.6 Take leave or cancel work

- **Leave:** open **Leave**, enter the first day, last day, type and reason, and choose **Send request**. It counts only when it shows as Approved.
- **Cannot do a confirmed job:** open it under **Work**, choose **I can't do this work** and give the reason. Our team decides. Cancelling after confirmation lowers your reliability score.

### 4.7 Get help

Choose **+ Raise Complaint** at the top for a problem with a site, a job or your pay. Follow it under **My complaints**.

---

## Part 5: Vendors

A vendor has a team and offers workers for jobs. Most pages are the same as for technicians, so this part covers only what is different.

> **New vendors:** the website does not offer vendor registration at the moment. Contact the BijliWala360 team. If you already have a vendor account, sign in at `/login` with your mobile number.

### 5.1 Complete your registration

Enter your business details, where you operate, a contact person and documents (PAN, GST certificate and a cancelled cheque). Then choose a plan and pay.

| Plan | Workers | Fee including GST |
|---|---|---|
| Vendor Basic | Up to 25 | ₹5,898.82 |
| Vendor Enterprise | No limit | ₹17,698.82. Also needs a trade licence |

You cannot move to a bigger plan yourself after paying, so choose with your future team in mind.

### 5.2 Add your workers

1. Open **Workers** and choose **Add worker**.
2. Enter the name, ID, main skill, experience and base location.
3. Wait until the status changes from Pending verification to **Active**. Only active workers can be sent to jobs.

![Vendor's list of workers](user-guide/v-workers.jpg)

A person can be active with only one vendor at a time, and cannot also be registered as a technician.

### 5.3 Offer workers for a job

Open **Offers**, open the job and enter how many workers you can supply. You can also name them.

**Example:** a job needs 5 electricians and you have 3 free. Enter `3`.

### 5.4 Mark attendance for your workers

Your workers do not sign in. You mark attendance for them:

1. Open **Work** and open the worker's job.
2. Enter the date, check-in time and check-out time.
3. Choose **Save attendance**.

It is shown as "Marked by vendor". You cannot mark a future date. The company still has to confirm it.

Pay for your workers goes to your account. See **Earnings**. You can also ask for leave for a worker under **Leave**.

---

## Part 6: Advertisers

### 6.1 Register your business

Register as an **Advertiser**, fill in **Business profile** and choose **Send for approval**. While you wait, you can prepare campaigns and save them as drafts. After approval, only our team can change your registered business name.

### 6.2 Create a campaign

Open **Campaigns** and choose **New campaign**. There are five steps:

| Step | What to enter | Example |
|---|---|---|
| 1. Details | Name and objective | New Year cable sale, Product promotion |
| 2. Package and dates | Package, start and end date, where it shows | Home page banner, 10 days |
| 3. Audience | States and devices. Leave empty for all | Maharashtra, all devices |
| 4. Creative | Banner image, image description, link | `https://voltline.example/sale` |
| 5. Review | Check the price | ₹5,900 |

Choose **Save draft** to finish later, or **Save and send for review** when you are done.

**How the price is worked out:** ₹500 a day × 10 days = ₹5,000. Add 18% GST of ₹900. The total is **₹5,900**.

**Banner tips**

- Use JPEG, PNG, WebP or GIF, up to 2 MB.
- Match the size of the place you book. The home page banner is 970 × 250 pixels.
- Add a separate banner for phones so the text stays readable.
- The earliest start is tomorrow, and the longest campaign is 180 days.

### 6.3 Pay and go live

![An approved campaign waiting for payment](user-guide/a-camp.jpg)

1. Our team reviews the campaign. If they ask for changes, edit it and send it again.
2. When it is approved, open it and choose **Pay**. **Pay within 72 hours**, or your dates are released.
3. The campaign is now **Scheduled**. It goes live on the start date.

Use **Pause** and **Resume** at any time after payment. GST invoices are under **Billing**.

**See your results:** open the campaign to see views, clicks and the click-through rate (clicks out of every 100 views). New numbers appear within a few minutes.

- A view counts when at least half of your ad has been on screen for one second.
- Several clicks on the same ad from one internet connection count once in 30 minutes.
- Robots are not counted.

---

## Part 7: Staff

### 7.1 Sign in for the first time

1. Open the invite link from your administrator. It works for 3 days.
2. Choose a password with at least 12 characters, including a letter and a number.
3. Sign in at `/admin/login` with your work email.
4. Scan the QR code with an authenticator app, such as Google Authenticator, and enter the 6-digit code. After this, you need a code from the app each time you sign in.

Lost your phone? Ask a Super Admin to choose **Reset 2FA** on your user page.

### 7.2 Your dashboard and menu

The dashboard lists what is waiting for you. Choose a card to open that list. **You see only the menus your role allows.** If you need more, ask a Super Admin. Do not share accounts.

![Staff dashboard](user-guide/s-dash.jpg)

| Role | Main work | Section |
|---|---|---|
| Verification Officer | Check technicians, vendors and workers | [7.3](#73-verification-officer) |
| Sales Executive | Handle enquiries and quotations | [7.4](#74-sales-executive) |
| Operations Admin | Staff the jobs, manage attendance and leave | [7.5](#75-operations-admin) |
| Allocation Approver | Approve the proposed people | [7.6](#76-allocation-approver) |
| Support Agent | Solve complaints | [7.7](#77-support-agent) |
| Finance Admin, Finance Approver | Invoices, payments and refunds | [7.8](#78-finance) |
| Payroll Admin, Payroll Approver | Pay technicians and vendors | [7.9](#79-payroll) |
| Advertising Admin, Advertising Analyst | Advertisers and ads | [7.10](#710-advertising) |
| CMS Editor | Website pages | [7.11](#711-website) |
| Super Admin | Everything, plus users and settings | [7.12](#712-super-admin) |

**The two-person rule.** For safety, some work needs two people. The person who prepares it cannot approve it. This applies to proposals, payroll, refunds that need approval and payments recorded by staff.

### 7.3 Verification Officer

1. Open **Verification** and choose a registration.
2. View each document with the eye icon. Choose **Verify** or **Reject**.
3. Choose **Approve**, **Request changes** or **Reject**.

![Reviewing a registration](user-guide/s-reg.jpg)

You cannot approve until every required document is verified. The person sees your message, so write clearly. Good: "PAN photo is blurred. Please upload it again." Not helpful: "Invalid."

- **Workers** tab: approve workers added by vendors.
- **Conflicts** tab: the same ID was used for two people. Find out why, then resolve it with a note.

### 7.4 Sales Executive

**Handle an enquiry**

1. Open **Enquiries** and open a new one. Choose **Assign to me**.
2. If it is marked **Public lead**, choose **Convert lead** and link it to a company first.
3. Add internal notes as you learn more. The company never sees them.

**Send a quotation**

1. Choose **Create quotation** on the enquiry.
2. Fill in each line, the dates, any advance and the **Valid until** date.
3. Check it with **Preview PDF**, then choose **Send to company**.

![Quotation builder](user-guide/s-quote-draft.jpg)

| Field | Meaning | Example |
|---|---|---|
| People | How many | 2 |
| Unit and Units / person | How you charge, and how many units each person works | Per day, 26 |
| Bill rate | What the company pays | ₹1,200 |
| Pay rate (internal) | What the worker gets. The company never sees it | ₹900 |

If the company asks for a change, choose **Revise (new version)**. The old version can no longer be accepted.

### 7.5 Operations Admin

Open **Jobs** and open the job. Work through the tabs from left to right.

1. **Work order:** choose **Issue to client**, then wait for the client to sign.
2. **Matching:** choose **Run matching**. The best people are at the top. Tick the ones you want and choose **Invite selected**.
3. **Invitations:** see who has answered.
4. **Proposals:** tick the interested people, create a draft proposal, acknowledge any warnings and choose **Submit for approval**.
5. After approval, the people appear under **Assignments**.

![Matching results for a job](user-guide/s-match.jpg)

**Why is someone excluded?** The page shows the reason:

| Reason | Meaning |
|---|---|
| Distance | The site is outside their travel area |
| Commitment | Already working on another job on those dates |
| On leave | Has approved leave |
| Documents | A required document is missing or expired |
| Calendar or Not available | Not free on those days |
| Experience | Less than the job needs |
| Blocked | This company does not want them |

In the picture, Ravi is excluded for "Commitment" because he already works on another job. Only Distance can be overridden as standard, and you must give a reason.

**Daily work**

- **Attendance:** fix wrong times with **Correct** and give a reason. Look at **Correction requests** and **No-shows** every day.
- **Leave:** approve or reject requests. The **Clashes** column shows jobs that will need a replacement.
- **Assignments:** use **Replace** to send someone else, **Complete** when the work is done, and answer **Cancellation requests**.

### 7.6 Allocation Approver

Open **Approvals** and open a proposal. Check the people, dates, pay and the **Checks** column. Choose **Approve**, or **Reject** with a reason. Approval confirms the people and notifies them. It is not possible until the client has signed the work order.

### 7.7 Support Agent

1. Open **Complaints**. The most urgent is first.
2. Choose **Start work**, then reply. Tick **Internal note** for messages that only staff should see.
3. Choose **Resolve**, choose an outcome and write what was done. Then choose **Close**.

| Severity | Solve within |
|---|---|
| Critical | 4 hours |
| High | 24 hours |
| Medium | 3 days |
| Low | 5 days |

### 7.8 Finance

**Create invoices**

- **Many jobs at once:** open **Invoices**, enter the dates under **Billing run** and choose **Run billing**. You get one draft for each job.
- **One job:** open the job's **Invoices** tab. Choose **Confirmed attendance** or **A quotation milestone**. Enter `ADVANCE` for the advance.

Check the draft, then choose **Issue**. An issued invoice cannot be edited. To reduce it, use **Credit note**.

![An issued advance invoice](user-guide/f-inv1.jpg)

**Example:** a 10% advance on ₹62,400 is ₹6,240. With 18% GST it is ₹7,363.20, rounded to **₹7,363**.

> **Check advances by hand.** The system does not subtract an advance from later attendance invoices. If the advance should be adjusted, issue a credit note.

**Receive payments**

- Online payments arrive by themselves.
- For a bank transfer, open **Client payments**, compare the proof with your bank statement and choose **Verify**.
- For a cheque, choose **Deposited**, then **Cleared** or **Bounced**.
- Extra money stays as **Unapplied**. Apply it to another invoice or refund it.

**Refunds:** a second person must approve a refund of more than ₹10,000 to a company, and every advertising refund.

**Other pages**

| Page | Use it to |
|---|---|
| Receivables | See who owes money and how late it is |
| Reconciliation | Compare our records with Razorpay or a bank statement, and explain every difference |
| Registration fees | Check bank transfers and refunds for technician and vendor fees |

### 7.9 Payroll

1. **Payroll Admin:** open **Payroll**, enter the dates and choose **Calculate**.
2. Check each line. Choose **Hold** if something is wrong, and **Release** when it is fixed.
3. **Payroll Approver:** open the run and choose **Approve**.
4. **Payroll Admin:** send the money from your bank, then choose **Mark paid** and enter the bank reference.

![Payroll run ready to be paid](user-guide/y-run.jpg)

The system does not send money. It only records it. Someone missing from the run? The company has probably not confirmed their attendance.

### 7.10 Advertising

**Advertisers who book for themselves**

1. **Advertisers:** approve or reject new businesses.
2. **Advertiser campaigns:** choose **Start review**, then **Approve**, **Ask for changes** or **Reject**. As standard, only a Super Admin can do this step.
3. **Inventory:** see which days are still free in each place.

**Ads that staff create:** open **Advertisements** and choose **New advertisement**. Fill it in, choose **Create draft**, then **Submit for approval**. After approval, choose **Activate**.

| Page | Use it to |
|---|---|
| Packages | Set prices, such as ₹500 a day. A new price affects only new campaigns |
| Placements | Set the places where ads appear, and how many can be booked each day |
| Ad payments | See payments and ask for refunds. If a payment is stuck, choose **Check with Razorpay** |

### 7.11 Website

First find where the page is edited:

| To change… | Go to | It goes live when you |
|---|---|---|
| Home, About, Contact, Blog, policies, header and footer | **Website › Site content** | Choose **Save changes** |
| A page built from blocks, such as FAQs | **Website › Pages** | Choose **Publish** |
| A service, such as Plumbing | **Catalogue** | Choose **Save changes** |
| Menu links | **Website › Menus** | Choose **Save menu** |

![Site content list](user-guide/s-content.jpg)

Changes show within a minute. As standard, a CMS Editor can prepare pages, but only a Super Admin can publish them or save Site content.

**Example: a page for Pune.** In **Site content**, choose **Duplicate** beside Electrical services. Name it "Electrical services in Pune" and choose **Create page**. Change the words, tick **Show this page on the website** and save.

### 7.12 Super Admin

**Add a staff member**

1. Open **Users** and choose **Add administrator**.
2. Enter the name and work email. Tick the roles they need, and no more.
3. Choose **Create and send invite**. If no email is sent, copy the link and share it privately.

![Add administrator form](user-guide/s-user-add.jpg)

**Example of a location limit:** Neha should see only Mumbai. On her user page, choose **Add role**, choose Sales Executive, set **Role applies to** to **One city** and choose Mumbai. Remove her role that applies everywhere.

**Someone leaves?** Open their user page and choose **Suspend**. They are signed out at once.

| Page | Use it to |
|---|---|
| Companies | Check the PAN and GSTIN, choose **Verify & activate**, and set credit terms |
| Catalogue | Manage services, skills and registration fees |
| Locations | Manage states, districts, cities and PIN codes |
| Roles, Departments | Decide what each role can do, and group staff |
| Reports | Read reports. Choose **Export CSV** or **Export Excel** to download |
| Privacy requests | Act on requests to delete an account, within 30 days |
| Message templates | Change the text of SMS, email and app messages |
| Settings | Change rules, such as when a check-in counts as late |
| Audit log | See who changed what, and when |

---

## Part 8: What each status means

**Registration (technician and vendor)**

| Status | Meaning | What to do |
|---|---|---|
| Draft | Not finished | Complete and submit it |
| Pending payment | The fee is not paid | Pay the fee |
| Pending verification | Our team is checking it | Wait |
| Changes requested | Something must be fixed | Read the message and submit again |
| Approved | You can get work | Watch your offers |
| Rejected | Not accepted | Read the reason |

**Enquiry, quotation and job**

| Status | Meaning |
|---|---|
| New, In review | We received the enquiry and are working on it |
| Quoted, Sent | The quotation is waiting for the company |
| Revision requested | The company asked for a change |
| Superseded | A newer version has replaced this one |
| Open, Matching, Allocating | We are finding people |
| Partially staffed, Staffed | Some or all of the people are confirmed |
| In progress | Work has started |

**Invoice and payment**

| Status | Meaning |
|---|---|
| Issued | Waiting for payment |
| Partially paid | Some money is still due |
| Overdue | The due date has passed |
| Pending verification | Finance is checking a bank transfer or cheque |
| Pending confirmation | Waiting for the bank to confirm an online payment |

**Ad campaign**

| Status | Meaning |
|---|---|
| Submitted, Under review | Our team is checking it |
| Changes required | Edit it and send it again |
| Approved, Payment pending | Pay now to keep your dates |
| Scheduled | Paid, and starts on the start date |
| Active | Showing on the website |

---

## Part 9: Common problems

| Problem | Solution |
|---|---|
| The sign-in code did not arrive | Check the number, wait 30 seconds and choose **Resend code**. After 3 codes you must wait 15 minutes |
| I registered as the wrong type | The type cannot be changed. Use another number or contact support |
| I cannot open my technician dashboard | Finish your registration and choose **Submit Application** |
| I get no work offers | Check that you are Approved, your documents are valid, and your skills and travel distance are right |
| I cannot check in | You may not be scheduled today, or you may be on leave. Check the job's dates |
| I cannot accept a quotation | Your company may not be verified yet, the quotation may have expired, or you may have the User role |
| I paid but it still shows unpaid | Wait a few minutes and refresh. **Do not pay again.** If it does not change, contact us with the payment number |
| My pay is missing a day | The company may not have confirmed it. Ask for a correction, or raise a complaint |
| A menu is missing | Your role does not include it. Ask your company admin or a Super Admin |
| "Someone changed this" or "Reload" | Another person saved first. Reload the page and try again |
| My website change does not show | Wait one minute. Then check that you published it, and that you edited the right place ([7.11](#711-website)) |

When you report a problem, send the page address, the time, what you did and the error message. If the error shows a request ID, include that too.

---

## Part 10: Words used in this guide

| Word | Meaning |
|---|---|
| Enquiry | A request for people |
| Quotation | Our price and terms for an enquiry |
| Work order | The agreement the company signs before people are sent |
| Job | The work itself, with its dates and number of people |
| Offer | An invitation to a technician or vendor to do a job |
| Proposal | The list of people that staff suggest for a job |
| Assignment | One confirmed person on one job |
| Site | A place where people work |
| Bill rate, pay rate | What the company pays, and what the worker gets |
| Advance | Part of the price paid before work starts |
| Credit note | A document that reduces an issued invoice |
| CGST, SGST, IGST | Parts of GST. CGST and SGST apply within one state, and IGST between states |
| Placement | A place on the website where an ad can show |

# Website Pages — Manual Test Guide

Step-by-step manual tests for **updating existing pages** and **adding new pages** on the public
website, written for testers and content editors who have not used the Website admin before.

The website has three kinds of pages, and each is edited in a different place. Most "my change
doesn't show" reports come from editing the wrong one, so read section 1 first.

---

## Contents

1. [The three kinds of pages](#1-the-three-kinds-of-pages)
2. [Before you start](#2-before-you-start)
3. [Who can do what](#3-who-can-do-what)
4. [Part A — Update a designed page (Site content)](#part-a--update-a-designed-page-site-content)
5. [Part B — Update a built-in page (Website › Pages)](#part-b--update-a-built-in-page-website--pages)
6. [Part C — Add a new page](#part-c--add-a-new-page)
7. [Part D — Service pages (Catalogue)](#part-d--service-pages-catalogue)
8. [Part E — Menus and images](#part-e--menus-and-images)
9. [Part F — Rules, errors and permissions](#part-f--rules-errors-and-permissions)
10. [Part G — Search engines](#part-g--search-engines)
11. [Part H — Worked end-to-end scenarios](#part-h--worked-end-to-end-scenarios)
12. [Known gaps (do not report as bugs)](#known-gaps-do-not-report-as-bugs)
13. [Results log](#results-log)

---

## 1. The three kinds of pages

| Kind | Examples | Edited in | How changes go live |
|---|---|---|---|
| **Designed pages** — fixed layouts built into the site; only the words, images, lists and links change | Home `/`, About `/about`, How it works, Contact, Services `/services`, Electrical services, Technical manpower, Industries, Locations, Advertise, Request a quote, Service enquiry, Blog, Privacy policy, Terms, Refund policy, and the header & footer | **Admin › Website › Site content** | **Save changes** replaces the live text straight away (visible within a minute). No draft. |
| **CMS pages** — pages assembled from blocks (hero, text, cards, FAQ, …) | Built-in: `/faqs`, `/hire-manpower`, `/register-as-technician`, `/register-as-vendor`, `/advertiser-registration`. New pages you create, e.g. `/solar-subsidy-guide`, `/locations/nagpur` | **Admin › Website › Pages** | **Save draft** keeps it private; **Publish** makes it live. Every publish is kept in History. |
| **Service pages** — one page per service category in the Catalogue | `/services/hvac`, `/services/plumbing`, and every category added later | **Admin › Catalogue** → pencil (**Edit … and its page**) | **Save changes** updates it straight away. |

Two overlaps to know:

- A CMS page created at a designed page's address (for example `/about`) is **never shown**. The
  page list marks it **Not shown: designed page** and the editor links to Site content instead.
- A CMS page **published** at `/services/<name>` **replaces** that service page. Unpublish it to get
  the Catalogue page back.

The **Electrical** service opens the designed Electrical services page, so its words are edited in
Site content, not in the Catalogue.

---

## 2. Before you start

### 2.1 Environment

- Use a local copy or a staging server. **Do not run these tests on the live site** — every save
  and publish is visible to the public at once.
- Running locally: follow `docs/MANUAL_TESTING.md` › *Run the app locally*. **The repository's
  `.env` points `MONGO_URI` at the live database**; override it with a local database before
  starting the API.
- Keep a second, private (incognito) browser window open on the public site, so you see what a
  visitor sees and not an admin's cached copy.

### 2.2 Caching

Public pages are cached for up to **one minute**. If a change is not visible, wait a minute and
refresh the private window before reporting a bug.

### 2.3 Accounts

| Account | Used for |
|---|---|
| **Super Admin** | Everything in this guide. |
| **CMS Editor** (role `CMS_EDITOR`, created under Admin › Users) | Permission tests: can draft pages, menus and images, cannot publish or save Site content. |
| **Signed-out visitor** (private window) | Checking the public result. |

### 2.4 Formatting rules used throughout

| Where | Rule | Example |
|---|---|---|
| Site content and service page headlines | `**double asterisks**` show words in the highlight colour (amber) or bold | `Rooftop **solar** crews` |
| Page addresses | Lower-case words separated by hyphens; nest with `/` | `solar-subsidy-guide`, `locations/nagpur` |
| CMS **Text** block | HTML; only paragraphs, headings h2–h4, bold, italic, lists, links, quotes and tables are kept | `<h2>Eligibility</h2><p>…</p>` |
| Links in buttons and menus | A site address starting with `/`, a `#section` anchor, a full `http(s)://` link, `mailto:` or `tel:` | `/contact`, `https://example.com`, `tel:+919876543210` |

---

## 3. Who can do what

| Action | Super Admin | CMS Editor | Notes |
|---|---|---|---|
| Edit and save Site content (designed pages) | ✅ | ❌ (view only) | Needs the "publish website pages" permission (`cms.publish`). |
| Create a CMS page, save drafts, preview | ✅ | ✅ | `cms.manage` |
| Publish / unpublish a CMS page, restore a version | ✅ | ❌ | `cms.publish`; can be added to a role on the Roles page. |
| Edit menus, upload images | ✅ | ✅ | `cms.manage` |
| Edit a service and its page in the Catalogue | ✅ | ❌ | `category.manage` |

---

## Part A — Update a designed page (Site content)

Path: **Admin › Website › Site content**.

### A1. Find the page

1. Open **Admin › Website**, then the **Site content** tab.

**Expected:** one row per designed page plus **Header & footer**. Each row shows its address and a
badge: **Starting text** (never edited) or **Edited <date>**. Each has an **Edit** button.

### A2. Change words on the About page

1. Click **Edit** on **About**.
2. Change the headline to `Building **India's** field workforce`.
3. Change one paragraph and add one item to a list (use the **Add** button under the list).
4. Click **Save changes**.
5. Click **View page** (opens `/about` in a new tab) and open `/about` in the private window.

**Expected:**
- Green message: *"Saved. The site shows the changes within a minute."*
- The list row now shows **Edited <today>**.
- On `/about`, "India's" appears in the highlight colour, the edited paragraph and the new list item
  show. Layout, images and styling are unchanged.

### A2b. Change an image

1. **Edit** on **Home**, open **Hero slides**, and under **Photo** click **Change image**.
2. Choose an **Image file** and click **Upload and use**. (Or click **Use this image** on an earlier
   upload, or a picture under **Pictures that come with the site**.)
3. Click **Save changes**, wait a minute and open `/` in the private window.

**Expected:** the form shows the new picture at once; the home page shows it after saving. **Use
original image** brings the design's own picture back. The Electrical services photo, the Industries
pictures and the blog articles' images are changed the same way. The photos on the service cards are
changed in the **Catalogue** (pencil on the service › **Image**).

### A2c. Change an image's alt text

1. On the page form, edit **Photo description (alt text)** (or **Image description (alt text)**)
   under the image and click **Save changes**.
2. In **Website › Media** (or in the **Choose an image** window) click **Edit alt text** on an
   upload, change it and click **Save**. Then choose that image for a page.

**Expected:** step 1 changes the alt text on the page. In step 2 the page's description is filled in
with the image's alt text; pages that already use the image keep their own text. A service photo's
alt text is in the Catalogue editor, under the image.

### A2d. Set a page's focus keywords

1. Edit any page and, under **Search engines**, enter **Focus keywords**, for example
   `hire electrician, electrical contractor`. Click **Save changes**.
2. After a minute open the page, right-click › **View page source** and search for `keywords`.

**Expected:** `<meta name="keywords" content="hire electrician, electrical contractor">` in the page
head; other pages do not have it. Clearing the field removes the tag. (Google does not rank by this
tag; use the same words in the title, description and headings.)

### A2e. Duplicate a page to make a new one

1. On the **Site content** list click **Duplicate** beside **Electrical services**. Enter a
   **Page name** such as `Electricians in Pune`; the **Page address** follows it. Click **Create page**.
2. The new page's editor opens. Change some words and an image, click **Save changes**, then
   **Preview**.
3. Tick **Show this page on the website** and save. Open its address in the private window.
4. To link to it, add its address (for example `/electricians-in-pune`) under **Menus**.

**Expected:** the copy starts **Hidden** (visitors see "Page not found"; the preview works only for
signed-in website editors). Once shown it has the original's design with its own words, search title
and keywords, and is in `/sitemap.xml`. The original page is unchanged. An address already in use, or
under `/services`, `/blog` or a portal, is refused. The **Duplicated pages** list has **Edit**,
**Duplicate** and **Delete**. Header & footer and Blog cannot be duplicated.

### A3. Remove a list item and blank a field

1. Edit **About** again; remove the list item you added (the **Remove** button beside it).
2. Clear one optional field completely and **Save changes**.

**Expected:** the removed item is gone from `/about`. A field left empty falls back to the starting
text or is hidden — the page never shows an empty box or the word "undefined".

### A4. Search engine title and description

1. In any designed page editor, fill **Search engines** › title and description; save.
2. Open the page in the private window and look at the browser tab title.
3. Use *View page source* (Ctrl+U).

**Expected:** the tab shows the new title. In the page source, `<title>` and
`<meta name="description">` contain the new text (the server renders them for search engines).

### A5. Header & footer

1. Edit **Header & footer**. Turn **Show the announcement bar** on, set its text to
   `Monsoon offer: **free** site survey`, and change the footer copyright to
   `© {year} BijliWala360`.
2. Save, then open any public page in the private window.

**Expected:** the dark strip above the header shows the text with "free" in bold; its links are
hidden on a phone-width window. The footer shows the current year in place of `{year}`.
Menu links are **not** edited here (see Part E).

### A6. Legal pages (Privacy, Terms, Refund)

1. Edit **Privacy policy**. Change the effective date, edit one section, add a new section with a
   short title, and reorder it with the up/down arrows.
2. Save and open `/privacy-policy`.

**Expected:** "Effective Date: …" shows the new date; sections appear in the new order and are
numbered; the new section's short title appears in the **On This Page** list and clicking it
scrolls to the section.

### A7. Reset to starting text

1. Open an edited page's editor and click **Reset to starting text**; confirm.

**Expected:** confirmation dialog warns *"This cannot be undone."* After confirming, the row shows
**Starting text** and the public page shows the original wording within a minute.

### A8. Text is never treated as code

1. In a designed page headline type `<b>Hello</b> <script>alert(1)</script>` and save.
2. Open the page.

**Expected:** the characters are shown literally as text. Nothing becomes bold and no pop-up opens.
(Reset or correct the text afterwards.)

---

## Part B — Update a built-in page (Website › Pages)

Built-in pages were created with the site and are linked from it. Their address is fixed.

### B1. Open a built-in page

1. Open **Admin › Website** (the **Pages** tab) and click the **FAQs** row (`/faqs`).

**Expected:** the editor shows the address, a **Published** badge, a **Linked from the site** badge,
and the hint *"Other pages link here, so the address is fixed."* The Address field cannot be changed.

### B2. Edit, save a draft, preview

1. In the **Questions and answers** block, add a question and answer.
2. Click **Save draft**.
3. Click **Preview**.
4. Open `/faqs` in the private window.

**Expected:**
- After saving, an **Unpublished changes** badge appears.
- Preview shows the new question.
- The public `/faqs` page does **not** show it yet.

### B3. Publish

1. Click **Publish** and confirm.

**Expected:** the dialog says the saved draft goes live at `/faqs`. Afterwards the
**Unpublished changes** badge disappears, **History** lists a new version, and within a minute the
public page shows the new question.

### B4. Publish is blocked while there are unsaved edits

1. Change any text but do not save.

**Expected:** the **Publish** button is disabled and the editor says *"You have unsaved changes.
Save the draft before publishing."* **Save draft** is disabled when nothing has changed.

### B5. Restore an earlier version

1. In **History**, click **Restore** on the previous version and confirm.
2. Check the public page, then **Publish**.

**Expected:** message *"Version restored into the draft. Publish to make it live."* The public page
keeps the newer version until you publish; after publishing it shows the restored content.

### B6. Built-in pages cannot be deleted

**Expected:** a built-in page never shows **Delete page**.

---

## Part C — Add a new page

### C1. Create the page

1. **Admin › Website › Pages** → **New page**.
2. Title `Solar Subsidy Guide`, Address `solar-subsidy-guide`, Type **Static**.
3. Click **Create page**.

**Expected:** the editor opens for the new page with status **Draft**. Visiting
`/solar-subsidy-guide` in the private window shows **Page not found** (nothing is public yet).

### C2. Build the content with blocks

Add these blocks with **Block type** + **Add block**, filling the fields shown:

| # | Block | Fill in |
|---|---|---|
| 1 | Hero banner | Small heading `Guide`, Heading `Get up to 40% subsidy on rooftop solar`, Text, Button text `Talk to us`, Button link `/contact`, an Image |
| 2 | Text | `<h2>Who is eligible</h2><p>Homes with their own roof…</p><ul><li>…</li></ul>` |
| 3 | Cards | 3 columns, three cards with a title, text and link |
| 4 | Questions and answers | Two questions |
| 5 | Service categories | Heading `Related services` |
| 6 | Advertisement slot | Any placement |
| 7 | Form or widget | **Request a quote form** |
| 8 | Call to action | Heading, button text and link |

Then:
1. Move block 8 above block 7 with the arrows, and remove block 6 with the bin icon.
2. **Save draft**, then **Preview**.

**Expected:** the preview shows the blocks in the new order without the ad slot. The Service
categories block lists the active Catalogue categories. The quote form appears and works.

### C3. Publish and view

1. Click **Publish**, confirm, then click **View live**.

**Expected:** the page is public at `/solar-subsidy-guide` within a minute. Status **Published**.

### C4. Link it from the site

1. Add it to the footer (Part E1) with label `Solar subsidy`, link `/solar-subsidy-guide`.

**Expected:** the footer on every public page shows the link and it opens the new page.

### C5. Change the address of a new page

1. Change the Address to `rooftop-solar-subsidy`, **Save draft** and **Publish**.

**Expected:** the page is public at the new address. The old address shows **Page not found**
(see Known gaps) — update any menu links that pointed to it.

### C6. Unpublish

1. Click **Unpublish** and confirm.

**Expected:** the dialog says visitors will see "page not found" and the page and its history are
kept. The public address shows **Page not found**; the page remains in the list with status
**Archived**. Publishing again brings it back.

### C7. Delete an unpublished page

1. Create another page `test-delete-me`, do not publish it, then click **Delete page** and confirm.

**Expected:** the page is removed from the list. A page that has ever been published shows no
**Delete page** button — unpublish it instead.

### C8. City and industry pages

1. Create a page with Type **City**, address `locations/nagpur`. Choose **State of the city** and
   **City**.
2. Add a **City links** block on another page, optionally limited with **Only cities in**.
3. Publish both.

**Expected:** a City page cannot be saved without choosing a city (*"Choose a city from the
list."*). The City links block lists the city pages, filtered by state when chosen.

### C9. A page at a designed page's address

1. Create a page with address `about` and publish it.

**Expected:** the page list shows **Not shown: designed page**, and the editor shows a warning
that visitors see the designed About page, with a link **Edit the About page in Site content**.
`/about` keeps showing the designed page. Delete or unpublish the test page afterwards.

---

## Part D — Service pages (Catalogue)

Every service category has its own page at `/services/<address>`, including categories added
later. Path: **Admin › Catalogue**.

### D1. Add a new service

1. In **Admin › Catalogue**, add a top-level category `Solar Installation` with a short description
   and make sure it is active.
2. Open `/services/solar-installation` in the private window.

**Expected:** a page in the site's style appears straight away using only the name and description:
the name as headline, the description as introduction, a **Request Solar Installation manpower**
button, an **All services** button, and a closing **Start an enquiry** panel. No empty boxes.

### D2. Open the editor

1. Click the pencil (**Edit Solar Installation and its page**) on the category.

**Expected:** a dialog with three parts: service details (Name, Page address, Short description,
Image address, **Shown on the website**), **Search engines** (Search title, Search description), and
**Page text**, plus a **View page** link.

### D3. Write the page

Fill in **Page text**:

| Section | Field | Example |
|---|---|---|
| Top of the page | Tag | `Solar · Rooftop` |
| | Headline | `Rooftop **solar** crews, on site in 72 hours` |
| | Introduction | `Certified installers for homes, factories and housing societies.` |
| | Button label | `Book a solar crew` |
| What we deliver | Deliverables (list) | `Site survey`, `Panel mounting`, `Inverter wiring`, `Net-metering paperwork` |
| | Scope | `Rooftop and ground-mount` |
| | Billing | `Per kW installed` |
| Extra sections | Title + text (add two) | `How we work` / two paragraphs separated by a blank line |
| Questions | Question + answer (add two) | `Do you handle net metering?` / `Yes, with the local utility.` |

Click **Save changes**, then **View page**.

**Expected on `/services/solar-installation`:**
- The tag above the headline; "solar" in amber; the introduction under it.
- Scope and billing shown as facts in the top section.
- The main button reads **Book a solar crew** and opens `/service-enquiry?trade=solar-installation`
  with the service already chosen.
- "What we deliver" checklist with the four items, the two extra sections with separate
  paragraphs, and the questions as expandable items.
- Skills linked to the category appear under "Trades and skills"; sub-categories under
  "Specialisations".

### D4. Empty fields are left out

1. Clear the Tag, all deliverables and the questions; save.

**Expected:** those parts disappear from the page; nothing empty or "undefined" is shown. A blank
introduction falls back to the short description.

### D5. Services listing card

1. Open `/services` and find Solar Installation.

**Expected:** its card uses the tag, introduction, deliverables, scope and billing from the page
text. Fields left empty keep the Services page's own text.

### D6. Rename — the old address keeps working

1. Edit the category and change the Name to `Solar Power`.

**Expected:** Page address changes to `solar-power` automatically, with the hint *"The page moves
to /services/solar-power. /services/solar-installation will redirect there."*

2. Save. Open `/services/solar-installation?utm_source=test` in the private window.

**Expected:** the browser ends up at `/services/solar-power?utm_source=test` and shows the page.

3. Type your own Page address first, then change the Name again.

**Expected:** once you have typed an address yourself, changing the Name no longer overwrites it.

### D7. Address already used

1. Edit another category and set its Page address to `solar-installation` (the old address that
   now redirects) or to another category's address.

**Expected:** saving fails with a message that the address is already in use; nothing changes.
Renaming Solar Power back to `solar-installation` itself **is** allowed.

### D8. Hide a service

1. Untick **Shown on the website** and save.

**Expected:** `/services/solar-power` shows **Page not found** and the service is no longer listed.
Tick it again to restore.

### D9. Electrical service

1. Click the pencil on **Electrical**.

**Expected:** a notice says this service opens the designed Electrical services page, with a link to
edit it in Site content. `/services/electrical` shows the designed page.

### D10. CMS page replacing a service page

1. In **Website › Pages**, create a page with address `services/solar-power`, add a block and
   publish it.

**Expected:** `/services/solar-power` now shows the CMS page. Unpublish it and the Catalogue page
returns.

---

## Part E — Menus and images

### E1. Edit a menu

1. **Admin › Website › Menus**. Choose **Footer**.
2. Add an entry, set its label and link, add a sub-link under it, reorder with the arrows, remove
   one entry.
3. Click **Save**.

**Expected:** message *"Menu saved. The site shows it within a minute."* The footer on public pages
matches. Repeat for **Header** and **Footer legal links**.

### E2. Bad links are refused

1. Set a menu link to `javascript:alert(1)` or `www.example.com` and save.

**Expected:** saving is refused with an error naming the entry; the live menu is unchanged.

### E3. Upload and use an image

1. **Admin › Website › Media** → choose a JPEG/PNG/WebP/GIF under 3 MB, enter **Alternative text**,
   upload.
2. In a CMS page Hero or Image block, **Choose image** → pick it, save, preview.

**Expected:** the image appears in the media list and on the page. A file over 3 MB or of another
type (e.g. PDF) is refused with a clear message.

---

## Part F — Rules, errors and permissions

| ID | Step | Expected |
|---|---|---|
| F1 | New page with address `Solar Guide` or `solar_guide` | Refused: *"Use lower-case words separated by hyphens; nest with /"* |
| F2 | New page with address `admin/test`, `login`, `api/x` or `provider/x` | Refused: *"“/admin” is used by the app. Choose another address."* |
| F3 | New page with the address of an existing page | Refused: *"A page already uses /…"* |
| F4 | Change a built-in page's address (via the API) | Refused: *"The address of a built-in page cannot change."* |
| F5 | Text block containing `<script>`, `<iframe>` or `onclick=` | Saved without them; preview shows no script running |
| F6 | SEO title over 70 or meta description over 170 characters | Counter shows the length; save is refused |
| F7 | Service page search title over 70 / description over 160 | Save is refused with a message |
| F8 | Sign in as **CMS Editor**, open a CMS page | **Save draft** works; no **Publish**, **Unpublish** or **Restore** |
| F9 | As **CMS Editor**, open Site content › About | Notice: saving needs the "publish website pages" permission; **Save changes** disabled |
| F10 | As **CMS Editor**, open Admin › Catalogue | No access to edit categories |
| F11 | Two admins edit the same Site content key; both save | The second save is refused as out of date instead of silently overwriting; reload and re-apply |
| F12 | Open `/admin/website/content/not-a-page` | *"There is no editable content called “not-a-page”."* with a link back |

---

## Part G — Search engines

| ID | Step | Expected |
|---|---|---|
| G1 | View source of a published CMS page | `<title>` = SEO title (or page title) + site name; description = meta description |
| G2 | Tick **Hide from search engines** on a page, publish, view source | A `noindex` robots meta tag is present; the page is left out of the sitemap |
| G3 | Set **Canonical URL** to an https address, publish | `<link rel="canonical">` points there |
| G4 | Open `/sitemap.xml` (API: `/api/v1/public/cms/sitemap.xml`) | Lists published pages (not drafts, not archived, not hidden ones) |
| G5 | View source of `/services/solar-power` | Title uses Search title → headline (asterisks removed) → name; canonical is `/services/solar-power` |
| G6 | View source of an old service address | Canonical points to the current address |

---

## Part H — Worked end-to-end scenarios

### H1. Monsoon campaign (designed + new page + menu)

1. Site content › Header & footer: announcement bar `Monsoon **AC servicing** offer`, link to
   `/monsoon-offer`.
2. Website › Pages: new Static page `monsoon-offer` with Hero, Cards (three offers), FAQ and a
   **Request a quote form**; publish.
3. Menus › Header: add `Monsoon offer` → `/monsoon-offer`.
4. As a visitor: click the announcement bar → offer page → submit a test quote.

**Expected:** every link works, the quote appears under Admin › Enquiries.

### H2. Launch a new service

1. Catalogue: add `EV Charger Installation`, link two skills.
2. Edit its page: tag, headline, four deliverables, scope, billing, two questions, search title.
3. Check `/services/ev-charger-installation`, its card on `/services`, and the page source title.
4. Rename to `EV Charging`; confirm the old address redirects.
5. Book through the page button; the enquiry form opens with the trade chosen.

### H3. Undo a bad publish

1. Publish a mistake on `/faqs` (e.g. delete all questions).
2. In History, restore the previous version and publish.

**Expected:** the public page is back to the earlier content within a minute.

---

## Known gaps (do not report as bugs)

- **Renaming a CMS page does not redirect** its old address — it shows "Page not found". Only
  service pages (Catalogue) redirect after a rename. Update menu links after changing an address.
- **Site content has no draft or history** — Save changes goes live at once; the only undo is
  **Reset to starting text** (which drops every edit to that page).
- **Designed page layouts are fixed** — sections and their order cannot be changed in Site
  content, only words, images, lists and links.
- **A service page image can be changed but not cleared** in the Catalogue editor.
- **Changing a duplicated page's address does not redirect** the old one.
- **Electrical** is edited in Site content, not the Catalogue.
- Changes can take **up to a minute** to show because of caching.

---

## Results log

| ID | Tester | Date | Environment | Result (Pass / Fail) | Notes / bug link |
|---|---|---|---|---|---|
| A1 | | | | | |
| A2 | | | | | |
| A3 | | | | | |
| A4 | | | | | |
| A5 | | | | | |
| A6 | | | | | |
| A7 | | | | | |
| A8 | | | | | |
| B1–B6 | | | | | |
| C1–C9 | | | | | |
| D1–D10 | | | | | |
| E1–E3 | | | | | |
| F1–F12 | | | | | |
| G1–G6 | | | | | |
| H1–H3 | | | | | |

## Header, body and footer scripts

Sign in as a **Super Admin** and open **Website > Scripts**. Test on a site started with `node server.js` (or the live site); the development web server on port 5173 does not add scripts.

1. In **Header**, type only `G-ABC123` and click **Save scripts**. Expect a message that the full code is needed.
2. Paste `<script>console.log('header script')</script>` in **Header**, save and confirm.
3. Open the home page in a new tab after a minute. The browser console shows `header script`, and **View page source** shows the code before `</head>`.
4. Click through to **About**: the page does not reload. Then click a sign-in link: the page loads afresh, and its source has no scripts.
5. Open `/admin` and check its page source: no scripts there either.
6. Switch the Header box off, save, and reload the home page after a minute. The message is gone.
7. Sign in as any other role: there is no **Scripts** tab, and `/admin/website/scripts` says only a Super Admin can manage it.
8. Open **Audit log**: each save appears as `cms.scripts.update`.

Notes for Google Tag Manager: put the `<script>` part in Header and the `<noscript>` part in Body. "Custom JavaScript" variables do not run (the security policy blocks `eval`). To count page changes, use a **History Change** trigger.

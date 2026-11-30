# Placement Integration (website)

Component: `apps/web/src/components/ads/advertisement.tsx` (`<Advertisement placementId="…" />`). It renders through `AdCreative`, the same component the admin preview uses.

## Where each placement is rendered

| Placement | File | Position | Notes |
|---|---|---|---|
| `AD_HOME_TOP` | `routes/public/home.tsx` | After the hero section | |
| `AD_HOME_MIDDLE` | `routes/public/home.tsx` | Between Services and Delivered projects | |
| `AD_HOME_BOTTOM` | `routes/public/home.tsx` | Between Testimonials and the blog | Up to 2 ads, side by side from `sm` |
| `AD_CATEGORY_TOP` | `routes/provider/pages.tsx` (`CategoryPage`, `/services/:slug`) | Under the category hero | Sends `pageCategory` |
| `AD_CATEGORY_SIDEBAR` | same | Right column from `lg`, beside Specialisations (now 3 columns) | Hidden below `lg`, so it never loads on phones |
| `AD_FOOTER` | `components/layout/shells.tsx` (`PublicLayout`) | Above the site footer on every public page | |
| `AD_MOBILE_STICKY` | same (`MobileStickyAd`) | Fixed to the bottom of the screen below `md` | Loads immediately; close button hides it for the browser session |

No ads on sign-in and account pages (`/login`, `/admin/login`, `/forgot-password`, `/reset-password`), nor anywhere in the signed-in portals.

To add a placement: add it to `AD_PLACEMENT_REGISTRY` in `packages/contracts/src/ads.ts` (it is seeded on the next start), render `<Advertisement placementId>` where it belongs, and add a row here.

## Behaviour

| Concern | How |
|---|---|
| Lazy loading | The request starts when the slot comes within 400 px of the viewport (IntersectionObserver). Without IntersectionObserver it loads at once |
| Layout shift | While loading, the slot reserves its placement's box (`aspect-ratio` from the registry). Because loading starts 400 px early, an empty slot normally collapses before it is on screen |
| Missing ad / errors | Empty response, non-200, network failure, or a render error (caught by an error boundary) → the slot renders nothing |
| Broken image | That ad is hidden; if none are left, the slot renders nothing |
| Duplicates | `AdSlotsProvider` (per page, keyed by path) lets an ad appear in only one slot on a page |
| Labelling | `<aside aria-label="Advertisement">` with a visible "Advertisement" label; native cards say "Sponsored" |
| Links | Same-origin click redirect, `target="_blank"`, `rel="sponsored noopener noreferrer"`. The destination is never in the page |
| Privacy and consent | No cookies; the request carries page, category, device class and language only. Phase 7 adds the browser-side daily cap (localStorage), which will respect a consent flag |
| Requests | Plain `fetch` with `credentials: 'omit'`, so no session cookie or token is sent with ad requests |

## Not done in Phase 6
Impressions (50 % visible for 1 second) and click counting are Phase 7. Until then the slots render and the click redirect works, but nothing is recorded.

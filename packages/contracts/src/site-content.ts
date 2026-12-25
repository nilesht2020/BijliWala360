import { z } from 'zod';
import { cmsHrefSchema, cmsSlugSchema, isSafeHref, sanitizeRichText } from './cms';

/* ================================================================ site content (SRS §18.4, FR-CMS-04)
 *
 * The coded public pages (approved designs) and the site header/footer keep their layout; their text
 * is editable from Admin › Website › Site content. Each key has its own shape. Nothing is stored
 * until an admin saves, so the web app ships the starting text and shows it while a key is unsaved;
 * "Reset to default" deletes the saved copy.
 */

/**
 * Designed marketing pages whose text is edited as a generic tree (see `pageTextSchema`): the web app
 * ships each page's starting text, and the admin form is built from it.
 */
export const DESIGNED_PAGE_KEYS = [
  'home',
  'about',
  'how-it-works',
  'contact',
  'services',
  'electrical-services',
  'technical-manpower',
  'hire-manpower',
  'industrial-manpower',
  'civil-mechanical-services',
  'security-services',
  'hvac-services',
  'industries',
  'locations',
  'advertise',
  'request-a-quote',
  'service-enquiry',
] as const;
export type DesignedPageKey = (typeof DESIGNED_PAGE_KEYS)[number];

export function isDesignedPageKey(key: string): key is DesignedPageKey {
  return (DESIGNED_PAGE_KEYS as readonly string[]).includes(key);
}

export const SITE_CONTENT_KEYS = [
  'header-footer',
  'privacy-policy',
  'terms-and-conditions',
  'refund-policy',
  'blog',
  ...DESIGNED_PAGE_KEYS,
] as const;
export type SiteContentKey = (typeof SITE_CONTENT_KEYS)[number];

export function isSiteContentKey(key: string): key is SiteContentKey {
  return (SITE_CONTENT_KEYS as readonly string[]).includes(key);
}

const text = (max: number) => z.string().trim().max(max);
const req = (max: number) => z.string().trim().min(1, 'Required').max(max);
/** Rich text: cleaned with the CMS allowlist on every parse (bold, italic, lists, links, tables). */
const richText = (max: number) => z.string().max(max).transform(sanitizeRichText);

const linkSchema = z.object({ label: req(60), href: cmsHrefSchema }).strict();
const seoSchema = z
  .object({
    title: req(120),
    description: text(300),
    /** Focus keywords, separated by commas: the page's `keywords` meta tag. */
    keywords: text(300).default(''),
  })
  .strict();
const titledTextSchema = z.object({ title: req(160), text: req(1000) }).strict();
/** Anchor for "On This Page" links: lower-case words joined by dashes. */
const anchorSchema = z
  .string()
  .trim()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lower-case letters, numbers and dashes')
  .max(60);

/* ---------------------------------------------------------------- header and footer */

export const headerFooterContentSchema = z
  .object({
    announcement: z
      .object({
        enabled: z.boolean(),
        badge: text(30),
        /** Plain text; wrap words in **double asterisks** to show them in bold. */
        text: text(240),
        links: z.array(linkSchema).max(4),
      })
      .strict(),
    /** Small line under the logo. */
    tagline: text(60),
    footer: z
      .object({
        blurb: text(500),
        badges: z.array(req(40)).max(6),
        /** `{year}` is replaced with the current year. */
        copyright: text(200),
      })
      .strict(),
  })
  .strict();
export type HeaderFooterContent = z.infer<typeof headerFooterContentSchema>;

/* ---------------------------------------------------------------- legal pages (terms, privacy) */

export const legalSectionSchema = z
  .object({
    anchor: anchorSchema,
    /** Short title in the "On This Page" index. */
    toc: req(80),
    heading: req(160),
    html: richText(30_000),
    /** Optional cards shown in a two-column grid under the text. */
    cards: z.array(titledTextSchema).max(12).default([]),
    /** Optional short labels shown as chips under the text. */
    chips: z.array(req(40)).max(12).default([]),
  })
  .strict();
export type LegalSectionContent = z.infer<typeof legalSectionSchema>;

export const legalPageContentSchema = z
  .object({
    seo: seoSchema,
    badge: text(80),
    effectiveDate: text(40),
    title: req(120),
    /** Inline rich text (bold, italic, links). */
    intro: richText(3000),
    notice: richText(3000),
    sections: z
      .array(legalSectionSchema)
      .min(1)
      .max(40)
      .refine((s) => new Set(s.map((x) => x.anchor)).size === s.length, 'Each section needs its own anchor'),
    sideCard: z
      .object({
        badge: text(60),
        title: text(120),
        html: richText(2000),
        actions: z.array(linkSchema).max(2),
      })
      .strict(),
  })
  .strict();
export type LegalPageContent = z.infer<typeof legalPageContentSchema>;

/* ---------------------------------------------------------------- refund policy */

const refundListSchema = z
  .object({ heading: req(120), subline: text(160), items: z.array(titledTextSchema).min(1).max(10) })
  .strict();

export const refundPolicyContentSchema = z
  .object({
    seo: seoSchema,
    badge: text(80),
    title: req(120),
    subtitle: text(400),
    headerAction: linkSchema,
    scope: z
      .object({
        heading: req(160),
        subline: text(200),
        /** `{fee}` is replaced with the live technician registration fee. */
        html: richText(5000),
      })
      .strict(),
    eligible: refundListSchema,
    nonRefundable: refundListSchema,
    timeline: z
      .object({
        heading: req(160),
        subline: text(200),
        steps: z
          .array(z.object({ when: text(60), title: req(120), html: richText(2000) }).strict())
          .min(1)
          .max(6),
      })
      .strict(),
    help: z.object({ html: richText(2000), action: linkSchema }).strict(),
  })
  .strict();
export type RefundPolicyContent = z.infer<typeof refundPolicyContentSchema>;

/* ---------------------------------------------------------------- blog */

/** A site image: a path on this site (`/images/…` or a Media library address `/api/v1/public/cms/media/…`). */
export const sitePathSchema = z
  .string()
  .trim()
  .max(300)
  .regex(/^\/(?!\/)[^\s"'<>]*$/, 'Use an address on this site, starting with /');

export const blogPostSchema = z
  .object({
    /** The article's address: /blog/<slug>. */
    slug: anchorSchema,
    featured: z.boolean(),
    /** Key of one of the page's categories. */
    category: anchorSchema,
    date: text(30),
    readTime: text(30),
    title: req(200),
    excerpt: req(400),
    image: sitePathSchema,
    imageAlt: text(160),
    html: richText(30_000),
    /** Hashtags under the article, separated by spaces (`#FieldOps #GSTBilling`). */
    tags: text(200).default(''),
  })
  .strict();
export type BlogPostContent = z.infer<typeof blogPostSchema>;

export const blogContentSchema = z
  .object({
    seo: seoSchema,
    eyebrow: text(80),
    title: req(160),
    intro: text(400),
    categories: z
      .array(z.object({ key: anchorSchema, label: req(40) }).strict())
      .max(10)
      .refine((c) => new Set(c.map((x) => x.key)).size === c.length, 'Each category needs its own key'),
    posts: z
      .array(blogPostSchema)
      .max(60)
      .refine((p) => new Set(p.map((x) => x.slug)).size === p.length, 'Each article needs its own address'),
    cta: z
      .object({
        badge: text(60),
        heading: text(160),
        text: text(400),
        actions: z.array(linkSchema).max(2),
      })
      .strict(),
  })
  .strict()
  .superRefine((v, ctx) => {
    const keys = new Set(v.categories.map((c) => c.key));
    v.posts.forEach((p, i) => {
      if (!keys.has(p.category))
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['posts', i, 'category'],
          message: 'Choose one of the categories',
        });
    });
  });
export type BlogContent = z.infer<typeof blogContentSchema>;

/* ---------------------------------------------------------------- designed pages (generic text) */

/** A value in a designed page's text: words, a number, a yes/no switch, a list or a group. */
export type PageTextValue = string | number | boolean | PageTextValue[] | { [field: string]: PageTextValue };
export type PageTextContent = { [field: string]: PageTextValue };

/** Bounds on a saved page: deep enough for sections of cards, small enough to stay cheap to serve. */
export const PAGE_TEXT_LIMITS = {
  depth: 6,
  listItems: 60,
  fields: 80,
  textLength: 4000,
  totalLength: 150_000,
} as const;
const FIELD_NAME = /^[a-zA-Z][a-zA-Z0-9]{0,40}$/;
/** Fields holding a link: checked with the CMS link rule (site paths, anchors, http(s), mailto, tel). */
const isLinkField = (name: string) => name === 'href' || /Href$/.test(name);

function checkPageText(
  value: unknown,
  path: (string | number)[],
  field: string,
  ctx: z.RefinementCtx,
  state: { total: number },
): void {
  const issue = (message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, path, message });
  if (path.length > PAGE_TEXT_LIMITS.depth) return issue('Nested too deeply');
  if (typeof value === 'string') {
    state.total += value.length;
    if (value.length > PAGE_TEXT_LIMITS.textLength)
      return issue(`Too long (at most ${PAGE_TEXT_LIMITS.textLength} characters)`);
    if (isLinkField(field) && value.trim() !== '' && !isSafeHref(value.trim()))
      return issue('Use a site path such as /contact, or a full https:// address');
    return;
  }
  if (typeof value === 'boolean') return;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) issue('Must be a number');
    return;
  }
  if (Array.isArray(value)) {
    if (value.length > PAGE_TEXT_LIMITS.listItems)
      return issue(`Too many entries (at most ${PAGE_TEXT_LIMITS.listItems})`);
    value.forEach((v, i) => checkPageText(v, [...path, i], field, ctx, state));
    return;
  }
  if (value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const entries = Object.entries(value);
    if (entries.length > PAGE_TEXT_LIMITS.fields) return issue('Too many fields');
    for (const [k, v] of entries) {
      if (!FIELD_NAME.test(k)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: [...path, k], message: 'Unknown field' });
        continue;
      }
      checkPageText(v, [...path, k], k, ctx, state);
    }
    return;
  }
  issue('Not allowed here');
}

/** Trims every text value; the shape is kept as sent. */
function trimPageText(value: PageTextValue): PageTextValue {
  if (typeof value === 'string') return value.trim();
  if (Array.isArray(value)) return value.map(trimPageText);
  if (value !== null && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, trimPageText(v)]));
  return value;
}

/**
 * The saved text of a designed page. The web app owns each page's shape (its starting text) and
 * merges saved text over it, so this checks only what is safe to store and serve: plain values,
 * bounded sizes and safe links. Text is always rendered as text, never as HTML.
 */
export const pageTextSchema: z.ZodType<PageTextContent, z.ZodTypeDef, unknown> = z
  .unknown()
  .superRefine((value, ctx) => {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Expected the page text' });
      return;
    }
    const state = { total: 0 };
    checkPageText(value, [], '', ctx, state);
    if (state.total > PAGE_TEXT_LIMITS.totalLength)
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'The page text is too long' });
  })
  .transform((value) => trimPageText(value as PageTextContent) as PageTextContent);

/* ---------------------------------------------------------------- registry and views */

export const SITE_CONTENT_SCHEMAS = {
  'header-footer': headerFooterContentSchema,
  'privacy-policy': legalPageContentSchema,
  'terms-and-conditions': legalPageContentSchema,
  'refund-policy': refundPolicyContentSchema,
  blog: blogContentSchema,
  ...(Object.fromEntries(DESIGNED_PAGE_KEYS.map((k) => [k, pageTextSchema])) as Record<
    DesignedPageKey,
    typeof pageTextSchema
  >),
} as const satisfies Record<SiteContentKey, z.ZodTypeAny>;

export interface SiteContentMap extends Record<DesignedPageKey, PageTextContent> {
  'header-footer': HeaderFooterContent;
  'privacy-policy': LegalPageContent;
  'terms-and-conditions': LegalPageContent;
  'refund-policy': RefundPolicyContent;
  blog: BlogContent;
}

/** Name shown in the admin list, and the public page it edits (none for header and footer). */
export const SITE_CONTENT_META: Record<SiteContentKey, { label: string; path?: string }> = {
  'header-footer': { label: 'Header & footer' },
  'privacy-policy': { label: 'Privacy policy', path: '/privacy-policy' },
  'terms-and-conditions': { label: 'Terms and conditions', path: '/terms-and-conditions' },
  'refund-policy': { label: 'Refund & cancellation policy', path: '/refund-policy' },
  blog: { label: 'Blog', path: '/blog' },
  home: { label: 'Home page', path: '/' },
  about: { label: 'About', path: '/about' },
  'how-it-works': { label: 'How it works', path: '/how-it-works' },
  contact: { label: 'Contact', path: '/contact' },
  services: { label: 'Services', path: '/services' },
  'electrical-services': { label: 'Electrical services', path: '/electrical-services' },
  'technical-manpower': { label: 'Technical manpower', path: '/technical-manpower' },
  'hire-manpower': { label: 'Hire manpower', path: '/hire-manpower' },
  'industrial-manpower': { label: 'Industrial manpower', path: '/industrial-manpower' },
  'civil-mechanical-services': { label: 'Civil & mechanical services', path: '/civil-mechanical-services' },
  'security-services': { label: 'Security services', path: '/security-services' },
  'hvac-services': { label: 'HVAC services', path: '/hvac-services' },
  industries: { label: 'Industries', path: '/industries' },
  locations: { label: 'Locations', path: '/locations' },
  advertise: { label: 'Advertise with us', path: '/advertise' },
  'request-a-quote': { label: 'Request a quote', path: '/request-a-quote' },
  'service-enquiry': { label: 'Service enquiry', path: '/service-enquiry' },
};

/** Saved content for one key; `data` is null while the key still shows its starting text. */
export interface SiteContentView<K extends SiteContentKey = SiteContentKey> {
  key: K;
  data: SiteContentMap[K] | null;
  version: number;
  updatedAt?: string;
}

export interface SiteContentSummaryView {
  key: SiteContentKey;
  label: string;
  path?: string;
  customised: boolean;
  version: number;
  updatedAt?: string;
}

/* ---------------------------------------------------------------- duplicated pages (FR-CMS-06) */

/**
 * Site content that can be duplicated into a new page with its own address. The header and footer are
 * not a page, and blog articles open under /blog, so those two stay single.
 */
export type SitePageTemplate = Exclude<SiteContentKey, 'header-footer' | 'blog'>;
export const SITE_PAGE_TEMPLATES = SITE_CONTENT_KEYS.filter(
  (k): k is SitePageTemplate => k !== 'header-footer' && k !== 'blog',
);
export function isSitePageTemplate(key: string): key is SitePageTemplate {
  return (SITE_PAGE_TEMPLATES as readonly string[]).includes(key);
}

const sitePageFields = {
  /** Name in the admin list. */
  name: req(80),
  slug: cmsSlugSchema,
  /** The page's whole content, checked against the schema of the page it was duplicated from. */
  data: z.unknown(),
};
export const sitePageCreateSchema = z
  .object({
    template: z.enum(SITE_PAGE_TEMPLATES as [SitePageTemplate, ...SitePageTemplate[]]),
    ...sitePageFields,
  })
  .strict();
export type SitePageCreateInput = z.infer<typeof sitePageCreateSchema>;
export const sitePageUpdateSchema = z.object({ ...sitePageFields, published: z.boolean() }).strict();
export type SitePageUpdateInput = z.infer<typeof sitePageUpdateSchema>;

/** What a visitor gets for a duplicated page: the design to use and its content. */
export interface PublicSitePage {
  template: SitePageTemplate;
  slug: string;
  data: SiteContentMap[SitePageTemplate];
}
export interface SitePageSummaryView {
  id: string;
  template: SitePageTemplate;
  name: string;
  slug: string;
  path: string;
  /** Hidden pages open only in the admin preview. */
  published: boolean;
  version: number;
  updatedAt: string;
}
export interface SitePageView extends SitePageSummaryView {
  data: SiteContentMap[SitePageTemplate];
}

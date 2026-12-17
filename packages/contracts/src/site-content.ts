import { z } from 'zod';
import { cmsHrefSchema, sanitizeRichText } from './cms';

/* ================================================================ site content (SRS §18.4, FR-CMS-04)
 *
 * The coded public pages (approved designs) and the site header/footer keep their layout; their text
 * is editable from Admin › Website › Site content. Each key has its own shape. Nothing is stored
 * until an admin saves, so the web app ships the starting text and shows it while a key is unsaved;
 * "Reset to default" deletes the saved copy.
 */

export const SITE_CONTENT_KEYS = [
  'header-footer',
  'privacy-policy',
  'terms-and-conditions',
  'refund-policy',
  'blog',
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
const seoSchema = z.object({ title: req(120), description: text(300) }).strict();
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
const sitePathSchema = z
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

/* ---------------------------------------------------------------- registry and views */

export const SITE_CONTENT_SCHEMAS = {
  'header-footer': headerFooterContentSchema,
  'privacy-policy': legalPageContentSchema,
  'terms-and-conditions': legalPageContentSchema,
  'refund-policy': refundPolicyContentSchema,
  blog: blogContentSchema,
} as const satisfies Record<SiteContentKey, z.ZodTypeAny>;

export interface SiteContentMap {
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

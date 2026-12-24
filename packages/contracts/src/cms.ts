import { z } from 'zod';
import { AD_PLACEMENT_IDS } from './ads';
import { objectIdSchema } from './common';
import type { HeaderFooterContent } from './site-content';

/* ================================================================ website CMS (SRS §18.4, FR-CMS-01..03) */

export const CMS_PAGE_TYPES = ['STATIC', 'SERVICE', 'CATEGORY', 'CITY', 'INDUSTRY'] as const;
export type CmsPageType = (typeof CMS_PAGE_TYPES)[number];

export const CMS_PAGE_STATUSES = ['DRAFT', 'PUBLISHED', 'ARCHIVED'] as const;
export type CmsPageStatus = (typeof CMS_PAGE_STATUSES)[number];

export const CMS_MENU_KEYS = ['HEADER', 'FOOTER', 'FOOTER_LEGAL'] as const;
export type CmsMenuKey = (typeof CMS_MENU_KEYS)[number];

/** Forms and widgets a page can embed. Only these; a page can never inject arbitrary components. */
export const CMS_EMBEDS = [
  'REQUEST_QUOTE_FORM',
  'TECHNICIAN_SIGNUP',
  'VENDOR_SIGNUP',
  'ADVERTISER_SIGNUP',
  'CONTACT_DETAILS',
] as const;
export type CmsEmbed = (typeof CMS_EMBEDS)[number];

/** The home page's slug. Its public URL is `/`. */
export const CMS_HOME_SLUG = 'home';

/** Slug: lower-case words separated by hyphens, optionally nested with `/` (e.g. `services/electrical`). */
export const cmsSlugSchema = z
  .string()
  .trim()
  .max(120)
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*$/,
    'Use lower-case words separated by hyphens; nest with /',
  );

/** Public URL of a CMS page. */
export function cmsPagePath(slug: string): string {
  return slug === CMS_HOME_SLUG ? '/' : `/${slug}`;
}

/** Same-origin URL of a published CMS image. */
export function cmsMediaUrl(mediaId: string): string {
  return `/api/v1/public/cms/media/${mediaId}`;
}

/* ---------------------------------------------------------------- links and rich text */

/** True for links a page may contain: site-relative paths, anchors, https/http, mailto and tel. */
export function isSafeHref(raw: string): boolean {
  // Browsers ignore control characters and whitespace inside a scheme ("java\nscript:").
  const href = [...raw]
    .filter((c) => {
      const code = c.charCodeAt(0);
      return code > 0x20 && (code < 0x7f || code > 0x9f);
    })
    .join('');
  if (href.startsWith('//')) return false;
  if (href.startsWith('/') || href.startsWith('#')) return true;
  return /^(https?:\/\/|mailto:|tel:)/i.test(href);
}

export const cmsHrefSchema = z
  .string()
  .trim()
  .min(1)
  .max(500)
  .refine(isSafeHref, 'Use a link starting with /, https://, mailto: or tel:');

const ALLOWED_TAGS = new Set([
  'p',
  'br',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'h2',
  'h3',
  'h4',
  'ul',
  'ol',
  'li',
  'a',
  'blockquote',
  'code',
  'pre',
  'hr',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
]);
const VOID_TAGS = new Set(['br', 'hr']);
/** Removed together with everything inside them. */
const DROP_WITH_CONTENT = new Set([
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'noscript',
  'template',
  'svg',
  'math',
  'textarea',
  'select',
  'title',
  'head',
  'frameset',
  'frame',
  'applet',
]);

const decodeEntities = (s: string): string =>
  s
    .replace(/&#x([0-9a-f]+);?/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16) % 0x110000))
    .replace(/&#(\d+);?/g, (_, d: string) => String.fromCodePoint(parseInt(d, 10) % 0x110000))
    .replace(/&colon;/gi, ':')
    .replace(/&tab;/gi, ' ')
    .replace(/&newline;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&');

const escapeAttr = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Text outside tags: keeps existing entities, escapes stray `&`, `<` and `>`. */
const escapeText = (s: string): string =>
  s
    .replace(/&(?!(?:#\d{1,7}|#x[0-9a-f]{1,6}|[a-z][a-z0-9]{1,31});)/gi, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const ATTR_RE = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

function linkAttributes(rawAttrs: string): string {
  let href: string | null = null;
  let title: string | null = null;
  for (const m of rawAttrs.matchAll(ATTR_RE)) {
    const name = (m[1] ?? '').toLowerCase();
    const value = decodeEntities(m[2] ?? m[3] ?? m[4] ?? '').trim();
    if (name === 'href' && isSafeHref(value)) href = value;
    if (name === 'title') title = value.slice(0, 200);
  }
  if (!href) return '';
  let out = ` href="${escapeAttr(href)}"`;
  if (title) out += ` title="${escapeAttr(title)}"`;
  if (/^https?:\/\//i.test(href)) out += ' target="_blank" rel="noopener noreferrer nofollow"';
  return out;
}

const TOKEN_RE =
  /<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[[\s\S]*?(?:\]\]>|$)|<![^>]*>?|<\?[^>]*>?|<\/?([a-zA-Z][a-zA-Z0-9-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|[^<]+|</g;

/**
 * Allowlist HTML sanitiser for CMS rich text (FR-CMS-03). Runs on save (API) and again on render
 * (web). Keeps only simple formatting tags, `href`/`title` on links with safe schemes, drops every
 * other attribute (no `style`, no `on*`), removes script-like elements with their content and
 * comments, escapes stray markup, and closes any tag left open. Never throws.
 */
export function sanitizeRichText(html: string): string {
  const out: string[] = [];
  const open: string[] = [];
  let dropping: string | null = null;
  let dropDepth = 0;

  for (const m of html.matchAll(TOKEN_RE)) {
    const token = m[0];
    const rawName = m[1];
    if (dropping) {
      if (rawName && rawName.toLowerCase() === dropping) {
        if (token.startsWith('</')) dropDepth -= 1;
        else if (!token.endsWith('/>')) dropDepth += 1;
        if (dropDepth === 0) dropping = null;
      }
      continue;
    }
    if (token === '<') {
      out.push('&lt;');
      continue;
    }
    if (token.startsWith('<!') || token.startsWith('<?')) continue; // comments, doctype, CDATA, PIs
    if (!rawName) {
      out.push(escapeText(token));
      continue;
    }
    const name = rawName.toLowerCase();
    const closing = token.startsWith('</');
    if (DROP_WITH_CONTENT.has(name)) {
      if (!closing && !token.endsWith('/>')) {
        dropping = name;
        dropDepth = 1;
      }
      continue;
    }
    if (!ALLOWED_TAGS.has(name)) continue; // unknown tag: keep its text, drop the tag
    if (VOID_TAGS.has(name)) {
      if (!closing) out.push(`<${name}>`);
      continue;
    }
    if (closing) {
      const at = open.lastIndexOf(name);
      if (at === -1) continue;
      while (open.length > at) out.push(`</${open.pop()}>`);
      continue;
    }
    if (open.length >= 40) continue; // absurd nesting
    out.push(`<${name}${name === 'a' ? linkAttributes(m[2] ?? '') : ''}>`);
    open.push(name);
  }
  while (open.length) out.push(`</${open.pop()}>`);
  return out.join('');
}

/** Plain text of rich text (search snippets, meta descriptions). */
export function richTextToPlain(html: string): string {
  return decodeEntities(sanitizeRichText(html).replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

/* ---------------------------------------------------------------- blocks */

const blockId = z
  .string()
  .regex(/^[A-Za-z0-9_-]{1,40}$/)
  .optional();
const text = (max: number) => z.string().trim().max(max);
const req = (max: number) => z.string().trim().min(1).max(max);

export const cmsHeroBlockSchema = z
  .object({
    id: blockId,
    type: z.literal('hero'),
    eyebrow: text(80).optional(),
    heading: req(160),
    subheading: text(400).optional(),
    imageMediaId: objectIdSchema.optional(),
    ctaLabel: text(40).optional(),
    ctaHref: cmsHrefSchema.optional(),
    secondaryCtaLabel: text(40).optional(),
    secondaryCtaHref: cmsHrefSchema.optional(),
  })
  .strict();

export const cmsRichTextBlockSchema = z
  .object({ id: blockId, type: z.literal('richText'), html: z.string().max(50_000) })
  .strict();

export const cmsCardSchema = z
  .object({
    title: req(120),
    text: text(400).optional(),
    href: cmsHrefSchema.optional(),
    imageMediaId: objectIdSchema.optional(),
  })
  .strict();

export const cmsCardGridBlockSchema = z
  .object({
    id: blockId,
    type: z.literal('cardGrid'),
    heading: text(160).optional(),
    intro: text(400).optional(),
    columns: z.union([z.literal(2), z.literal(3), z.literal(4)]).default(3),
    cards: z.array(cmsCardSchema).min(1).max(24),
  })
  .strict();

export const cmsFaqBlockSchema = z
  .object({
    id: blockId,
    type: z.literal('faq'),
    heading: text(160).optional(),
    items: z
      .array(z.object({ question: req(300), answer: req(2000) }).strict())
      .min(1)
      .max(50),
  })
  .strict();

export const cmsCtaBlockSchema = z
  .object({
    id: blockId,
    type: z.literal('cta'),
    heading: req(160),
    text: text(400).optional(),
    buttonLabel: req(40),
    buttonHref: cmsHrefSchema,
  })
  .strict();

export const cmsImageBlockSchema = z
  .object({
    id: blockId,
    type: z.literal('image'),
    mediaId: objectIdSchema,
    alt: text(200).optional(),
    caption: text(200).optional(),
  })
  .strict();

/** An ad slot placed by the editor (FR-ADS-02, AC-17). The placement decides size and rules. */
export const cmsAdSlotBlockSchema = z
  .object({ id: blockId, type: z.literal('adSlot'), placementId: z.enum(AD_PLACEMENT_IDS) })
  .strict();

/** Service categories from the catalogue (live data, not copied into the page). */
export const cmsCategoryListBlockSchema = z
  .object({ id: blockId, type: z.literal('categoryList'), heading: text(160).optional() })
  .strict();

/** Cities with a published city page, optionally limited to one state. */
export const cmsCityListBlockSchema = z
  .object({
    id: blockId,
    type: z.literal('cityList'),
    heading: text(160).optional(),
    stateId: objectIdSchema.optional(),
  })
  .strict();

export const cmsEmbedBlockSchema = z
  .object({
    id: blockId,
    type: z.literal('embed'),
    embed: z.enum(CMS_EMBEDS),
    heading: text(160).optional(),
  })
  .strict();

export const cmsBlockSchema = z.discriminatedUnion('type', [
  cmsHeroBlockSchema,
  cmsRichTextBlockSchema,
  cmsCardGridBlockSchema,
  cmsFaqBlockSchema,
  cmsCtaBlockSchema,
  cmsImageBlockSchema,
  cmsAdSlotBlockSchema,
  cmsCategoryListBlockSchema,
  cmsCityListBlockSchema,
  cmsEmbedBlockSchema,
]);
export type CmsBlock = z.infer<typeof cmsBlockSchema>;
export type CmsBlockType = CmsBlock['type'];
export const CMS_BLOCK_TYPES = [
  'hero',
  'richText',
  'cardGrid',
  'faq',
  'cta',
  'image',
  'adSlot',
  'categoryList',
  'cityList',
  'embed',
] as const satisfies readonly CmsBlockType[];

export const CMS_MAX_BLOCKS = 60;

/** Media ids a list of blocks references (to check they exist and are ready before publishing). */
export function cmsMediaIdsOf(blocks: readonly CmsBlock[], seo?: { ogImageMediaId?: string }): string[] {
  const ids = new Set<string>();
  for (const b of blocks) {
    if (b.type === 'hero' && b.imageMediaId) ids.add(b.imageMediaId);
    if (b.type === 'image') ids.add(b.mediaId);
    if (b.type === 'cardGrid') for (const c of b.cards) if (c.imageMediaId) ids.add(c.imageMediaId);
  }
  if (seo?.ogImageMediaId) ids.add(seo.ogImageMediaId);
  return [...ids];
}

/* ---------------------------------------------------------------- pages */

export const cmsSeoSchema = z
  .object({
    title: text(70).optional(),
    description: text(170).optional(),
    ogImageMediaId: objectIdSchema.optional(),
    /** Absolute https URL when the content lives elsewhere; defaults to the page's own URL. */
    canonical: z
      .string()
      .url()
      .regex(/^https:\/\//, 'Use an https URL')
      .max(300)
      .optional(),
    noIndex: z.boolean().default(false),
  })
  .strict();
export type CmsSeo = z.infer<typeof cmsSeoSchema>;

export const cmsPageCreateSchema = z
  .object({
    slug: cmsSlugSchema,
    type: z.enum(CMS_PAGE_TYPES).default('STATIC'),
    title: req(160),
    seo: cmsSeoSchema.default({}),
    blocks: z.array(cmsBlockSchema).max(CMS_MAX_BLOCKS).default([]),
    /** CITY pages: the geography city. CATEGORY pages: the catalogue category. */
    cityId: objectIdSchema.optional(),
    categoryId: objectIdSchema.optional(),
    /** Show in the sitemap and the city/industry lists. */
    showInSitemap: z.boolean().default(true),
  })
  .strict();
export type CmsPageCreateInput = z.infer<typeof cmsPageCreateSchema>;

/** Saves the draft. Nothing a visitor sees changes until the page is published. */
export const cmsPageUpdateSchema = cmsPageCreateSchema
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to change');
export type CmsPageUpdateInput = z.infer<typeof cmsPageUpdateSchema>;

export const cmsPageListQuerySchema = z
  .object({
    status: z.enum(CMS_PAGE_STATUSES).optional(),
    type: z.enum(CMS_PAGE_TYPES).optional(),
    q: z.string().trim().max(60).optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();
export type CmsPageListQuery = z.infer<typeof cmsPageListQuerySchema>;

export interface CmsPageSummaryView {
  id: string;
  slug: string;
  path: string;
  type: CmsPageType;
  title: string;
  status: CmsPageStatus;
  hasUnpublishedChanges: boolean;
  publishedAt?: string;
  updatedAt: string;
  version: number;
}

export interface CmsPageView extends CmsPageSummaryView {
  seo: CmsSeo;
  draft: { title: string; seo: CmsSeo; blocks: CmsBlock[] };
  published?: { title: string; seo: CmsSeo; blocks: CmsBlock[]; publishNo: number };
  cityId?: string;
  categoryId?: string;
  showInSitemap: boolean;
  isSystem: boolean;
}

export interface CmsPageVersionView {
  publishNo: number;
  title: string;
  publishedAt: string;
  publishedBy: string;
  blockCount: number;
}

/** What a visitor gets (GET /public/cms/pages/:slug). Only the published copy, never the draft. */
export interface PublicCmsPageView {
  slug: string;
  path: string;
  type: CmsPageType;
  title: string;
  seo: CmsSeo & { ogImageUrl?: string; canonicalUrl: string };
  blocks: CmsBlock[];
  publishedAt: string;
  cityId?: string;
  categoryId?: string;
}

/* ---------------------------------------------------------------- menus */

const menuLeaf = z.object({ label: req(60), href: cmsHrefSchema }).strict();
export const cmsMenuItemSchema = menuLeaf
  .extend({ children: z.array(menuLeaf).max(20).default([]) })
  .strict();
export const cmsMenuSchema = z.object({ items: z.array(cmsMenuItemSchema).max(30) }).strict();
export type CmsMenuInput = z.infer<typeof cmsMenuSchema>;
export type CmsMenuItem = z.infer<typeof cmsMenuItemSchema>;

export interface CmsMenuView {
  key: CmsMenuKey;
  items: CmsMenuItem[];
  updatedAt?: string;
  version: number;
}

/* ---------------------------------------------------------------- media */

export const CMS_MEDIA_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const;
export const cmsMediaUploadIntentSchema = z
  .object({
    fileName: req(200),
    mimeType: z.enum(CMS_MEDIA_MIME_TYPES),
    sizeBytes: z.number().int().min(1),
    alt: text(200).optional(),
    tags: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
  })
  .strict();
export type CmsMediaUploadIntentInput = z.infer<typeof cmsMediaUploadIntentSchema>;

export const cmsMediaPatchSchema = z
  .object({ alt: text(200).optional(), tags: z.array(z.string().trim().min(1).max(40)).max(10).optional() })
  .strict();

export const CMS_MEDIA_STATUSES = ['PENDING_UPLOAD', 'CHECKING', 'READY', 'REJECTED'] as const;
export type CmsMediaStatus = (typeof CMS_MEDIA_STATUSES)[number];

export interface CmsMediaView {
  id: string;
  status: CmsMediaStatus;
  url: string | null;
  fileName: string;
  mimeType: string;
  fileSize: number;
  width?: number;
  height?: number;
  alt?: string;
  tags: string[];
  rejectionReason?: string;
  createdAt: string;
}

export interface CmsMediaUploadIntentView {
  media: CmsMediaView;
  uploadUrl: string;
  method: 'PUT';
  headers: Record<string, string>;
  expiresAt: string;
}

/* ---------------------------------------------------------------- site settings */

/** Contact details, social links and SEO defaults (business config `site.*`), served publicly. */
export interface PublicSiteView {
  name: string;
  contact: { phone: string; email: string; whatsapp: string; address: string; hours: string };
  social: Array<{ label: string; href: string }>;
  /** App Store and Google Play pages of the mobile app; '' when not set yet. */
  appLinks: { appStore: string; playStore: string };
  seo: { titleSuffix: string; description: string };
  header: CmsMenuItem[];
  footer: CmsMenuItem[];
  footerLegal: CmsMenuItem[];
  /** Saved header and footer text; null while the site shows its starting text. */
  headerFooter: HeaderFooterContent | null;
}

import { useMemo, type ReactNode } from 'react';
import {
  DESIGNED_PAGE_KEYS,
  SITE_CONTENT_META,
  type DesignedPageKey,
  type PageTextContent,
  type PageTextValue,
} from '@bijliwala/contracts';
import { usePageMeta } from '@/components/cms/blocks';
import { Skeleton } from '@/components/ui/primitives';
import { useSiteContent } from './site-content';

/**
 * Text of the designed marketing pages (FR-CMS-04). Each page ships its starting text in
 * `src/content/site/pages/`; an admin's saved copy is laid over it field by field, so a field added
 * to the design later still shows its starting text, and anything of the wrong kind is ignored.
 */

/** Addresses served by a designed page, including its other address (/services/electrical). */
const DESIGNED_PATHS = new Map<string, DesignedPageKey>([
  ...DESIGNED_PAGE_KEYS.map((k) => [SITE_CONTENT_META[k].path ?? '/', k] as const),
  ['/services/electrical', 'electrical-services'],
]);

/**
 * The designed page shown at `path`, if any: a CMS page there is never shown to visitors, so its
 * words are edited in Website › Site content instead.
 */
export function designedPageAt(path: string): DesignedPageKey | undefined {
  const clean = `/${path
    .split(/[?#]/)[0]!
    .replace(/^\/+|\/+$/g, '')
    .toLowerCase()}`;
  return DESIGNED_PATHS.get(clean === '/home' ? '/' : clean);
}

/** Shape every designed page's text has: search title and description first. */
export type DesignedPageText = PageTextContent & {
  seo: { title: string; description: string; keywords: string };
};

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);

const sameKind = (template: unknown, value: unknown) =>
  Array.isArray(template)
    ? Array.isArray(value)
    : isPlainObject(template)
      ? isPlainObject(value)
      : typeof template === typeof value;

/** An empty entry shaped like `template`: blank text, the template's switches and numbers. */
export function blankOf<T>(template: T): T {
  if (typeof template === 'string') return '' as T;
  if (Array.isArray(template)) return [] as T;
  if (isPlainObject(template))
    return Object.fromEntries(Object.entries(template).map(([k, v]) => [k, blankOf(v)])) as T;
  return template;
}

/**
 * `saved` laid over `defaults`. Groups merge field by field; a saved list replaces the starting list,
 * each entry filled out to the shape of the first starting entry (missing text is blank).
 */
export function mergePageText<T>(defaults: T, saved: unknown): T {
  if (Array.isArray(defaults)) {
    if (!Array.isArray(saved)) return defaults;
    const template = defaults[0] as PageTextValue | undefined;
    if (template === undefined) return defaults;
    return saved
      .filter((item) => sameKind(template, item))
      .map((item) => (isPlainObject(template) ? mergePageText(blankOf(template), item) : item)) as T;
  }
  if (isPlainObject(defaults)) {
    if (!isPlainObject(saved)) return defaults;
    return Object.fromEntries(
      Object.entries(defaults).map(([k, v]) => [k, k in saved ? mergePageText(v, saved[k]) : v]),
    ) as T;
  }
  if (typeof defaults === 'number')
    return (typeof saved === 'number' && Number.isFinite(saved) ? saved : defaults) as T;
  return (typeof saved === typeof defaults ? saved : defaults) as T;
}

/**
 * The page's text: saved over starting text, or undefined while the first request is in flight
 * (show `DesignedPageSkeleton` rather than flash the starting text). Sets the title and description.
 */
export function usePageText<T extends DesignedPageText>(key: DesignedPageKey, defaults: T): T | undefined {
  const text = usePageTextData(key, defaults);
  usePageMeta(text?.seo.title, text?.seo.description, text?.seo.keywords);
  return text;
}

/** `usePageText` without setting the page title: for a page that sets its own, or reads another page's lists. */
export function usePageTextData<T extends DesignedPageText>(
  key: DesignedPageKey,
  defaults: T,
): T | undefined {
  const { data } = useSiteContent(key, defaults);
  return useMemo(
    () => (data === undefined ? undefined : data === defaults ? defaults : mergePageText(defaults, data)),
    [data, defaults],
  );
}

/** Placeholder while a designed page loads its text. */
export function DesignedPageSkeleton() {
  return (
    <div
      className="mx-auto min-h-[70vh] max-w-7xl space-y-5 px-4 py-14 sm:px-6 lg:px-8"
      aria-busy="true"
      aria-label="Loading page"
    >
      <Skeleton className="h-6 w-48" />
      <Skeleton className="h-12 w-2/3" />
      <Skeleton className="h-20 w-full max-w-3xl" />
      <div className="grid gap-5 sm:grid-cols-3">
        <Skeleton className="h-40" />
        <Skeleton className="h-40" />
        <Skeleton className="h-40" />
      </div>
    </div>
  );
}

/**
 * Plain text where words wrapped in **double asterisks** get `className` (the coloured words of a
 * designed heading). Never HTML.
 */
export function Highlight({ text, className = 'text-amber-600' }: { text: string; className?: string }) {
  return <>{highlight(text, className)}</>;
}

/** `Highlight` as nodes, for places that need an array (such as inside a heading with other parts). */
export function highlight(text: string, className = 'text-amber-600'): ReactNode {
  if (!text.includes('**')) return text;
  return text.split(/\*\*(.+?)\*\*/g).map((part, i) =>
    i % 2 ? (
      <span key={i} className={className}>
        {part}
      </span>
    ) : (
      part
    ),
  );
}

/** Paragraphs from text with blank lines between them. */
export function paragraphs(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}

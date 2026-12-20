import type { PageTextContent, PageTextValue } from '@bijliwala/contracts';
import { mergePageText } from '@/features/cms/page-text';

/**
 * Text of a service category's public page (/services/:slug), edited in Admin › Catalogue and
 * stored on the category (`CategoryView.page`). Every field is optional: an empty one falls back
 * to the category's name and description, or is simply not shown.
 *
 * This template gives the admin form its shape: the example wording only decides which fields get
 * a large text box and what a new list entry holds. It is never shown to visitors.
 */
export const SERVICE_PAGE_TEMPLATE = {
  hero: {
    tag: 'Electrical · Skill verified',
    headline: 'Licensed **electricians** for sites and facilities',
    intro:
      'Short introduction shown under the headline. Leave it empty to use the category description from the Catalogue.',
    buttonLabel: 'Request electricians',
  },
  overview: {
    title: 'What we deliver',
    deliverables: ['Panel and switchboard maintenance'],
    scope: 'Panels, wiring, fault checks',
    billing: 'Day / Hour / Month',
  },
  details: {
    sections: [
      {
        title: 'How we work',
        text: 'A longer paragraph about this service. Leave a blank line between paragraphs to start a new one.',
      },
    ],
  },
  faq: {
    title: 'Questions and answers',
    faqs: [
      {
        q: 'How quickly can a crew start?',
        a: 'Answer shown when the question is opened. It can be as long as needed.',
      },
    ],
  },
} satisfies PageTextContent;

export type ServicePageText = typeof SERVICE_PAGE_TEMPLATE;

/** The template with every text emptied, keeping one empty entry per list (its shape). */
function emptyLike<T>(value: T): T {
  if (typeof value === 'string') return '' as T;
  if (Array.isArray(value)) return (value.length ? [emptyLike(value[0])] : []) as T;
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, emptyLike(v)])) as T;
  return value;
}

const isBlank = (v: PageTextValue): boolean =>
  typeof v === 'string'
    ? !v.trim()
    : Array.isArray(v)
      ? v.every(isBlank)
      : v && typeof v === 'object'
        ? Object.values(v).every(isBlank)
        : false;

/** Drops list entries that are entirely empty. */
function prune<T>(value: T): T {
  if (Array.isArray(value)) return value.filter((v) => !isBlank(v as PageTextValue)).map(prune) as T;
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, prune(v)])) as T;
  return value;
}

const EMPTY = emptyLike(SERVICE_PAGE_TEMPLATE);

/** A category's saved page text over empty fields: always the full shape, lists without blank entries. */
export function servicePageOf(saved: unknown): ServicePageText {
  return prune(mergePageText(EMPTY, saved));
}

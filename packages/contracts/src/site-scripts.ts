import { z } from 'zod';

/**
 * Header, body and footer scripts of the public website (FR-CMS-05): code a Super Admin pastes from
 * analytics, tag manager, verification and chat providers. `server.js` adds it to public pages only.
 */
export const SITE_SCRIPT_SLOTS = ['header', 'body', 'footer'] as const;
export type SiteScriptSlot = (typeof SITE_SCRIPT_SLOTS)[number];

export const SITE_SCRIPT_MAX_CHARS = 30_000;

/** Only this role may read or change the scripts; it is a role, not a permission other roles can be given. */
export const SITE_SCRIPTS_ROLE = 'SUPER_ADMIN';

/** `<meta name>` telling the web app whether this document was served with the scripts ("on" / "off"). */
export const SITE_SCRIPTS_META = 'site-scripts';

/** First path segments that never carry scripts: the portals, sign-in and password pages. */
const PRIVATE_SEGMENTS = new Set([
  'admin',
  'advertiser',
  'app',
  'company',
  'forgot-password',
  'login',
  'notifications',
  'preview',
  'provider',
  'reset-password',
]);

/** Whether a site path is a public page that carries the scripts. Unreadable paths count as private. */
export function siteScriptsAllowedOn(path: string): boolean {
  let decoded: string;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return false;
  }
  // The router ignores letter case and repeated slashes, so this must too.
  const first = decoded
    .toLowerCase()
    .split(/[\\/]+/)
    .filter(Boolean)[0];
  return first === undefined || !PRIVATE_SEGMENTS.has(first);
}

/* ---------------------------------------------------------------- reading a snippet */

export type SnippetToken =
  | { kind: 'text'; raw: string }
  | { kind: 'comment'; raw: string }
  | { kind: 'open' | 'close'; name: string; attrs: string; raw: string }
  /** script, style, noscript with their whole content, which is not looked into. */
  | { kind: 'element'; name: string; attrs: string; content: string; raw: string };

const RAW_ELEMENTS = new Set(['script', 'style', 'noscript']);
const VOID_ELEMENTS = new Set(['br', 'hr', 'img', 'input', 'link', 'meta', 'source', 'embed', 'wbr']);
const TAG = /^<(\/?)([a-z][a-z0-9-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/i;

/** Splits a snippet into tags, comments and text. Throws a readable message when something is unclosed. */
export function tokenizeSnippet(html: string): SnippetToken[] {
  const out: SnippetToken[] = [];
  let i = 0;
  while (i < html.length) {
    const rest = html.slice(i);
    if (rest.startsWith('<!--')) {
      const end = rest.indexOf('-->', 4);
      if (end < 0) throw new Error('A comment is not closed: "-->" is missing.');
      out.push({ kind: 'comment', raw: rest.slice(0, end + 3) });
      i += end + 3;
      continue;
    }
    if (rest.startsWith('<')) {
      const m = TAG.exec(rest);
      if (!m) throw new Error('There is an incomplete tag. Copy the whole code from the provider again.');
      const raw = m[0];
      const name = (m[2] ?? '').toLowerCase();
      const attrs = m[3] ?? '';
      if (m[1]) out.push({ kind: 'close', name, attrs: '', raw });
      else if (RAW_ELEMENTS.has(name)) {
        const close = new RegExp(`</${name}\\s*>`, 'i').exec(rest.slice(raw.length));
        if (!close) throw new Error(`A <${name}> is not closed: </${name}> is missing.`);
        const content = rest.slice(raw.length, raw.length + close.index);
        const whole = rest.slice(0, raw.length + close.index + close[0].length);
        out.push({ kind: 'element', name, attrs, content, raw: whole });
        i += whole.length;
        continue;
      } else out.push({ kind: 'open', name, attrs, raw });
      i += raw.length;
      continue;
    }
    const next = rest.indexOf('<');
    const raw = next < 0 ? rest : rest.slice(0, next);
    out.push({ kind: 'text', raw });
    i += raw.length;
  }
  return out;
}

const HEAD_TAGS = new Set(['script', 'style', 'noscript', 'meta', 'link']);
const PAGE_TAGS = new Set(['html', 'head', 'body', 'title', 'base']);

/** The first problem that would break the page or silently not work, or null when the snippet is fine. */
export function snippetProblem(slot: SiteScriptSlot, html: string): string | null {
  let tokens: SnippetToken[];
  try {
    tokens = tokenizeSnippet(html);
  } catch (err) {
    return (err as Error).message;
  }
  const open: string[] = [];
  for (const t of tokens) {
    if (t.kind === 'comment') continue;
    if (t.kind === 'text') {
      if (t.raw.trim() && open.length === 0)
        return 'There is plain text outside any tag. Paste the full code, starting with a tag such as <script>, not only an ID.';
      continue;
    }
    if (PAGE_TAGS.has(t.name)) return `<${t.name}> cannot be used here: the page already has its own.`;
    if (slot === 'header' && !HEAD_TAGS.has(t.name))
      return `<${t.name}> does not belong in the header. Move it to the Body or Footer box.`;
    if (t.kind === 'close') {
      if (open.pop() !== t.name) return `</${t.name}> does not match an open tag.`;
      continue;
    }
    // Quoted values are blanked so that text such as content="one=1" is not mistaken for a handler.
    if (/(^|\s)on[a-z]+\s*=/i.test(t.attrs.replace(/"[^"]*"|'[^']*'/g, '""')))
      return `Attributes such as onclick or onload on <${t.name}> are blocked by the site's security policy. Use a <script> instead.`;
    if (t.kind === 'open' && !VOID_ELEMENTS.has(t.name) && !/\/\s*$/.test(t.attrs)) open.push(t.name);
  }
  return open.length ? `<${open[open.length - 1]}> is not closed.` : null;
}

/* ---------------------------------------------------------------- API */

const slotSchema = (slot: SiteScriptSlot) =>
  z
    .object({
      enabled: z.boolean(),
      code: z
        .string()
        .trim()
        .max(SITE_SCRIPT_MAX_CHARS, 'This code is too long (30,000 characters at most).'),
    })
    .strict()
    .superRefine((v, ctx) => {
      const problem = snippetProblem(slot, v.code);
      if (problem) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['code'], message: problem });
    });

export const siteScriptsSchema = z
  .object({ header: slotSchema('header'), body: slotSchema('body'), footer: slotSchema('footer') })
  .strict();
export type SiteScripts = z.infer<typeof siteScriptsSchema>;

export const EMPTY_SITE_SCRIPTS: SiteScripts = {
  header: { enabled: true, code: '' },
  body: { enabled: true, code: '' },
  footer: { enabled: true, code: '' },
};

export interface SiteScriptsView {
  scripts: SiteScripts;
  /** 0 before the first save; send back as If-Match. */
  version: number;
  updatedAt?: string;
}

import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';
import {
  EMPTY_SITE_SCRIPTS,
  SITE_SCRIPT_SLOTS,
  SITE_SCRIPTS_META,
  siteScriptsAllowedOn,
  tokenizeSnippet,
  type SiteScripts,
  type SiteScriptSlot,
  type SiteScriptsView,
} from '@bijliwala/contracts';
import { actorFromUser, AuditService, type AuditContext } from '../../core/audit/audit.service';
import type { AuthUser } from '../../core/auth/auth.types';
import { DomainError } from '../../core/errors/domain-error';
import { CMS_SITE_SCRIPTS_MODEL, type CmsSiteScriptsDoc } from './schemas';

const KEY = 'site';
const CACHE_TTL_MS = 60_000;
const CONFLICT = 'Someone else changed the scripts. Reload and try again.';

/** Header, body and footer scripts of the public site (FR-CMS-05). */
@Injectable()
export class SiteScriptsService {
  private cache: { at: number; value: SiteScripts } | null = null;

  constructor(
    @InjectModel(CMS_SITE_SCRIPTS_MODEL) private readonly docs: Model<CmsSiteScriptsDoc>,
    private readonly audit: AuditService,
  ) {}

  async get(): Promise<SiteScriptsView> {
    const row = await this.docs.findOne({ key: KEY }).lean<CmsSiteScriptsDoc>().exec();
    return {
      scripts: row?.scripts ?? EMPTY_SITE_SCRIPTS,
      version: row?.version ?? 0,
      ...(row?.updatedAt ? { updatedAt: row.updatedAt.toISOString() } : {}),
    };
  }

  /** Saves all three boxes. `expectedVersion` (If-Match) is 0 before the first save. */
  async put(
    scripts: SiteScripts,
    expectedVersion: number | undefined,
    user: AuthUser,
    ctx: AuditContext,
  ): Promise<SiteScriptsView> {
    const before = await this.get();
    if (expectedVersion !== undefined && expectedVersion !== before.version)
      throw new DomainError('VERSION_MISMATCH', CONFLICT);
    const set = { scripts, updatedBy: new Types.ObjectId(user.id) };
    try {
      if (before.version === 0) await this.docs.create({ key: KEY, ...set, version: 1 });
      else {
        const res = await this.docs.updateOne(
          { key: KEY, version: before.version },
          { $set: set, $inc: { version: 1 } },
        );
        if (res.matchedCount === 0) throw new DomainError('VERSION_MISMATCH', CONFLICT);
      }
    } catch (err) {
      if ((err as { code?: number }).code === 11000) throw new DomainError('VERSION_MISMATCH', CONFLICT);
      throw err;
    }
    this.cache = null;
    await this.audit.record({
      actor: actorFromUser(user),
      action: 'cms.scripts.update',
      entityType: 'CmsSiteScripts',
      entityId: KEY,
      before: before.scripts,
      after: scripts,
      context: ctx,
    });
    return this.get();
  }

  /**
   * Used by server.js on every page: adds the scripts to a public page and returns the headers that
   * let them run. Returns null when nothing is saved, so those pages keep the strict default policy.
   * Private pages only get a marker, which makes the web app load a fresh document when a visitor
   * moves between public and private pages (scripts must not follow them into a portal).
   */
  async decorate(
    path: string,
    html: string,
  ): Promise<{ html: string; headers: Record<string, string> } | null> {
    const scripts = await this.cached();
    const code = (slot: SiteScriptSlot) => (scripts[slot].enabled ? scripts[slot].code : '');
    if (!SITE_SCRIPT_SLOTS.some(code)) return null;
    if (!siteScriptsAllowedOn(path)) return { html: insert(html, { head: marker('off') }), headers: {} };
    const nonce = randomBytes(16).toString('base64');
    return {
      html: insert(addNonceToApp(html, nonce), {
        // Vite reads csp-nonce to mark the code chunks it preloads.
        head: `<meta property="csp-nonce" nonce="${nonce}" />\n    ${marker('on')}\n    ${addNonce(code('header'), nonce)}`,
        body: addNonce(code('body'), nonce),
        footer: addNonce(code('footer'), nonce),
      }),
      headers: {
        'Content-Security-Policy': scriptsCsp(nonce),
        // Providers that check which site is calling need the origin; paths are still not sent.
        'Referrer-Policy': 'strict-origin-when-cross-origin',
      },
    };
  }

  private async cached(): Promise<SiteScripts> {
    if (this.cache && Date.now() - this.cache.at < CACHE_TTL_MS) return this.cache.value;
    const value = (await this.get()).scripts;
    this.cache = { at: Date.now(), value };
    return value;
  }
}

const marker = (state: 'on' | 'off') => `<meta name="${SITE_SCRIPTS_META}" content="${state}" />`;

/** Lets the web app's own code run: its module script and preloads, as Vite writes them in index.html. */
function addNonceToApp(html: string, nonce: string): string {
  return html.replace(
    /<(?:script|link)\b(?=[^>]*(?:type="module"|rel="modulepreload"))/g,
    (tag) => `${tag} nonce="${nonce}"`,
  );
}

/** Puts the nonce on every script and style in a snippet, leaving the code inside them untouched. */
function addNonce(code: string, nonce: string): string {
  return tokenizeSnippet(code)
    .map((t) => {
      if (t.kind !== 'element' || t.name === 'noscript') return t.raw;
      const attrs = t.attrs.replace(/\snonce(\s*=\s*("[^"]*"|'[^']*'|[^\s"'>]+))?/gi, '');
      return `<${t.name} nonce="${nonce}"${attrs}>${t.content}</${t.name}>`;
    })
    .join('');
}

/** Slices rather than `replace`, so `$&` or `</body>` inside pasted code cannot corrupt the page. */
function insert(html: string, add: { head: string; body?: string; footer?: string }): string {
  const head = html.indexOf('</head>');
  const body = html.indexOf('<body>', head);
  const end = html.lastIndexOf('</body>');
  if (head < 0 || body < 0 || end < body) return html;
  const bodyStart = body + '<body>'.length;
  return [
    html.slice(0, head),
    `  ${add.head}\n  `,
    html.slice(head, bodyStart),
    add.body ? `\n    ${add.body}` : '',
    html.slice(bodyStart, end),
    add.footer ? `  ${add.footer}\n  ` : '',
    html.slice(end),
  ].join('');
}

/**
 * Policy for public pages with scripts. Only scripts carrying this response's nonce run, plus what
 * they load themselves ('strict-dynamic'), so injected markup still cannot run code. Images, frames
 * and connections may use any https address because any provider may be used. 'self' and https: in
 * script-src are the fallback for browsers without 'strict-dynamic'; the others ignore them.
 */
function scriptsCsp(nonce: string): string {
  return [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'self'",
    "form-action 'self' https:",
    `script-src 'nonce-${nonce}' 'strict-dynamic' 'self' https:`,
    "script-src-attr 'none'",
    "style-src 'self' https: 'unsafe-inline'",
    "font-src 'self' https: data:",
    "img-src 'self' https: data: blob:",
    "media-src 'self' https: blob:",
    "connect-src 'self' https: wss:",
    "frame-src 'self' https:",
    "worker-src 'self' blob:",
    'upgrade-insecure-requests',
  ].join('; ');
}

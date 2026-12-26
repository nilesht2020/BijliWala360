import { createHash } from 'node:crypto';
import { Types } from 'mongoose';

/**
 * Pure rules for deciding whether a view or click counts (SRS FR-ADD-04). The user agent is
 * inspected here and never stored.
 */

/** Crawlers, link previews, monitors and scripts. `(?<!cu)bot` keeps CUBOT phones countable. */
const AUTOMATED_AGENT =
  /(?<!cu)bot\b|crawl|spider|slurp|headless|phantomjs|puppeteer|playwright|selenium|facebookexternalhit|bingpreview|^whatsapp\/|lighthouse|pingdom|uptime|monitor|curl\/|wget\/|python|java\/|okhttp|go-http|axios|node-fetch|node-superagent|undici|postman/i;

/** A missing user agent is treated as automated: every real browser sends one. */
export function isAutomatedAgent(userAgent: string | undefined): boolean {
  return !userAgent?.trim() || AUTOMATED_AGENT.test(userAgent);
}

/** Browsers mark speculative loads; nobody has clicked yet. */
export function isPrefetch(headers: Record<string, string | string[] | undefined>): boolean {
  return ['sec-purpose', 'purpose', 'x-moz'].some((h) =>
    /prefetch|prerender|preview/i.test(String(headers[h] ?? '')),
  );
}

/**
 * Document id derived from the thing being counted. `_id` is always unique, so counting once does
 * not depend on the secondary `eventId` index having been synced on that database.
 */
export function eventObjectId(eventId: string): Types.ObjectId {
  return new Types.ObjectId(eventId.slice(0, 24));
}

export function impressionEventId(serveId: string): string {
  return createHash('sha256').update(`i:${serveId}`).digest('hex');
}

/** Clicks on one served ad share an id within each time bucket of the de-duplication window. */
export function clickEventId(serveId: string, bucket: number): string {
  return createHash('sha256').update(`c:${serveId}:${bucket}`).digest('hex');
}

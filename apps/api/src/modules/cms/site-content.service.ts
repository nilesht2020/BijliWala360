import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';
import {
  SITE_CONTENT_KEYS,
  SITE_CONTENT_META,
  SITE_CONTENT_SCHEMAS,
  isSiteContentKey,
  type HeaderFooterContent,
  type SiteContentKey,
  type SiteContentMap,
  type SiteContentSummaryView,
  type SiteContentView,
} from '@bijliwala/contracts';
import { actorFromUser, AuditService, type AuditContext } from '../../core/audit/audit.service';
import type { AuthUser } from '../../core/auth/auth.types';
import { DomainError, NotFoundError } from '../../core/errors/domain-error';
import { zodErrorToDomainError } from '../../core/http/zod';
import { CMS_SITE_CONTENT_MODEL, type CmsSiteContentDoc } from './schemas';

const CONFLICT = 'Someone else changed this content. Reload and try again.';

/**
 * Editable text of the coded public pages and the header/footer (FR-CMS-04). Saving goes live at
 * once (the public endpoint is cached for a minute); resetting deletes the row so the site shows the
 * starting text built into the web app again.
 */
@Injectable()
export class SiteContentService {
  constructor(
    @InjectModel(CMS_SITE_CONTENT_MODEL) private readonly docs: Model<CmsSiteContentDoc>,
    private readonly audit: AuditService,
  ) {}

  /** Validates a key from the URL. */
  key(raw: string): SiteContentKey {
    if (!isSiteContentKey(raw)) throw new NotFoundError('Site content', raw);
    return raw;
  }

  async list(): Promise<SiteContentSummaryView[]> {
    const rows = await this.docs.find().lean<CmsSiteContentDoc[]>().exec();
    const byKey = new Map(rows.map((r) => [r.key, r]));
    return SITE_CONTENT_KEYS.map((key) => {
      const row = byKey.get(key);
      return {
        key,
        ...SITE_CONTENT_META[key],
        customised: !!row,
        version: row?.version ?? 0,
        ...(row?.updatedAt ? { updatedAt: row.updatedAt.toISOString() } : {}),
      };
    });
  }

  async get<K extends SiteContentKey>(key: K): Promise<SiteContentView<K>> {
    const row = await this.docs.findOne({ key }).lean<CmsSiteContentDoc>().exec();
    return {
      key,
      data: (row?.data as SiteContentMap[K] | undefined) ?? null,
      version: row?.version ?? 0,
      ...(row?.updatedAt ? { updatedAt: row.updatedAt.toISOString() } : {}),
    };
  }

  /** Saved header/footer text for the public site endpoint. */
  async headerFooter(): Promise<HeaderFooterContent | null> {
    return (await this.get('header-footer')).data;
  }

  /**
   * Saves the whole content of a key. `expectedVersion` (If-Match) guards against overwriting someone
   * else's save: 0 means "nothing saved yet".
   */
  async put<K extends SiteContentKey>(
    key: K,
    body: unknown,
    expectedVersion: number | undefined,
    user: AuthUser,
    ctx: AuditContext,
  ): Promise<SiteContentView<K>> {
    const parsed = SITE_CONTENT_SCHEMAS[key].safeParse(body);
    if (!parsed.success) throw zodErrorToDomainError(parsed.error);
    const before = await this.get(key);
    if (expectedVersion !== undefined && expectedVersion !== before.version)
      throw new DomainError('VERSION_MISMATCH', CONFLICT);
    const set = { data: parsed.data, updatedBy: new Types.ObjectId(user.id) };
    try {
      if (before.version === 0) {
        await this.docs.create({ key, ...set, version: 1 });
      } else {
        const res = await this.docs.updateOne(
          { key, version: before.version },
          { $set: set, $inc: { version: 1 } },
        );
        if (res.matchedCount === 0) throw new DomainError('VERSION_MISMATCH', CONFLICT);
      }
    } catch (err) {
      if ((err as { code?: number }).code === 11000) throw new DomainError('VERSION_MISMATCH', CONFLICT);
      throw err;
    }
    await this.audit.record({
      actor: actorFromUser(user),
      action: 'cms.content.update',
      entityType: 'CmsSiteContent',
      entityId: key,
      before: before.data,
      after: parsed.data,
      context: ctx,
    });
    return this.get(key);
  }

  /** Deletes the saved copy so the site shows its starting text again. */
  async reset(key: SiteContentKey, user: AuthUser, ctx: AuditContext): Promise<SiteContentView> {
    const before = await this.get(key);
    if (before.version === 0) return before;
    await this.docs.deleteOne({ key }).exec();
    await this.audit.record({
      actor: actorFromUser(user),
      action: 'cms.content.reset',
      entityType: 'CmsSiteContent',
      entityId: key,
      before: before.data,
      after: null,
      context: ctx,
    });
    return this.get(key);
  }
}

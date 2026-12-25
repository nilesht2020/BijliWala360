import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';
import {
  APP_NAME,
  CMS_HOME_SLUG,
  CMS_MENU_KEYS,
  cmsMediaIdsOf,
  cmsMediaUrl,
  cmsPagePath,
  cmsSeoSchema,
  DESIGNED_PAGE_KEYS,
  richTextToPlain,
  sanitizeRichText,
  SITE_CONTENT_META,
  type CmsBlock,
  type CmsMenuInput,
  type CmsMenuKey,
  type CmsMenuView,
  type CmsPageCreateInput,
  type CmsPageListQuery,
  type CmsPageSummaryView,
  type CmsPageUpdateInput,
  type CmsPageVersionView,
  type CmsPageView,
  type CmsSeo,
  type DesignedPageKey,
  type PageMeta,
  type PublicCmsPageView,
  type PublicSiteView,
} from '@bijliwala/contracts';
import { actorFromUser, AuditService, type AuditContext } from '../../core/audit/audit.service';
import type { AuthUser } from '../../core/auth/auth.types';
import { BusinessConfigService } from '../../core/business-config/business-config.service';
import { escapeRegex } from '../../core/database/query';
import { TransactionRunner } from '../../core/database/transaction-runner';
import { DomainError, NotFoundError } from '../../core/errors/domain-error';
import { OutboxService } from '../../core/outbox/outbox.service';
import { GeographyService } from '../geography/geography.module';
import { CmsMediaService } from './media.service';
import { RESERVED_SLUG_ROOTS } from './reserved-slugs';
import { SiteContentService } from './site-content.service';
import { SitePagesService } from './site-pages.service';
import {
  CMS_MENU_MODEL,
  CMS_PAGE_MODEL,
  CMS_PAGE_VERSION_MODEL,
  type CmsContent,
  type CmsMenuDoc,
  type CmsPageDoc,
  type CmsPageVersionDoc,
} from './schemas';
import { SEED_MENUS, SEED_PAGES } from './seed-pages';
import {
  buildRobots,
  buildSitemap,
  renderBlocksHtml,
  renderHeadTags,
  type RenderContext,
} from './seo-render';

const SNAPSHOT_TTL_MS = 60_000;

/** Slugs whose address is a designed page of the web app, which wins over any CMS page there. */
const DESIGNED_PAGE_BY_SLUG = new Map<string, DesignedPageKey>(
  DESIGNED_PAGE_KEYS.map((key) => {
    const path = SITE_CONTENT_META[key].path ?? '/';
    return [path === '/' ? CMS_HOME_SLUG : path.replace(/^\//, ''), key];
  }),
);

export interface SeoSnapshot {
  head: string;
  body: string;
}

const oid = (id: string, entity = 'Page'): Types.ObjectId => {
  if (!Types.ObjectId.isValid(id)) throw new NotFoundError(entity, id);
  return new Types.ObjectId(id);
};

/** Gives every block a stable id and sanitises rich text (FR-CMS-03: on save as well as on render). */
export function prepareBlocks(blocks: CmsBlock[]): CmsBlock[] {
  const taken = new Set(blocks.map((b) => b.id).filter((id): id is string => !!id));
  const seen = new Set<string>();
  let n = 0;
  const nextId = (): string => {
    do n += 1;
    while (taken.has(`b${n}`) || seen.has(`b${n}`));
    return `b${n}`;
  };
  return blocks.map((b) => {
    const id = b.id && !seen.has(b.id) ? b.id : nextId();
    seen.add(id);
    const withId = { ...b, id } as CmsBlock;
    return withId.type === 'richText' ? { ...withId, html: sanitizeRichText(withId.html) } : withId;
  });
}

function toSummary(p: CmsPageDoc): CmsPageSummaryView {
  return {
    id: p._id.toHexString(),
    slug: p.slug,
    path: cmsPagePath(p.slug),
    type: p.type,
    title: p.draft.title,
    status: p.status,
    hasUnpublishedChanges: p.status !== 'PUBLISHED' || p.draftRev !== p.publishedDraftRev,
    ...(p.publishedAt ? { publishedAt: p.publishedAt.toISOString() } : {}),
    updatedAt: p.updatedAt.toISOString(),
    version: p.version,
  };
}

const seoOf = (s: unknown): CmsSeo => cmsSeoSchema.parse(s ?? {});

export function toPageView(p: CmsPageDoc): CmsPageView {
  return {
    ...toSummary(p),
    seo: seoOf(p.draft.seo),
    draft: { title: p.draft.title, seo: seoOf(p.draft.seo), blocks: p.draft.blocks },
    ...(p.published
      ? {
          published: {
            title: p.published.title,
            seo: seoOf(p.published.seo),
            blocks: p.published.blocks,
            publishNo: p.published.publishNo,
          },
        }
      : {}),
    ...(p.cityId ? { cityId: p.cityId.toHexString() } : {}),
    ...(p.categoryId ? { categoryId: p.categoryId.toHexString() } : {}),
    showInSitemap: p.showInSitemap,
    isSystem: p.isSystem,
  };
}

@Injectable()
export class CmsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(CmsService.name);
  private readonly snapshots = new Map<string, { at: number; value: SeoSnapshot | null }>();

  constructor(
    @InjectModel(CMS_PAGE_MODEL) private readonly pages: Model<CmsPageDoc>,
    @InjectModel(CMS_PAGE_VERSION_MODEL) private readonly versions: Model<CmsPageVersionDoc>,
    @InjectModel(CMS_MENU_MODEL) private readonly menus: Model<CmsMenuDoc>,
    private readonly media: CmsMediaService,
    private readonly content: SiteContentService,
    private readonly sitePages: SitePagesService,
    private readonly geo: GeographyService,
    private readonly config: BusinessConfigService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly txn: TransactionRunner,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (process.env.NODE_ENV === 'test') return;
    await this.seed().catch((err: unknown) => this.logger.error({ err }, 'CMS seed failed'));
  }

  /* ================================================================ seed */

  /**
   * Inserts the starter menus and pages that do not exist yet (by key and slug). Pages are never
   * overwritten. Menus still at version 0 were never saved by an admin, so they are refreshed to the
   * current starter menus; that way menu changes in code reach deployed databases. Admin-edited
   * menus (version 1 and up) are never touched.
   */
  async seed(): Promise<{ pages: number }> {
    await this.geo.seed();
    for (const key of CMS_MENU_KEYS) {
      await this.menus.updateOne(
        { key },
        { $setOnInsert: { key, items: SEED_MENUS[key], version: 0 } },
        { upsert: true },
      );
      await this.menus.updateOne({ key, version: 0 }, { $set: { items: SEED_MENUS[key] } });
    }
    let created = 0;
    const now = new Date();
    const system = new Types.ObjectId('000000000000000000000000');
    for (const s of SEED_PAGES) {
      if (await this.pages.exists({ slug: s.slug })) continue;
      let cityId: Types.ObjectId | null = null;
      if (s.city) {
        const [city] = await this.geo.listCities({ stateCode: s.city.gstStateCode, q: s.city.name });
        if (city && city.name.toLowerCase() === s.city.name.toLowerCase())
          cityId = new Types.ObjectId(city.id);
      }
      const content: CmsContent = {
        title: s.title,
        seo: seoOf({ description: s.description }),
        blocks: prepareBlocks(s.blocks),
      };
      const _id = new Types.ObjectId();
      try {
        await this.pages.create({
          _id,
          slug: s.slug,
          type: s.type,
          status: s.publish ? 'PUBLISHED' : 'DRAFT',
          draft: content,
          published: s.publish ? { ...content, publishNo: 1 } : null,
          publishedAt: s.publish ? now : null,
          publishedBy: s.publish ? system : null,
          publishNo: s.publish ? 1 : 0,
          draftRev: 1,
          publishedDraftRev: s.publish ? 1 : null,
          cityId,
          showInSitemap: true,
          isSystem: true,
          version: 0,
        });
        if (s.publish)
          await this.versions.create({
            pageId: _id,
            publishNo: 1,
            ...content,
            publishedAt: now,
            publishedBy: system,
          });
        created += 1;
      } catch (err) {
        if ((err as { code?: number }).code !== 11000) throw err; // another process seeded it
      }
    }
    if (created) this.logger.log(`Seeded ${created} CMS page(s)`);
    return { pages: created };
  }

  /* ================================================================ admin: pages */

  async list(q: CmsPageListQuery): Promise<{ items: CmsPageSummaryView[]; meta: PageMeta }> {
    const filter: Record<string, unknown> = {};
    if (q.status) filter.status = q.status;
    if (q.type) filter.type = q.type;
    if (q.q)
      filter.$or = [
        { slug: { $regex: escapeRegex(q.q.toLowerCase()) } },
        { 'draft.title': { $regex: escapeRegex(q.q), $options: 'i' } },
      ];
    const [docs, total] = await Promise.all([
      this.pages
        .find(filter, { 'draft.blocks': 0, 'published.blocks': 0 })
        .sort({ slug: 1 })
        .skip((q.page - 1) * q.pageSize)
        .limit(q.pageSize)
        .lean<CmsPageDoc[]>()
        .exec(),
      this.pages.countDocuments(filter).exec(),
    ]);
    return { items: docs.map(toSummary), meta: { page: q.page, pageSize: q.pageSize, total } };
  }

  async get(id: string): Promise<CmsPageView> {
    return toPageView(await this.getDoc(id));
  }

  private async getDoc(id: string): Promise<CmsPageDoc> {
    const doc = await this.pages.findById(oid(id)).lean<CmsPageDoc>().exec();
    if (!doc) throw new NotFoundError('Page', id);
    return doc;
  }

  private checkSlug(slug: string): void {
    const root = slug.split('/')[0] ?? '';
    if (RESERVED_SLUG_ROOTS.has(root))
      throw new DomainError('SLUG_TAKEN', `“/${root}” is used by the app. Choose another address.`, [
        { field: 'slug' },
      ]);
  }

  private async checkLinks(input: { type?: string; cityId?: string; categoryId?: string }): Promise<void> {
    if (input.cityId) {
      const [city] = await this.geo.citiesByIds([input.cityId]);
      if (!city)
        throw new DomainError('VALIDATION_FAILED', 'Choose a city from the list.', [{ field: 'cityId' }]);
    }
    if (input.categoryId) {
      const exists = await this.pages.db
        .collection('service_categories')
        .findOne({ _id: oid(input.categoryId, 'Category') }, { projection: { _id: 1 } });
      if (!exists)
        throw new DomainError('VALIDATION_FAILED', 'Choose a service category.', [{ field: 'categoryId' }]);
    }
  }

  async create(input: CmsPageCreateInput, user: AuthUser, ctx: AuditContext): Promise<CmsPageView> {
    this.checkSlug(input.slug);
    await this.sitePages.assertNoPageAt(input.slug);
    await this.checkLinks(input);
    const actor = new Types.ObjectId(user.id);
    try {
      const doc = await this.pages.create({
        slug: input.slug,
        type: input.type,
        status: 'DRAFT',
        draft: { title: input.title, seo: input.seo, blocks: prepareBlocks(input.blocks) },
        cityId: input.cityId ? new Types.ObjectId(input.cityId) : null,
        categoryId: input.categoryId ? new Types.ObjectId(input.categoryId) : null,
        showInSitemap: input.showInSitemap,
        isSystem: false,
        draftRev: 1,
        version: 0,
        createdBy: actor,
        updatedBy: actor,
      });
      await this.audit.record({
        actor: actorFromUser(user),
        action: 'cms.page.create',
        entityType: 'CmsPage',
        entityId: doc._id.toHexString(),
        after: { slug: input.slug, type: input.type, title: input.title },
        context: ctx,
      });
      return toPageView(doc.toObject());
    } catch (err) {
      if ((err as { code?: number }).code === 11000)
        throw new DomainError('SLUG_TAKEN', `A page already uses /${input.slug}.`, [{ field: 'slug' }]);
      throw err;
    }
  }

  /** Saves the draft (and page settings). Visitors keep seeing the published copy. */
  async update(
    id: string,
    input: CmsPageUpdateInput,
    expectedVersion: number | undefined,
    user: AuthUser,
    ctx: AuditContext,
  ): Promise<CmsPageView> {
    const before = await this.getDoc(id);
    if (input.slug && input.slug !== before.slug) {
      if (before.isSystem)
        throw new DomainError('VALIDATION_FAILED', 'The address of a built-in page cannot change.', [
          { field: 'slug' },
        ]);
      this.checkSlug(input.slug);
      await this.sitePages.assertNoPageAt(input.slug);
    }
    await this.checkLinks(input);
    const set: Record<string, unknown> = { updatedBy: new Types.ObjectId(user.id) };
    if (input.slug) set.slug = input.slug;
    if (input.type) set.type = input.type;
    if (input.title !== undefined) set['draft.title'] = input.title;
    if (input.seo !== undefined) set['draft.seo'] = input.seo;
    if (input.blocks !== undefined) set['draft.blocks'] = prepareBlocks(input.blocks);
    if (input.cityId !== undefined) set.cityId = new Types.ObjectId(input.cityId);
    if (input.categoryId !== undefined) set.categoryId = new Types.ObjectId(input.categoryId);
    if (input.showInSitemap !== undefined) set.showInSitemap = input.showInSitemap;
    const contentChanged = input.title !== undefined || input.seo !== undefined || input.blocks !== undefined;
    try {
      const doc = await this.pages
        .findOneAndUpdate(
          { _id: before._id, version: expectedVersion ?? before.version },
          { $set: set, $inc: { version: 1, ...(contentChanged ? { draftRev: 1 } : {}) } },
          { new: true },
        )
        .lean<CmsPageDoc>()
        .exec();
      if (!doc)
        throw new DomainError(
          'VERSION_MISMATCH',
          'Someone else saved this page. Reload to see their changes.',
        );
      await this.audit.record({
        actor: actorFromUser(user),
        action: 'cms.page.update',
        entityType: 'CmsPage',
        entityId: id,
        before: { slug: before.slug, title: before.draft.title, version: before.version },
        after: { slug: doc.slug, title: doc.draft.title, blocks: doc.draft.blocks.length },
        context: ctx,
      });
      if (doc.slug !== before.slug) this.invalidate();
      return toPageView(doc);
    } catch (err) {
      if ((err as { code?: number }).code === 11000)
        throw new DomainError('SLUG_TAKEN', `A page already uses /${input.slug}.`, [{ field: 'slug' }]);
      throw err;
    }
  }

  /**
   * Publishes the draft (DATABASE §15.7 "CMS publish"): the page's published copy, a version record,
   * audit and an outbox event in one transaction.
   */
  async publish(
    id: string,
    expectedVersion: number | undefined,
    user: AuthUser,
    ctx: AuditContext,
  ): Promise<CmsPageView> {
    const page = await this.getDoc(id);
    const problems: Array<{ field: string; message: string }> = [];
    const missing = await this.media.missing(cmsMediaIdsOf(page.draft.blocks, page.draft.seo));
    for (const m of missing)
      problems.push({ field: 'blocks', message: `Image ${m} is not uploaded or was rejected.` });
    if (page.type === 'CITY' && !page.cityId)
      problems.push({ field: 'cityId', message: 'Choose the city for this page.' });
    if (problems.length) throw new DomainError('CMS_BLOCK_INVALID', 'Fix these before publishing.', problems);

    const now = new Date();
    const actor = new Types.ObjectId(user.id);
    const doc = await this.txn.run(async (session) => {
      const publishNo = page.publishNo + 1;
      const content: CmsContent = { title: page.draft.title, seo: page.draft.seo, blocks: page.draft.blocks };
      const updated = await this.pages
        .findOneAndUpdate(
          { _id: page._id, version: expectedVersion ?? page.version, draftRev: page.draftRev },
          {
            $set: {
              status: 'PUBLISHED',
              published: { ...content, publishNo },
              publishedAt: now,
              publishedBy: actor,
              publishNo,
              publishedDraftRev: page.draftRev,
              updatedBy: actor,
            },
            $inc: { version: 1 },
          },
          { new: true, session },
        )
        .lean<CmsPageDoc>()
        .exec();
      if (!updated)
        throw new DomainError(
          'VERSION_MISMATCH',
          'The page changed while you were publishing. Reload and try again.',
        );
      await this.versions.create(
        [{ pageId: page._id, publishNo, ...content, publishedAt: now, publishedBy: actor }],
        {
          session,
        },
      );
      await this.audit.record(
        {
          actor: actorFromUser(user),
          action: 'cms.page.publish',
          entityType: 'CmsPage',
          entityId: id,
          after: { slug: page.slug, publishNo },
          context: ctx,
        },
        session,
      );
      await this.outbox.add(
        {
          type: 'cms.page_published',
          aggregateType: 'CmsPage',
          aggregateId: id,
          payload: { slug: page.slug, path: cmsPagePath(page.slug), publishNo },
        },
        session,
      );
      return updated;
    });
    this.invalidate();
    return toPageView(doc);
  }

  /** Takes the page off the site (visitors get 404). The draft and history are kept. */
  async unpublish(id: string, user: AuthUser, ctx: AuditContext): Promise<CmsPageView> {
    const page = await this.getDoc(id);
    if (page.slug === CMS_HOME_SLUG && page.isSystem && page.status !== 'PUBLISHED') return toPageView(page);
    const doc = await this.txn.run(async (session) => {
      const updated = await this.pages
        .findOneAndUpdate(
          { _id: page._id, status: 'PUBLISHED' },
          { $set: { status: 'ARCHIVED', updatedBy: new Types.ObjectId(user.id) }, $inc: { version: 1 } },
          { new: true, session },
        )
        .lean<CmsPageDoc>()
        .exec();
      if (!updated)
        throw new DomainError('INVALID_STATE_TRANSITION', 'Only a published page can be unpublished.');
      await this.audit.record(
        {
          actor: actorFromUser(user),
          action: 'cms.page.unpublish',
          entityType: 'CmsPage',
          entityId: id,
          after: { slug: page.slug },
          context: ctx,
        },
        session,
      );
      await this.outbox.add(
        {
          type: 'cms.page_unpublished',
          aggregateType: 'CmsPage',
          aggregateId: id,
          payload: { slug: page.slug, path: cmsPagePath(page.slug) },
        },
        session,
      );
      return updated;
    });
    this.invalidate();
    return toPageView(doc);
  }

  /** Deletes a page that was never published and is not built in. */
  async remove(id: string, user: AuthUser, ctx: AuditContext): Promise<void> {
    const page = await this.getDoc(id);
    if (page.isSystem || page.publishNo > 0)
      throw new DomainError(
        'INVALID_STATE_TRANSITION',
        'Only new pages that were never published can be deleted. Unpublish this one instead.',
      );
    const res = await this.pages.deleteOne({ _id: page._id, publishNo: 0, isSystem: false });
    if (res.deletedCount === 0) throw new NotFoundError('Page', id);
    await this.audit.record({
      actor: actorFromUser(user),
      action: 'cms.page.delete',
      entityType: 'CmsPage',
      entityId: id,
      before: { slug: page.slug },
      context: ctx,
    });
  }

  async listVersions(id: string): Promise<CmsPageVersionView[]> {
    const page = await this.getDoc(id);
    const docs = await this.versions
      .find({ pageId: page._id }, { blocks: 0 })
      .sort({ publishNo: -1 })
      .limit(100)
      .lean<CmsPageVersionDoc[]>()
      .exec();
    const counts = await this.versions
      .aggregate<{
        _id: number;
        n: number;
      }>([
        { $match: { pageId: page._id } },
        { $project: { publishNo: 1, n: { $size: '$blocks' } } },
        { $group: { _id: '$publishNo', n: { $first: '$n' } } },
      ])
      .exec();
    const byNo = new Map(counts.map((c) => [c._id, c.n]));
    return docs.map((v) => ({
      publishNo: v.publishNo,
      title: v.title,
      publishedAt: v.publishedAt.toISOString(),
      publishedBy: v.publishedBy.toHexString(),
      blockCount: byNo.get(v.publishNo) ?? 0,
    }));
  }

  /** Copies a published version into the draft. Publish to make it live again. */
  async restore(id: string, publishNo: number, user: AuthUser, ctx: AuditContext): Promise<CmsPageView> {
    const page = await this.getDoc(id);
    const v = await this.versions.findOne({ pageId: page._id, publishNo }).lean<CmsPageVersionDoc>().exec();
    if (!v) throw new NotFoundError('Version', String(publishNo));
    const view = await this.update(
      id,
      { title: v.title, seo: seoOf(v.seo), blocks: v.blocks },
      page.version,
      user,
      ctx,
    );
    await this.audit.record({
      actor: actorFromUser(user),
      action: 'cms.page.restore',
      entityType: 'CmsPage',
      entityId: id,
      after: { publishNo },
      context: ctx,
    });
    return view;
  }

  /* ================================================================ admin: menus */

  async getMenu(key: CmsMenuKey): Promise<CmsMenuView> {
    const doc = await this.menus.findOne({ key }).lean<CmsMenuDoc>().exec();
    return {
      key,
      items: doc?.items ?? [],
      ...(doc?.updatedAt ? { updatedAt: doc.updatedAt.toISOString() } : {}),
      version: doc?.version ?? 0,
    };
  }

  async putMenu(
    key: CmsMenuKey,
    input: CmsMenuInput,
    expectedVersion: number | undefined,
    user: AuthUser,
    ctx: AuditContext,
  ): Promise<CmsMenuView> {
    const current = await this.getMenu(key);
    const filter: Record<string, unknown> = { key };
    if (expectedVersion !== undefined) filter.version = expectedVersion;
    try {
      const res = await this.menus.updateOne(
        filter,
        { $set: { items: input.items, updatedBy: new Types.ObjectId(user.id) }, $inc: { version: 1 } },
        { upsert: expectedVersion === undefined || current.version === 0 },
      );
      if (res.matchedCount === 0 && res.upsertedCount === 0)
        throw new DomainError('VERSION_MISMATCH', 'Someone else changed this menu. Reload and try again.');
    } catch (err) {
      if ((err as { code?: number }).code === 11000)
        throw new DomainError('VERSION_MISMATCH', 'Someone else changed this menu. Reload and try again.');
      throw err;
    }
    await this.audit.record({
      actor: actorFromUser(user),
      action: 'cms.menu.update',
      entityType: 'CmsMenu',
      entityId: key,
      before: current.items,
      after: input.items,
      context: ctx,
    });
    this.invalidate();
    return this.getMenu(key);
  }

  /* ================================================================ public */

  /** The published page at a site path, e.g. `/`, `/about`, `/locations/pune`. */
  async publicByPath(path: string): Promise<PublicCmsPageView> {
    const slug = this.slugForPath(path);
    if (!slug) throw new NotFoundError('Page');
    const page = await this.pages.findOne({ slug, status: 'PUBLISHED' }).lean<CmsPageDoc>().exec();
    if (!page?.published) throw new NotFoundError('Page');
    const baseUrl = await this.config.get('site.publicBaseUrl');
    const seo = seoOf(page.published.seo);
    return {
      slug: page.slug,
      path: cmsPagePath(page.slug),
      type: page.type,
      title: page.published.title,
      seo: {
        ...seo,
        ...(seo.ogImageMediaId ? { ogImageUrl: baseUrl + cmsMediaUrl(seo.ogImageMediaId) } : {}),
        canonicalUrl: seo.canonical ?? baseUrl + (page.slug === CMS_HOME_SLUG ? '/' : cmsPagePath(page.slug)),
      },
      blocks: page.published.blocks,
      publishedAt: (page.publishedAt ?? page.updatedAt).toISOString(),
      ...(page.cityId ? { cityId: page.cityId.toHexString() } : {}),
      ...(page.categoryId ? { categoryId: page.categoryId.toHexString() } : {}),
    };
  }

  /** `/about/` → `about`, `/` → `home`; null for paths that can never be CMS pages. */
  slugForPath(path: string): string | null {
    const clean = path.split(/[?#]/)[0]!.replace(/\/+$/, '').replace(/^\/+/, '').toLowerCase();
    if (clean === '') return CMS_HOME_SLUG;
    if (clean.length > 120 || !/^[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*$/.test(clean))
      return null;
    if (RESERVED_SLUG_ROOTS.has(clean.split('/')[0]!)) return null;
    return clean;
  }

  /** Published city pages, for the cityList block and the Locations page. */
  async cityPages(stateId?: string): Promise<Array<{ name: string; path: string; stateId: string }>> {
    const pages = await this.pages
      .find(
        { type: 'CITY', status: 'PUBLISHED', cityId: { $ne: null } },
        { slug: 1, cityId: 1, 'published.title': 1 },
      )
      .lean<CmsPageDoc[]>()
      .exec();
    const cities = new Map(
      (await this.geo.citiesByIds(pages.map((p) => p.cityId!.toHexString()))).map((c) => [c.id, c]),
    );
    return pages
      .map((p) => {
        const city = cities.get(p.cityId!.toHexString());
        return city ? { name: city.name, path: cmsPagePath(p.slug), stateId: city.stateId } : null;
      })
      .filter(
        (x): x is { name: string; path: string; stateId: string } =>
          !!x && (!stateId || x.stateId === stateId),
      )
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async site(): Promise<PublicSiteView> {
    const [contact, social, appLinks, seo, header, footer, footerLegal, headerFooter] = await Promise.all([
      this.config.get('site.contact'),
      this.config.get('site.social'),
      this.config.get('site.appLinks'),
      this.config.get('site.seo'),
      this.getMenu('HEADER'),
      this.getMenu('FOOTER'),
      this.getMenu('FOOTER_LEGAL'),
      this.content.headerFooter(),
    ]);
    return {
      name: APP_NAME,
      contact,
      social,
      appLinks,
      seo,
      header: header.items,
      footer: footer.items,
      footerLegal: footerLegal.items,
      headerFooter,
    };
  }

  async sitemapXml(): Promise<string> {
    const baseUrl = await this.config.get('site.publicBaseUrl');
    const pages = await this.pages
      .find({ status: 'PUBLISHED', showInSitemap: true }, { slug: 1, publishedAt: 1, 'published.seo': 1 })
      .sort({ slug: 1 })
      .lean<CmsPageDoc[]>()
      .exec();
    const entries = pages
      .filter((p) => !seoOf(p.published?.seo).noIndex)
      .map((p) => ({ path: cmsPagePath(p.slug), ...(p.publishedAt ? { lastmod: p.publishedAt } : {}) }));
    entries.push(...(await this.sitePages.sitemapEntries()));
    const paths = new Set(entries.map((e) => e.path));
    // Pages built in code, and the catalogue's category pages.
    for (const path of ['/', '/request-a-quote', '/advertise', '/become-a-provider'])
      if (!paths.has(path)) entries.push({ path });
    const categories = await this.renderContext();
    for (const c of categories.categories)
      if (!paths.has(`/services/${c.slug}`)) entries.push({ path: `/services/${c.slug}` });
    return buildSitemap(baseUrl, entries);
  }

  async robotsTxt(): Promise<string> {
    return buildRobots(await this.config.get('site.publicBaseUrl'));
  }

  private async renderContext(): Promise<RenderContext> {
    const categories = await this.pages.db
      .collection('service_categories')
      .find({ isActive: true, level: 1 }, { projection: { name: 1, slug: 1 } })
      .sort({ displayOrder: 1, name: 1 })
      .toArray();
    return {
      categories: categories.map((c) => ({ name: String(c.name), slug: String(c.slug) })),
      cities: (await this.cityPages()).map((c) => ({ name: c.name, path: c.path })),
    };
  }

  /**
   * SEO snapshot for the production server (server.js): head tags and static body HTML for a public
   * path, or null when the path is not a published CMS page. Cached for a minute; publishing,
   * unpublishing and menu changes clear the cache.
   */
  async seoSnapshot(path: string): Promise<SeoSnapshot | null> {
    const slug = this.slugForPath(path);
    if (!slug) return null;
    const hit = this.snapshots.get(slug);
    if (hit && Date.now() - hit.at < SNAPSHOT_TTL_MS) return hit.value;
    let value: SeoSnapshot | null = null;
    const designed = DESIGNED_PAGE_BY_SLUG.get(slug);
    if (designed) {
      // The designed page owns this address: never serve a CMS page's text here.
      value = await this.designedSnapshot((await this.content.get(designed)).data?.seo, slug);
      this.snapshots.set(slug, { at: Date.now(), value });
      return value;
    }
    const copy = await this.sitePages.publicAt(slug);
    if (copy) {
      value = await this.designedSnapshot((copy.data as { seo?: unknown }).seo, slug);
      this.snapshots.set(slug, { at: Date.now(), value });
      return value;
    }
    try {
      const page = await this.publicByPath(path);
      const [siteSeo, ctx] = await Promise.all([this.config.get('site.seo'), this.renderContext()]);
      const firstText = page.blocks.find((b) => b.type === 'richText');
      const description =
        page.seo.description ??
        (firstText && firstText.type === 'richText'
          ? richTextToPlain(firstText.html).slice(0, 160)
          : undefined) ??
        siteSeo.description;
      value = {
        head: renderHeadTags({
          title: (page.seo.title ?? page.title) + siteSeo.titleSuffix,
          description,
          canonicalUrl: page.seo.canonicalUrl,
          ...(page.seo.ogImageUrl ? { ogImageUrl: page.seo.ogImageUrl } : {}),
          noIndex: page.seo.noIndex,
        }),
        body: renderBlocksHtml(page.blocks, ctx),
      };
    } catch (err) {
      if (!(err instanceof NotFoundError)) throw err;
    }
    // No CMS page replaces this service page: use the title and description from the Catalogue.
    if (!value && slug.startsWith('services/'))
      value = await this.serviceSnapshot(slug.slice('services/'.length));
    if (this.snapshots.size > 2000) this.snapshots.clear();
    this.snapshots.set(slug, { at: Date.now(), value });
    return value;
  }

  /**
   * Head tags for a service category page (/services/:slug) from its Catalogue entry: the search
   * title and description if set, else its page headline and intro, else its name and description.
   */
  private async serviceSnapshot(categorySlug: string): Promise<SeoSnapshot | null> {
    if (categorySlug.includes('/')) return null;
    const c = await this.pages.db
      .collection('service_categories')
      .findOne(
        { isActive: true, $or: [{ slug: categorySlug }, { previousSlugs: categorySlug }] },
        { projection: { name: 1, slug: 1, description: 1, seo: 1, page: 1 } },
      );
    if (!c) return null;
    const hero = (c.page as { hero?: { headline?: unknown; intro?: unknown } } | undefined)?.hero;
    const text = (v: unknown) =>
      typeof v === 'string' && v.trim() ? v.replace(/\*\*/g, '').trim() : undefined;
    const [siteSeo, baseUrl] = await Promise.all([
      this.config.get('site.seo'),
      this.config.get('site.publicBaseUrl'),
    ]);
    const seo = (c.seo ?? {}) as { title?: string; description?: string };
    return {
      head: renderHeadTags({
        title: (text(seo.title) ?? text(hero?.headline) ?? String(c.name)) + siteSeo.titleSuffix,
        description: (
          text(seo.description) ??
          text(hero?.intro) ??
          text(c.description) ??
          siteSeo.description
        ).slice(0, 160),
        canonicalUrl: `${baseUrl}/services/${String(c.slug)}`,
      }),
      body: '',
    };
  }

  /** Head tags from a designed page's saved SEO text; null while it shows its starting text. */
  private async designedSnapshot(saved: unknown, slug: string): Promise<SeoSnapshot | null> {
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return null;
    const seo = saved as { title?: unknown; description?: unknown; keywords?: unknown };
    if (typeof seo.title !== 'string' || !seo.title) return null;
    const [siteSeo, baseUrl] = await Promise.all([
      this.config.get('site.seo'),
      this.config.get('site.publicBaseUrl'),
    ]);
    const description = typeof seo.description === 'string' && seo.description ? seo.description : undefined;
    return {
      head: renderHeadTags({
        title: seo.title + siteSeo.titleSuffix,
        description: description ?? siteSeo.description,
        ...(typeof seo.keywords === 'string' && seo.keywords ? { keywords: seo.keywords } : {}),
        canonicalUrl: baseUrl + (slug === CMS_HOME_SLUG ? '/' : `/${slug}`),
      }),
      body: '',
    };
  }

  private invalidate(): void {
    this.snapshots.clear();
  }
}

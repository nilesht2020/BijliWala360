import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';
import {
  CMS_HOME_SLUG,
  SITE_CONTENT_META,
  SITE_CONTENT_SCHEMAS,
  cmsPagePath,
  type PublicSitePage,
  type SitePageCreateInput,
  type SitePageSummaryView,
  type SitePageTemplate,
  type SitePageUpdateInput,
  type SitePageView,
} from '@bijliwala/contracts';
import { actorFromUser, AuditService, type AuditContext } from '../../core/audit/audit.service';
import type { AuthUser } from '../../core/auth/auth.types';
import { DomainError, NotFoundError } from '../../core/errors/domain-error';
import { zodErrorToDomainError } from '../../core/http/zod';
import { RESERVED_SLUG_ROOTS } from './reserved-slugs';
import { CMS_PAGE_MODEL, CMS_SITE_PAGE_MODEL, type CmsPageDoc, type CmsSitePageDoc } from './schemas';

/** Addresses the web app serves itself: a duplicated page there would never be shown. */
const CODED_SLUGS = new Set([
  CMS_HOME_SLUG,
  'become-a-provider',
  ...Object.values(SITE_CONTENT_META).flatMap((m) => (m.path ? [m.path.slice(1)] : [])),
]);
const CODED_ROOTS = new Set(['services', 'blog']);

const toSummary = (d: CmsSitePageDoc): SitePageSummaryView => ({
  id: d._id.toHexString(),
  template: d.template,
  name: d.name,
  slug: d.slug,
  path: cmsPagePath(d.slug),
  published: d.published,
  version: d.version,
  updatedAt: d.updatedAt.toISOString(),
});
const toView = (d: CmsSitePageDoc): SitePageView => ({
  ...toSummary(d),
  data: d.data as SitePageView['data'],
});

const slugTaken = (slug: string) =>
  new DomainError('SLUG_TAKEN', `A page already uses /${slug}.`, [{ field: 'slug' }]);

/**
 * Pages duplicated from Site content (FR-CMS-06): the design of an existing page with its own address
 * and content. A new copy is hidden until an admin shows it on the website; saving a shown page goes
 * live at once, like the rest of Site content.
 */
@Injectable()
export class SitePagesService {
  constructor(
    @InjectModel(CMS_SITE_PAGE_MODEL) private readonly docs: Model<CmsSitePageDoc>,
    @InjectModel(CMS_PAGE_MODEL) private readonly cmsPages: Model<CmsPageDoc>,
    private readonly audit: AuditService,
  ) {}

  async list(): Promise<SitePageSummaryView[]> {
    const rows = await this.docs.find({}, { data: 0 }).sort({ name: 1 }).lean<CmsSitePageDoc[]>().exec();
    return rows.map(toSummary);
  }

  async get(id: string): Promise<SitePageView> {
    return toView(await this.getDoc(id));
  }

  /** The page visitors see at an address, or null. */
  async publicAt(slug: string): Promise<PublicSitePage | null> {
    const d = await this.docs.findOne({ slug, published: true }).lean<CmsSitePageDoc>().exec();
    return d ? { template: d.template, slug: d.slug, data: d.data as PublicSitePage['data'] } : null;
  }

  async sitemapEntries(): Promise<Array<{ path: string; lastmod: Date }>> {
    const rows = await this.docs
      .find({ published: true }, { slug: 1, updatedAt: 1 })
      .sort({ slug: 1 })
      .lean<CmsSitePageDoc[]>()
      .exec();
    return rows.map((r) => ({ path: cmsPagePath(r.slug), lastmod: r.updatedAt }));
  }

  /** Used by the page builder too, so two pages never claim one address. */
  async assertNoPageAt(slug: string): Promise<void> {
    if (await this.docs.exists({ slug }).exec()) throw slugTaken(slug);
  }

  async create(input: SitePageCreateInput, user: AuthUser, ctx: AuditContext): Promise<SitePageView> {
    const data = this.parse(input.template, input.data);
    await this.checkSlug(input.slug);
    const doc = await this.docs
      .create({
        template: input.template,
        name: input.name,
        slug: input.slug,
        data,
        published: false,
        version: 1,
        updatedBy: new Types.ObjectId(user.id),
      })
      .catch((err: unknown) => this.duplicate(err, input.slug));
    await this.record('create', doc._id.toHexString(), null, { ...input, data }, user, ctx);
    return toView(doc.toObject());
  }

  /** `expectedVersion` (If-Match) guards against overwriting someone else's save. */
  async update(
    id: string,
    input: SitePageUpdateInput,
    expectedVersion: number | undefined,
    user: AuthUser,
    ctx: AuditContext,
  ): Promise<SitePageView> {
    const before = await this.getDoc(id);
    const data = this.parse(before.template, input.data);
    if (input.slug !== before.slug) await this.checkSlug(input.slug);
    const set = { name: input.name, slug: input.slug, published: input.published, data };
    const doc = await this.docs
      .findOneAndUpdate(
        { _id: before._id, version: expectedVersion ?? before.version },
        { $set: { ...set, updatedBy: new Types.ObjectId(user.id) }, $inc: { version: 1 } },
        { new: true },
      )
      .lean<CmsSitePageDoc>()
      .exec()
      .catch((err: unknown) => this.duplicate(err, input.slug));
    if (!doc)
      throw new DomainError('VERSION_MISMATCH', 'Someone else changed this page. Reload and try again.');
    const { name, slug, published, data: oldData } = before;
    await this.record('update', id, { name, slug, published, data: oldData }, set, user, ctx);
    return toView(doc);
  }

  async remove(id: string, user: AuthUser, ctx: AuditContext): Promise<void> {
    const before = await this.getDoc(id);
    await this.docs.deleteOne({ _id: before._id }).exec();
    const { template, name, slug, published, data } = before;
    await this.record('delete', id, { template, name, slug, published, data }, null, user, ctx);
  }

  private async getDoc(id: string): Promise<CmsSitePageDoc> {
    const doc = Types.ObjectId.isValid(id)
      ? await this.docs.findById(id).lean<CmsSitePageDoc>().exec()
      : null;
    if (!doc) throw new NotFoundError('Page', id);
    return doc;
  }

  private parse(template: SitePageTemplate, data: unknown): Record<string, unknown> {
    const parsed = SITE_CONTENT_SCHEMAS[template].safeParse(data);
    if (!parsed.success) throw zodErrorToDomainError(parsed.error);
    return parsed.data as Record<string, unknown>;
  }

  private async checkSlug(slug: string): Promise<void> {
    const root = slug.split('/')[0]!;
    if (CODED_SLUGS.has(slug)) throw slugTaken(slug);
    if (RESERVED_SLUG_ROOTS.has(root) || CODED_ROOTS.has(root))
      throw new DomainError('VALIDATION_FAILED', `Addresses under /${root} are used by the site itself.`, [
        { field: 'slug' },
      ]);
    if (await this.cmsPages.exists({ slug }).exec()) throw slugTaken(slug);
    await this.assertNoPageAt(slug);
  }

  private duplicate(err: unknown, slug: string): never {
    if ((err as { code?: number }).code === 11000) throw slugTaken(slug);
    throw err;
  }

  private record(
    what: 'create' | 'update' | 'delete',
    entityId: string,
    before: object | null,
    after: object | null,
    user: AuthUser,
    ctx: AuditContext,
  ): Promise<unknown> {
    return this.audit.record({
      actor: actorFromUser(user),
      action: `cms.site_page.${what}`,
      entityType: 'CmsSitePage',
      entityId,
      before,
      after,
      context: ctx,
    });
  }
}

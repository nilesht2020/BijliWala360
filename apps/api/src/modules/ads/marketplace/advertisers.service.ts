import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type ClientSession, type FilterQuery, type Model } from 'mongoose';
import {
  adCreativeUrl,
  ADVERTISER_CAN_SUBMIT,
  type AdProductCategoryInput,
  type AdProductCategoryView,
  type AdvertiserAction,
  type AdvertiserListQuery,
  type AdvertiserProfileInput,
  type AdvertiserView,
  type PageMeta,
} from '@bijliwala/contracts';
import { actorFromUser, AuditService, type AuditContext } from '../../../core/audit/audit.service';
import type { AuthUser } from '../../../core/auth/auth.types';
import { advertiserIdsOf } from '../../../core/auth/guards';
import { BusinessConfigService } from '../../../core/business-config/business-config.service';
import { containsText, findPage } from '../../../core/database/query';
import { SequenceService } from '../../../core/database/sequence.service';
import { TransactionRunner } from '../../../core/database/transaction-runner';
import { DomainError, NotFoundError } from '../../../core/errors/domain-error';
import { NotificationsService } from '../../notifications/notifications.service';
import { RolesService } from '../../users/roles.service';
import { UsersService } from '../../users/users.service';
import { AD_ASSET_MODEL, type AdAssetDoc } from '../schemas';
import { advertiserNextStatus } from './domain';
import {
  AD_PRODUCT_CATEGORY_MODEL,
  ADVERTISER_MODEL,
  type AdProductCategoryDoc,
  type AdvertiserDoc,
} from './schemas';

/** FR-ADV-03 starting list; staff add, rename and switch off categories afterwards. */
const SEED_CATEGORIES = [
  'Switches and wires',
  'Cables and panels',
  'Transformers and generators',
  'Lighting',
  'Plumbing pipes and fittings',
  'Pumps and motors',
  'HVAC',
  'Air conditioners',
  'Fire safety',
  'Construction materials',
  'Tools and machinery',
  'Safety equipment',
  'Industrial supplies',
];

const ADVERTISER_EVENTS: Record<AdvertiserAction, string> = {
  approve: 'advertiser.approved',
  reject: 'advertiser.rejected',
  suspend: 'advertiser.suspended',
  reactivate: 'advertiser.reactivated',
};

export function categoryCode(name: string): string {
  return name
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
}

export function toCategoryView(c: AdProductCategoryDoc): AdProductCategoryView {
  return { id: c._id.toHexString(), code: c.code, name: c.name, active: c.active, sortOrder: c.sortOrder };
}

/** The advertiser the signed-in user belongs to, or ADVERTISER_PROFILE_MISSING. */
export function requireAdvertiserId(user: AuthUser): string {
  const id = user.userType === 'ADVERTISER' ? advertiserIdsOf(user)[0] : undefined;
  if (!id)
    throw new DomainError('ADVERTISER_PROFILE_MISSING', 'Register your business as an advertiser first.');
  return id;
}

/**
 * Advertiser accounts (FR-ADV-01..03): self-registration after OTP sign-up, staff review
 * (`advertiser.review`) and the product category list.
 */
@Injectable()
export class AdvertisersService implements OnModuleInit {
  private readonly logger = new Logger(AdvertisersService.name);

  constructor(
    @InjectModel(ADVERTISER_MODEL) private readonly advertisers: Model<AdvertiserDoc>,
    @InjectModel(AD_PRODUCT_CATEGORY_MODEL) private readonly categories: Model<AdProductCategoryDoc>,
    @InjectModel(AD_ASSET_MODEL) private readonly assets: Model<AdAssetDoc>,
    private readonly users: UsersService,
    private readonly roles: RolesService,
    private readonly notifications: NotificationsService,
    private readonly sequences: SequenceService,
    private readonly config: BusinessConfigService,
    private readonly txn: TransactionRunner,
    private readonly audit: AuditService,
  ) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.categories.bulkWrite(
        SEED_CATEGORIES.map((name, i) => ({
          updateOne: {
            filter: { code: categoryCode(name) },
            update: {
              $setOnInsert: { code: categoryCode(name), name, active: true, sortOrder: (i + 1) * 10 },
            },
            upsert: true,
          },
        })),
      );
    } catch (err) {
      this.logger.warn(`Could not seed ad product categories: ${(err as Error).message}`);
    }
  }

  /* ---------------------------------------------------------------- categories */

  async listCategories(activeOnly: boolean): Promise<AdProductCategoryView[]> {
    const docs = await this.categories
      .find(activeOnly ? { active: true } : {})
      .sort({ sortOrder: 1, name: 1 })
      .lean<AdProductCategoryDoc[]>()
      .exec();
    return docs.map(toCategoryView);
  }

  async createCategory(
    input: AdProductCategoryInput,
    user: AuthUser,
    ctx: AuditContext,
  ): Promise<AdProductCategoryView> {
    try {
      const doc = await this.categories.create({
        code: categoryCode(input.name),
        name: input.name,
        active: input.active ?? true,
        sortOrder: input.sortOrder ?? 100,
      });
      await this.audit.record({
        actor: actorFromUser(user),
        action: 'ad.product_category.create',
        entityType: 'AdProductCategory',
        entityId: doc._id.toHexString(),
        after: input,
        context: ctx,
      });
      return toCategoryView(doc.toObject<AdProductCategoryDoc>());
    } catch (err) {
      if ((err as { code?: number }).code === 11000)
        throw new DomainError('STATE_CONFLICT', 'A category with this name already exists.', [
          { field: 'name' },
        ]);
      throw err;
    }
  }

  async updateCategory(
    id: string,
    input: AdProductCategoryInput,
    user: AuthUser,
    ctx: AuditContext,
  ): Promise<AdProductCategoryView> {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Category', id);
    const before = await this.categories.findById(id).lean<AdProductCategoryDoc>().exec();
    if (!before) throw new NotFoundError('Category', id);
    const doc = await this.categories
      .findByIdAndUpdate(
        id,
        {
          $set: {
            name: input.name,
            ...(input.active !== undefined ? { active: input.active } : {}),
            ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
          },
        },
        { new: true },
      )
      .lean<AdProductCategoryDoc>()
      .exec();
    await this.audit.record({
      actor: actorFromUser(user),
      action: 'ad.product_category.update',
      entityType: 'AdProductCategory',
      entityId: id,
      before: { name: before.name, active: before.active, sortOrder: before.sortOrder },
      after: input,
      context: ctx,
    });
    return toCategoryView(doc!);
  }

  /* ---------------------------------------------------------------- self-service */

  async register(user: AuthUser, input: AdvertiserProfileInput, ctx: AuditContext): Promise<AdvertiserView> {
    if (user.userType !== 'ADVERTISER')
      throw new DomainError('FORBIDDEN', 'Sign up as an advertiser to register a business for advertising.');
    if (advertiserIdsOf(user).length > 0)
      throw new DomainError('ADVERTISER_PROFILE_EXISTS', 'You have already registered as an advertiser.');
    await this.checkReferences(input, user);
    const prefix = await this.config.get('ads.marketplace.advertiserPrefix');
    const reviewers = await this.reviewerIds();
    try {
      const id = await this.txn.run(async (session) => {
        const advertiserNo = await this.sequences.formatted('advertiser', prefix, 5, session);
        const [doc] = await this.advertisers.create(
          [
            {
              advertiserNo,
              ...this.fields(input),
              primaryUserId: new Types.ObjectId(user.id),
              status: 'PENDING',
              version: 0,
            },
          ],
          { session },
        );
        const advertiserId = (doc as unknown as { _id: Types.ObjectId })._id.toHexString();
        await this.roles.grant(
          user.id,
          { roleCode: 'ADVERTISER_ADMIN', scope: { type: 'ADVERTISER', advertiserId } },
          actorFromUser(user),
          ctx,
          session,
        );
        await this.audit.record(
          {
            actor: actorFromUser(user),
            action: 'advertiser.register',
            entityType: 'Advertiser',
            entityId: advertiserId,
            after: { companyName: input.companyName, brandName: input.brandName },
            context: ctx,
          },
          session,
        );
        await this.notifications.request(
          {
            eventType: 'advertiser.registered',
            priority: 'NORMAL',
            recipients: reviewers.map((userId) => ({ userId })),
            data: { advertiserNo, name: input.companyName, id: advertiserId },
          },
          session,
        );
        return advertiserId;
      });
      return this.view(await this.getDoc(id));
    } catch (err) {
      if ((err as { code?: number }).code === 11000)
        throw new DomainError(
          'ADVERTISER_PROFILE_EXISTS',
          'An advertiser with this GSTIN is already registered.',
          [{ field: 'gstin' }],
        );
      throw err;
    }
  }

  async getMine(user: AuthUser): Promise<AdvertiserDoc> {
    return this.getDoc(requireAdvertiserId(user));
  }

  /**
   * Profile edits. Company name and GSTIN are locked once approved; a rejected advertiser who edits
   * the profile goes back into the review queue.
   */
  async updateMine(
    user: AuthUser,
    input: AdvertiserProfileInput,
    ctx: AuditContext,
  ): Promise<AdvertiserView> {
    const before = await this.getMine(user);
    if (before.status === 'SUSPENDED')
      throw new DomainError('ADVERTISER_NOT_APPROVED', 'This advertiser account is suspended.');
    if (
      (before.status === 'APPROVED' || before.status === 'ACTIVE') &&
      (input.companyName !== before.companyName || (input.gstin ?? '') !== (before.gstin ?? ''))
    )
      throw new DomainError(
        'STATE_CONFLICT',
        'The company name and GSTIN of an approved advertiser can only be changed by support.',
      );
    await this.checkReferences(input, user);
    const resubmit = before.status === 'REJECTED';
    const reviewers = resubmit ? await this.reviewerIds() : [];
    try {
      await this.txn.run(async (session) => {
        const res = await this.advertisers.updateOne(
          { _id: before._id, version: before.version },
          {
            $set: { ...this.fields(input), ...(resubmit ? { status: 'PENDING' } : {}) },
            $unset: {
              ...(input.designation ? {} : { designation: 1 }),
              ...(input.website ? {} : { website: 1 }),
              ...(input.gstin ? {} : { gstin: 1 }),
              ...(input.logoAssetId ? {} : { logoAssetId: 1 }),
              ...(resubmit ? { statusReason: 1 } : {}),
            },
            $inc: { version: 1 },
          },
          { session },
        );
        if (res.matchedCount === 0)
          throw new DomainError(
            'STATE_CONFLICT',
            'Your profile was changed elsewhere. Reload and try again.',
          );
        await this.audit.record(
          {
            actor: actorFromUser(user),
            action: resubmit ? 'advertiser.resubmit' : 'advertiser.update',
            entityType: 'Advertiser',
            entityId: before._id.toHexString(),
            before: { companyName: before.companyName, status: before.status },
            after: { companyName: input.companyName },
            context: ctx,
          },
          session,
        );
        if (resubmit)
          await this.notifications.request(
            {
              eventType: 'advertiser.registered',
              priority: 'NORMAL',
              recipients: reviewers.map((userId) => ({ userId })),
              data: {
                advertiserNo: before.advertiserNo,
                name: input.companyName,
                id: before._id.toHexString(),
              },
            },
            session,
          );
      });
    } catch (err) {
      if ((err as { code?: number }).code === 11000)
        throw new DomainError(
          'ADVERTISER_PROFILE_EXISTS',
          'An advertiser with this GSTIN is already registered.',
          [{ field: 'gstin' }],
        );
      throw err;
    }
    return this.view(await this.getDoc(before._id));
  }

  /* ---------------------------------------------------------------- staff */

  async list(q: AdvertiserListQuery): Promise<{ items: AdvertiserView[]; meta: PageMeta }> {
    const filter: FilterQuery<AdvertiserDoc> = {};
    if (q.status) filter.status = q.status;
    if (q.search) {
      const text = containsText(q.search);
      filter.$or = [{ companyName: text }, { brandName: text }, { advertiserNo: text }, { email: text }];
    }
    const { docs, meta } = await findPage(this.advertisers, filter, q);
    return { items: await this.views(docs), meta };
  }

  async act(
    id: string,
    action: AdvertiserAction,
    reason: string | undefined,
    user: AuthUser,
    ctx: AuditContext,
  ): Promise<AdvertiserView> {
    const before = await this.getDoc(id);
    const next = advertiserNextStatus(before.status, action);
    const members = await this.memberIds(before._id.toHexString());
    await this.txn.run(async (session) => {
      const res = await this.advertisers.updateOne(
        { _id: before._id, version: before.version, status: before.status },
        {
          $set: {
            status: next,
            reviewedBy: new Types.ObjectId(user.id),
            reviewedAt: new Date(),
            ...(reason ? { statusReason: reason } : {}),
          },
          ...(reason ? {} : { $unset: { statusReason: 1 } }),
          $inc: { version: 1 },
        },
        { session },
      );
      if (res.matchedCount === 0)
        throw new DomainError(
          'STATE_CONFLICT',
          'This advertiser was changed by someone else. Reload and retry.',
        );
      await this.audit.record(
        {
          actor: actorFromUser(user),
          action: `advertiser.${action}`,
          entityType: 'Advertiser',
          entityId: id,
          before: { status: before.status },
          after: { status: next, ...(reason ? { reason } : {}) },
          context: ctx,
        },
        session,
      );
      await this.notifications.request(
        {
          eventType: ADVERTISER_EVENTS[action],
          priority: 'NORMAL',
          recipients: members.map((userId) => ({ userId })),
          data: { name: before.companyName, reason: reason ?? '' },
        },
        session,
      );
    });
    return this.view(await this.getDoc(id));
  }

  /** First paid campaign: APPROVED → ACTIVE (FR-ADV-02). */
  async markActive(advertiserId: Types.ObjectId, session: ClientSession): Promise<void> {
    await this.advertisers.updateOne(
      { _id: advertiserId, status: 'APPROVED' },
      { $set: { status: 'ACTIVE' }, $inc: { version: 1 } },
      { session },
    );
  }

  /** Campaigns can only be submitted or paid for by approved or active advertisers (FR-ADV-02). */
  assertCanTransact(a: AdvertiserDoc): void {
    if (!ADVERTISER_CAN_SUBMIT.includes(a.status))
      throw new DomainError(
        'ADVERTISER_NOT_APPROVED',
        a.status === 'PENDING'
          ? 'Your advertiser account is waiting for approval. You can prepare campaigns meanwhile.'
          : a.status === 'SUSPENDED'
            ? 'This advertiser account is suspended.'
            : 'Your advertiser registration was not approved. Update your profile to apply again.',
      );
  }

  async memberIds(advertiserId: string): Promise<string[]> {
    const [admins, users] = await Promise.all([
      this.roles.userIdsInScope('ADVERTISER_ADMIN', { advertiserId }),
      this.roles.userIdsInScope('ADVERTISER_USER', { advertiserId }),
    ]);
    return [...new Set([...admins, ...users])];
  }

  async billingMemberIds(advertiserId: string): Promise<string[]> {
    return this.roles.userIdsInScope('ADVERTISER_ADMIN', { advertiserId });
  }

  /** Staff who review advertisers and campaigns. */
  async reviewerIds(): Promise<string[]> {
    const ids = await Promise.all(['AD_ADMIN', 'SUPER_ADMIN'].map((r) => this.roles.userIdsWithRole(r)));
    return [...new Set(ids.flat().map(String))];
  }

  /** Advertisers finish only their own uploads (others' ids look like unknown files). */
  async assertOwnUpload(assetId: string, user: AuthUser): Promise<void> {
    const asset = Types.ObjectId.isValid(assetId)
      ? await this.assets.findById(assetId).lean<AdAssetDoc>().exec()
      : null;
    if (!asset || asset.uploadedBy.toHexString() !== user.id) throw new NotFoundError('Image', assetId);
  }

  async getDoc(id: string | Types.ObjectId, session?: ClientSession): Promise<AdvertiserDoc> {
    if (!Types.ObjectId.isValid(String(id))) throw new NotFoundError('Advertiser', String(id));
    const doc = await this.advertisers.findById(id, undefined, { session }).lean<AdvertiserDoc>().exec();
    if (!doc) throw new NotFoundError('Advertiser', String(id));
    return doc;
  }

  async namesByIds(ids: Types.ObjectId[]): Promise<Map<string, string>> {
    const docs = await this.advertisers
      .find({ _id: { $in: ids } }, { companyName: 1, brandName: 1 })
      .lean<Pick<AdvertiserDoc, '_id' | 'companyName' | 'brandName'>[]>()
      .exec();
    return new Map(docs.map((d) => [d._id.toHexString(), d.brandName || d.companyName]));
  }

  async view(doc: AdvertiserDoc): Promise<AdvertiserView> {
    const [v] = await this.views([doc]);
    return v!;
  }

  async views(docs: AdvertiserDoc[]): Promise<AdvertiserView[]> {
    const catIds = [...new Set(docs.flatMap((d) => d.categoryIds.map(String)))];
    const [cats, users] = await Promise.all([
      this.categories
        .find({ _id: { $in: catIds.map((c) => new Types.ObjectId(c)) } })
        .lean<AdProductCategoryDoc[]>()
        .exec(),
      this.users.findByIds([...new Set(docs.map((d) => d.primaryUserId.toHexString()))]),
    ]);
    const catName = new Map(cats.map((c) => [c._id.toHexString(), c.name]));
    const mobile = new Map(users.map((u) => [u._id.toHexString(), u.mobile]));
    return docs.map((d) => ({
      id: d._id.toHexString(),
      advertiserNo: d.advertiserNo,
      companyName: d.companyName,
      brandName: d.brandName,
      contactPerson: d.contactPerson,
      ...(d.designation ? { designation: d.designation } : {}),
      ...(mobile.get(d.primaryUserId.toHexString())
        ? { mobile: mobile.get(d.primaryUserId.toHexString())! }
        : {}),
      email: d.email,
      ...(d.website ? { website: d.website } : {}),
      ...(d.gstin ? { gstin: d.gstin } : {}),
      address: d.address,
      categories: d.categoryIds.map((c) => ({ id: String(c), name: catName.get(String(c)) ?? 'Unknown' })),
      description: d.description,
      ...(d.logoAssetId ? { logoAssetId: d.logoAssetId.toHexString() } : {}),
      logoUrl: d.logoAssetId ? adCreativeUrl(d.logoAssetId.toHexString()) : null,
      status: d.status,
      ...(d.statusReason ? { statusReason: d.statusReason } : {}),
      ...(d.reviewedAt ? { reviewedAt: d.reviewedAt.toISOString() } : {}),
      createdAt: d.createdAt.toISOString(),
      updatedAt: d.updatedAt.toISOString(),
      version: d.version,
    }));
  }

  private fields(input: AdvertiserProfileInput): Partial<AdvertiserDoc> {
    return {
      companyName: input.companyName,
      brandName: input.brandName,
      contactPerson: input.contactPerson,
      ...(input.designation ? { designation: input.designation } : {}),
      email: input.email,
      ...(input.website ? { website: input.website } : {}),
      ...(input.gstin ? { gstin: input.gstin } : {}),
      address: input.address,
      categoryIds: input.categoryIds.map((c) => new Types.ObjectId(c)),
      description: input.description,
      ...(input.logoAssetId ? { logoAssetId: new Types.ObjectId(input.logoAssetId) } : {}),
    };
  }

  private async checkReferences(input: AdvertiserProfileInput, user: AuthUser): Promise<void> {
    const found = await this.categories.countDocuments({
      _id: { $in: input.categoryIds.map((c) => new Types.ObjectId(c)) },
      active: true,
    });
    if (found !== input.categoryIds.length)
      throw new DomainError('VALIDATION_FAILED', 'Choose product categories from the list.', [
        { field: 'categoryIds' },
      ]);
    if (input.logoAssetId) {
      const logo = await this.assets.findById(input.logoAssetId).lean<AdAssetDoc>().exec();
      if (!logo || logo.status !== 'READY' || logo.uploadedBy.toHexString() !== user.id)
        throw new DomainError('AD_INVALID_CREATIVE', 'Upload the logo again.', [{ field: 'logoAssetId' }]);
    }
  }
}

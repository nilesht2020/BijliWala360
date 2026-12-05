import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type ClientSession, type FilterQuery, type Model } from 'mongoose';
import {
  ADV_CAMPAIGN_EDITABLE,
  ADV_CAMPAIGN_HOLDING,
  ADV_CAMPAIGN_PAYABLE,
  adCreativeUrl,
  advCampaignPrice,
  advCampaignSpend,
  ctrPercent,
  inclusiveDays,
  type AdDevice,
  type AdTargeting,
  type AdvCampaignAdminActionInput,
  type AdvCampaignInput,
  type AdvCampaignListQuery,
  type AdvCampaignOwnerAction,
  type AdvCampaignStatsView,
  type AdvCampaignStatus,
  type AdvCampaignView,
  type AdvertiserDashboardView,
  type PageMeta,
} from '@bijliwala/contracts';
import {
  actorFromUser,
  AuditService,
  type AuditActor,
  type AuditContext,
} from '../../../core/audit/audit.service';
import type { AuthUser } from '../../../core/auth/auth.types';
import { BusinessConfigService } from '../../../core/business-config/business-config.service';
import { addDays, containsText, findPage, todayIn } from '../../../core/database/query';
import { SequenceService } from '../../../core/database/sequence.service';
import { TransactionRunner } from '../../../core/database/transaction-runner';
import { DomainError, NotFoundError } from '../../../core/errors/domain-error';
import { NotificationsService } from '../../notifications/notifications.service';
import { toSnapshotView } from '../campaigns.service';
import { packageMismatchError, placementsOutsidePackage } from '../domain/packages';
import { AdPackagesService } from '../packages.service';
import {
  AD_ASSET_MODEL,
  AD_CAMPAIGN_MODEL,
  AD_DAILY_STATS_MODEL,
  AD_MODEL,
  AD_PLACEMENT_MODEL,
  type AdAssetDoc,
  type AdCampaignDoc,
  type AdDailyStatsDoc,
  type AdDoc,
  type AdPlacementDoc,
} from '../schemas';
import { AdServingCache } from '../serving-cache';
import { AdvertisersService, requireAdvertiserId } from './advertisers.service';
import { advTransition, datesBetween, type AdvEvent } from './domain';
import { AdInventoryService, unavailableError, type Slot } from './inventory.service';
import { ADV_CAMPAIGN_MODEL, AD_PAYMENT_MODEL, type AdPaymentDoc, type AdvCampaignDoc } from './schemas';

/** A payment the browser has confirmed keeps the reservation alive this long past the due time. */
const CONFIRMATION_GRACE_MS = 60 * 60 * 1000;

type Side = 'ADVERTISER' | 'STAFF' | 'SYSTEM';

/** IST midnight at the start of a calendar day. */
function istStart(date: string): Date {
  return new Date(`${date}T00:00:00+05:30`);
}

function slotsOf(
  c: Pick<AdvCampaignDoc, 'placementIds' | 'startDate' | 'endDate'>,
  fromDate?: string,
): Slot[] {
  const start = fromDate && fromDate > c.startDate ? fromDate : c.startDate;
  if (start > c.endDate) return [];
  const days = datesBetween(start, c.endDate);
  return c.placementIds.flatMap((placementId) => days.map((date) => ({ placementId, date })));
}

/**
 * Advertiser campaigns (FR-CAMP-01..07). The advertiser builds and submits a campaign, staff review
 * it (`ad.approve`), approval reserves the placement days, a verified payment schedules it and
 * creates the ad-engine campaign and ads, and the scheduler moves it live and expires it.
 */
@Injectable()
export class AdvCampaignsService {
  private readonly logger = new Logger(AdvCampaignsService.name);

  constructor(
    @InjectModel(ADV_CAMPAIGN_MODEL) private readonly campaigns: Model<AdvCampaignDoc>,
    @InjectModel(AD_PAYMENT_MODEL) private readonly payments: Model<AdPaymentDoc>,
    @InjectModel(AD_ASSET_MODEL) private readonly assets: Model<AdAssetDoc>,
    @InjectModel(AD_PLACEMENT_MODEL) private readonly placements: Model<AdPlacementDoc>,
    @InjectModel(AD_CAMPAIGN_MODEL) private readonly adCampaigns: Model<AdCampaignDoc>,
    @InjectModel(AD_MODEL) private readonly ads: Model<AdDoc>,
    @InjectModel(AD_DAILY_STATS_MODEL) private readonly stats: Model<AdDailyStatsDoc>,
    private readonly advertisers: AdvertisersService,
    private readonly inventory: AdInventoryService,
    private readonly packages: AdPackagesService,
    private readonly notifications: NotificationsService,
    private readonly servingCache: AdServingCache,
    private readonly sequences: SequenceService,
    private readonly config: BusinessConfigService,
    private readonly txn: TransactionRunner,
    private readonly audit: AuditService,
  ) {}

  /* ================================================================ advertiser side */

  async create(user: AuthUser, input: AdvCampaignInput, ctx: AuditContext): Promise<AdvCampaignView> {
    const advertiser = await this.advertisers.getMine(user);
    if (advertiser.status === 'SUSPENDED' || advertiser.status === 'REJECTED')
      this.advertisers.assertCanTransact(advertiser);
    const fields = await this.prepare(input, advertiser._id.toHexString());
    const prefix = await this.config.get('ads.marketplace.campaignPrefix');
    const id = await this.txn.run(async (session) => {
      const campaignNo = await this.sequences.formatted('advertiserCampaign', prefix, 6, session);
      const [doc] = await this.campaigns.create(
        [
          {
            campaignNo,
            advertiserId: advertiser._id,
            ...fields,
            status: 'DRAFT',
            history: [
              {
                status: 'DRAFT',
                at: new Date(),
                byUserId: new Types.ObjectId(user.id),
                bySide: 'ADVERTISER',
              },
            ],
            reserved: [],
            reservedExclusive: false,
            adIds: [],
            createdBy: new Types.ObjectId(user.id),
            deletedAt: null,
            version: 0,
          },
        ],
        { session },
      );
      const created = doc as unknown as { _id: Types.ObjectId };
      await this.audit.record(
        {
          actor: actorFromUser(user),
          action: 'advertiser_campaign.create',
          entityType: 'AdvertiserCampaign',
          entityId: created._id.toHexString(),
          after: { name: input.name, packageCode: fields.packageSnapshot.code },
          context: ctx,
        },
        session,
      );
      return created._id.toHexString();
    });
    return this.view(await this.getDoc(id));
  }

  async update(
    user: AuthUser,
    id: string,
    input: AdvCampaignInput,
    expectedVersion: number | undefined,
    ctx: AuditContext,
  ): Promise<AdvCampaignView> {
    const before = await this.getMine(user, id);
    if (!ADV_CAMPAIGN_EDITABLE.includes(before.status))
      throw new DomainError(
        'AD_NOT_EDITABLE',
        'Only draft campaigns, or campaigns sent back for changes, can be edited.',
      );
    if (expectedVersion !== undefined && expectedVersion !== before.version) throw versionConflict();
    const fields = await this.prepare(input, before.advertiserId.toHexString());
    const res = await this.campaigns.updateOne(
      { _id: before._id, version: before.version, status: before.status },
      {
        $set: { ...fields, updatedBy: new Types.ObjectId(user.id) },
        $unset: { ...(fields.budgetPaise === undefined ? { budgetPaise: 1 } : {}) },
        $inc: { version: 1 },
      },
    );
    if (res.matchedCount === 0) throw versionConflict();
    await this.audit.record({
      actor: actorFromUser(user),
      action: 'advertiser_campaign.update',
      entityType: 'AdvertiserCampaign',
      entityId: id,
      before: { name: before.name, startDate: before.startDate, endDate: before.endDate },
      after: { name: input.name, startDate: input.startDate, endDate: input.endDate },
      context: ctx,
    });
    return this.view(await this.getDoc(id));
  }

  async remove(user: AuthUser, id: string, ctx: AuditContext): Promise<void> {
    const before = await this.getMine(user, id);
    if (!['DRAFT', 'CHANGES_REQUIRED', 'REJECTED'].includes(before.status))
      throw new DomainError(
        'AD_CAMPAIGN_NOT_DELETABLE',
        'Only draft, returned or rejected campaigns can be deleted.',
      );
    const res = await this.campaigns.updateOne(
      { _id: before._id, version: before.version, status: before.status },
      { $set: { deletedAt: new Date() }, $inc: { version: 1 } },
    );
    if (res.matchedCount === 0) throw versionConflict();
    await this.audit.record({
      actor: actorFromUser(user),
      action: 'advertiser_campaign.delete',
      entityType: 'AdvertiserCampaign',
      entityId: id,
      before: { status: before.status },
      context: ctx,
    });
  }

  async ownerAction(
    user: AuthUser,
    id: string,
    action: AdvCampaignOwnerAction,
    ctx: AuditContext,
  ): Promise<AdvCampaignView> {
    const c = await this.getMine(user, id);
    if (action === 'submit') await this.submit(c, user, ctx);
    else await this.operate(c, action, 'ADVERTISER', actorFromUser(user), user.id, undefined, ctx);
    return this.view(await this.getDoc(id));
  }

  async listMine(
    user: AuthUser,
    q: AdvCampaignListQuery,
  ): Promise<{ items: AdvCampaignView[]; meta: PageMeta }> {
    return this.list({ ...q, advertiserId: requireAdvertiserId(user) });
  }

  async getMine(user: AuthUser, id: string): Promise<AdvCampaignDoc> {
    const c = await this.getDoc(id);
    if (c.advertiserId.toHexString() !== requireAdvertiserId(user)) throw new NotFoundError('Campaign', id);
    return c;
  }

  async dashboard(user: AuthUser): Promise<AdvertiserDashboardView> {
    const advertiserId = requireAdvertiserId(user);
    const advertiser = await this.advertisers.getDoc(advertiserId);
    const docs = await this.campaigns
      .find({ advertiserId: advertiser._id, deletedAt: null })
      .lean<AdvCampaignDoc[]>()
      .exec();
    const campaigns: AdvertiserDashboardView['campaigns'] = {};
    for (const d of docs) campaigns[d.status] = (campaigns[d.status] ?? 0) + 1;
    const adCampaignIds = docs.flatMap((d) => (d.adCampaignId ? [d.adCampaignId] : []));
    const metrics = await this.metricsBy(adCampaignIds);
    let impressions = 0;
    let clicks = 0;
    let spendPaise = 0;
    for (const d of docs) {
      if (!d.adCampaignId || !d.price) continue;
      const m = metrics.get(d.adCampaignId.toHexString()) ?? { impressions: 0, clicks: 0 };
      impressions += m.impressions;
      clicks += m.clicks;
      spendPaise += advCampaignSpend(d.packageSnapshot, d.price.subtotalPaise, m);
    }
    return {
      advertiser: {
        id: advertiserId,
        companyName: advertiser.companyName,
        brandName: advertiser.brandName,
        status: advertiser.status,
        ...(advertiser.statusReason ? { statusReason: advertiser.statusReason } : {}),
      },
      campaigns,
      totals: { impressions, clicks, ctr: ctrPercent(clicks, impressions), spendPaise },
      awaitingPayment: docs
        .filter((d) => ADV_CAMPAIGN_PAYABLE.includes(d.status))
        .map((d) => ({
          id: d._id.toHexString(),
          campaignNo: d.campaignNo,
          name: d.name,
          ...(d.paymentDueAt ? { paymentDueAt: d.paymentDueAt.toISOString() } : {}),
          totalPaise: d.price?.totalPaise ?? 0,
        })),
    };
  }

  /* ================================================================ staff side */

  async list(q: AdvCampaignListQuery): Promise<{ items: AdvCampaignView[]; meta: PageMeta }> {
    const filter: FilterQuery<AdvCampaignDoc> = { deletedAt: null };
    if (q.status) filter.status = q.status;
    if (q.advertiserId) filter.advertiserId = new Types.ObjectId(q.advertiserId);
    if (q.search) {
      const text = containsText(q.search);
      filter.$or = [{ name: text }, { campaignNo: text }];
    }
    const { docs, meta } = await findPage(this.campaigns, filter, q);
    return { items: await this.views(docs), meta };
  }

  async adminAction(
    user: AuthUser,
    id: string,
    input: AdvCampaignAdminActionInput,
    ctx: AuditContext,
  ): Promise<AdvCampaignView> {
    const c = await this.getDoc(id);
    const actor = actorFromUser(user);
    switch (input.action) {
      case 'start_review':
        await this.transition(c, 'start_review', 'STAFF', actor, user.id, input.note, ctx);
        break;
      case 'approve':
        await this.approve(c, user, input.note, ctx);
        break;
      case 'request_changes':
      case 'reject': {
        const members = await this.advertisers.memberIds(c.advertiserId.toHexString());
        await this.transition(c, input.action, 'STAFF', actor, user.id, input.note, ctx, async (session) => {
          if (c.reserved.length) await this.inventory.release(c.reserved, c.reservedExclusive, session);
          await this.notifications.request(
            {
              eventType: input.action === 'reject' ? 'ad_campaign.rejected' : 'ad_campaign.changes_required',
              priority: 'NORMAL',
              recipients: members.map((userId) => ({ userId })),
              data: {
                campaignNo: c.campaignNo,
                name: c.name,
                reason: input.note ?? '',
                id: c._id.toHexString(),
              },
            },
            session,
          );
          return { reserved: [], reservedExclusive: false, reviewNote: input.note };
        });
        break;
      }
      default:
        await this.operate(c, input.action, 'STAFF', actor, user.id, input.note, ctx);
    }
    return this.view(await this.getDoc(id));
  }

  /* ================================================================ lifecycle */

  private async submit(c: AdvCampaignDoc, user: AuthUser, ctx: AuditContext): Promise<void> {
    const advertiser = await this.advertisers.getDoc(c.advertiserId);
    this.advertisers.assertCanTransact(advertiser);
    const [lead, maxDays] = await Promise.all([
      this.config.get('ads.marketplace.minLeadDays'),
      this.config.get('ads.marketplace.maxDurationDays'),
    ]);
    const earliest = addDays(todayIn(), lead);
    if (c.startDate < earliest)
      throw new DomainError('VALIDATION_FAILED', `The campaign can start on ${earliest} at the earliest.`, [
        { field: 'startDate' },
      ]);
    if (inclusiveDays(c.startDate, c.endDate) > maxDays)
      throw new DomainError('VALIDATION_FAILED', `A campaign can run for at most ${maxDays} days.`, [
        { field: 'endDate' },
      ]);
    // Terms are refreshed at submission: the price the advertiser pays is the one shown now.
    const snapshot = await this.packages.snapshotFor(c.packageSnapshot.packageId.toHexString(), c.startDate);
    const outside = placementsOutsidePackage(snapshot, c.placementIds);
    if (outside.length) throw packageMismatchError(snapshot.name, outside);
    const price = priceOrThrow(snapshot, c.startDate, c.endDate, c.budgetPaise);
    const full = await this.inventory.unavailable(slotsOf(c), !!snapshot.exclusive);
    if (full.length) throw unavailableError(full);
    const reviewers = await this.advertisers.reviewerIds();
    await this.transition(
      c,
      'submit',
      'ADVERTISER',
      actorFromUser(user),
      user.id,
      undefined,
      ctx,
      async (session) => {
        await this.notifications.request(
          {
            eventType: 'ad_campaign.submitted',
            priority: 'NORMAL',
            recipients: reviewers.map((userId) => ({ userId })),
            data: {
              campaignNo: c.campaignNo,
              name: c.name,
              advertiser: advertiser.companyName,
              id: c._id.toHexString(),
            },
          },
          session,
        );
        return { packageSnapshot: snapshot, price };
      },
    );
  }

  private async approve(
    c: AdvCampaignDoc,
    user: AuthUser,
    note: string | undefined,
    ctx: AuditContext,
  ): Promise<void> {
    const advertiser = await this.advertisers.getDoc(c.advertiserId);
    this.advertisers.assertCanTransact(advertiser);
    if (c.startDate < todayIn())
      throw new DomainError(
        'VALIDATION_FAILED',
        'The start date has passed. Ask the advertiser to change the dates.',
        [{ field: 'startDate' }],
      );
    const holdHours = await this.config.get('ads.marketplace.paymentHoldHours');
    const members = await this.advertisers.billingMemberIds(c.advertiserId.toHexString());
    const exclusive = !!c.packageSnapshot.exclusive;
    const slots = slotsOf(c);
    const paymentDueAt = new Date(Date.now() + holdHours * 60 * 60 * 1000);
    await this.transition(c, 'approve', 'STAFF', actorFromUser(user), user.id, note, ctx, async (session) => {
      await this.inventory.reserve(slots, exclusive, session);
      await this.notifications.request(
        {
          eventType: 'ad_campaign.approved',
          priority: 'CRITICAL',
          recipients: members.map((userId) => ({ userId })),
          data: {
            campaignNo: c.campaignNo,
            name: c.name,
            amount: ((c.price?.totalPaise ?? 0) / 100).toFixed(2),
            due: paymentDueAt.toISOString().slice(0, 16).replace('T', ' '),
            id: c._id.toHexString(),
          },
        },
        session,
      );
      return { reserved: slots, reservedExclusive: exclusive, paymentDueAt, reviewNote: note };
    });
  }

  /** Pause, resume and stop: shared by the advertiser (pause/resume) and staff (`ad.publish`). */
  private async operate(
    c: AdvCampaignDoc,
    action: 'pause' | 'resume' | 'stop',
    side: Side,
    actor: AuditActor,
    userId: string | undefined,
    note: string | undefined,
    ctx?: AuditContext,
  ): Promise<void> {
    const today = todayIn();
    if (action === 'resume' && c.endDate < today)
      throw new DomainError('INVALID_STATE_TRANSITION', 'The campaign has already ended.');
    const engineStatus = action === 'pause' ? 'PAUSED' : action === 'resume' ? 'ACTIVE' : 'ENDED';
    const members = side === 'STAFF' ? await this.advertisers.memberIds(c.advertiserId.toHexString()) : [];
    await this.transition(c, action, side, actor, userId, note, ctx, async (session) => {
      if (c.adCampaignId)
        await this.adCampaigns.updateOne(
          { _id: c.adCampaignId },
          { $set: { status: engineStatus }, $inc: { version: 1 } },
          { session },
        );
      const extra: Partial<AdvCampaignDoc> = {};
      if (action === 'stop') {
        // Today's booking was used; later days go back on sale.
        const future = c.reserved.filter((s) => s.date > today);
        await this.inventory.release(future, c.reservedExclusive, session);
        extra.reserved = c.reserved.filter((s) => s.date <= today);
        extra.reviewNote = note;
      }
      if (members.length)
        await this.notifications.request(
          {
            eventType: `ad_campaign.${action === 'stop' ? 'stopped' : action === 'pause' ? 'paused' : 'resumed'}`,
            priority: 'NORMAL',
            recipients: members.map((u) => ({ userId: u })),
            data: { campaignNo: c.campaignNo, name: c.name, reason: note ?? '', id: c._id.toHexString() },
          },
          session,
        );
      return extra;
    });
    await this.servingCache.invalidate();
  }

  /**
   * The one place a campaign changes status: a conditional update on (status, version), a history
   * entry and an audit row, plus whatever the step adds, all in one transaction.
   */
  private async transition(
    c: AdvCampaignDoc,
    event: AdvEvent,
    side: Side,
    actor: AuditActor,
    userId: string | undefined,
    note: string | undefined,
    ctx: AuditContext | undefined,
    extra?: (session: ClientSession) => Promise<Partial<AdvCampaignDoc>>,
    outer?: ClientSession,
  ): Promise<AdvCampaignStatus> {
    const next = advTransition(c.status, event, {
      startDate: c.startDate,
      today: todayIn(),
      wentLive: c.history.some((h) => h.status === 'ACTIVE'),
    });
    const work = async (session: ClientSession) => {
      const more = extra ? await extra(session) : {};
      const res = await this.campaigns.updateOne(
        { _id: c._id, status: c.status, version: c.version, deletedAt: null },
        {
          $set: { ...more, status: next },
          $push: {
            history: {
              status: next,
              at: new Date(),
              bySide: side,
              ...(userId ? { byUserId: new Types.ObjectId(userId) } : {}),
              ...(note ? { note } : {}),
            },
          },
          $inc: { version: 1 },
        },
        { session },
      );
      if (res.matchedCount === 0) throw versionConflict();
      await this.audit.record(
        {
          actor,
          action: `advertiser_campaign.${event}`,
          entityType: 'AdvertiserCampaign',
          entityId: c._id.toHexString(),
          before: { status: c.status },
          after: { status: next, ...(note ? { note } : {}) },
          ...(ctx ? { context: ctx } : {}),
        },
        session,
      );
    };
    if (outer) await work(outer);
    else await this.txn.run(work);
    return next;
  }

  /** Payment started: APPROVED → PAYMENT_PENDING (already pending is fine). */
  async payable(id: Types.ObjectId | string): Promise<AdvCampaignDoc> {
    const c = await this.getDoc(id);
    if (!ADV_CAMPAIGN_PAYABLE.includes(c.status) || !c.price)
      throw new DomainError('AD_CAMPAIGN_NOT_PAYABLE', 'This campaign is not waiting for payment.');
    if (c.paymentDueAt && c.paymentDueAt.getTime() < Date.now())
      throw new DomainError('AD_CAMPAIGN_NOT_PAYABLE', 'The payment window for this campaign has passed.');
    return c;
  }

  async markPaymentStarted(c: AdvCampaignDoc, user: AuthUser): Promise<void> {
    if (c.status === 'APPROVED')
      await this.transition(
        c,
        'start_payment',
        'ADVERTISER',
        actorFromUser(user),
        user.id,
        undefined,
        undefined,
      );
  }

  /**
   * Verified payment (FR-CAMP-05), inside the payment transaction: schedules the campaign and
   * creates its ad-engine campaign and ads. Returns false when the campaign can no longer be paid
   * for (reservation lapsed, rejected): the payment is then flagged for refund.
   */
  async markPaid(campaignId: Types.ObjectId, session: ClientSession): Promise<boolean> {
    const c = await this.campaigns.findById(campaignId, undefined, { session }).lean<AdvCampaignDoc>().exec();
    if (!c || !ADV_CAMPAIGN_PAYABLE.includes(c.status) || c.deletedAt) return false;
    const advertiser = await this.advertisers.getDoc(c.advertiserId, session);
    const [adPrefix, campaignPrefix] = await Promise.all([
      this.config.get('ads.adPrefix'),
      this.config.get('ads.campaignPrefix'),
    ]);
    const assetIds = [
      c.creative.desktopAssetId,
      ...(c.creative.mobileAssetId ? [c.creative.mobileAssetId] : []),
    ];
    const assets = new Map(
      (
        await this.assets
          .find({ _id: { $in: assetIds } }, undefined, { session })
          .lean<AdAssetDoc[]>()
          .exec()
      ).map((a) => [a._id.toHexString(), a]),
    );
    const approval = [...c.history].reverse().find((h) => h.status === 'APPROVED');
    const engineCampaignId = new Types.ObjectId();
    const campaignNo = await this.sequences.formatted('adCampaign', campaignPrefix, 5, session);
    await this.adCampaigns.create(
      [
        {
          _id: engineCampaignId,
          campaignNo,
          campaignName: `${advertiser.brandName}: ${c.name}`,
          description: `Advertiser campaign ${c.campaignNo}`,
          startDate: c.startDate,
          endDate: c.endDate,
          status: 'ACTIVE',
          advertiserId: c.advertiserId,
          packageSnapshot: c.packageSnapshot,
          createdBy: c.createdBy,
          deletedAt: null,
          version: 0,
        },
      ],
      { session },
    );
    const adIds: Types.ObjectId[] = [];
    for (const variant of adVariants(c)) {
      const asset = assets.get(variant.assetId.toHexString());
      if (!asset || asset.status !== 'READY' || !asset.width || !asset.height) continue;
      const _id = new Types.ObjectId();
      const adNo = await this.sequences.formatted('ad', adPrefix, 6, session);
      await this.ads.create(
        [
          {
            _id,
            adNo,
            title: `${c.name}${variant.label}`,
            ...(c.creative.headline ? { description: c.creative.headline } : {}),
            advertiserName: advertiser.brandName,
            adType: 'IMAGE_BANNER',
            creative: {
              assetId: asset._id,
              altText: c.creative.altText,
              width: asset.width,
              height: asset.height,
              fileSize: asset.fileSize,
              mimeType: asset.mimeType,
            },
            destinationUrl: c.creative.destinationUrl,
            ...(c.creative.callToAction ? { callToAction: c.creative.callToAction } : {}),
            placementIds: c.placementIds,
            campaignId: engineCampaignId,
            targeting: variant.targeting,
            schedule: { startAt: istStart(c.startDate), endAt: istStart(addDays(c.endDate, 1)) },
            priority: 50,
            rotationWeight: 1,
            status: 'ACTIVE',
            approvalStatus: 'APPROVED',
            ...(approval?.byUserId ? { approvedBy: approval.byUserId, approvedAt: approval.at } : {}),
            createdBy: c.createdBy,
            deletedAt: null,
            version: 0,
          },
        ],
        { session },
      );
      adIds.push(_id);
    }
    await this.transition(
      c,
      'paid',
      'SYSTEM',
      { system: 'payment:advertising' },
      undefined,
      undefined,
      undefined,
      async () => ({ paidAt: new Date(), adCampaignId: engineCampaignId, adIds }),
      session,
    );
    await this.campaigns.updateOne({ _id: c._id }, { $unset: { paymentDueAt: 1 } }, { session });
    await this.advertisers.markActive(c.advertiserId, session);
    const members = await this.advertisers.memberIds(c.advertiserId.toHexString());
    await this.notifications.request(
      {
        eventType: 'ad_campaign.scheduled',
        priority: 'NORMAL',
        recipients: members.map((userId) => ({ userId })),
        data: { campaignNo: c.campaignNo, name: c.name, startDate: c.startDate, id: c._id.toHexString() },
      },
      session,
    );
    return true;
  }

  async afterPaid(): Promise<void> {
    await this.servingCache.invalidate();
  }

  /**
   * Scheduler (every minute): payment windows that lapsed, campaigns whose start date has come,
   * campaigns past their end date, and CPC / CPM campaigns that have spent their budget.
   */
  async tick(
    now = new Date(),
  ): Promise<{ lapsed: number; live: number; expired: number; exhausted: number }> {
    const today = todayIn('Asia/Kolkata', now);
    const system: AuditActor = { system: 'worker:ad-marketplace' };
    const out = { lapsed: 0, live: 0, expired: 0, exhausted: 0 };

    const lapsing = await this.campaigns
      .find({ status: { $in: ADV_CAMPAIGN_PAYABLE }, paymentDueAt: { $lt: now }, deletedAt: null })
      .lean<AdvCampaignDoc[]>()
      .exec();
    for (const c of lapsing) {
      const confirming = await this.payments.exists({
        campaignId: c._id,
        status: 'PENDING_CONFIRMATION',
        updatedAt: { $gt: new Date(now.getTime() - CONFIRMATION_GRACE_MS) },
      });
      if (confirming) continue;
      if (
        await this.systemStep(
          c,
          'lapse',
          system,
          'Payment was not received in time',
          'ad_campaign.lapsed',
          true,
        )
      )
        out.lapsed += 1;
    }

    const starting = await this.campaigns
      .find({ status: 'SCHEDULED', startDate: { $lte: today }, deletedAt: null })
      .lean<AdvCampaignDoc[]>()
      .exec();
    for (const c of starting)
      if (await this.systemStep(c, 'go_live', system, undefined, 'ad_campaign.live', false)) out.live += 1;

    const ending = await this.campaigns
      .find({ status: { $in: ['SCHEDULED', 'ACTIVE', 'PAUSED'] }, endDate: { $lt: today }, deletedAt: null })
      .lean<AdvCampaignDoc[]>()
      .exec();
    for (const c of ending)
      if (await this.systemStep(c, 'expire', system, undefined, 'ad_campaign.expired', false))
        out.expired += 1;

    const usage = await this.campaigns
      .find({
        status: { $in: ['ACTIVE', 'PAUSED'] },
        'packageSnapshot.pricingModel': { $in: ['CPC', 'CPM'] },
        adCampaignId: { $exists: true },
        deletedAt: null,
      })
      .lean<AdvCampaignDoc[]>()
      .exec();
    if (usage.length) {
      const metrics = await this.metricsBy(usage.map((c) => c.adCampaignId!));
      for (const c of usage) {
        const budget = c.price?.subtotalPaise ?? 0;
        const m = metrics.get(c.adCampaignId!.toHexString()) ?? { impressions: 0, clicks: 0 };
        if (budget > 0 && advCampaignSpend(c.packageSnapshot, budget, m) >= budget) {
          const future = c.reserved.filter((s) => s.date > today);
          if (
            await this.systemStep(
              c,
              'exhaust',
              system,
              'The budget has been spent',
              'ad_campaign.budget_exhausted',
              false,
              future,
            )
          )
            out.exhausted += 1;
        }
      }
    }
    if (out.lapsed + out.live + out.expired + out.exhausted > 0) {
      this.logger.log(`Advertiser campaigns: ${JSON.stringify(out)}`);
      await this.servingCache.invalidate();
    }
    return out;
  }

  private async systemStep(
    c: AdvCampaignDoc,
    event: 'lapse' | 'go_live' | 'expire' | 'exhaust',
    actor: AuditActor,
    note: string | undefined,
    eventType: string,
    releaseAll: boolean,
    releaseSome?: Slot[],
  ): Promise<boolean> {
    const members = await this.advertisers.memberIds(c.advertiserId.toHexString());
    try {
      await this.transition(c, event, 'SYSTEM', actor, undefined, note, undefined, async (session) => {
        const extra: Partial<AdvCampaignDoc> = {};
        if (releaseAll && c.reserved.length) {
          await this.inventory.release(c.reserved, c.reservedExclusive, session);
          extra.reserved = [];
        }
        if (releaseSome?.length) {
          await this.inventory.release(releaseSome, c.reservedExclusive, session);
          const gone = new Set(releaseSome.map((s) => `${s.placementId}|${s.date}`));
          extra.reserved = c.reserved.filter((s) => !gone.has(`${s.placementId}|${s.date}`));
        }
        if ((event === 'expire' || event === 'exhaust') && c.adCampaignId)
          await this.adCampaigns.updateOne(
            { _id: c.adCampaignId, status: { $ne: 'ENDED' } },
            { $set: { status: 'ENDED' }, $inc: { version: 1 } },
            { session },
          );
        if (event === 'lapse') extra.reviewNote = note;
        await this.notifications.request(
          {
            eventType,
            priority: 'NORMAL',
            recipients: members.map((userId) => ({ userId })),
            data: { campaignNo: c.campaignNo, name: c.name, id: c._id.toHexString(), endDate: c.endDate },
          },
          session,
        );
        return extra;
      });
      return true;
    } catch (err) {
      if (err instanceof DomainError) return false; // changed concurrently; the next tick sees the new state
      throw err;
    }
  }

  /* ================================================================ analytics (FR-ADD-05) */

  async statsFor(c: AdvCampaignDoc): Promise<AdvCampaignStatsView> {
    const range = { from: c.startDate, to: c.endDate };
    const empty = { impressions: 0, clicks: 0, ctr: 0 };
    const budget = c.price?.subtotalPaise ?? 0;
    const usage = c.packageSnapshot.pricingModel === 'CPC' || c.packageSnapshot.pricingModel === 'CPM';
    if (!c.adCampaignId)
      return {
        campaignId: c._id.toHexString(),
        range,
        totals: { ...empty, spendPaise: 0, remainingPaise: usage ? budget : null },
        daily: [],
        byPlacement: [],
        byDevice: [],
        hasEvents: false,
      };
    const rows = await this.stats.find({ campaignId: c.adCampaignId }).lean<AdDailyStatsDoc[]>().exec();
    const group = <K extends string>(key: (r: AdDailyStatsDoc) => K) => {
      const map = new Map<K, { impressions: number; clicks: number }>();
      for (const r of rows) {
        const k = key(r);
        const m = map.get(k) ?? { impressions: 0, clicks: 0 };
        m.impressions += r.impressions;
        m.clicks += r.clicks;
        map.set(k, m);
      }
      return [...map.entries()].map(([k, m]) => ({ k, ...m, ctr: ctrPercent(m.clicks, m.impressions) }));
    };
    const impressions = rows.reduce((a, r) => a + r.impressions, 0);
    const clicks = rows.reduce((a, r) => a + r.clicks, 0);
    const spendPaise = c.paidAt ? advCampaignSpend(c.packageSnapshot, budget, { impressions, clicks }) : 0;
    return {
      campaignId: c._id.toHexString(),
      range,
      totals: {
        impressions,
        clicks,
        ctr: ctrPercent(clicks, impressions),
        spendPaise,
        remainingPaise: usage ? Math.max(0, budget - spendPaise) : null,
      },
      daily: group((r) => r.date)
        .sort((a, b) => a.k.localeCompare(b.k))
        .map(({ k, ...m }) => ({ date: k, ...m })),
      byPlacement: group((r) => r.placementId).map(({ k, ...m }) => ({ placementId: k, ...m })),
      byDevice: group((r) => r.device).map(({ k, ...m }) => ({ device: k as AdDevice, ...m })),
      hasEvents: rows.length > 0,
    };
  }

  private async metricsBy(
    ids: Types.ObjectId[],
  ): Promise<Map<string, { impressions: number; clicks: number }>> {
    if (ids.length === 0) return new Map();
    const rows = await this.stats
      .aggregate<{
        _id: Types.ObjectId;
        impressions: number;
        clicks: number;
      }>([
        { $match: { campaignId: { $in: ids } } },
        {
          $group: { _id: '$campaignId', impressions: { $sum: '$impressions' }, clicks: { $sum: '$clicks' } },
        },
      ])
      .exec();
    return new Map(rows.map((r) => [r._id.toHexString(), { impressions: r.impressions, clicks: r.clicks }]));
  }

  /* ================================================================ helpers */

  /** Validates an advertiser's campaign input against packages, placements and its own uploads. */
  private async prepare(
    input: AdvCampaignInput,
    advertiserId: string,
  ): Promise<
    Omit<
      AdvCampaignDoc,
      | '_id'
      | 'campaignNo'
      | 'advertiserId'
      | 'status'
      | 'history'
      | 'reserved'
      | 'reservedExclusive'
      | 'adIds'
      | 'createdBy'
      | 'deletedAt'
      | 'version'
      | 'createdAt'
      | 'updatedAt'
    >
  > {
    const maxDays = await this.config.get('ads.marketplace.maxDurationDays');
    if (inclusiveDays(input.startDate, input.endDate) > maxDays)
      throw new DomainError('VALIDATION_FAILED', `A campaign can run for at most ${maxDays} days.`, [
        { field: 'endDate' },
      ]);
    if (input.startDate < todayIn())
      throw new DomainError('VALIDATION_FAILED', 'The start date has passed.', [{ field: 'startDate' }]);
    const snapshot = await this.packages.snapshotFor(input.packageId, input.startDate);
    const outside = placementsOutsidePackage(snapshot, input.placementIds);
    if (outside.length) throw packageMismatchError(snapshot.name, outside);
    const price = priceOrThrow(snapshot, input.startDate, input.endDate, input.budgetPaise);
    const placements = await this.placements
      .find({ placementId: { $in: input.placementIds } })
      .lean<AdPlacementDoc[]>()
      .exec();
    const closed = placements.filter(
      (p) => p.status !== 'ACTIVE' || !p.allowedFormats.includes('IMAGE_BANNER'),
    );
    if (closed.length)
      throw new DomainError(
        'AD_PLACEMENT_FORMAT_MISMATCH',
        `These placements do not take banner ads right now: ${closed.map((p) => p.name).join(', ')}.`,
        [{ field: 'placementIds' }],
      );
    const members = new Set(await this.advertisers.memberIds(advertiserId));
    for (const [field, assetId] of [
      ['creative.desktopAssetId', input.creative.desktopAssetId],
      ['creative.mobileAssetId', input.creative.mobileAssetId],
    ] as const) {
      if (!assetId) continue;
      const asset = await this.assets.findById(assetId).lean<AdAssetDoc>().exec();
      if (!asset || asset.status !== 'READY' || !members.has(asset.uploadedBy.toHexString()))
        throw new DomainError('AD_INVALID_CREATIVE', 'Upload the image again; this one is not ready.', [
          { field },
        ]);
    }
    const usage = snapshot.pricingModel === 'CPC' || snapshot.pricingModel === 'CPM';
    return {
      name: input.name,
      objective: input.objective,
      placementIds: input.placementIds,
      startDate: input.startDate,
      endDate: input.endDate,
      targeting: { states: input.targeting.states, devices: input.targeting.devices },
      creative: {
        ...(input.creative.headline ? { headline: input.creative.headline } : {}),
        altText: input.creative.altText,
        desktopAssetId: new Types.ObjectId(input.creative.desktopAssetId),
        ...(input.creative.mobileAssetId
          ? { mobileAssetId: new Types.ObjectId(input.creative.mobileAssetId) }
          : {}),
        destinationUrl: input.creative.destinationUrl,
        ...(input.creative.callToAction ? { callToAction: input.creative.callToAction } : {}),
      },
      packageSnapshot: snapshot,
      ...(usage && input.budgetPaise ? { budgetPaise: input.budgetPaise } : {}),
      price,
    };
  }

  async getDoc(id: string | Types.ObjectId, session?: ClientSession): Promise<AdvCampaignDoc> {
    if (!Types.ObjectId.isValid(String(id))) throw new NotFoundError('Campaign', String(id));
    const doc = await this.campaigns
      .findOne({ _id: id, deletedAt: null }, undefined, { session })
      .lean<AdvCampaignDoc>()
      .exec();
    if (!doc) throw new NotFoundError('Campaign', String(id));
    return doc;
  }

  async view(doc: AdvCampaignDoc): Promise<AdvCampaignView> {
    const [v] = await this.views([doc]);
    return v!;
  }

  async views(docs: AdvCampaignDoc[]): Promise<AdvCampaignView[]> {
    const assetIds = docs.flatMap((d) => [
      d.creative.desktopAssetId,
      ...(d.creative.mobileAssetId ? [d.creative.mobileAssetId] : []),
    ]);
    const [assets, names] = await Promise.all([
      this.assets
        .find({ _id: { $in: assetIds } })
        .lean<AdAssetDoc[]>()
        .exec(),
      this.advertisers.namesByIds(
        [...new Set(docs.map((d) => d.advertiserId.toHexString()))].map((i) => new Types.ObjectId(i)),
      ),
    ]);
    const byId = new Map(assets.map((a) => [a._id.toHexString(), a]));
    const image = (id: Types.ObjectId) => {
      const a = byId.get(id.toHexString());
      return {
        assetId: id.toHexString(),
        url: a?.status === 'READY' ? adCreativeUrl(id.toHexString()) : null,
        width: a?.width ?? null,
        height: a?.height ?? null,
      };
    };
    return docs.map((d) => ({
      id: d._id.toHexString(),
      campaignNo: d.campaignNo,
      advertiserId: d.advertiserId.toHexString(),
      advertiserName: names.get(d.advertiserId.toHexString()) ?? '',
      name: d.name,
      objective: d.objective,
      placementIds: d.placementIds,
      startDate: d.startDate,
      endDate: d.endDate,
      targeting: { states: d.targeting?.states ?? [], devices: d.targeting?.devices ?? [] },
      creative: {
        ...(d.creative.headline ? { headline: d.creative.headline } : {}),
        altText: d.creative.altText,
        desktop: image(d.creative.desktopAssetId),
        ...(d.creative.mobileAssetId ? { mobile: image(d.creative.mobileAssetId) } : {}),
        destinationUrl: d.creative.destinationUrl,
        ...(d.creative.callToAction ? { callToAction: d.creative.callToAction } : {}),
      },
      package: toSnapshotView(d.packageSnapshot),
      ...(d.budgetPaise != null ? { budgetPaise: d.budgetPaise } : {}),
      price: d.price ?? null,
      status: d.status,
      ...(d.reviewNote ? { reviewNote: d.reviewNote } : {}),
      history: d.history.map((h) => ({
        status: h.status,
        at: h.at.toISOString(),
        bySide: h.bySide,
        ...(h.byUserId ? { byUserId: h.byUserId.toHexString() } : {}),
        ...(h.note ? { note: h.note } : {}),
      })),
      ...(d.paymentDueAt && ADV_CAMPAIGN_HOLDING.includes(d.status)
        ? { paymentDueAt: d.paymentDueAt.toISOString() }
        : {}),
      ...(d.paidAt ? { paidAt: d.paidAt.toISOString() } : {}),
      ...(d.adCampaignId ? { adCampaignId: d.adCampaignId.toHexString() } : {}),
      createdAt: d.createdAt.toISOString(),
      updatedAt: d.updatedAt.toISOString(),
      version: d.version,
    }));
  }
}

function versionConflict(): DomainError {
  return new DomainError('STATE_CONFLICT', 'This campaign was changed elsewhere. Reload and try again.');
}

function priceOrThrow(
  snapshot: Parameters<typeof advCampaignPrice>[0],
  startDate: string,
  endDate: string,
  budgetPaise: number | undefined,
): NonNullable<ReturnType<typeof advCampaignPrice>> {
  const price = advCampaignPrice(snapshot, startDate, endDate, budgetPaise);
  if (!price)
    throw new DomainError(
      'VALIDATION_FAILED',
      snapshot.minBudgetPaise
        ? `Enter a budget of at least ₹${(snapshot.minBudgetPaise / 100).toFixed(2)} for this package.`
        : 'Enter a budget for this package.',
      [{ field: 'budgetPaise' }],
    );
  return price;
}

/**
 * The ads a paid campaign becomes: one banner for every device, or a desktop/tablet banner plus a
 * mobile banner when a mobile image was given. Location and device choices become targeting rules.
 */
export function adVariants(
  c: Pick<AdvCampaignDoc, 'creative' | 'targeting'>,
): Array<{ assetId: Types.ObjectId; label: string; targeting: AdTargeting | null }> {
  const chosen = c.targeting?.devices ?? [];
  const states = c.targeting?.states ?? [];
  const rule = (devices: AdDevice[]): AdTargeting | null => {
    const conditions: AdTargeting['conditions'] = [];
    if (states.length) conditions.push({ field: 'state', operator: 'IN', value: states });
    if (devices.length) conditions.push({ field: 'deviceType', operator: 'IN', value: devices });
    return conditions.length ? { operator: 'AND', conditions, groups: [] } : null;
  };
  if (!c.creative.mobileAssetId)
    return [{ assetId: c.creative.desktopAssetId, label: '', targeting: rule(chosen) }];
  const pick = (base: AdDevice[]) => (chosen.length ? base.filter((d) => chosen.includes(d)) : base);
  const large = pick(['DESKTOP', 'TABLET']);
  const small = pick(['MOBILE']);
  return [
    ...(large.length
      ? [{ assetId: c.creative.desktopAssetId, label: ' (desktop)', targeting: rule(large) }]
      : []),
    ...(small.length
      ? [{ assetId: c.creative.mobileAssetId, label: ' (mobile)', targeting: rule(small) }]
      : []),
  ];
}

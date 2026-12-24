import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type ClientSession, type FilterQuery, type Model } from 'mongoose';
import {
  AD_PACKAGE_PRICE_UNITS,
  APP_NAME,
  stateNameOf,
  type AdInvoiceView,
  type AdPaymentCheckOutcome,
  type AdPaymentCheckView,
  type AdPaymentListQuery,
  type AdPaymentView,
  type AdRefundRequestInput,
  type AdRefundStatus,
  type AdRefundView,
  type CheckoutVerifyInput,
  type OnlineOrderResponse,
  type PageMeta,
} from '@bijliwala/contracts';
import { actorFromUser, AuditService, type AuditContext } from '../../../core/audit/audit.service';
import type { AuthUser } from '../../../core/auth/auth.types';
import { BusinessConfigService } from '../../../core/business-config/business-config.service';
import { findPage, todayIn } from '../../../core/database/query';
import { financialYearOf, SequenceService } from '../../../core/database/sequence.service';
import { TransactionRunner } from '../../../core/database/transaction-runner';
import { DomainError, NotFoundError } from '../../../core/errors/domain-error';
import { LedgerService } from '../../../core/finance/ledger.service';
import { PaymentGateway, type GatewayPayment } from '../../../core/finance/payment-gateway';
import {
  WEBHOOK_RECEIVED,
  WebhookIngestionService,
  type WebhookReceivedPayload,
} from '../../../core/finance/webhooks';
import { DomainEventBus } from '../../../core/outbox/event-bus';
import { MARGIN, SimplePdf } from '../../../core/pdf/simple-pdf';
import { StorageService } from '../../../core/storage/storage.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { rupees } from '../../quotations/quotation-pdf';
import { RolesService } from '../../users/roles.service';
import { AdvertisersService, requireAdvertiserId } from './advertisers.service';
import { AdvCampaignsService } from './campaigns.service';
import { refundSplit, splitGst } from './domain';
import {
  AD_INVOICE_MODEL,
  AD_PAYMENT_MODEL,
  AD_REFUND_MODEL,
  ADV_CAMPAIGN_MODEL,
  type AdInvoiceDoc,
  type AdPaymentDoc,
  type AdRefundDoc,
  type AdvCampaignDoc,
} from './schemas';

const OPEN = ['CREATED', 'PENDING_CONFIRMATION', 'FAILED'];
const REFUNDABLE = ['SUCCESS', 'PARTIALLY_REFUNDED'];

export function toInvoiceView(i: AdInvoiceDoc, campaignNo: string): AdInvoiceView {
  return {
    id: i._id.toHexString(),
    invoiceNo: i.invoiceNo,
    advertiserId: i.advertiserId.toHexString(),
    campaignId: i.campaignId.toHexString(),
    campaignNo,
    paymentId: i.paymentId.toHexString(),
    issueDate: i.issueDate,
    supplyType: i.supplyType,
    subtotalPaise: i.subtotalPaise,
    taxPaise: i.taxPaise,
    roundOffPaise: i.roundOffPaise,
    totalPaise: i.totalPaise,
    status: 'PAID',
  };
}

/**
 * Advertiser payments (FR-CAMP-05/07, ADVERTISING payment domain): the amount is computed on the
 * server, only Razorpay itself (its signed webhook, or the server asking Razorpay directly) marks a
 * payment successful, success issues a GST invoice
 * from its own gap-free series and posts the ADVERTISING ledger book. Refunds need two people.
 */
@Injectable()
export class AdPaymentsService implements OnModuleInit {
  private readonly logger = new Logger(AdPaymentsService.name);

  constructor(
    @InjectModel(AD_PAYMENT_MODEL) private readonly payments: Model<AdPaymentDoc>,
    @InjectModel(AD_INVOICE_MODEL) private readonly invoices: Model<AdInvoiceDoc>,
    @InjectModel(AD_REFUND_MODEL) private readonly refunds: Model<AdRefundDoc>,
    @InjectModel(ADV_CAMPAIGN_MODEL) private readonly campaignModel: Model<AdvCampaignDoc>,
    private readonly campaigns: AdvCampaignsService,
    private readonly advertisers: AdvertisersService,
    private readonly gateway: PaymentGateway,
    private readonly webhooks: WebhookIngestionService,
    private readonly ledger: LedgerService,
    private readonly roles: RolesService,
    private readonly notifications: NotificationsService,
    private readonly storage: StorageService,
    private readonly bus: DomainEventBus,
    private readonly sequences: SequenceService,
    private readonly config: BusinessConfigService,
    private readonly txn: TransactionRunner,
    private readonly audit: AuditService,
  ) {}

  onModuleInit(): void {
    this.bus.subscribe(WEBHOOK_RECEIVED, 'ad-payments', async (event) => {
      const payload = event.payload as unknown as WebhookReceivedPayload;
      if (payload.domain === 'ADVERTISING') await this.handleWebhook(payload.webhookEventId);
    });
  }

  /* ---------------------------------------------------------------- online payment */

  async startOnline(user: AuthUser, campaignId: string): Promise<OnlineOrderResponse> {
    const c = await this.campaigns.getMine(user, campaignId);
    const advertiser = await this.advertisers.getDoc(c.advertiserId);
    this.advertisers.assertCanTransact(advertiser);
    await this.campaigns.payable(c._id);
    const price = c.price!;
    const _id = new Types.ObjectId();
    const { orderId } = await this.gateway.createOrder({
      amountPaise: price.totalPaise,
      receipt: `adv_${_id.toHexString()}`,
      notes: {
        domain: 'ADVERTISING',
        paymentId: _id.toHexString(),
        campaignId: c._id.toHexString(),
        advertiserId: c.advertiserId.toHexString(),
      },
    });
    const paymentNo = await this.sequences.formatted(
      'ad_payment',
      await this.config.get('ads.marketplace.paymentPrefix'),
      6,
    );
    await this.payments.create({
      _id,
      paymentNo,
      advertiserId: c.advertiserId,
      campaignId: c._id,
      amountPaise: price.totalPaise,
      subtotalPaise: price.subtotalPaise,
      gstPaise: price.gstPaise,
      status: 'CREATED',
      gateway: { orderId },
      refundedPaise: 0,
      needsRefund: false,
      createdBy: new Types.ObjectId(user.id),
    });
    await this.campaigns.markPaymentStarted(c, user);
    return {
      paymentId: _id.toHexString(),
      mode: this.gateway.mode,
      razorpay: {
        keyId: this.gateway.keyId,
        orderId,
        amount: price.totalPaise,
        currency: 'INR',
        name: APP_NAME,
        description: `Advertising campaign ${c.campaignNo}`,
      },
    };
  }

  /**
   * Browser confirmation: the signature moves the payment to PENDING_CONFIRMATION, then the server
   * asks Razorpay itself (the browser's word is never enough) and settles a captured payment at once.
   * If Razorpay cannot confirm yet, the webhook, or staff "Check with Razorpay", settles it later.
   */
  async verifyCheckout(user: AuthUser, id: string, input: CheckoutVerifyInput): Promise<AdPaymentView> {
    const p = await this.getMine(user, id);
    if (p.gateway.orderId !== input.razorpay_order_id) throw new NotFoundError('Payment', id);
    if (
      !this.gateway.verifyCheckoutSignature(
        input.razorpay_order_id,
        input.razorpay_payment_id,
        input.razorpay_signature,
      )
    )
      throw new DomainError('VALIDATION_FAILED', 'The payment confirmation could not be verified.');
    await this.payments.updateOne(
      { _id: p._id, status: 'CREATED' },
      {
        $set: { status: 'PENDING_CONFIRMATION', 'gateway.signatureVerifiedAt': new Date() },
        $inc: { version: 1 },
      },
    );
    await this.settleAfterCheckout(await this.getDoc(id), input.razorpay_payment_id);
    return this.view(await this.getDoc(id));
  }

  /** Auto-capture usually follows checkout within seconds: retries briefly while still authorising. */
  private async settleAfterCheckout(p: AdPaymentDoc, gatewayPaymentId: string): Promise<void> {
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        const gp = await this.gateway.fetchPayment(gatewayPaymentId);
        if (!gp || gp.orderId !== p.gateway.orderId) return;
        if (gp.status === 'captured') {
          await this.settleCaptured(p, gp);
          return;
        }
        if (gp.status !== 'authorized' && gp.status !== 'created') return;
        await new Promise((r) => setTimeout(r, 1500));
      }
    } catch (err) {
      this.logger.warn(
        { err, paymentId: p._id.toHexString() },
        'Could not confirm the advertising payment with Razorpay; waiting for the webhook',
      );
    }
  }

  /**
   * Staff "Check with Razorpay" for a payment that never settled (webhook missing or late). Looks
   * the order up at Razorpay and, if it holds a captured payment for the right amount, settles it
   * through the same idempotent path the webhook uses (invoice, ledger, campaign scheduled).
   */
  async checkWithGateway(id: string, user: AuthUser, ctx: AuditContext): Promise<AdPaymentCheckView> {
    const p = await this.getDoc(id);
    const attempts = OPEN.includes(p.status) ? await this.gateway.listOrderPayments(p.gateway.orderId) : [];
    const gatewayStatuses = attempts.map((a) => a.status);
    let outcome: AdPaymentCheckOutcome;
    if (!OPEN.includes(p.status)) outcome = 'ALREADY_FINAL';
    else {
      const captured = attempts.filter((a) => a.orderId === p.gateway.orderId && a.status === 'captured');
      const match = captured.find((a) => a.amountPaise === p.amountPaise);
      if (match) outcome = (await this.settleCaptured(p, match)) ? 'SETTLED' : 'ALREADY_FINAL';
      else if (captured.length > 0) {
        await this.payments.updateOne({ _id: p._id }, { $set: { reconciliation: { status: 'EXCEPTION' } } });
        outcome = 'AMOUNT_MISMATCH';
      } else outcome = 'NOT_CAPTURED';
    }
    await this.audit.record({
      actor: actorFromUser(user),
      action: 'ad_payment.gateway_checked',
      entityType: 'AdPayment',
      entityId: p._id.toHexString(),
      after: { outcome, gatewayStatuses },
      isFinancial: true,
      context: ctx,
    });
    return { outcome, gatewayStatuses, payment: await this.view(await this.getDoc(id)) };
  }

  /** Settles a payment Razorpay reports as captured; false when it had already settled. */
  private async settleCaptured(p: AdPaymentDoc, gp: GatewayPayment): Promise<boolean> {
    if (gp.amountPaise !== p.amountPaise) {
      this.logger.error(
        { paymentId: p._id.toHexString(), expected: p.amountPaise, got: gp.amountPaise },
        'Razorpay amount mismatch on an advertising payment',
      );
      return false;
    }
    const before = await this.getDoc(p._id);
    if (!OPEN.includes(before.status)) return false;
    await this.txn.run((session) => this.applySuccess(p._id, gp.id, gp.method, session));
    await this.campaigns.afterPaid();
    return true;
  }

  async handleWebhook(webhookEventId: string): Promise<void> {
    const event = await this.webhooks.load(webhookEventId);
    if (!event || event.status !== 'RECEIVED') return;
    const body = event.payload;
    if (body.event === 'payment.captured' || body.event === 'order.paid') {
      const entity = body.payload.payment?.entity;
      const p = entity
        ? await this.payments.findOne({ 'gateway.orderId': entity.order_id }).lean<AdPaymentDoc>().exec()
        : null;
      if (!entity || !p) return this.webhooks.markProcessed(webhookEventId, 'IGNORED', 'Unknown order');
      if (entity.amount !== p.amountPaise) {
        await this.payments.updateOne({ _id: p._id }, { $set: { reconciliation: { status: 'EXCEPTION' } } });
        return this.webhooks.markProcessed(webhookEventId, 'FAILED', 'AMOUNT_MISMATCH');
      }
      await this.txn.run((session) => this.applySuccess(p._id, entity.id, entity.method, session));
      await this.campaigns.afterPaid();
    } else if (body.event === 'payment.failed') {
      const entity = body.payload.payment?.entity;
      if (entity)
        await this.payments.updateOne(
          { 'gateway.orderId': entity.order_id, status: { $in: ['CREATED', 'PENDING_CONFIRMATION'] } },
          {
            $set: { status: 'FAILED', failureReason: entity.error_description ?? 'Payment failed' },
            $inc: { version: 1 },
          },
        );
    } else if (body.event === 'refund.processed' || body.event === 'refund.failed') {
      const entity = body.payload.refund?.entity;
      const refund = entity
        ? await this.refunds.findOne({ gatewayRefundId: entity.id }).lean<AdRefundDoc>().exec()
        : null;
      if (refund) {
        if (body.event === 'refund.processed')
          await this.txn.run((session) => this.markRefundProcessed(refund._id, session));
        else await this.failRefund(refund._id, 'Refund failed at the payment provider');
      }
    } else {
      return this.webhooks.markProcessed(webhookEventId, 'IGNORED');
    }
    await this.webhooks.markProcessed(webhookEventId, 'PROCESSED');
  }

  /**
   * The single success path. A duplicate webhook finds the payment already final and does nothing.
   * If the campaign can no longer be scheduled (its reservation lapsed, or it was rejected), the
   * money is kept as a refund liability and finance is told to refund it.
   */
  private async applySuccess(
    id: Types.ObjectId,
    gatewayPaymentId: string,
    method: string | undefined,
    session: ClientSession,
  ): Promise<void> {
    const p = await this.payments
      .findOneAndUpdate(
        { _id: id, status: { $in: OPEN } },
        {
          $set: {
            status: 'SUCCESS',
            needsRefund: true,
            paidAt: new Date(),
            'gateway.paymentId': gatewayPaymentId,
            ...(method ? { 'gateway.method': method } : {}),
          },
          $unset: { failureReason: 1 },
          $inc: { version: 1 },
        },
        { new: true, session },
      )
      .lean<AdPaymentDoc>()
      .exec();
    if (!p) return;
    const scheduled = await this.campaigns.markPaid(p.campaignId, session);
    const party = { partyType: 'ADVERTISER', partyId: p.advertiserId.toHexString() };
    if (!scheduled) {
      await this.ledger.post(
        {
          book: 'ADVERTISING',
          refType: 'AD_PAYMENT',
          refId: p._id.toHexString(),
          ...party,
          narration: `Payment ${p.paymentNo} received for a campaign that can no longer run (to refund)`,
          postedBy: 'system:razorpay',
          lines: [
            { account: 'GATEWAY_CLEARING', debitPaise: p.amountPaise },
            { account: 'REFUND_PAYABLE', creditPaise: p.amountPaise },
          ],
        },
        session,
      );
      const finance = (await this.roles.userIdsWithRole('FINANCE_ADMIN')).map(String);
      await this.notifications.request(
        {
          eventType: 'ad_payment.needs_refund',
          priority: 'NORMAL',
          recipients: finance.map((userId) => ({ userId })),
          data: { paymentNo: p.paymentNo, amount: (p.amountPaise / 100).toFixed(2), id: p._id.toHexString() },
        },
        session,
      );
      await this.audit.record(
        {
          actor: { system: 'razorpay' },
          action: 'ad_payment.received_unschedulable',
          entityType: 'AdPayment',
          entityId: p._id.toHexString(),
          after: { amountPaise: p.amountPaise },
          isFinancial: true,
        },
        session,
      );
      return;
    }
    const invoiceId = await this.issueInvoice(p, session);
    await this.payments.updateOne({ _id: p._id }, { $set: { needsRefund: false, invoiceId } }, { session });
    await this.ledger.post(
      {
        book: 'ADVERTISING',
        refType: 'AD_PAYMENT',
        refId: p._id.toHexString(),
        ...party,
        narration: `Advertising payment ${p.paymentNo}`,
        postedBy: 'system:razorpay',
        lines: [
          { account: 'GATEWAY_CLEARING', debitPaise: p.amountPaise },
          { account: 'ADVERTISING_REVENUE', creditPaise: p.subtotalPaise },
          { account: 'GST_OUTPUT', creditPaise: p.gstPaise },
        ],
      },
      session,
    );
    const members = await this.advertisers.billingMemberIds(p.advertiserId.toHexString());
    await this.notifications.request(
      {
        eventType: 'ad_payment.received',
        priority: 'NORMAL',
        recipients: members.map((userId) => ({ userId })),
        data: {
          paymentNo: p.paymentNo,
          amount: (p.amountPaise / 100).toFixed(2),
          id: p.campaignId.toHexString(),
        },
      },
      session,
    );
    await this.audit.record(
      {
        actor: { system: 'razorpay' },
        action: 'ad_payment.succeeded',
        entityType: 'AdPayment',
        entityId: p._id.toHexString(),
        after: { amountPaise: p.amountPaise, campaignId: p.campaignId.toHexString() },
        isFinancial: true,
      },
      session,
    );
  }

  /* ---------------------------------------------------------------- invoices */

  /** Tax invoice for a paid campaign, from the gap-free advertising series of the financial year. */
  private async issueInvoice(p: AdPaymentDoc, session: ClientSession): Promise<Types.ObjectId> {
    const c = await this.campaigns.getDoc(p.campaignId, session);
    const advertiser = await this.advertisers.getDoc(p.advertiserId, session);
    const [supplier, prefix, sacCode] = await Promise.all([
      this.config.get('tax.supplier'),
      this.config.get('ads.marketplace.invoicePrefix'),
      this.config.get('ads.marketplace.sacCode'),
    ]);
    const fy = financialYearOf(new Date());
    const seq = await this.sequences.next(`ad_invoice:${fy}`, session);
    const placeOfSupply = advertiser.address.stateCode;
    const split = splitGst(p.gstPaise, supplier.stateCode, placeOfSupply);
    const pkg = c.packageSnapshot;
    const units = c.price?.units ?? 0;
    const a = advertiser.address;
    const _id = new Types.ObjectId();
    await this.invoices.create(
      [
        {
          _id,
          invoiceNo: `${prefix}/${fy}/${String(seq).padStart(6, '0')}`,
          financialYear: fy,
          advertiserId: p.advertiserId,
          campaignId: p.campaignId,
          paymentId: p._id,
          issueDate: todayIn(),
          seller: {
            legalName: supplier.legalName,
            gstin: supplier.gstin,
            stateCode: supplier.stateCode,
            address: supplier.address,
          },
          buyer: {
            legalName: advertiser.companyName,
            ...(advertiser.gstin ? { gstin: advertiser.gstin } : {}),
            address: [a.line1, a.line2, a.city, a.state, a.pincode].filter(Boolean).join(', '),
            stateCode: a.stateCode,
          },
          placeOfSupply,
          supplyType: split.supplyType,
          lines: [
            {
              description: `Advertising ${c.campaignNo} "${c.name}": ${pkg.name}, ${c.startDate} to ${c.endDate}`,
              sacCode,
              quantity: units > 0 ? units : 1,
              unit: units > 0 ? AD_PACKAGE_PRICE_UNITS[pkg.pricingModel] : 'prepaid budget',
              amountPaise: p.subtotalPaise,
              gstRateBp: pkg.gstRateBp,
              cgstPaise: split.cgstPaise,
              sgstPaise: split.sgstPaise,
              igstPaise: split.igstPaise,
            },
          ],
          subtotalPaise: p.subtotalPaise,
          taxPaise: p.gstPaise,
          roundOffPaise: 0,
          totalPaise: p.amountPaise,
        },
      ],
      { session },
    );
    return _id;
  }

  async invoicesFor(filter: FilterQuery<AdInvoiceDoc>): Promise<AdInvoiceView[]> {
    const docs = await this.invoices
      .find(filter)
      .sort({ createdAt: -1 })
      .limit(200)
      .lean<AdInvoiceDoc[]>()
      .exec();
    const nos = await this.campaignNos(docs.map((d) => d.campaignId));
    return docs.map((d) => toInvoiceView(d, nos.get(d.campaignId.toHexString()) ?? ''));
  }

  async myInvoices(user: AuthUser): Promise<AdInvoiceView[]> {
    return this.invoicesFor({ advertiserId: new Types.ObjectId(requireAdvertiserId(user)) });
  }

  async invoicePdfUrl(id: string, user?: AuthUser): Promise<{ url: string }> {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundError('Invoice', id);
    const inv = await this.invoices.findById(id).lean<AdInvoiceDoc>().exec();
    if (!inv || (user && inv.advertiserId.toHexString() !== requireAdvertiserId(user)))
      throw new NotFoundError('Invoice', id);
    let key = inv.pdf?.key;
    if (!key) {
      key = `exports/${new Types.ObjectId().toHexString()}`;
      await this.storage.putBuffer(key, renderAdInvoicePdf(inv), 'application/pdf');
      await this.invoices.updateOne({ _id: inv._id }, { $set: { pdf: { key } } });
    }
    const ttl = await this.config.get('documents.downloadUrlTtlSeconds');
    return {
      url: await this.storage.presignDownload(key, ttl, {
        fileName: `${inv.invoiceNo.replace(/\//g, '-')}.pdf`,
        inline: true,
      }),
    };
  }

  /* ---------------------------------------------------------------- refunds (FR-CAMP-07) */

  async requestRefund(
    paymentId: string,
    input: AdRefundRequestInput,
    user: AuthUser,
    ctx: AuditContext,
  ): Promise<AdRefundView> {
    const p = await this.getDoc(paymentId);
    if (!REFUNDABLE.includes(p.status))
      throw new DomainError('PAYMENT_NOT_REFUNDABLE', 'Only successful payments can be refunded.');
    const pending = await this.refunds
      .find({ paymentId: p._id, status: { $in: ['REQUESTED', 'PROCESSING'] } })
      .lean<AdRefundDoc[]>()
      .exec();
    const available = p.amountPaise - p.refundedPaise - pending.reduce((a, r) => a + r.amountPaise, 0);
    if (input.amountPaise > available)
      throw new DomainError(
        'REFUND_EXCEEDS_CAPTURED',
        `At most ₹${(available / 100).toFixed(2)} of this payment can still be refunded.`,
        [{ field: 'amountPaise' }],
      );
    const count = await this.refunds.countDocuments({ paymentId: p._id });
    try {
      const doc = await this.txn.run(async (session) => {
        const [r] = await this.refunds.create(
          [
            {
              refundNo: `${p.paymentNo}-R${count + 1}`,
              paymentId: p._id,
              campaignId: p.campaignId,
              advertiserId: p.advertiserId,
              amountPaise: input.amountPaise,
              reason: input.reason,
              status: 'REQUESTED',
              requestedBy: new Types.ObjectId(user.id),
            },
          ],
          { session },
        );
        await this.audit.record(
          {
            actor: actorFromUser(user),
            action: 'ad_refund.requested',
            entityType: 'AdPayment',
            entityId: paymentId,
            after: { amountPaise: input.amountPaise, reason: input.reason },
            isFinancial: true,
            context: ctx,
          },
          session,
        );
        return r as unknown as AdRefundDoc;
      });
      return this.refundView(await this.getRefund(doc._id));
    } catch (err) {
      if ((err as { code?: number }).code === 11000)
        throw new DomainError('STATE_CONFLICT', 'Another refund was requested at the same time. Try again.');
      throw err;
    }
  }

  async approveRefund(id: string, user: AuthUser, ctx: AuditContext): Promise<AdRefundView> {
    const refund = await this.getRefund(id);
    if (refund.requestedBy.toHexString() === user.id)
      throw new DomainError(
        'MAKER_CHECKER_VIOLATION',
        'You requested this refund, so someone else must approve it.',
      );
    await this.txn.run(async (session) => {
      const claimed = await this.refunds.updateOne(
        { _id: refund._id, status: 'REQUESTED' },
        { $set: { status: 'PROCESSING', approvedBy: new Types.ObjectId(user.id) }, $inc: { version: 1 } },
        { session },
      );
      if (claimed.modifiedCount !== 1)
        throw new DomainError('INVALID_STATE_TRANSITION', 'This refund is not waiting for approval.');
      // Refunded never exceeds what was paid.
      const reserved = await this.payments.updateOne(
        {
          _id: refund.paymentId,
          status: { $in: REFUNDABLE },
          $expr: { $lte: [{ $add: ['$refundedPaise', refund.amountPaise] }, '$amountPaise'] },
        },
        { $inc: { refundedPaise: refund.amountPaise, version: 1 } },
        { session },
      );
      if (reserved.modifiedCount !== 1)
        throw new DomainError('REFUND_EXCEEDS_CAPTURED', 'The refund would exceed the amount paid.');
      await this.audit.record(
        {
          actor: actorFromUser(user),
          action: 'ad_refund.approved',
          entityType: 'AdPayment',
          entityId: refund.paymentId.toHexString(),
          after: { refundId: id, amountPaise: refund.amountPaise },
          isFinancial: true,
          context: ctx,
        },
        session,
      );
    });
    const p = await this.getDoc(refund.paymentId);
    try {
      const result = await this.gateway.refund(p.gateway.paymentId ?? '', refund.amountPaise, {
        domain: 'ADVERTISING',
        refundId: id,
      });
      await this.refunds.updateOne({ _id: refund._id }, { $set: { gatewayRefundId: result.refundId } });
      if (result.status === 'processed')
        await this.txn.run((session) => this.markRefundProcessed(refund._id, session));
    } catch (err) {
      await this.failRefund(refund._id, err instanceof Error ? err.message : 'Gateway error');
      throw err;
    }
    return this.refundView(await this.getRefund(id));
  }

  async rejectRefund(id: string, reason: string, user: AuthUser, ctx: AuditContext): Promise<AdRefundView> {
    const refund = await this.getRefund(id);
    const res = await this.refunds.updateOne(
      { _id: refund._id, status: 'REQUESTED' },
      { $set: { status: 'REJECTED', rejectionReason: reason, approvedBy: new Types.ObjectId(user.id) } },
    );
    if (res.modifiedCount !== 1)
      throw new DomainError('INVALID_STATE_TRANSITION', 'This refund is not waiting for approval.');
    await this.audit.record({
      actor: actorFromUser(user),
      action: 'ad_refund.rejected',
      entityType: 'AdPayment',
      entityId: refund.paymentId.toHexString(),
      after: { refundId: id, reason },
      isFinancial: true,
      context: ctx,
    });
    return this.refundView(await this.getRefund(id));
  }

  private async markRefundProcessed(refundId: Types.ObjectId, session: ClientSession): Promise<void> {
    const refund = await this.refunds
      .findOneAndUpdate(
        { _id: refundId, status: 'PROCESSING' },
        { $set: { status: 'PROCESSED', processedAt: new Date() } },
        { new: true, session },
      )
      .lean<AdRefundDoc>()
      .exec();
    if (!refund) return; // duplicate webhook
    const p = await this.getDoc(refund.paymentId, session);
    const full = p.refundedPaise >= p.amountPaise;
    await this.payments.updateOne(
      { _id: p._id },
      { $set: { status: full ? 'REFUNDED' : 'PARTIALLY_REFUNDED', ...(full ? { needsRefund: false } : {}) } },
      { session },
    );
    const lines = p.needsRefund
      ? [{ account: 'REFUND_PAYABLE' as const, debitPaise: refund.amountPaise }]
      : (() => {
          const s = refundSplit(refund.amountPaise, { subtotalPaise: p.subtotalPaise, gstPaise: p.gstPaise });
          return [
            { account: 'ADVERTISING_REVENUE' as const, debitPaise: s.revenuePaise },
            { account: 'GST_OUTPUT' as const, debitPaise: s.gstPaise },
          ];
        })();
    await this.ledger.post(
      {
        book: 'ADVERTISING',
        refType: 'AD_REFUND',
        refId: refund._id.toHexString(),
        partyType: 'ADVERTISER',
        partyId: p.advertiserId.toHexString(),
        narration: `Refund ${refund.refundNo} on ${p.paymentNo}`,
        lines: [...lines, { account: 'GATEWAY_CLEARING', creditPaise: refund.amountPaise }],
      },
      session,
    );
    const members = await this.advertisers.billingMemberIds(p.advertiserId.toHexString());
    await this.notifications.request(
      {
        eventType: 'ad_refund.processed',
        priority: 'NORMAL',
        recipients: members.map((userId) => ({ userId })),
        data: { paymentNo: p.paymentNo, amount: (refund.amountPaise / 100).toFixed(2) },
      },
      session,
    );
  }

  private async failRefund(refundId: Types.ObjectId, reason: string): Promise<void> {
    await this.txn.run(async (session) => {
      const refund = await this.refunds
        .findOneAndUpdate(
          { _id: refundId, status: 'PROCESSING' },
          { $set: { status: 'FAILED', rejectionReason: reason } },
          { new: true, session },
        )
        .lean<AdRefundDoc>()
        .exec();
      if (refund)
        await this.payments.updateOne(
          { _id: refund.paymentId },
          { $inc: { refundedPaise: -refund.amountPaise } },
          { session },
        );
    });
  }

  async listRefunds(q: { page: number; pageSize: number; status?: AdRefundStatus }): Promise<{
    items: AdRefundView[];
    meta: PageMeta;
  }> {
    const { docs, meta } = await findPage(this.refunds, q.status ? { status: q.status } : {}, q);
    return { items: await Promise.all(docs.map((d) => this.refundView(d))), meta };
  }

  async refundsOf(paymentId: string): Promise<AdRefundView[]> {
    const docs = await this.refunds
      .find({ paymentId: new Types.ObjectId(paymentId) })
      .sort({ createdAt: -1 })
      .lean<AdRefundDoc[]>()
      .exec();
    return Promise.all(docs.map((d) => this.refundView(d)));
  }

  private async refundView(r: AdRefundDoc): Promise<AdRefundView> {
    const [p, names, nos] = await Promise.all([
      this.payments.findById(r.paymentId, { paymentNo: 1 }).lean<Pick<AdPaymentDoc, 'paymentNo'>>().exec(),
      this.advertisers.namesByIds([r.advertiserId]),
      this.campaignNos([r.campaignId]),
    ]);
    return {
      id: r._id.toHexString(),
      refundNo: r.refundNo,
      paymentId: r.paymentId.toHexString(),
      paymentNo: p?.paymentNo ?? '',
      campaignNo: nos.get(r.campaignId.toHexString()) ?? '',
      advertiserName: names.get(r.advertiserId.toHexString()) ?? '',
      amountPaise: r.amountPaise,
      reason: r.reason,
      status: r.status,
      requestedBy: r.requestedBy.toHexString(),
      ...(r.approvedBy ? { approvedBy: r.approvedBy.toHexString() } : {}),
      ...(r.rejectionReason ? { rejectionReason: r.rejectionReason } : {}),
      ...(r.gatewayRefundId ? { gatewayRefundId: r.gatewayRefundId } : {}),
      ...(r.processedAt ? { processedAt: r.processedAt.toISOString() } : {}),
      createdAt: r.createdAt.toISOString(),
    };
  }

  private async getRefund(id: string | Types.ObjectId): Promise<AdRefundDoc> {
    const r = Types.ObjectId.isValid(String(id))
      ? await this.refunds.findById(id).lean<AdRefundDoc>().exec()
      : null;
    if (!r) throw new NotFoundError('Refund', String(id));
    return r;
  }

  /* ---------------------------------------------------------------- reads */

  async list(q: AdPaymentListQuery): Promise<{ items: AdPaymentView[]; meta: PageMeta }> {
    const filter: FilterQuery<AdPaymentDoc> = {};
    if (q.status) filter.status = q.status;
    if (q.advertiserId) filter.advertiserId = new Types.ObjectId(q.advertiserId);
    if (q.campaignId) filter.campaignId = new Types.ObjectId(q.campaignId);
    const { docs, meta } = await findPage(this.payments, filter, q);
    return { items: await this.views(docs), meta };
  }

  async listMine(user: AuthUser, q: AdPaymentListQuery): Promise<{ items: AdPaymentView[]; meta: PageMeta }> {
    return this.list({ ...q, advertiserId: requireAdvertiserId(user) });
  }

  async forCampaign(campaignId: Types.ObjectId): Promise<AdPaymentView[]> {
    const docs = await this.payments
      .find({ campaignId })
      .sort({ createdAt: -1 })
      .lean<AdPaymentDoc[]>()
      .exec();
    return this.views(docs);
  }

  async getMine(user: AuthUser, id: string): Promise<AdPaymentDoc> {
    const p = await this.getDoc(id);
    if (p.advertiserId.toHexString() !== requireAdvertiserId(user)) throw new NotFoundError('Payment', id);
    return p;
  }

  async getDoc(id: string | Types.ObjectId, session?: ClientSession): Promise<AdPaymentDoc> {
    const p = Types.ObjectId.isValid(String(id))
      ? await this.payments.findById(id, undefined, { session }).lean<AdPaymentDoc>().exec()
      : null;
    if (!p) throw new NotFoundError('Payment', String(id));
    return p;
  }

  async view(p: AdPaymentDoc): Promise<AdPaymentView> {
    const [v] = await this.views([p]);
    return v!;
  }

  async views(docs: AdPaymentDoc[]): Promise<AdPaymentView[]> {
    const [names, campaigns, invoices] = await Promise.all([
      this.advertisers.namesByIds(
        [...new Set(docs.map((d) => d.advertiserId.toHexString()))].map((i) => new Types.ObjectId(i)),
      ),
      this.campaignModel
        .find({ _id: { $in: docs.map((d) => d.campaignId) } }, { campaignNo: 1, name: 1 })
        .lean<Pick<AdvCampaignDoc, '_id' | 'campaignNo' | 'name'>[]>()
        .exec(),
      this.invoices
        .find({ paymentId: { $in: docs.map((d) => d._id) } }, { invoiceNo: 1, paymentId: 1 })
        .lean<Pick<AdInvoiceDoc, '_id' | 'invoiceNo' | 'paymentId'>[]>()
        .exec(),
    ]);
    const camp = new Map(campaigns.map((c) => [c._id.toHexString(), c]));
    const inv = new Map(invoices.map((i) => [i.paymentId.toHexString(), i]));
    return docs.map((p) => {
      const c = camp.get(p.campaignId.toHexString());
      const i = inv.get(p._id.toHexString());
      return {
        id: p._id.toHexString(),
        paymentNo: p.paymentNo,
        advertiserId: p.advertiserId.toHexString(),
        advertiserName: names.get(p.advertiserId.toHexString()) ?? '',
        campaignId: p.campaignId.toHexString(),
        campaignNo: c?.campaignNo ?? '',
        campaignName: c?.name ?? '',
        amountPaise: p.amountPaise,
        status: p.status,
        ...(p.gateway.method ? { method: p.gateway.method } : {}),
        ...(p.gateway.paymentId ? { gatewayPaymentId: p.gateway.paymentId } : {}),
        refundedPaise: p.refundedPaise,
        needsRefund: p.needsRefund,
        ...(p.failureReason ? { failureReason: p.failureReason } : {}),
        ...(p.paidAt ? { paidAt: p.paidAt.toISOString() } : {}),
        ...(i ? { invoiceId: i._id.toHexString(), invoiceNo: i.invoiceNo } : {}),
        createdAt: p.createdAt.toISOString(),
      };
    });
  }

  private async campaignNos(ids: Types.ObjectId[]): Promise<Map<string, string>> {
    const docs = await this.campaignModel
      .find({ _id: { $in: ids } }, { campaignNo: 1 })
      .lean<Pick<AdvCampaignDoc, '_id' | 'campaignNo'>[]>()
      .exec();
    return new Map(docs.map((d) => [d._id.toHexString(), d.campaignNo]));
  }
}

const TOP = 841.89;

/** GST tax invoice for an advertising campaign (paid in advance, so it shows nothing due). */
export function renderAdInvoicePdf(inv: AdInvoiceDoc): Buffer {
  const pdf = new SimplePdf(`${inv.invoiceNo} · ${inv.seller.legalName}`);
  pdf.fillRect(0, TOP - 92, 595.28, 92, 0.12);
  pdf.text(MARGIN, TOP - 44, 'TAX INVOICE', 22, 'bold', 1);
  pdf.text(MARGIN, TOP - 64, `${inv.invoiceNo}  ·  ${inv.issueDate}`, 10, 'regular', 0.85);
  pdf.textRight(595.28 - MARGIN, TOP - 40, inv.seller.legalName, 11, 'bold');
  pdf.text(595.28 - MARGIN - 220, TOP - 56, inv.seller.address.slice(0, 60), 8.5, 'regular', 0.85);
  if (inv.seller.gstin)
    pdf.text(595.28 - MARGIN - 220, TOP - 68, `GSTIN ${inv.seller.gstin}`, 8.5, 'regular', 0.85);
  pdf.y = TOP - 92 - 18;
  pdf.keyValues([
    ['Bill to', `${inv.buyer.legalName}${inv.buyer.gstin ? ` (GSTIN ${inv.buyer.gstin})` : ''}`],
    ['Address', inv.buyer.address],
    ['Place of supply', `${stateNameOf(inv.placeOfSupply) ?? ''} (${inv.placeOfSupply})`],
  ]);
  pdf.heading('Services');
  pdf.table(
    [
      { header: '#', width: 22 },
      { header: 'Description', width: 236 },
      { header: 'SAC', width: 46 },
      { header: 'Qty', width: 74, align: 'right' },
      { header: 'Taxable', width: 80, align: 'right' },
    ],
    inv.lines.map((l, i) => [
      String(i + 1),
      l.description,
      l.sacCode,
      `${l.quantity} ${l.unit}`,
      rupees(l.amountPaise),
    ]),
  );
  const right = MARGIN + pdf.width;
  const rows: Array<[string, number, boolean?]> = [['Taxable value', inv.subtotalPaise]];
  const sum = (k: 'cgstPaise' | 'sgstPaise' | 'igstPaise') => inv.lines.reduce((a, l) => a + l[k], 0);
  if (inv.supplyType === 'INTRA') rows.push(['CGST', sum('cgstPaise')], ['SGST', sum('sgstPaise')]);
  else rows.push(['IGST', sum('igstPaise')]);
  rows.push(['Total', inv.totalPaise, true], ['Paid online', -inv.totalPaise], ['Balance due', 0, true]);
  pdf.gap(8);
  for (const [label, amount, strong] of rows) {
    pdf.ensure(16);
    const font = strong ? 'bold' : 'regular';
    pdf.textRight(right - 110, pdf.y - 10, label, strong ? 11 : 9.5, font);
    pdf.textRight(
      right,
      pdf.y - 10,
      amount < 0 ? `- ${rupees(-amount)}` : rupees(amount),
      strong ? 11 : 9.5,
      font,
    );
    pdf.y -= strong ? 18 : 14;
  }
  pdf.gap(14);
  pdf.paragraph('This is a computer-generated invoice and receipt for a prepaid advertising campaign.', 8);
  return pdf.toBuffer();
}

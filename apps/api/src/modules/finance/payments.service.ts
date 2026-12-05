import { Injectable, type OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type ClientSession, type FilterQuery, type Model } from 'mongoose';
import type { z } from 'zod';
import {
  businessPaymentListQuerySchema,
  businessRefundListQuerySchema,
  displayPaymentStatus,
  type AllocationsInput,
  type BusinessOfflinePaymentInput,
  type BusinessPaymentView,
  type BusinessRefundInput,
  type BusinessRefundView,
  type CheckoutVerifyInput,
  type OnlineOrderResponse,
  type OnlinePaymentInput,
  type PageMeta,
  type UnappliedPaymentView,
} from '@bijliwala/contracts';
import { actorFromUser, AuditService, type AuditContext } from '../../core/audit/audit.service';
import type { AuthUser } from '../../core/auth/auth.types';
import { BusinessConfigService } from '../../core/business-config/business-config.service';
import { findPage } from '../../core/database/query';
import { SequenceService } from '../../core/database/sequence.service';
import { TransactionRunner } from '../../core/database/transaction-runner';
import { DomainError, NotFoundError } from '../../core/errors/domain-error';
import { LedgerService } from '../../core/finance/ledger.service';
import { PaymentGateway } from '../../core/finance/payment-gateway';
import {
  WEBHOOK_RECEIVED,
  WebhookIngestionService,
  type WebhookReceivedPayload,
} from '../../core/finance/webhooks';
import { DomainEventBus } from '../../core/outbox/event-bus';
import { CompaniesService, requireCompanyScope } from '../companies/companies.module';
import { DocumentsService } from '../documents/documents.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RolesService } from '../users/roles.service';
import { fifoAllocate } from './domain';
import { InvoicesService } from './invoices.service';
import {
  ALLOCATION_MODEL,
  BUSINESS_PAYMENT_MODEL,
  BUSINESS_REFUND_MODEL,
  INVOICE_MODEL,
  type AllocationDoc,
  type BusinessPaymentDoc,
  type BusinessRefundDoc,
  type InvoiceDoc,
} from './schemas';

const FINAL = ['SUCCESS', 'FAILED', 'REJECTED', 'PARTIALLY_REFUNDED', 'REFUNDED'];
const OPEN_ONLINE = ['CREATED', 'PENDING_CONFIRMATION'];
const SETTLED = ['SUCCESS', 'PARTIALLY_REFUNDED'];

/**
 * Business payments (FR-BPAY-01..09), allocations (FR-BPAY-04/05) and refunds (FR-RFD-01..05).
 * One success path for online and offline money: a conditional status update makes duplicate
 * webhooks and retries harmless; balances move only through guarded increments; every money
 * movement posts a balanced journal in the BUSINESS book.
 */
@Injectable()
export class BusinessPaymentsService implements OnModuleInit {
  constructor(
    @InjectModel(BUSINESS_PAYMENT_MODEL) private readonly payments: Model<BusinessPaymentDoc>,
    @InjectModel(ALLOCATION_MODEL) private readonly allocations: Model<AllocationDoc>,
    @InjectModel(BUSINESS_REFUND_MODEL) private readonly refunds: Model<BusinessRefundDoc>,
    @InjectModel(INVOICE_MODEL) private readonly invoiceModel: Model<InvoiceDoc>,
    private readonly invoices: InvoicesService,
    private readonly companies: CompaniesService,
    private readonly documents: DocumentsService,
    private readonly gateway: PaymentGateway,
    private readonly webhooks: WebhookIngestionService,
    private readonly ledger: LedgerService,
    private readonly roles: RolesService,
    private readonly notifications: NotificationsService,
    private readonly bus: DomainEventBus,
    private readonly sequences: SequenceService,
    private readonly config: BusinessConfigService,
    private readonly txn: TransactionRunner,
    private readonly audit: AuditService,
  ) {}

  onModuleInit(): void {
    this.bus.subscribe(WEBHOOK_RECEIVED, 'business-payments', async (event) => {
      const payload = event.payload as unknown as WebhookReceivedPayload;
      if (payload.domain === 'BUSINESS') await this.handleWebhook(payload.webhookEventId);
    });
  }

  private async nextNo(session?: ClientSession): Promise<string> {
    return this.sequences.formatted('business_payment', await this.config.get('payment.prefix'), 6, session);
  }

  /* ---------------------------------------------------------------- online (FR-BPAY-01) */

  async startOnline(user: AuthUser, input: OnlinePaymentInput): Promise<OnlineOrderResponse> {
    const scope = requireCompanyScope(user);
    const companyId = new Types.ObjectId(scope.companyId);
    const ids = [...new Set(input.invoiceIds)].map((i) => new Types.ObjectId(i));
    const payable = await this.invoices.payableFor(companyId, ids);
    if (payable.length !== ids.length)
      throw new DomainError('INVOICE_NOT_PAYABLE', 'Some invoices are not open for payment.', [
        { field: 'invoiceIds' },
      ]);
    const outstanding = payable.reduce((a, i) => a + i.balancePaise, 0);
    // The amount is computed on the server and capped at the outstanding balance (ARCHITECTURE §6.5).
    const amount = input.amountPaise ?? outstanding;
    if (amount <= 0 || amount > outstanding)
      throw new DomainError(
        'AMOUNT_EXCEEDS_BALANCE',
        `You can pay up to ₹${(outstanding / 100).toFixed(2)} for these invoices.`,
        [{ field: 'amountPaise' }],
      );
    const _id = new Types.ObjectId();
    const { orderId } = await this.gateway.createOrder({
      amountPaise: amount,
      receipt: `biz_${_id.toHexString()}`,
      notes: { domain: 'BUSINESS', paymentId: _id.toHexString(), companyId: scope.companyId },
    });
    const paymentNo = await this.nextNo();
    await this.payments.create({
      _id,
      paymentNo,
      companyId,
      mode: 'ONLINE',
      intendedInvoiceIds: payable.map((i) => i._id),
      amountPaise: amount,
      gateway: { orderId },
      status: 'CREATED',
      recordedBy: new Types.ObjectId(user.id),
      recordedSide: 'COMPANY',
      reconciliation: { status: 'UNRECONCILED' },
    });
    return {
      paymentId: _id.toHexString(),
      mode: this.gateway.mode,
      razorpay: {
        keyId: this.gateway.keyId,
        orderId,
        amount,
        currency: 'INR',
        name: 'BijliWala360',
        description: `Payment ${paymentNo} for ${payable.length} invoice(s)`,
      },
    };
  }

  /** Browser confirmation only: PENDING_CONFIRMATION. The webhook is the source of truth. */
  async verifyCheckout(user: AuthUser, id: string, input: CheckoutVerifyInput): Promise<BusinessPaymentDoc> {
    const p = await this.getMine(user, id);
    if (p.gateway?.orderId !== input.razorpay_order_id) throw new NotFoundError('Payment', id);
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
    return this.getDoc(id);
  }

  async handleWebhook(webhookEventId: string): Promise<void> {
    const event = await this.webhooks.load(webhookEventId);
    if (!event || event.status !== 'RECEIVED') return;
    const body = event.payload;
    if (body.event === 'payment.captured' || body.event === 'order.paid') {
      const entity = body.payload.payment?.entity;
      const p = entity
        ? await this.payments
            .findOne({ 'gateway.orderId': entity.order_id })
            .lean<BusinessPaymentDoc>()
            .exec()
        : null;
      if (!entity || !p) return this.webhooks.markProcessed(webhookEventId, 'IGNORED', 'Unknown order');
      if (entity.amount !== p.amountPaise) {
        // Amount integrity: never mark success; flag for reconciliation (ARCHITECTURE §6.5).
        await this.payments.updateOne({ _id: p._id }, { $set: { reconciliation: { status: 'EXCEPTION' } } });
        return this.webhooks.markProcessed(webhookEventId, 'FAILED', 'AMOUNT_MISMATCH');
      }
      await this.txn.run((session) =>
        this.applySuccess(
          p._id,
          { gatewayPaymentId: entity.id, ...(entity.method ? { method: entity.method } : {}) },
          'system:razorpay',
          undefined,
          session,
        ),
      );
    } else if (body.event === 'payment.failed') {
      const entity = body.payload.payment?.entity;
      if (entity)
        await this.payments.updateOne(
          { 'gateway.orderId': entity.order_id, status: { $in: OPEN_ONLINE } },
          {
            $set: { status: 'FAILED', failureReason: entity.error_description ?? 'Payment failed' },
            $inc: { version: 1 },
          },
        );
    } else if (body.event === 'refund.processed' || body.event === 'refund.failed') {
      const entity = body.payload.refund?.entity;
      const refund = entity
        ? await this.refunds.findOne({ gatewayRefundId: entity.id }).lean<BusinessRefundDoc>().exec()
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
   * The single success path (FR-BPAY-04): captures the money, allocates it (explicitly, or oldest
   * due first over the intended invoices), keeps the rest as unapplied cash and posts the journal.
   */
  private async applySuccess(
    paymentId: Types.ObjectId,
    info: { gatewayPaymentId?: string; method?: string; verifiedBy?: string },
    actor: string,
    explicit: AllocationsInput['allocations'] | undefined,
    session: ClientSession,
  ): Promise<boolean> {
    const p = await this.payments
      .findOneAndUpdate(
        { _id: paymentId, status: { $nin: FINAL } },
        {
          $set: {
            status: 'SUCCESS',
            capturedPaise: 0,
            ...(info.gatewayPaymentId ? { 'gateway.paymentId': info.gatewayPaymentId } : {}),
            ...(info.method ? { 'gateway.method': info.method } : {}),
            ...(info.verifiedBy
              ? { verifiedBy: new Types.ObjectId(info.verifiedBy), verifiedAt: new Date() }
              : {}),
          },
          $inc: { version: 1 },
        },
        { new: true, session },
      )
      .lean<BusinessPaymentDoc>()
      .exec();
    if (!p) return false;
    let plan: Array<{ invoiceId: string; amountPaise: number }>;
    if (explicit?.length) {
      const sum = explicit.reduce((a, x) => a + x.amountPaise, 0);
      if (sum > p.amountPaise)
        throw new DomainError('AMOUNT_EXCEEDS_BALANCE', 'Allocations are more than the payment amount.', [
          { field: 'allocations' },
        ]);
      plan = explicit;
    } else {
      const open = await this.invoices.payableFor(
        p.companyId,
        p.intendedInvoiceIds.length ? p.intendedInvoiceIds : undefined,
        session,
      );
      plan = fifoAllocate(
        p.amountPaise,
        open.map((i) => ({ id: i._id.toHexString(), balancePaise: i.balancePaise })),
      ).allocations;
    }
    const allocated = await this.allocateWithin(p, plan, actor, session);
    await this.payments.updateOne(
      { _id: p._id },
      {
        $set: {
          capturedPaise: p.amountPaise,
          allocatedPaise: allocated,
          unappliedPaise: p.amountPaise - allocated,
        },
      },
      { session },
    );
    await this.ledger.post(
      {
        book: 'BUSINESS',
        refType: 'BUSINESS_PAYMENT',
        refId: p._id.toHexString(),
        partyType: 'COMPANY',
        partyId: p.companyId.toHexString(),
        narration: `Payment ${p.paymentNo} received (${p.mode.toLowerCase()})`,
        postedBy: actor,
        lines: [
          { account: p.mode === 'ONLINE' ? 'GATEWAY_CLEARING' : 'BANK', debitPaise: p.amountPaise },
          { account: 'ACCOUNTS_RECEIVABLE', creditPaise: allocated },
          { account: 'UNAPPLIED_CASH', creditPaise: p.amountPaise - allocated },
        ],
      },
      session,
    );
    const admins = await this.companies.adminUserIds(p.companyId.toHexString());
    await this.notifications.request(
      {
        eventType: 'payment.received',
        priority: 'NORMAL',
        recipients: admins.map((userId) => ({ userId })),
        data: { paymentNo: p.paymentNo, amount: (p.amountPaise / 100).toFixed(2), id: p._id.toHexString() },
      },
      session,
    );
    await this.audit.record(
      {
        actor: actor.startsWith('user:') ? { userId: actor.slice(5) } : { system: actor },
        action: 'business_payment.succeeded',
        entityType: 'BusinessPayment',
        entityId: p._id.toHexString(),
        after: { amountPaise: p.amountPaise, allocated, mode: p.mode },
        isFinancial: true,
      },
      session,
    );
    return true;
  }

  /** Writes allocations and reduces invoice balances; invoices must belong to the payment's company. */
  private async allocateWithin(
    p: BusinessPaymentDoc,
    plan: Array<{ invoiceId: string; amountPaise: number }>,
    actor: string,
    session: ClientSession,
  ): Promise<number> {
    let total = 0;
    for (const a of plan) {
      const inv = await this.invoices.getDoc(a.invoiceId, session);
      if (!inv.companyId.equals(p.companyId)) throw new NotFoundError('Invoice', a.invoiceId);
      await this.invoices.applyPayment(inv._id, a.amountPaise, session);
      await this.allocations.create(
        [
          {
            paymentId: p._id,
            invoiceId: inv._id,
            companyId: p.companyId,
            amountPaise: a.amountPaise,
            allocatedBy: actor,
            allocatedAt: new Date(),
          },
        ],
        { session },
      );
      total += a.amountPaise;
    }
    return total;
  }

  /* ---------------------------------------------------------------- offline (FR-BPAY-02/03/07) */

  async recordOffline(
    user: AuthUser,
    input: BusinessOfflinePaymentInput & { companyId?: string },
    side: 'COMPANY' | 'ADMIN',
    ctx: AuditContext,
  ): Promise<BusinessPaymentDoc> {
    const companyId = new Types.ObjectId(
      side === 'COMPANY' ? requireCompanyScope(user).companyId : (input.companyId as string),
    );
    const company = await this.companies.getById(companyId);
    const enabled = await this.config.get('payment.offlineMethodsEnabled');
    if (!enabled.includes(input.method))
      throw new DomainError('OFFLINE_NOT_ALLOWED', 'This payment method is not accepted.', [
        { field: 'method' },
      ]);
    if (!company.commercialTerms.offlinePaymentAllowed && side === 'COMPANY')
      throw new DomainError('OFFLINE_NOT_ALLOWED', 'Your account pays online only.');
    // Companies attach their own proof; staff recording a payment attach it under their own identity.
    await this.documents.assertUsable(
      input.proofDocId,
      side === 'COMPANY' ? 'COMPANY' : 'PLATFORM',
      side === 'COMPANY' ? companyId.toHexString() : user.id,
      'PAYMENT_PROOF',
    );
    const invoiceIds = [...new Set(input.invoiceIds ?? [])].map((i) => new Types.ObjectId(i));
    if (
      invoiceIds.length &&
      (await this.invoices.payableFor(companyId, invoiceIds)).length !== invoiceIds.length
    )
      throw new DomainError('INVOICE_NOT_PAYABLE', 'Some invoices are not open for payment.', [
        { field: 'invoiceIds' },
      ]);
    const referenceKey = `${input.method}:${input.reference.replace(/\s+/g, '').toUpperCase()}:${(input.bank ?? '').trim().toUpperCase()}`;
    try {
      return await this.txn.run(async (session) => {
        const paymentNo = await this.nextNo(session);
        const [doc] = await this.payments.create(
          [
            {
              paymentNo,
              companyId,
              mode: 'OFFLINE',
              method: input.method,
              intendedInvoiceIds: invoiceIds,
              amountPaise: input.amountPaise,
              offline: {
                reference: input.reference.trim(),
                referenceKey,
                ...(input.bank ? { bank: input.bank.trim() } : {}),
                paidOn: input.paidOn,
                proofDocId: new Types.ObjectId(input.proofDocId),
                ...(input.method === 'CHEQUE'
                  ? {
                      cheque: {
                        date: input.chequeDate as string,
                        status: 'RECEIVED',
                        history: [{ status: 'RECEIVED', at: new Date(), by: new Types.ObjectId(user.id) }],
                      },
                    }
                  : {}),
              },
              status: 'PENDING_VERIFICATION',
              recordedBy: new Types.ObjectId(user.id),
              recordedSide: side,
              reconciliation: { status: 'UNRECONCILED' },
            },
          ],
          { session },
        );
        const finance = (await this.roles.userIdsWithRole('FINANCE_ADMIN'))
          .map(String)
          .filter((u) => u !== user.id);
        await this.notifications.request(
          {
            eventType: 'payment.awaiting_verification',
            priority: 'NORMAL',
            recipients: finance.map((userId) => ({ userId })),
            data: {
              paymentNo,
              company: company.legalName,
              amount: (input.amountPaise / 100).toFixed(2),
              id: String(doc?._id),
            },
          },
          session,
        );
        await this.audit.record(
          {
            actor: actorFromUser(user),
            action: 'business_payment.offline_recorded',
            entityType: 'BusinessPayment',
            entityId: String(doc?._id),
            after: { method: input.method, amountPaise: input.amountPaise, reference: input.reference },
            isFinancial: true,
            context: ctx,
          },
          session,
        );
        return (doc as unknown as { toObject(): BusinessPaymentDoc }).toObject();
      });
    } catch (err) {
      if ((err as { code?: number }).code === 11000)
        throw new DomainError(
          'DUPLICATE_PAYMENT_REFERENCE',
          'This transaction reference has already been recorded.',
          [{ field: 'reference' }],
        );
      throw err;
    }
  }

  private assertChecker(p: BusinessPaymentDoc, user: AuthUser): void {
    if (p.recordedBy.toHexString() === user.id)
      throw new DomainError(
        'MAKER_CHECKER_VIOLATION',
        'You recorded this payment, so someone else must verify it.',
      );
  }

  /** FR-BPAY-03: maker-checker verification; affects balances only now (BR-FIN-02). */
  async verify(
    id: string,
    explicit: AllocationsInput['allocations'] | undefined,
    user: AuthUser,
    ctx: AuditContext,
  ): Promise<BusinessPaymentDoc> {
    const p = await this.getDoc(id);
    if (p.mode !== 'OFFLINE' || p.status !== 'PENDING_VERIFICATION')
      throw new DomainError(
        'INVALID_STATE_TRANSITION',
        'Only offline payments awaiting verification can be verified.',
      );
    if (p.method === 'CHEQUE')
      throw new DomainError('INVALID_STATE_TRANSITION', 'A cheque is verified by marking it cleared.');
    this.assertChecker(p, user);
    await this.txn.run(async (session) => {
      const ok = await this.applySuccess(
        p._id,
        { verifiedBy: user.id },
        `user:${user.id}`,
        explicit,
        session,
      );
      if (!ok) throw new DomainError('STATE_CONFLICT', 'This payment was already processed.');
      await this.audit.record(
        {
          actor: actorFromUser(user),
          action: 'business_payment.verified',
          entityType: 'BusinessPayment',
          entityId: id,
          isFinancial: true,
          context: ctx,
        },
        session,
      );
    });
    return this.getDoc(id);
  }

  async reject(id: string, reason: string, user: AuthUser, ctx: AuditContext): Promise<BusinessPaymentDoc> {
    const p = await this.getDoc(id);
    this.assertChecker(p, user);
    const res = await this.payments.updateOne(
      { _id: p._id, mode: 'OFFLINE', status: 'PENDING_VERIFICATION' },
      {
        $set: {
          status: 'REJECTED',
          rejectionReason: reason,
          verifiedBy: new Types.ObjectId(user.id),
          verifiedAt: new Date(),
        },
        $inc: { version: 1 },
      },
    );
    if (res.modifiedCount !== 1)
      throw new DomainError(
        'INVALID_STATE_TRANSITION',
        'Only offline payments awaiting verification can be rejected.',
      );
    await this.audit.record({
      actor: actorFromUser(user),
      action: 'business_payment.rejected',
      entityType: 'BusinessPayment',
      entityId: id,
      reason,
      isFinancial: true,
      context: ctx,
    });
    return this.getDoc(id);
  }

  /** Cheques: RECEIVED → DEPOSITED → CLEARED (success) or BOUNCED (failed). */
  async chequeStatus(
    id: string,
    status: 'DEPOSITED' | 'CLEARED' | 'BOUNCED',
    note: string | undefined,
    user: AuthUser,
    ctx: AuditContext,
  ) {
    const p = await this.getDoc(id);
    const cheque = p.offline?.cheque;
    if (p.method !== 'CHEQUE' || !cheque || p.status !== 'PENDING_VERIFICATION')
      throw new DomainError('INVALID_STATE_TRANSITION', 'This is not a cheque awaiting clearance.');
    const allowed: Record<string, string[]> = {
      RECEIVED: ['DEPOSITED', 'BOUNCED'],
      DEPOSITED: ['CLEARED', 'BOUNCED'],
    };
    if (!(allowed[cheque.status] ?? []).includes(status))
      throw new DomainError(
        'INVALID_STATE_TRANSITION',
        `A ${cheque.status.toLowerCase()} cheque cannot become ${status.toLowerCase()}.`,
      );
    if (status === 'CLEARED') this.assertChecker(p, user);
    const entry = { status, at: new Date(), by: new Types.ObjectId(user.id), ...(note ? { note } : {}) };
    await this.txn.run(async (session) => {
      const res = await this.payments.updateOne(
        { _id: p._id, version: p.version, 'offline.cheque.status': cheque.status },
        {
          $set: {
            'offline.cheque.status': status,
            ...(status === 'BOUNCED'
              ? { status: 'FAILED', failureReason: `Cheque bounced${note ? `: ${note}` : ''}` }
              : {}),
          },
          $push: { 'offline.cheque.history': entry },
          $inc: { version: 1 },
        },
        { session },
      );
      if (res.modifiedCount !== 1)
        throw new DomainError('CONCURRENT_MODIFICATION', 'The payment changed at the same time. Reload.');
      if (status === 'CLEARED') {
        const ok = await this.applySuccess(
          p._id,
          { verifiedBy: user.id },
          `user:${user.id}`,
          undefined,
          session,
        );
        if (!ok) throw new DomainError('STATE_CONFLICT', 'This payment was already processed.');
      }
      await this.audit.record(
        {
          actor: actorFromUser(user),
          action: `business_payment.cheque_${status.toLowerCase()}`,
          entityType: 'BusinessPayment',
          entityId: id,
          ...(note ? { reason: note } : {}),
          isFinancial: true,
          context: ctx,
        },
        session,
      );
    });
    return this.getDoc(id);
  }

  /* ---------------------------------------------------------------- allocations (FR-BPAY-05) */

  /** Applies unapplied cash to invoices. */
  async allocate(
    id: string,
    plan: AllocationsInput['allocations'],
    user: AuthUser,
    ctx: AuditContext,
  ): Promise<BusinessPaymentDoc> {
    const p = await this.getDoc(id);
    if (!SETTLED.includes(p.status))
      throw new DomainError('INVALID_STATE_TRANSITION', 'Only received payments can be allocated.');
    const sum = plan.reduce((a, x) => a + x.amountPaise, 0);
    await this.txn.run(async (session) => {
      const res = await this.payments.updateOne(
        { _id: p._id, unappliedPaise: { $gte: sum } },
        { $inc: { unappliedPaise: -sum, allocatedPaise: sum, version: 1 } },
        { session },
      );
      if (res.modifiedCount !== 1)
        throw new DomainError(
          'AMOUNT_EXCEEDS_BALANCE',
          'The payment does not have that much unapplied money.',
        );
      await this.allocateWithin(p, plan, `user:${user.id}`, session);
      await this.ledger.post(
        {
          book: 'BUSINESS',
          refType: 'BUSINESS_PAYMENT',
          refId: id,
          partyType: 'COMPANY',
          partyId: p.companyId.toHexString(),
          narration: `Unapplied cash of ${p.paymentNo} allocated`,
          postedBy: user.id,
          lines: [
            { account: 'UNAPPLIED_CASH', debitPaise: sum },
            { account: 'ACCOUNTS_RECEIVABLE', creditPaise: sum },
          ],
        },
        session,
      );
      await this.audit.record(
        {
          actor: actorFromUser(user),
          action: 'business_payment.allocated',
          entityType: 'BusinessPayment',
          entityId: id,
          after: { plan },
          isFinancial: true,
          context: ctx,
        },
        session,
      );
    });
    return this.getDoc(id);
  }

  /** Reverses an allocation: the invoice owes it again and the money becomes unapplied. */
  async reverseAllocation(
    allocationId: string,
    reason: string,
    user: AuthUser,
    ctx: AuditContext,
  ): Promise<BusinessPaymentDoc> {
    const a = Types.ObjectId.isValid(allocationId)
      ? await this.allocations.findById(allocationId).lean<AllocationDoc>().exec()
      : null;
    if (!a || a.reversedAt) throw new NotFoundError('Allocation', allocationId);
    await this.txn.run(async (session) => {
      const res = await this.allocations.updateOne(
        { _id: a._id, reversedAt: { $exists: false } },
        { $set: { reversedAt: new Date(), reversedBy: new Types.ObjectId(user.id), reversalReason: reason } },
        { session },
      );
      if (res.modifiedCount !== 1) throw new DomainError('CONCURRENT_MODIFICATION', 'Already reversed.');
      await this.invoices.reversePayment(a.invoiceId, a.amountPaise, session);
      await this.payments.updateOne(
        { _id: a.paymentId, allocatedPaise: { $gte: a.amountPaise } },
        { $inc: { allocatedPaise: -a.amountPaise, unappliedPaise: a.amountPaise, version: 1 } },
        { session },
      );
      await this.ledger.post(
        {
          book: 'BUSINESS',
          refType: 'PAYMENT_ALLOCATION',
          refId: allocationId,
          partyType: 'COMPANY',
          partyId: a.companyId.toHexString(),
          narration: `Allocation reversed: ${reason}`,
          postedBy: user.id,
          lines: [
            { account: 'ACCOUNTS_RECEIVABLE', debitPaise: a.amountPaise },
            { account: 'UNAPPLIED_CASH', creditPaise: a.amountPaise },
          ],
        },
        session,
      );
      await this.audit.record(
        {
          actor: actorFromUser(user),
          action: 'business_payment.allocation_reversed',
          entityType: 'BusinessPayment',
          entityId: a.paymentId.toHexString(),
          reason,
          isFinancial: true,
          context: ctx,
        },
        session,
      );
    });
    return this.getDoc(a.paymentId);
  }

  /* ---------------------------------------------------------------- refunds (FR-RFD-01..05) */

  /**
   * Refunds come out of unapplied cash (reverse an allocation first to refund money applied to an
   * invoice). Up to `refund.secondApprovalThresholdPaise` the requester's request is processed
   * at once; above it a different user with `refund.approve` must approve.
   */
  async requestRefund(
    paymentId: string,
    input: BusinessRefundInput,
    user: AuthUser,
    ctx: AuditContext,
  ): Promise<BusinessRefundDoc> {
    const p = await this.getDoc(paymentId);
    if (!SETTLED.includes(p.status))
      throw new DomainError('PAYMENT_NOT_REFUNDABLE', 'Only received payments can be refunded.');
    if (input.amountPaise > p.unappliedPaise)
      throw new DomainError(
        'REFUND_EXCEEDS_CAPTURED',
        `Only ₹${(p.unappliedPaise / 100).toFixed(2)} of this payment is unapplied. Reverse an allocation to refund more.`,
      );
    const threshold = await this.config.get('refund.secondApprovalThresholdPaise');
    const [doc] = await this.refunds.create([
      {
        paymentId: p._id,
        companyId: p.companyId,
        amountPaise: input.amountPaise,
        reason: input.reason,
        mode: input.mode ?? p.mode,
        status: 'PENDING_APPROVAL',
        requestedBy: new Types.ObjectId(user.id),
      },
    ]);
    const refund = (doc as unknown as { toObject(): BusinessRefundDoc }).toObject();
    await this.audit.record({
      actor: actorFromUser(user),
      action: 'business_refund.requested',
      entityType: 'BusinessRefund',
      entityId: refund._id.toHexString(),
      after: { amountPaise: input.amountPaise, paymentId },
      reason: input.reason,
      isFinancial: true,
      context: ctx,
    });
    if (input.amountPaise <= threshold) await this.approveRefund(refund._id.toHexString(), user, ctx, true);
    return this.getRefund(refund._id.toHexString());
  }

  async approveRefund(
    id: string,
    user: AuthUser,
    ctx: AuditContext,
    selfApproved = false,
  ): Promise<BusinessRefundDoc> {
    const refund = await this.getRefund(id);
    if (!selfApproved && refund.requestedBy.toHexString() === user.id)
      throw new DomainError(
        'MAKER_CHECKER_VIOLATION',
        'You requested this refund, so someone else must approve it.',
      );
    const next = refund.mode === 'ONLINE' ? 'PROCESSING' : 'APPROVED';
    await this.txn.run(async (session) => {
      const claimed = await this.refunds.updateOne(
        { _id: refund._id, status: 'PENDING_APPROVAL' },
        { $set: { status: next, approvedBy: new Types.ObjectId(user.id) }, $inc: { version: 1 } },
        { session },
      );
      if (claimed.modifiedCount !== 1)
        throw new DomainError('INVALID_STATE_TRANSITION', 'This refund is not waiting for approval.');
      // FR-RFD-04: refunded never exceeds captured, and only unapplied cash is refunded.
      const reserved = await this.payments.updateOne(
        {
          _id: refund.paymentId,
          status: { $in: SETTLED },
          unappliedPaise: { $gte: refund.amountPaise },
          $expr: { $lte: [{ $add: ['$refundedPaise', refund.amountPaise] }, '$capturedPaise'] },
        },
        { $inc: { refundedPaise: refund.amountPaise, unappliedPaise: -refund.amountPaise, version: 1 } },
        { session },
      );
      if (reserved.modifiedCount !== 1)
        throw new DomainError('REFUND_EXCEEDS_CAPTURED', 'The refund would exceed the amount available.');
      await this.audit.record(
        {
          actor: actorFromUser(user),
          action: 'business_refund.approved',
          entityType: 'BusinessRefund',
          entityId: id,
          after: { amountPaise: refund.amountPaise },
          isFinancial: true,
          context: ctx,
        },
        session,
      );
    });
    if (refund.mode === 'ONLINE') {
      const p = await this.getDoc(refund.paymentId);
      try {
        const result = await this.gateway.refund(p.gateway?.paymentId ?? '', refund.amountPaise, {
          domain: 'BUSINESS',
          refundId: id,
        });
        await this.refunds.updateOne({ _id: refund._id }, { $set: { gatewayRefundId: result.refundId } });
        if (result.status === 'processed')
          await this.txn.run((session) => this.markRefundProcessed(refund._id, session));
      } catch (err) {
        await this.failRefund(refund._id, err instanceof Error ? err.message : 'Gateway error');
        throw err;
      }
    }
    return this.getRefund(id);
  }

  async rejectRefund(
    id: string,
    reason: string,
    user: AuthUser,
    ctx: AuditContext,
  ): Promise<BusinessRefundDoc> {
    const res = await this.refunds.updateOne(
      { _id: id, status: 'PENDING_APPROVAL' },
      { $set: { status: 'REJECTED', failureReason: reason, approvedBy: new Types.ObjectId(user.id) } },
    );
    if (res.modifiedCount !== 1)
      throw new DomainError('INVALID_STATE_TRANSITION', 'This refund is not waiting for approval.');
    await this.audit.record({
      actor: actorFromUser(user),
      action: 'business_refund.rejected',
      entityType: 'BusinessRefund',
      entityId: id,
      reason,
      isFinancial: true,
      context: ctx,
    });
    return this.getRefund(id);
  }

  async completeOfflineRefund(
    id: string,
    reference: string,
    user: AuthUser,
    ctx: AuditContext,
  ): Promise<BusinessRefundDoc> {
    const refund = await this.getRefund(id);
    if (refund.mode !== 'OFFLINE' || refund.status !== 'APPROVED')
      throw new DomainError('INVALID_STATE_TRANSITION', 'Only approved offline refunds can be completed.');
    await this.txn.run(async (session) => {
      await this.refunds.updateOne(
        { _id: refund._id },
        { $set: { offlineReference: reference } },
        { session },
      );
      await this.markRefundProcessed(refund._id, session);
      await this.audit.record(
        {
          actor: actorFromUser(user),
          action: 'business_refund.paid_offline',
          entityType: 'BusinessRefund',
          entityId: id,
          after: { reference },
          isFinancial: true,
          context: ctx,
        },
        session,
      );
    });
    return this.getRefund(id);
  }

  private async markRefundProcessed(refundId: Types.ObjectId, session: ClientSession): Promise<void> {
    const refund = await this.refunds
      .findOneAndUpdate(
        { _id: refundId, status: { $in: ['PROCESSING', 'APPROVED'] } },
        { $set: { status: 'PROCESSED', processedAt: new Date() } },
        { new: true, session },
      )
      .lean<BusinessRefundDoc>()
      .exec();
    if (!refund) return; // duplicate webhook
    const p = await this.getDoc(refund.paymentId, session);
    await this.payments.updateOne(
      { _id: p._id },
      { $set: { status: p.refundedPaise >= p.capturedPaise ? 'REFUNDED' : 'PARTIALLY_REFUNDED' } },
      { session },
    );
    await this.ledger.post(
      {
        book: 'BUSINESS',
        refType: 'REFUND',
        refId: refund._id.toHexString(),
        partyType: 'COMPANY',
        partyId: p.companyId.toHexString(),
        narration: `Refund on ${p.paymentNo}`,
        lines: [
          { account: 'UNAPPLIED_CASH', debitPaise: refund.amountPaise },
          {
            account: refund.mode === 'ONLINE' ? 'GATEWAY_CLEARING' : 'BANK',
            creditPaise: refund.amountPaise,
          },
        ],
      },
      session,
    );
  }

  private async failRefund(refundId: Types.ObjectId, reason: string): Promise<void> {
    await this.txn.run(async (session) => {
      const refund = await this.refunds
        .findOneAndUpdate(
          { _id: refundId, status: { $in: ['PROCESSING', 'APPROVED'] } },
          { $set: { status: 'FAILED', failureReason: reason } },
          { new: true, session },
        )
        .lean<BusinessRefundDoc>()
        .exec();
      if (refund)
        await this.payments.updateOne(
          { _id: refund.paymentId },
          { $inc: { refundedPaise: -refund.amountPaise, unappliedPaise: refund.amountPaise } },
          { session },
        );
    });
  }

  private async getRefund(id: string | Types.ObjectId): Promise<BusinessRefundDoc> {
    const r = Types.ObjectId.isValid(id)
      ? await this.refunds.findById(id).lean<BusinessRefundDoc>().exec()
      : null;
    if (!r) throw new NotFoundError('Refund', String(id));
    return r;
  }

  async listRefunds(
    q: z.infer<typeof businessRefundListQuerySchema>,
  ): Promise<{ items: BusinessRefundView[]; meta: PageMeta }> {
    const { docs, meta } = await findPage(this.refunds, q.status ? { status: q.status } : {}, q);
    return { items: await this.refundViews(docs), meta };
  }

  async refundViews(docs: BusinessRefundDoc[]): Promise<BusinessRefundView[]> {
    const names = await this.companies.namesByIds(
      [...new Set(docs.map((d) => d.companyId.toHexString()))].map((i) => new Types.ObjectId(i)),
    );
    const nos = new Map(
      (
        await this.payments
          .find({ _id: { $in: docs.map((d) => d.paymentId) } }, { paymentNo: 1 })
          .lean<BusinessPaymentDoc[]>()
          .exec()
      ).map((p) => [p._id.toHexString(), p.paymentNo]),
    );
    return docs.map((r) => ({
      id: r._id.toHexString(),
      paymentId: r.paymentId.toHexString(),
      paymentNo: nos.get(r.paymentId.toHexString()) ?? '',
      companyId: r.companyId.toHexString(),
      companyName: names.get(r.companyId.toHexString()) ?? '',
      amountPaise: r.amountPaise,
      reason: r.reason,
      mode: r.mode,
      status: r.status,
      ...(r.gatewayRefundId ? { gatewayRefundId: r.gatewayRefundId } : {}),
      ...(r.offlineReference ? { offlineReference: r.offlineReference } : {}),
      requestedBy: r.requestedBy.toHexString(),
      ...(r.approvedBy ? { approvedBy: r.approvedBy.toHexString() } : {}),
      ...(r.processedAt ? { processedAt: r.processedAt.toISOString() } : {}),
      ...(r.failureReason ? { failureReason: r.failureReason } : {}),
      createdAt: r.createdAt.toISOString(),
    }));
  }

  async refundView(r: BusinessRefundDoc): Promise<BusinessRefundView> {
    const [v] = await this.refundViews([r]);
    return v as BusinessRefundView;
  }

  /* ---------------------------------------------------------------- reads */

  async getDoc(id: string | Types.ObjectId, session?: ClientSession): Promise<BusinessPaymentDoc> {
    const doc = Types.ObjectId.isValid(id)
      ? await this.payments.findById(id, undefined, { session }).lean<BusinessPaymentDoc>().exec()
      : null;
    if (!doc) throw new NotFoundError('Payment', String(id));
    return doc;
  }

  async getMine(user: AuthUser, id: string): Promise<BusinessPaymentDoc> {
    const scope = requireCompanyScope(user);
    const doc = Types.ObjectId.isValid(id)
      ? await this.payments
          .findOne({ _id: id, companyId: new Types.ObjectId(scope.companyId) })
          .lean<BusinessPaymentDoc>()
          .exec()
      : null;
    if (!doc) throw new NotFoundError('Payment', id);
    return doc;
  }

  async listMine(
    user: AuthUser,
    q: { page: number; pageSize: number },
  ): Promise<{ items: BusinessPaymentView[]; meta: PageMeta }> {
    const scope = requireCompanyScope(user);
    const { docs, meta } = await findPage(
      this.payments,
      { companyId: new Types.ObjectId(scope.companyId), status: { $ne: 'CREATED' } },
      q,
    );
    return { items: await this.toViews(docs), meta };
  }

  async adminList(
    q: z.infer<typeof businessPaymentListQuerySchema>,
  ): Promise<{ items: BusinessPaymentView[]; meta: PageMeta }> {
    const filter: FilterQuery<BusinessPaymentDoc> = {};
    if (q.status) filter.status = q.status;
    if (q.mode) filter.mode = q.mode;
    if (q.method) filter.method = q.method;
    if (q.companyId) filter.companyId = new Types.ObjectId(q.companyId);
    if (q.from || q.to)
      filter.createdAt = {
        ...(q.from ? { $gte: new Date(`${q.from}T00:00:00+05:30`) } : {}),
        ...(q.to ? { $lte: new Date(`${q.to}T23:59:59+05:30`) } : {}),
      };
    const sort: Record<string, 1 | -1> =
      q.status === 'PENDING_VERIFICATION' ? { createdAt: 1, _id: 1 } : { createdAt: -1, _id: -1 };
    const { docs, meta } = await findPage(this.payments, filter, q, sort);
    return { items: await this.toViews(docs), meta };
  }

  async unapplied(): Promise<UnappliedPaymentView[]> {
    const docs = await this.payments
      .find({ unappliedPaise: { $gt: 0 } })
      .sort({ createdAt: 1 })
      .limit(500)
      .lean<BusinessPaymentDoc[]>()
      .exec();
    const names = await this.companies.namesByIds(
      [...new Set(docs.map((d) => d.companyId.toHexString()))].map((i) => new Types.ObjectId(i)),
    );
    return docs.map((d) => ({
      paymentId: d._id.toHexString(),
      paymentNo: d.paymentNo,
      companyId: d.companyId.toHexString(),
      companyName: names.get(d.companyId.toHexString()) ?? '',
      unappliedPaise: d.unappliedPaise,
      receivedAt: (d.verifiedAt ?? d.createdAt).toISOString(),
    }));
  }

  async toViews(docs: BusinessPaymentDoc[]): Promise<BusinessPaymentView[]> {
    if (docs.length === 0) return [];
    const [names, allocs] = await Promise.all([
      this.companies.namesByIds(
        [...new Set(docs.map((d) => d.companyId.toHexString()))].map((i) => new Types.ObjectId(i)),
      ),
      this.allocations
        .find({ paymentId: { $in: docs.map((d) => d._id) } })
        .lean<AllocationDoc[]>()
        .exec(),
    ]);
    const invNos = new Map(
      (
        await this.invoiceModel
          .find({ _id: { $in: allocs.map((a) => a.invoiceId) } }, { invoiceNo: 1 })
          .lean<InvoiceDoc[]>()
          .exec()
      ).map((i) => [i._id.toHexString(), i.invoiceNo ?? '']),
    );
    return docs.map((d) => ({
      id: d._id.toHexString(),
      paymentNo: d.paymentNo,
      companyId: d.companyId.toHexString(),
      companyName: names.get(d.companyId.toHexString()) ?? '',
      mode: d.mode,
      ...(d.method ? { method: d.method } : {}),
      amountPaise: d.amountPaise,
      currency: 'INR' as const,
      status: d.status,
      displayStatus: displayPaymentStatus(d.status),
      ...(d.gateway
        ? {
            gateway: {
              orderId: d.gateway.orderId,
              ...(d.gateway.paymentId ? { paymentId: d.gateway.paymentId } : {}),
              ...(d.gateway.method ? { method: d.gateway.method } : {}),
            },
          }
        : {}),
      ...(d.offline
        ? {
            offline: {
              reference: d.offline.reference,
              ...(d.offline.bank ? { bank: d.offline.bank } : {}),
              paidOn: d.offline.paidOn,
              proofDocId: String(d.offline.proofDocId),
              ...(d.offline.cheque
                ? {
                    cheque: {
                      date: d.offline.cheque.date,
                      status: d.offline.cheque.status,
                      history: d.offline.cheque.history.map((h) => ({
                        status: h.status,
                        at: new Date(h.at).toISOString(),
                        ...(h.note ? { note: h.note } : {}),
                      })),
                    },
                  }
                : {}),
            },
          }
        : {}),
      capturedPaise: d.capturedPaise,
      allocatedPaise: d.allocatedPaise,
      unappliedPaise: d.unappliedPaise,
      refundedPaise: d.refundedPaise,
      intendedInvoiceIds: d.intendedInvoiceIds.map(String),
      allocations: allocs
        .filter((a) => a.paymentId.equals(d._id))
        .map((a) => ({
          id: a._id.toHexString(),
          invoiceId: a.invoiceId.toHexString(),
          invoiceNo: invNos.get(a.invoiceId.toHexString()) ?? '',
          amountPaise: a.amountPaise,
          allocatedAt: a.allocatedAt.toISOString(),
          ...(a.reversedAt ? { reversedAt: a.reversedAt.toISOString() } : {}),
        })),
      recordedBy: d.recordedBy.toHexString(),
      ...(d.verifiedBy ? { verifiedBy: d.verifiedBy.toHexString() } : {}),
      ...(d.verifiedAt ? { verifiedAt: d.verifiedAt.toISOString() } : {}),
      ...(d.rejectionReason ? { rejectionReason: d.rejectionReason } : {}),
      ...(d.reconciliation ? { reconciliation: { status: d.reconciliation.status } } : {}),
      createdAt: d.createdAt.toISOString(),
      version: d.version,
    }));
  }

  async toView(doc: BusinessPaymentDoc): Promise<BusinessPaymentView> {
    const [v] = await this.toViews([doc]);
    return v as BusinessPaymentView;
  }
}

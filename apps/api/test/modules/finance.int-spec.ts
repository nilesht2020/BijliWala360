import { getModelToken } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';
import { OUTBOX_MODEL, type OutboxDoc } from '../../src/core/database/core.schemas';
import { FakePaymentGateway, PaymentGateway } from '../../src/core/finance/payment-gateway';
import { WebhookIngestionService } from '../../src/core/finance/webhooks';
import { DomainEventBus } from '../../src/core/outbox/event-bus';
import { OutboxRelay, type EventPublisher } from '../../src/core/outbox/outbox.relay';
import type { PublishedEvent } from '../../src/core/outbox/outbox.service';
import { AllocationModule } from '../../src/modules/allocation/allocation.module';
import { AuthModule } from '../../src/modules/auth/auth.module';
import { CatalogModule } from '../../src/modules/catalog/catalog.module';
import { CompaniesModule } from '../../src/modules/companies/companies.module';
import { DocumentsModule } from '../../src/modules/documents/documents.module';
import { EnquiriesModule } from '../../src/modules/enquiries/enquiries.module';
import { ExecutionModule } from '../../src/modules/execution/execution.module';
import { FinanceOpsModule } from '../../src/modules/finance/finance-ops.module';
import { JobsModule } from '../../src/modules/jobs/jobs.module';
import { NotificationsModule } from '../../src/modules/notifications/notifications.module';
import { PayrollModule } from '../../src/modules/payroll/payroll.module';
import { PersonsModule } from '../../src/modules/persons/persons.module';
import { PlatformModule } from '../../src/modules/platform/platform.module';
import { ProfessionalsModule } from '../../src/modules/professionals/professionals.module';
import { QuotationsModule } from '../../src/modules/quotations/quotations.module';
import { UsersModule } from '../../src/modules/users/users.module';
import { VendorsModule } from '../../src/modules/vendors/vendors.module';
import { WorkOrdersModule } from '../../src/modules/work-orders/work-orders.module';
import { adminSignIn, seedAdmin } from '../setup/auth-helpers';
import { createTestApp, type TestApp } from '../setup/harness';
import {
  addDays,
  api,
  bearer,
  createAllocationFixtures,
  istNow,
  key,
  runningSchedule,
  SITE,
} from '../support/allocation-fixtures';

const PDF = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(300, 0x20), Buffer.from('\n%%EOF')]);

describe('Phase 7: invoices, payments, refunds, reconciliation and payroll', () => {
  let t: TestApp;
  let fx: Awaited<ReturnType<typeof createAllocationFixtures>>;
  let finance: string;
  let finance2: string;
  let approver: string;
  let payrollAdmin: string;
  let payrollApprover: string;

  const pump = async () => {
    const bus = t.app.get(DomainEventBus);
    const publisher: EventPublisher = { publish: (e: PublishedEvent) => bus.dispatch(e) };
    await new OutboxRelay(t.app.get<Model<OutboxDoc>>(getModelToken(OUTBOX_MODEL)), publisher).tick();
  };

  const upload = async (
    token: string,
    owner: { type: string; id: string },
    typeCode: string,
    file: Buffer,
    mime: string,
  ) => {
    const intent = await t
      .http()
      .post(api('/documents/upload-intent'))
      .set(bearer(token))
      .send({
        typeCode,
        owner,
        fileName: `f.${mime === 'text/csv' ? 'csv' : 'pdf'}`,
        mime,
        sizeBytes: file.length,
      })
      .expect(201);
    await t.http().put(intent.body.data.uploadUrl).set('Content-Type', mime).send(file).expect(200);
    const done = await t
      .http()
      .post(api(`/documents/${intent.body.data.documentId}/complete`))
      .set(bearer(token))
      .expect(200);
    expect(done.body.data.status).toBe('UPLOADED');
    return intent.body.data.documentId as string;
  };

  const userIdOf = async (token: string) =>
    (await t.http().get(api('/auth/me')).set(bearer(token)).expect(200)).body.data.id as string;

  beforeAll(async () => {
    t = await createTestApp({
      realAuth: true,
      imports: [
        UsersModule,
        AuthModule,
        NotificationsModule,
        PlatformModule,
        CatalogModule,
        DocumentsModule,
        CompaniesModule,
        EnquiriesModule,
        JobsModule,
        QuotationsModule,
        WorkOrdersModule,
        PersonsModule,
        ProfessionalsModule,
        VendorsModule,
        AllocationModule,
        ExecutionModule,
        FinanceOpsModule,
        PayrollModule,
      ],
    });
    fx = await createAllocationFixtures(t);
    finance = await adminSignIn(t, t.agent(), await seedAdmin(t, ['FINANCE_ADMIN']));
    finance2 = await adminSignIn(t, t.agent(), await seedAdmin(t, ['FINANCE_ADMIN']));
    approver = await adminSignIn(t, t.agent(), await seedAdmin(t, ['FINANCE_APPROVER']));
    payrollAdmin = await adminSignIn(t, t.agent(), await seedAdmin(t, ['PAYROLL_ADMIN']));
    payrollApprover = await adminSignIn(t, t.agent(), await seedAdmin(t, ['PAYROLL_APPROVER']));
  });

  beforeEach(async () => {
    await t.redis.flushall();
  });

  afterAll(async () => {
    await t?.close();
  });

  /** A staffed job with one professional who checked in today, confirmed by the company. */
  async function confirmedDay() {
    const c = await fx.activeCompany();
    const job = await fx.signedJob(c, 1, runningSchedule(20), { advancePct: 20 });
    const p = await fx.professional(`Pro ${Date.now()}`);
    const [a] = await fx.staff(job, [p]);
    const rec = await t
      .http()
      .post(api(`/assignments/${a}/attendance/check-in`))
      .set(bearer(p.token))
      .set('Idempotency-Key', key('in'))
      .send({ lat: SITE.lat, lng: SITE.lng })
      .expect(201);
    await t
      .http()
      .post(api(`/attendance/${rec.body.data.id}/review`))
      .set(bearer(c.token))
      .send({ status: 'CONFIRMED' })
      .expect(200);
    return { c, job, p, assignmentId: a as string, attendanceId: rec.body.data.id as string };
  }

  async function issuedInvoice(jobId: string, body: object) {
    const draft = await t
      .http()
      .post(api(`/admin/jobs/${jobId}/invoices`))
      .set(bearer(finance))
      .send(body)
      .expect(201);
    const issued = await t
      .http()
      .post(api(`/admin/invoices/${draft.body.data.id}/issue`))
      .set(bearer(finance))
      .set('Idempotency-Key', key('issue'))
      .expect(200);
    return issued.body.data as {
      id: string;
      invoiceNo: string;
      totalPaise: number;
      balancePaise: number;
      status: string;
      lines: Array<{ amountPaise: number }>;
    };
  }

  it('bills approved attendance once, issues gap-free numbers and posts the receivable (FR-INVC, FR-BIL-01)', async () => {
    const { c, job } = await confirmedDay();
    const today = istNow().date;
    const period = { basis: 'ATTENDANCE', from: addDays(today, -1), to: today };
    const draft = await t
      .http()
      .post(api(`/admin/jobs/${job.jobId}/invoices`))
      .set(bearer(finance))
      .send(period)
      .expect(201);
    expect(draft.body.data).toMatchObject({ status: 'DRAFT', attendanceDays: 1, supplyType: 'INTRA' });
    expect(draft.body.data.lines[0]).toMatchObject({
      quantity: 1,
      ratePaise: 120_000,
      amountPaise: 120_000,
      cgstPaise: 10_800,
      sgstPaise: 10_800,
    });
    // The same day cannot be billed twice; cancelling the draft releases it.
    const again = await t
      .http()
      .post(api(`/admin/jobs/${job.jobId}/invoices`))
      .set(bearer(finance))
      .send(period)
      .expect(422);
    expect(again.body.error.code).toBe('NOTHING_TO_BILL');
    await t
      .http()
      .post(api(`/admin/invoices/${draft.body.data.id}/cancel`))
      .set(bearer(finance))
      .send({ reason: 'Regenerate' })
      .expect(200);
    const inv = await issuedInvoice(job.jobId, period);
    expect(inv.invoiceNo).toMatch(/^SC\/\d{4}-\d{2}\/\d{6}$/);
    expect(inv).toMatchObject({ status: 'ISSUED', totalPaise: 141_600, balancePaise: 141_600 });
    const next = await issuedInvoice(job.jobId, { basis: 'MILESTONE', milestoneRef: 'ADVANCE' });
    expect(Number(next.invoiceNo.slice(-6))).toBe(Number(inv.invoiceNo.slice(-6)) + 1);
    const dupMilestone = await t
      .http()
      .post(api(`/admin/jobs/${job.jobId}/invoices`))
      .set(bearer(finance))
      .send({ basis: 'MILESTONE', milestoneRef: 'ADVANCE' })
      .expect(422);
    expect(dupMilestone.body.error.code).toBe('INVOICE_LOCKED');
    const ledger = await t.connection
      .collection('ledger_entries')
      .find({ refType: 'INVOICE', refId: inv.id })
      .toArray();
    expect(ledger.map((l) => [l.account, l.debitPaise, l.creditPaise])).toEqual(
      expect.arrayContaining([['ACCOUNTS_RECEIVABLE', 141_600, 0]]),
    );
    // Company sees its own invoice, not drafts or other companies'.
    const mine = await t.http().get(api('/invoices')).set(bearer(c.token)).expect(200);
    expect(mine.body.data.map((i: { id: string }) => i.id)).toEqual(
      expect.arrayContaining([inv.id, next.id]),
    );
    const other = await fx.activeCompany();
    await t
      .http()
      .get(api(`/invoices/${inv.id}`))
      .set(bearer(other.token))
      .expect(404);
    await t.http().get(api('/admin/invoices')).set(bearer(c.token)).expect(403);
    const pdf = await t
      .http()
      .get(api(`/invoices/${inv.id}/pdf-url`))
      .set(bearer(c.token))
      .expect(200);
    expect(pdf.body.data.url).toBeTruthy();
    // Credit note reduces the balance; it cannot exceed it.
    await t
      .http()
      .post(api(`/admin/invoices/${inv.id}/credit-notes`))
      .set(bearer(finance))
      .set('Idempotency-Key', key('cn'))
      .send({ taxablePaise: 10_000, reason: 'Half-day billed as full' })
      .expect(201);
    const afterCn = await t
      .http()
      .get(api(`/admin/invoices/${inv.id}`))
      .set(bearer(finance))
      .expect(200);
    expect(afterCn.body.data).toMatchObject({ creditedPaise: 11_800, balancePaise: 129_800 });
    expect(afterCn.body.data.creditNotes[0].creditNoteNo).toMatch(/^SCCN\//);
    const tooBig = await t
      .http()
      .post(api(`/admin/invoices/${inv.id}/credit-notes`))
      .set(bearer(finance))
      .set('Idempotency-Key', key('cn'))
      .send({ taxablePaise: 500_000, reason: 'Too much' })
      .expect(422);
    expect(tooBig.body.error.code).toBe('AMOUNT_EXCEEDS_BALANCE');
  });

  it('settles an online payment from the webhook only once (FR-BPAY-01, FR-WHK-02/04)', async () => {
    const { c, job } = await confirmedDay();
    const inv = await issuedInvoice(job.jobId, { basis: 'MILESTONE', milestoneRef: 'ADVANCE' });
    const order = await t
      .http()
      .post(api('/payments/online'))
      .set(bearer(c.token))
      .set('Idempotency-Key', key('pay'))
      .send({ invoiceIds: [inv.id] })
      .expect(201);
    expect(order.body.data.razorpay.amount).toBe(inv.balancePaise);
    const tooMuch = await t
      .http()
      .post(api('/payments/online'))
      .set(bearer(c.token))
      .set('Idempotency-Key', key('pay'))
      .send({ invoiceIds: [inv.id], amountPaise: inv.balancePaise + 1 })
      .expect(422);
    expect(tooMuch.body.error.code).toBe('AMOUNT_EXCEEDS_BALANCE');
    const gateway = t.app.get(PaymentGateway) as FakePaymentGateway;
    const fakeOrder = gateway.orders.get(order.body.data.razorpay.orderId);
    if (!fakeOrder) throw new Error('order missing');
    const checkout = gateway.checkoutResult(fakeOrder.orderId);
    await t
      .http()
      .post(api(`/payments/${order.body.data.paymentId}/verify`))
      .set(bearer(c.token))
      .send(checkout)
      .expect(200);
    let p = await t
      .http()
      .get(api(`/payments/${order.body.data.paymentId}`))
      .set(bearer(c.token))
      .expect(200);
    expect(p.body.data).toMatchObject({ status: 'PENDING_CONFIRMATION', displayStatus: 'PENDING' });
    // The webhook is the source of truth; duplicates (same or new event id) change nothing.
    const hook = gateway.webhook('payment.captured', fakeOrder, checkout.razorpay_payment_id);
    const ingest = t.app.get(WebhookIngestionService);
    await ingest.ingest(hook.body, hook.signature, hook.eventId);
    expect((await ingest.ingest(hook.body, hook.signature, hook.eventId)).duplicate).toBe(true);
    await ingest.ingest(hook.body, hook.signature, `${hook.eventId}-redelivered`);
    await pump();
    p = await t
      .http()
      .get(api(`/payments/${order.body.data.paymentId}`))
      .set(bearer(c.token))
      .expect(200);
    expect(p.body.data).toMatchObject({
      status: 'SUCCESS',
      displayStatus: 'SUCCESSFUL',
      allocatedPaise: inv.balancePaise,
      unappliedPaise: 0,
    });
    const paid = await t
      .http()
      .get(api(`/invoices/${inv.id}`))
      .set(bearer(c.token))
      .expect(200);
    expect(paid.body.data).toMatchObject({ status: 'PAID', balancePaise: 0, paidPaise: inv.totalPaise });
    const journals = await t.connection
      .collection('ledger_entries')
      .countDocuments({ refType: 'BUSINESS_PAYMENT', refId: order.body.data.paymentId });
    expect(journals).toBe(2); // one balanced journal: clearing debit + receivable credit
    // A late "failed" event cannot downgrade the captured payment.
    // (Razorpay reports a failed retry attempt under its own payment id.)
    const failed = gateway.webhook('payment.failed', fakeOrder, `${checkout.razorpay_payment_id}_retry`);
    await ingest.ingest(failed.body, failed.signature, failed.eventId);
    await pump();
    p = await t
      .http()
      .get(api(`/payments/${order.body.data.paymentId}`))
      .set(bearer(c.token))
      .expect(200);
    expect(p.body.data.status).toBe('SUCCESS');

    // Gateway reconciliation matches it; a planted amount mismatch is flagged (FR-REC-01).
    const today = istNow().date;
    const ok = await t
      .http()
      .post(api('/admin/reconciliation/runs'))
      .set(bearer(finance))
      .send({ from: today, to: today })
      .expect(201);
    const okItems = await t
      .http()
      .get(api(`/admin/reconciliation/runs/${ok.body.data.id}/items`))
      .set(bearer(finance))
      .expect(200);
    const mine = okItems.body.data.find(
      (i: { externalRef?: string }) => i.externalRef === checkout.razorpay_payment_id,
    );
    expect(mine.result).toBe('MATCHED');
    const gp = gateway.payments.get(checkout.razorpay_payment_id);
    if (gp) gp.amountPaise += 100;
    const bad = await t
      .http()
      .post(api('/admin/reconciliation/runs'))
      .set(bearer(finance))
      .send({ from: today, to: today })
      .expect(201);
    expect(bad.body.data.counts.exceptions).toBeGreaterThanOrEqual(1);
    const badItems = await t
      .http()
      .get(api(`/admin/reconciliation/runs/${bad.body.data.id}/items?result=AMOUNT_MISMATCH`))
      .set(bearer(finance))
      .expect(200);
    expect(badItems.body.data.map((i: { externalRef?: string }) => i.externalRef)).toContain(
      checkout.razorpay_payment_id,
    );
    await t
      .http()
      .post(api(`/admin/reconciliation/items/${badItems.body.data[0].id}/resolve`))
      .set(bearer(finance))
      .send({ note: 'Gateway fee adjustment, confirmed with Razorpay' })
      .expect(200);
  });

  it('verifies offline payments with maker-checker, rejects duplicate references and caps refunds (FR-BPAY-02/03/07, FR-RFD-04)', async () => {
    const { c, job } = await confirmedDay();
    const inv = await issuedInvoice(job.jobId, { basis: 'MILESTONE', milestoneRef: 'ADVANCE' });
    const proof = await upload(
      c.token,
      { type: 'COMPANY', id: c.companyId },
      'PAYMENT_PROOF',
      PDF,
      'application/pdf',
    );
    const overpay = inv.balancePaise + 50_000;
    const recorded = await t
      .http()
      .post(api('/payments/offline'))
      .set(bearer(c.token))
      .set('Idempotency-Key', key('off'))
      .send({
        method: 'NEFT',
        amountPaise: overpay,
        reference: 'UTR-ABC-12345',
        bank: 'HDFC',
        paidOn: istNow().date,
        proofDocId: proof,
        invoiceIds: [inv.id],
      })
      .expect(201);
    expect(recorded.body.data.status).toBe('PENDING_VERIFICATION');
    // Unverified money does not touch the balance (BR-FIN-02).
    expect(
      (
        await t
          .http()
          .get(api(`/invoices/${inv.id}`))
          .set(bearer(c.token))
      ).body.data.balancePaise,
    ).toBe(inv.balancePaise);
    const dup = await t
      .http()
      .post(api('/payments/offline'))
      .set(bearer(c.token))
      .set('Idempotency-Key', key('off'))
      .send({
        method: 'NEFT',
        amountPaise: 1000,
        reference: 'utr abc 12345'.toUpperCase().replace(/ /g, '-'),
        bank: 'hdfc',
        paidOn: istNow().date,
        proofDocId: proof,
      })
      .expect(422);
    expect(dup.body.error.code).toBe('DUPLICATE_PAYMENT_REFERENCE');

    // Staff-recorded payments need a different verifier.
    const staffProof = await upload(
      finance,
      { type: 'PLATFORM', id: await userIdOf(finance) },
      'PAYMENT_PROOF',
      PDF,
      'application/pdf',
    );
    const staffRecorded = await t
      .http()
      .post(api('/admin/payments/offline'))
      .set(bearer(finance))
      .set('Idempotency-Key', key('off'))
      .send({
        companyId: c.companyId,
        method: 'IMPS',
        amountPaise: 5_000,
        reference: 'IMPS-777888',
        paidOn: istNow().date,
        proofDocId: staffProof,
      })
      .expect(201);
    const self = await t
      .http()
      .post(api(`/admin/payments/${staffRecorded.body.data.id}/verify`))
      .set(bearer(finance))
      .set('Idempotency-Key', key('v'))
      .send({})
      .expect(403);
    expect(self.body.error.code).toBe('MAKER_CHECKER_VIOLATION');
    await t
      .http()
      .post(api(`/admin/payments/${staffRecorded.body.data.id}/verify`))
      .set(bearer(finance2))
      .set('Idempotency-Key', key('v'))
      .send({})
      .expect(200);

    const verified = await t
      .http()
      .post(api(`/admin/payments/${recorded.body.data.id}/verify`))
      .set(bearer(finance))
      .set('Idempotency-Key', key('v'))
      .send({})
      .expect(200);
    // The ₹50 staff-recorded payment above was already applied to this invoice (oldest due first).
    expect(verified.body.data).toMatchObject({
      status: 'SUCCESS',
      allocatedPaise: inv.balancePaise - 5_000,
      unappliedPaise: 55_000,
    });
    const paid = await t
      .http()
      .get(api(`/invoices/${inv.id}`))
      .set(bearer(c.token))
      .expect(200);
    expect(paid.body.data).toMatchObject({ status: 'PAID', balancePaise: 0 });

    // Refunds: more than the unapplied cash is refused; a partial refund is capped and processed.
    const over = await t
      .http()
      .post(api(`/admin/payments/${recorded.body.data.id}/refunds`))
      .set(bearer(finance))
      .set('Idempotency-Key', key('r'))
      .send({ amountPaise: 60_000, reason: 'Overpayment' })
      .expect(422);
    expect(over.body.error.code).toBe('REFUND_EXCEEDS_CAPTURED');
    const refund = await t
      .http()
      .post(api(`/admin/payments/${recorded.body.data.id}/refunds`))
      .set(bearer(finance))
      .set('Idempotency-Key', key('r'))
      .send({ amountPaise: 30_000, reason: 'Overpayment' })
      .expect(201);
    expect(refund.body.data.status).toBe('APPROVED'); // below the second-approval threshold
    await t
      .http()
      .post(api(`/admin/business-refunds/${refund.body.data.id}/offline-complete`))
      .set(bearer(finance))
      .set('Idempotency-Key', key('rc'))
      .send({ reference: 'NEFT-REFUND-001' })
      .expect(200);
    const after = await t
      .http()
      .get(api(`/admin/payments/${recorded.body.data.id}`))
      .set(bearer(finance))
      .expect(200);
    expect(after.body.data).toMatchObject({
      status: 'PARTIALLY_REFUNDED',
      refundedPaise: 30_000,
      unappliedPaise: 25_000,
    });
    // Reversing an allocation reopens the invoice and frees the money.
    const allocationId = after.body.data.allocations[0].id as string;
    await t
      .http()
      .post(api(`/admin/payment-allocations/${allocationId}/reverse`))
      .set(bearer(finance))
      .send({ reason: 'Wrong invoice' })
      .expect(200);
    const reopened = await t
      .http()
      .get(api(`/invoices/${inv.id}`))
      .set(bearer(c.token))
      .expect(200);
    expect(reopened.body.data.balancePaise).toBe(inv.balancePaise - 5_000);

    // Bank statement: the NEFT credit auto-matches by reference; an unknown credit stays unmatched.
    const csv = Buffer.from(
      `Txn Date,Narration,Ref No,Credit,Debit\n${istNow().date.split('-').reverse().join('/')},NEFT IN ACME,UTR-ABC-12345,"${(overpay / 100).toFixed(2)}",\n${istNow().date.split('-').reverse().join('/')},UNKNOWN DEPOSIT,,999.00,\n`,
    );
    const stmt = await upload(
      finance,
      { type: 'PLATFORM', id: await userIdOf(finance) },
      'BANK_STATEMENT',
      csv,
      'text/csv',
    );
    const run = await t
      .http()
      .post(api('/admin/reconciliation/bank-statements'))
      .set(bearer(finance))
      .send({
        statementDocId: stmt,
        columnMapping: {
          date: 'Txn Date',
          description: 'Narration',
          reference: 'Ref No',
          credit: 'Credit',
          debit: 'Debit',
        },
        dateFormat: 'DD/MM/YYYY',
        from: istNow().date,
        to: istNow().date,
      })
      .expect(201);
    expect(run.body.data.counts).toMatchObject({ matched: 1 });
    expect(run.body.data.counts.unmatched).toBeGreaterThanOrEqual(1);
    const matchedPayment = await t
      .http()
      .get(api(`/admin/payments/${recorded.body.data.id}`))
      .set(bearer(finance))
      .expect(200);
    expect(matchedPayment.body.data.reconciliation.status).toBe('MATCHED');
    // Importing the same statement again does not duplicate lines.
    const rerun = await t
      .http()
      .post(api('/admin/reconciliation/bank-statements'))
      .set(bearer(finance))
      .send({
        statementDocId: stmt,
        columnMapping: { date: 'Txn Date', credit: 'Credit' },
        from: istNow().date,
        to: istNow().date,
      })
      .expect(201);
    expect(rerun.body.data.counts.unmatched).toBe(0);

    // Receivables and unapplied cash (FR-REC-04).
    const ageing = await t.http().get(api('/admin/receivables/ageing')).set(bearer(finance)).expect(200);
    expect(
      ageing.body.data.find((r: { companyId: string }) => r.companyId === c.companyId)?.totalPaise,
    ).toBeGreaterThan(0);
    const unapplied = await t.http().get(api('/admin/payments/unapplied')).set(bearer(finance)).expect(200);
    expect(unapplied.body.data.map((u: { paymentId: string }) => u.paymentId)).toContain(
      recorded.body.data.id,
    );
  });

  it('needs a second approver above the refund threshold (FR-RFD-01, BR-FIN-03)', async () => {
    const { c, job } = await confirmedDay();
    const inv = await issuedInvoice(job.jobId, { basis: 'MILESTONE', milestoneRef: 'ADVANCE' });
    const proof = await upload(
      c.token,
      { type: 'COMPANY', id: c.companyId },
      'PAYMENT_PROOF',
      PDF,
      'application/pdf',
    );
    const big = 100_000_000;
    const rec = await t
      .http()
      .post(api('/payments/offline'))
      .set(bearer(c.token))
      .set('Idempotency-Key', key('off'))
      .send({
        method: 'RTGS',
        amountPaise: inv.balancePaise + big,
        reference: `RTGS-${Date.now()}`,
        paidOn: istNow().date,
        proofDocId: proof,
      })
      .expect(201);
    await t
      .http()
      .post(api(`/admin/payments/${rec.body.data.id}/verify`))
      .set(bearer(finance))
      .set('Idempotency-Key', key('v'))
      .send({})
      .expect(200);
    const r = await t
      .http()
      .post(api(`/admin/payments/${rec.body.data.id}/refunds`))
      .set(bearer(finance))
      .set('Idempotency-Key', key('r'))
      .send({ amountPaise: big, reason: 'Paid twice by mistake' })
      .expect(201);
    expect(r.body.data.status).toBe('PENDING_APPROVAL');
    await t
      .http()
      .post(api(`/admin/business-refunds/${r.body.data.id}/approve`))
      .set(bearer(finance))
      .expect(403);
    const ok = await t
      .http()
      .post(api(`/admin/business-refunds/${r.body.data.id}/approve`))
      .set(bearer(approver))
      .expect(200);
    expect(ok.body.data.status).toBe('APPROVED');
  });

  it('pays approved attendance once, from wage rates only, with maker-checker approval (FR-PAY-01..06, AC-10)', async () => {
    const { p } = await confirmedDay();
    const today = istNow().date;
    const body = { periodFrom: addDays(today, -1), periodTo: today };
    const run = await t
      .http()
      .post(api('/admin/payroll-runs'))
      .set(bearer(payrollAdmin))
      .set('Idempotency-Key', key('pr'))
      .send(body)
      .expect(201);
    expect(run.body.data.status).toBe('CALCULATED');
    const lines = await t
      .http()
      .get(api(`/admin/payroll-runs/${run.body.data.id}/lines`))
      .set(bearer(payrollAdmin))
      .expect(200);
    const mine = lines.body.data.find((l: { payeeId: string }) => l.payeeId === p.proId);
    // 1 day at the 90,000 pay rate (never the 120,000 bill rate).
    expect(mine).toMatchObject({
      days: 1,
      wagePaise: 90_000,
      netPaise: 90_000,
      payeeType: 'PROFESSIONAL',
      status: 'PENDING',
    });
    // The same days are never paid twice.
    const twice = await t
      .http()
      .post(api('/admin/payroll-runs'))
      .set(bearer(payrollAdmin))
      .set('Idempotency-Key', key('pr'))
      .send(body)
      .expect(422);
    expect(twice.body.error.code).toBe('NOTHING_TO_PAY');
    // Payees do not see unapproved runs; lines cannot be paid before approval.
    expect((await t.http().get(api('/payroll/me')).set(bearer(p.token)).expect(200)).body.data).toEqual([]);
    const early = await t
      .http()
      .post(api(`/admin/payroll-lines/${mine.id}/mark-paid`))
      .set(bearer(payrollAdmin))
      .set('Idempotency-Key', key('mp'))
      .send({ paidOn: today, transactionRef: 'NEFT-PAY-1' })
      .expect(422);
    expect(early.body.error.code).toBe('PAYROLL_NOT_APPROVED');
    const self = await t
      .http()
      .post(api(`/admin/payroll-runs/${run.body.data.id}/approve`))
      .set(bearer(payrollAdmin))
      .set('Idempotency-Key', key('pa'))
      .expect(403);
    expect(self.body.error.code).toBe('FORBIDDEN'); // the preparer has no approve permission at all
    await t
      .http()
      .post(api(`/admin/payroll-runs/${run.body.data.id}/approve`))
      .set(bearer(payrollApprover))
      .set('Idempotency-Key', key('pa'))
      .expect(200);
    await t
      .http()
      .post(api(`/admin/payroll-lines/${mine.id}/mark-paid`))
      .set(bearer(payrollAdmin))
      .set('Idempotency-Key', key('mp'))
      .send({ paidOn: today, transactionRef: 'NEFT-PAY-1' })
      .expect(200);
    const earnings = await t.http().get(api('/payroll/me')).set(bearer(p.token)).expect(200);
    expect(earnings.body.data.find((l: { id: string }) => l.id === mine.id)).toMatchObject({
      status: 'PAID',
      transactionRef: 'NEFT-PAY-1',
    });
    await t
      .http()
      .get(api(`/payroll/lines/${mine.id}/payslip-url`))
      .set(bearer(p.token))
      .expect(200);
    const book = await t.connection
      .collection('ledger_entries')
      .find({ book: 'PAYROLL', refId: { $in: [run.body.data.id, mine.id] } })
      .toArray();
    expect(book.length).toBeGreaterThanOrEqual(4);
    expect(
      await t.connection
        .collection('attendance_records')
        .countDocuments({ payrollRunId: new Types.ObjectId(run.body.data.id) }),
    ).toBeGreaterThanOrEqual(1);
  });

  it('refuses a second, concurrent payroll run over the same days', async () => {
    await confirmedDay();
    const today = istNow().date;
    const body = { periodFrom: today, periodTo: today };
    const [a, b] = await Promise.all([
      t
        .http()
        .post(api('/admin/payroll-runs'))
        .set(bearer(payrollAdmin))
        .set('Idempotency-Key', key('pr'))
        .send(body),
      t
        .http()
        .post(api('/admin/payroll-runs'))
        .set(bearer(payrollAdmin))
        .set('Idempotency-Key', key('pr'))
        .send(body),
    ]);
    expect([a.status, b.status].filter((s) => s === 201)).toHaveLength(1);
    const loser = [a, b].find((r) => r.status !== 201);
    expect(['ATTENDANCE_ALREADY_PAID', 'NOTHING_TO_PAY', 'CONFLICT']).toContain(loser?.body.error.code);
    const winner = [a, b].find((r) => r.status === 201);
    // Every day of today is reserved by exactly one run, and the loser left nothing behind.
    expect(
      await t.connection
        .collection('payroll_runs')
        .countDocuments({ periodFrom: today, periodTo: today, status: 'CALCULATED' }),
    ).toBe(1);
    expect(winner?.body.data.totals.attendanceDays).toBeGreaterThanOrEqual(1);
  });
});

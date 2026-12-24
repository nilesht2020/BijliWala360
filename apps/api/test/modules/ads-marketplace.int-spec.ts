import { getModelToken } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';
import { OUTBOX_MODEL, type OutboxDoc } from '../../src/core/database/core.schemas';
import { addDays, todayIn } from '../../src/core/database/query';
import { FakePaymentGateway, PaymentGateway } from '../../src/core/finance/payment-gateway';
import { WebhookIngestionService } from '../../src/core/finance/webhooks';
import { DomainEventBus } from '../../src/core/outbox/event-bus';
import { OutboxRelay, type EventPublisher } from '../../src/core/outbox/outbox.relay';
import type { PublishedEvent } from '../../src/core/outbox/outbox.service';
import { AdsModule } from '../../src/modules/ads/ads.module';
import { AdvCampaignsService } from '../../src/modules/ads/marketplace/campaigns.service';
import { AdMarketplaceModule } from '../../src/modules/ads/marketplace/marketplace.module';
import { AdServingService } from '../../src/modules/ads/serving.service';
import { AuthModule } from '../../src/modules/auth/auth.module';
import { CompaniesModule } from '../../src/modules/companies/companies.module';
import { NotificationsModule } from '../../src/modules/notifications/notifications.module';
import { UsersModule } from '../../src/modules/users/users.module';
import { pngHeader } from '../support/ad-images';
import { adminSignIn, seedAdmin, signUpViaOtp } from '../setup/auth-helpers';
import { createTestApp, type TestApp } from '../setup/harness';

const api = (path: string) => `/api/v1${path}`;
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
let keySeq = 0;
const key = (label: string) => `${label}-${Date.now()}-${(keySeq += 1)}`;
/** Noon IST on a calendar day: safely inside that day for the scheduler and the serving engine. */
const noonIst = (date: string) => new Date(`${date}T12:00:00+05:30`);

describe('Phase 8b: advertiser marketplace', () => {
  let t: TestApp;
  let superToken: string;
  let adAdmin: string;
  let analyst: string;
  let finance: string;
  let financeApprover: string;
  let gstSeq = 1000;
  const today = todayIn();

  const pump = async () => {
    const bus = t.app.get(DomainEventBus);
    const publisher: EventPublisher = { publish: (e: PublishedEvent) => bus.dispatch(e) };
    await new OutboxRelay(t.app.get<Model<OutboxDoc>>(getModelToken(OUTBOX_MODEL)), publisher).tick();
  };

  const profile = (over: Record<string, unknown> = {}) => ({
    companyName: 'Volt Cables Pvt Ltd',
    brandName: 'VoltLine',
    contactPerson: 'Asha Rao',
    designation: 'Marketing head',
    email: 'asha@voltline.example',
    website: 'https://voltline.example',
    address: {
      line1: '4 Industrial Area',
      city: 'Pune',
      state: 'Maharashtra',
      stateCode: '27',
      pincode: '411001',
    },
    description: 'We make cables and wires for homes and factories.',
    ...over,
  });

  /** Signs up an ADVERTISER account and registers the business; returns a refreshed token. */
  async function advertiser(opts: { approve?: boolean; gstin?: boolean } = { approve: true }) {
    const agent = t.agent();
    const signup = await signUpViaOtp(t, agent, { userType: 'ADVERTISER', name: 'Asha Rao' });
    const cats = await t.http().get(api('/public/advertising/categories')).expect(200);
    gstSeq += 1;
    const body = profile({
      categoryIds: [cats.body.data[0].id, cats.body.data[1].id],
      ...(opts.gstin ? { gstin: `27ABCDE${gstSeq}F1Z5` } : {}),
    });
    const created = await agent.post(api('/advertiser/profile')).set(bearer(signup.accessToken)).send(body);
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ status: 'PENDING', brandName: 'VoltLine' });
    const token = (await agent.post(api('/auth/refresh')).expect(200)).body.data.accessToken as string;
    const id = created.body.data.id as string;
    if (opts.approve !== false)
      await t
        .http()
        .post(api(`/admin/advertisers/${id}/actions`))
        .set(bearer(adAdmin))
        .send({ action: 'approve' })
        .expect(200);
    return { token, id, agent, body, userId: signup.userId };
  }

  async function creative(token: string, width = 970, height = 250): Promise<string> {
    const bytes = pngHeader(width, height);
    const intent = await t
      .http()
      .post(api('/advertiser/assets/upload-intent'))
      .set(bearer(token))
      .send({ fileName: 'banner.png', mimeType: 'image/png', sizeBytes: bytes.length })
      .expect(201);
    const { uploadUrl, headers, asset } = intent.body.data as {
      uploadUrl: string;
      headers: Record<string, string>;
      asset: { id: string };
    };
    await t.http().put(uploadUrl).set(headers).send(bytes).expect(200);
    await t
      .http()
      .post(api(`/advertiser/assets/${asset.id}/complete`))
      .set(bearer(token))
      .expect(200);
    return asset.id;
  }

  async function newPackage(over: Record<string, unknown> = {}) {
    const res = await t
      .http()
      .post(api('/admin/ad-packages'))
      .set(bearer(superToken))
      .send({
        name: `Home daily ${key('p')}`,
        pricingModel: 'FIXED_DAILY',
        placementIds: ['AD_HOME_TOP'],
        pricePaise: 50_000,
        effectiveFrom: addDays(today, -1),
        ...over,
      })
      .expect(201);
    return res.body.data as { id: string };
  }

  async function setCapacity(placementId: string, dailyCapacity: number) {
    const p = (
      await t
        .http()
        .get(api(`/admin/ad-placements/${placementId}`))
        .set(bearer(superToken))
        .expect(200)
    ).body.data;
    await t
      .http()
      .put(api(`/admin/ad-placements/${placementId}`))
      .set(bearer(superToken))
      .send({
        name: p.name,
        allowedFormats: p.allowedFormats,
        supportedDevices: p.supportedDevices,
        maxAds: p.maxAds,
        rotationStrategy: p.rotationStrategy,
        dailyCapacity,
      })
      .expect(200);
  }

  const campaignBody = (packageId: string, assetId: string, over: Record<string, unknown> = {}) => ({
    name: 'Monsoon cable sale',
    objective: 'PRODUCT_PROMOTION',
    placementIds: ['AD_HOME_TOP'],
    startDate: addDays(today, 1),
    endDate: addDays(today, 3),
    packageId,
    targeting: { states: [], devices: [] },
    creative: {
      headline: 'Cables that last',
      altText: 'VoltLine cables banner',
      desktopAssetId: assetId,
      destinationUrl: 'https://voltline.example/monsoon',
    },
    ...over,
  });

  async function draft(token: string, body: Record<string, unknown>) {
    const res = await t.http().post(api('/advertiser/campaigns')).set(bearer(token)).send(body);
    expect(res.status).toBe(201);
    return res.body.data as {
      id: string;
      campaignNo: string;
      price: { totalPaise: number };
      version: number;
    };
  }

  const ownerAct = (token: string, id: string, action: string) =>
    t
      .http()
      .post(api(`/advertiser/campaigns/${id}/actions`))
      .set(bearer(token))
      .send({ action });
  const staffAct = (token: string, id: string, action: string, note?: string) =>
    t
      .http()
      .post(api(`/admin/advertiser-campaigns/${id}/actions`))
      .set(bearer(token))
      .send({ action, ...(note ? { note } : {}) });

  /** Starts payment, confirms in the browser and delivers the captured webhook (twice). */
  async function pay(token: string, campaignId: string) {
    const order = await t
      .http()
      .post(api(`/advertiser/campaigns/${campaignId}/pay`))
      .set(bearer(token))
      .set('Idempotency-Key', key('pay'))
      .expect(201);
    const gateway = t.app.get(PaymentGateway) as FakePaymentGateway;
    const fakeOrder = gateway.orders.get(order.body.data.razorpay.orderId)!;
    const checkout = gateway.checkoutResult(fakeOrder.orderId);
    return {
      order: order.body.data as { paymentId: string; razorpay: { amount: number } },
      fakeOrder,
      checkout,
    };
  }

  async function capture(fakeOrder: Parameters<FakePaymentGateway['webhook']>[1], paymentId: string) {
    const gateway = t.app.get(PaymentGateway) as FakePaymentGateway;
    const hook = gateway.webhook('payment.captured', fakeOrder, paymentId);
    const ingest = t.app.get(WebhookIngestionService);
    await ingest.ingest(hook.body, hook.signature, hook.eventId);
    await ingest.ingest(hook.body, hook.signature, `${hook.eventId}-again`);
    await pump();
  }

  const getCampaign = async (token: string, id: string) =>
    (
      await t
        .http()
        .get(api(`/advertiser/campaigns/${id}`))
        .set(bearer(token))
        .expect(200)
    ).body.data;

  beforeAll(async () => {
    t = await createTestApp({
      realAuth: true,
      imports: [
        UsersModule,
        AuthModule,
        NotificationsModule,
        CompaniesModule,
        AdsModule,
        AdMarketplaceModule,
      ],
    });
    superToken = await adminSignIn(t, t.agent(), await seedAdmin(t, ['SUPER_ADMIN']));
    adAdmin = await adminSignIn(t, t.agent(), await seedAdmin(t, ['AD_ADMIN']));
    analyst = await adminSignIn(t, t.agent(), await seedAdmin(t, ['AD_ANALYST']));
    finance = await adminSignIn(t, t.agent(), await seedAdmin(t, ['FINANCE_ADMIN']));
    financeApprover = await adminSignIn(t, t.agent(), await seedAdmin(t, ['FINANCE_APPROVER']));
  });

  afterAll(async () => {
    await t?.close();
  });

  it('registers advertisers, reviews them and manages product categories (AC-12)', async () => {
    const cats = await t.http().get(api('/public/advertising/categories')).expect(200);
    expect(cats.body.data.length).toBeGreaterThanOrEqual(13);
    expect(cats.body.data.map((c: { name: string }) => c.name)).toContain('Fire safety');

    const a = await advertiser({ approve: false, gstin: true });
    const again = await a.agent.post(api('/advertiser/profile')).set(bearer(a.token)).send(a.body);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('ADVERTISER_PROFILE_EXISTS');
    const mine = await t.http().get(api('/advertiser/profile')).set(bearer(a.token)).expect(200);
    expect(mine.body.data).toMatchObject({ status: 'PENDING', mobile: expect.any(String) });
    expect(mine.body.data.categories).toHaveLength(2);

    // Other account types cannot register or read an advertiser profile.
    const companyAgent = t.agent();
    const company = await signUpViaOtp(t, companyAgent, { userType: 'COMPANY' });
    const wrong = await t
      .http()
      .post(api('/advertiser/profile'))
      .set(bearer(company.accessToken))
      .send(a.body);
    expect(wrong.status).toBe(403);
    const none = await t.http().get(api('/advertiser/profile')).set(bearer(company.accessToken));
    expect(none.status).toBe(404);
    expect(none.body.error.code).toBe('ADVERTISER_PROFILE_MISSING');
    // Advertisers cannot reach staff routes.
    expect((await t.http().get(api('/admin/advertisers')).set(bearer(a.token))).status).toBe(403);

    // Review queue: the analyst reads, the Advertising Admin decides.
    const queue = await t
      .http()
      .get(api('/admin/advertisers?status=PENDING'))
      .set(bearer(analyst))
      .expect(200);
    expect(queue.body.data.some((x: { id: string }) => x.id === a.id)).toBe(true);
    const denied = await t
      .http()
      .post(api(`/admin/advertisers/${a.id}/actions`))
      .set(bearer(analyst))
      .send({ action: 'approve' });
    expect(denied.status).toBe(403);
    const noReason = await t
      .http()
      .post(api(`/admin/advertisers/${a.id}/actions`))
      .set(bearer(adAdmin))
      .send({ action: 'reject' });
    expect(noReason.status).toBe(400);
    const rejected = await t
      .http()
      .post(api(`/admin/advertisers/${a.id}/actions`))
      .set(bearer(adAdmin))
      .send({ action: 'reject', reason: 'Website does not match the company' })
      .expect(200);
    expect(rejected.body.data).toMatchObject({
      status: 'REJECTED',
      statusReason: 'Website does not match the company',
    });
    // Editing the profile sends a rejected advertiser back to the queue.
    const resubmitted = await t
      .http()
      .put(api('/advertiser/profile'))
      .set(bearer(a.token))
      .send({ ...a.body, website: 'https://volt-cables.example' })
      .expect(200);
    expect(resubmitted.body.data.status).toBe('PENDING');
    const approved = await t
      .http()
      .post(api(`/admin/advertisers/${a.id}/actions`))
      .set(bearer(adAdmin))
      .send({ action: 'approve' })
      .expect(200);
    expect(approved.body.data.status).toBe('APPROVED');
    const twice = await t
      .http()
      .post(api(`/admin/advertisers/${a.id}/actions`))
      .set(bearer(adAdmin))
      .send({ action: 'approve' });
    expect(twice.status).toBe(422);
    // Once approved, the legal name is locked.
    const locked = await t
      .http()
      .put(api('/advertiser/profile'))
      .set(bearer(a.token))
      .send({ ...a.body, companyName: 'Other Name Ltd', website: 'https://volt-cables.example' });
    expect(locked.status).toBe(409);
    const audit = await t.connection
      .collection('audit_logs')
      .countDocuments({ entityType: 'Advertiser', entityId: a.id });
    expect(audit).toBeGreaterThanOrEqual(4);

    // Categories are staff-managed.
    const cat = await t
      .http()
      .post(api('/admin/ad-product-categories'))
      .set(bearer(adAdmin))
      .send({ name: 'Solar panels' })
      .expect(201);
    expect(cat.body.data).toMatchObject({ code: 'SOLAR_PANELS', active: true });
    await t
      .http()
      .put(api(`/admin/ad-product-categories/${cat.body.data.id}`))
      .set(bearer(adAdmin))
      .send({ name: 'Solar panels', active: false })
      .expect(200);
    const publicCats = await t.http().get(api('/public/advertising/categories')).expect(200);
    expect(publicCats.body.data.some((c: { code: string }) => c.code === 'SOLAR_PANELS')).toBe(false);
    expect(
      (await t.http().post(api('/admin/ad-product-categories')).set(bearer(analyst)).send({ name: 'X ray' }))
        .status,
    ).toBe(403);
  });

  it('books, reviews, pays by webhook only, schedules, serves and expires a campaign (AC-13..AC-16)', async () => {
    await setCapacity('AD_HOME_TOP', 1);
    const pkg = await newPackage();
    const a = await advertiser();
    const other = await advertiser();
    const asset = await creative(a.token);

    // Another advertiser cannot finish someone else's upload.
    const bytes = pngHeader(970, 250);
    const intent = await t
      .http()
      .post(api('/advertiser/assets/upload-intent'))
      .set(bearer(a.token))
      .send({ fileName: 'b.png', mimeType: 'image/png', sizeBytes: bytes.length })
      .expect(201);
    expect(
      (
        await t
          .http()
          .post(api(`/advertiser/assets/${intent.body.data.asset.id}/complete`))
          .set(bearer(other.token))
      ).status,
    ).toBe(404);
    // ...or use it in a campaign.
    const stolen = await t
      .http()
      .post(api('/advertiser/campaigns'))
      .set(bearer(other.token))
      .send(campaignBody(pkg.id, asset));
    expect(stolen.status).toBe(422);

    const c = await draft(a.token, campaignBody(pkg.id, asset));
    // 3 days × ₹500 + 18% GST.
    expect(c.price).toMatchObject({ subtotalPaise: 150_000, gstPaise: 27_000, totalPaise: 177_000 });
    expect(
      (
        await t
          .http()
          .get(api(`/advertiser/campaigns/${c.id}`))
          .set(bearer(other.token))
      ).status,
    ).toBe(404);
    const outside = await t
      .http()
      .post(api('/advertiser/campaigns'))
      .set(bearer(a.token))
      .send(campaignBody(pkg.id, asset, { placementIds: ['AD_HOME_TOP', 'AD_HOME_MIDDLE'] }));
    expect(outside.body.error.code).toBe('AD_PLACEMENT_NOT_IN_PACKAGE');

    // Inventory shows free days before approval.
    const inv = await t
      .http()
      .get(api(`/advertiser/inventory?from=${addDays(today, 1)}&to=${addDays(today, 3)}`))
      .set(bearer(a.token))
      .expect(200);
    const top = inv.body.data.find((p: { placementId: string }) => p.placementId === 'AD_HOME_TOP');
    expect(top).toMatchObject({ capacity: 1, minFree: 1, fullDates: [] });

    expect((await ownerAct(a.token, c.id, 'submit')).status).toBe(200);
    const edit = await t
      .http()
      .put(api(`/advertiser/campaigns/${c.id}`))
      .set(bearer(a.token))
      .send(campaignBody(pkg.id, asset, { name: 'Changed' }));
    expect(edit.body.error.code).toBe('AD_NOT_EDITABLE');
    // Paying before approval is refused.
    const early = await t
      .http()
      .post(api(`/advertiser/campaigns/${c.id}/pay`))
      .set(bearer(a.token))
      .set('Idempotency-Key', key('early'));
    expect(early.body.error.code).toBe('AD_CAMPAIGN_NOT_PAYABLE');

    // Review: the Advertising Admin cannot approve (ad.approve); changes need a note.
    expect((await staffAct(adAdmin, c.id, 'approve')).status).toBe(403);
    expect((await staffAct(superToken, c.id, 'request_changes')).status).toBe(400);
    const changes = await staffAct(superToken, c.id, 'request_changes', 'Use a sharper image');
    expect(changes.body.data).toMatchObject({
      status: 'CHANGES_REQUIRED',
      reviewNote: 'Use a sharper image',
    });
    const v = (await getCampaign(a.token, c.id)).version;
    await t
      .http()
      .put(api(`/advertiser/campaigns/${c.id}`))
      .set(bearer(a.token))
      .set('If-Match', String(v))
      .send(campaignBody(pkg.id, asset, { name: 'Monsoon cable sale v2' }))
      .expect(200);
    expect((await ownerAct(a.token, c.id, 'submit')).status).toBe(200);
    expect((await staffAct(superToken, c.id, 'start_review')).body.data.status).toBe('UNDER_REVIEW');
    const approved = await staffAct(superToken, c.id, 'approve');
    expect(approved.body.data).toMatchObject({ status: 'APPROVED', paymentDueAt: expect.any(String) });

    // Approval took the only booking on each day: a second campaign cannot be submitted.
    const otherAsset = await creative(other.token);
    const c2 = await draft(other.token, campaignBody(pkg.id, otherAsset));
    const full = await ownerAct(other.token, c2.id, 'submit');
    expect(full.status).toBe(409);
    expect(full.body.error.code).toBe('AD_INVENTORY_UNAVAILABLE');

    // Nothing is served before payment (BR-ADV-01).
    const serving = t.app.get(AdServingService);
    const start = addDays(today, 1);
    expect(
      (await serving.serve('AD_HOME_TOP', { page: 'home', device: 'DESKTOP' }, noonIst(start))).ads,
    ).toHaveLength(0);

    // Payment: the browser confirmation alone schedules nothing (FR-CAMP-05).
    const { order, fakeOrder, checkout } = await pay(a.token, c.id);
    expect(order.razorpay.amount).toBe(177_000);
    expect((await getCampaign(a.token, c.id)).status).toBe('PAYMENT_PENDING');
    const verified = await t
      .http()
      .post(api(`/advertiser/payments/${order.paymentId}/verify`))
      .set(bearer(a.token))
      .send(checkout)
      .expect(200);
    expect(verified.body.data.status).toBe('PENDING_CONFIRMATION');
    expect((await getCampaign(a.token, c.id)).status).toBe('PAYMENT_PENDING');
    await capture(fakeOrder, checkout.razorpay_payment_id);
    const scheduled = await getCampaign(a.token, c.id);
    expect(scheduled).toMatchObject({
      status: 'SCHEDULED',
      paidAt: expect.any(String),
      adCampaignId: expect.any(String),
    });

    // One payment, one invoice, one balanced ADVERTISING journal (duplicate webhook ignored).
    const payments = await t.http().get(api('/advertiser/payments')).set(bearer(a.token)).expect(200);
    expect(payments.body.data).toHaveLength(1);
    expect(payments.body.data[0]).toMatchObject({
      status: 'SUCCESS',
      needsRefund: false,
      invoiceNo: expect.any(String),
    });
    const invoices = await t.http().get(api('/advertiser/invoices')).set(bearer(a.token)).expect(200);
    expect(invoices.body.data[0]).toMatchObject({
      totalPaise: 177_000,
      supplyType: 'INTRA',
      taxPaise: 27_000,
    });
    expect(invoices.body.data[0].invoiceNo).toMatch(/^ADI\/\d{4}-\d{2}\/\d{6}$/);
    const pdf = await t
      .http()
      .get(api(`/advertiser/invoices/${invoices.body.data[0].id}/pdf-url`))
      .set(bearer(a.token))
      .expect(200);
    expect(pdf.body.data.url).toEqual(expect.any(String));
    expect(
      (
        await t
          .http()
          .get(api(`/advertiser/invoices/${invoices.body.data[0].id}/pdf-url`))
          .set(bearer(other.token))
      ).status,
    ).toBe(404);
    const lines = await t.connection
      .collection('ledger_entries')
      .find({ book: 'ADVERTISING', refType: 'AD_PAYMENT', refId: order.paymentId })
      .toArray();
    expect(lines).toHaveLength(3);
    expect(lines.reduce((s, l) => s + (l.debitPaise as number), 0)).toBe(
      lines.reduce((s, l) => s + (l.creditPaise as number), 0),
    );
    // The advertiser becomes ACTIVE with its first paid campaign.
    expect((await t.http().get(api('/advertiser/profile')).set(bearer(a.token))).body.data.status).toBe(
      'ACTIVE',
    );

    // The ad engine now has the campaign and its ad; staff cannot run it from the 8a screens.
    const engine = await t.connection
      .collection('ad_campaigns')
      .findOne({ _id: new Types.ObjectId(scheduled.adCampaignId) });
    expect(engine).toMatchObject({ status: 'ACTIVE', advertiserId: new Types.ObjectId(a.id) });
    const blocked = await t
      .http()
      .patch(api(`/admin/ad-campaigns/${scheduled.adCampaignId}/status`))
      .set(bearer(superToken))
      .send({ action: 'pause' });
    expect(blocked.body.error.code).toBe('AD_NOT_EDITABLE');

    // Not served before the start date, served on it once the scheduler makes it live.
    expect(
      (await serving.serve('AD_HOME_TOP', { page: 'home', device: 'DESKTOP' }, noonIst(today))).ads,
    ).toHaveLength(0);
    const runner = t.app.get(AdvCampaignsService);
    expect((await runner.tick(noonIst(start))).live).toBeGreaterThanOrEqual(1);
    expect((await getCampaign(a.token, c.id)).status).toBe('ACTIVE');
    const served = await serving.serve('AD_HOME_TOP', { page: 'home', device: 'DESKTOP' }, noonIst(start));
    expect(served.ads).toHaveLength(1);

    // The advertiser can pause and resume; a paused campaign is not served.
    expect((await ownerAct(a.token, c.id, 'pause')).body.data.status).toBe('PAUSED');
    expect(
      (await serving.serve('AD_HOME_TOP', { page: 'home', device: 'DESKTOP' }, noonIst(start))).ads,
    ).toHaveLength(0);
    expect((await ownerAct(a.token, c.id, 'resume')).body.data.status).toBe('ACTIVE');

    // Analytics exist (zero until tracking is recorded).
    const stats = await t
      .http()
      .get(api(`/advertiser/campaigns/${c.id}/stats`))
      .set(bearer(a.token))
      .expect(200);
    expect(stats.body.data.totals).toMatchObject({ impressions: 0, clicks: 0, remainingPaise: null });
    const dash = await t.http().get(api('/advertiser/dashboard')).set(bearer(a.token)).expect(200);
    expect(dash.body.data.campaigns.ACTIVE).toBe(1);

    // Ends automatically after its end date.
    const after = addDays(today, 4);
    expect((await runner.tick(noonIst(after))).expired).toBeGreaterThanOrEqual(1);
    expect((await getCampaign(a.token, c.id)).status).toBe('EXPIRED');
    expect(
      (
        await t.connection
          .collection('ad_campaigns')
          .findOne({ _id: new Types.ObjectId(scheduled.adCampaignId) })
      )?.status,
    ).toBe('ENDED');
    // History records every step.
    const history = (await getCampaign(a.token, c.id)).history.map((h: { status: string }) => h.status);
    expect(history).toEqual([
      'DRAFT',
      'SUBMITTED',
      'CHANGES_REQUIRED',
      'SUBMITTED',
      'UNDER_REVIEW',
      'APPROVED',
      'PAYMENT_PENDING',
      'SCHEDULED',
      'ACTIVE',
      'PAUSED',
      'ACTIVE',
      'EXPIRED',
    ]);
  });

  it('lapses unpaid reservations, flags a late payment for refund, and refunds with two people', async () => {
    await setCapacity('AD_HOME_MIDDLE', 1);
    const pkg = await newPackage({ placementIds: ['AD_HOME_MIDDLE'] });
    const a = await advertiser();
    const asset = await creative(a.token);
    const body = campaignBody(pkg.id, asset, {
      placementIds: ['AD_HOME_MIDDLE'],
      startDate: addDays(today, 10),
      endDate: addDays(today, 11),
    });
    const c = await draft(a.token, body);
    await ownerAct(a.token, c.id, 'submit').expect(200);
    await staffAct(superToken, c.id, 'approve').expect(200);
    const { order, fakeOrder, checkout } = await pay(a.token, c.id);

    // The payment window passes without a confirmed payment: days go back on sale.
    await t.connection
      .collection('advertiser_campaigns')
      .updateOne(
        { _id: new Types.ObjectId(c.id) },
        { $set: { paymentDueAt: new Date(Date.now() - 60_000) } },
      );
    expect((await t.app.get(AdvCampaignsService).tick()).lapsed).toBeGreaterThanOrEqual(1);
    const lapsed = await getCampaign(a.token, c.id);
    expect(lapsed).toMatchObject({ status: 'EXPIRED', reviewNote: 'Payment was not received in time' });
    const inv = await t
      .http()
      .get(api(`/advertiser/inventory?from=${addDays(today, 10)}&to=${addDays(today, 11)}`))
      .set(bearer(a.token))
      .expect(200);
    expect(
      inv.body.data.find((p: { placementId: string }) => p.placementId === 'AD_HOME_MIDDLE').minFree,
    ).toBe(1);
    const retry = await t
      .http()
      .post(api(`/advertiser/campaigns/${c.id}/pay`))
      .set(bearer(a.token))
      .set('Idempotency-Key', key('late'));
    expect(retry.body.error.code).toBe('AD_CAMPAIGN_NOT_PAYABLE');

    // The money arrives anyway: kept as a refund liability, nothing is scheduled or served.
    await capture(fakeOrder, checkout.razorpay_payment_id);
    const p = await t
      .http()
      .get(api(`/admin/ad-payments/${order.paymentId}`))
      .set(bearer(finance))
      .expect(200);
    expect(p.body.data).toMatchObject({ status: 'SUCCESS', needsRefund: true });
    expect(p.body.data.invoiceNo).toBeUndefined();
    expect((await getCampaign(a.token, c.id)).status).toBe('EXPIRED');
    const liability = await t.connection
      .collection('ledger_entries')
      .findOne({ book: 'ADVERTISING', refId: order.paymentId, account: 'REFUND_PAYABLE' });
    expect(liability?.creditPaise).toBe(order.razorpay.amount);

    // Refunds: capped, requested by finance, approved by someone else.
    const tooMuch = await t
      .http()
      .post(api(`/admin/ad-payments/${order.paymentId}/refunds`))
      .set(bearer(finance))
      .set('Idempotency-Key', key('rf'))
      .send({ amountPaise: order.razorpay.amount + 1, reason: 'Campaign lapsed' });
    expect(tooMuch.body.error.code).toBe('REFUND_EXCEEDS_CAPTURED');
    const requested = await t
      .http()
      .post(api(`/admin/ad-payments/${order.paymentId}/refunds`))
      .set(bearer(finance))
      .set('Idempotency-Key', key('rf'))
      .send({ amountPaise: order.razorpay.amount, reason: 'Campaign lapsed before payment' })
      .expect(201);
    const refundId = requested.body.data.id as string;
    expect(
      (
        await t
          .http()
          .post(api(`/admin/ad-refunds/${refundId}/approve`))
          .set(bearer(finance))
          .set('Idempotency-Key', key('ap'))
      ).status,
    ).toBe(403);
    const approved = await t
      .http()
      .post(api(`/admin/ad-refunds/${refundId}/approve`))
      .set(bearer(financeApprover))
      .set('Idempotency-Key', key('ap'))
      .expect(200);
    expect(approved.body.data.status).toBe('PROCESSED');
    const after = await t
      .http()
      .get(api(`/admin/ad-payments/${order.paymentId}`))
      .set(bearer(finance))
      .expect(200);
    expect(after.body.data).toMatchObject({
      status: 'REFUNDED',
      refundedPaise: order.razorpay.amount,
      needsRefund: false,
    });
    // Advertisers never see staff payment routes.
    expect((await t.http().get(api('/admin/ad-payments')).set(bearer(a.token))).status).toBe(403);
  });

  it('settles from Razorpay when the webhook never arrives: at checkout or by staff "Check with Razorpay"', async () => {
    await setCapacity('AD_FOOTER', 5);
    const pkg = await newPackage({ placementIds: ['AD_FOOTER'] });
    const gateway = t.app.get(PaymentGateway) as FakePaymentGateway;
    const a = await advertiser();
    const asset = await creative(a.token, 728, 90);
    const approvedCampaign = async (offset: number) => {
      const c = await draft(
        a.token,
        campaignBody(pkg.id, asset, {
          placementIds: ['AD_FOOTER'],
          startDate: addDays(today, offset),
          endDate: addDays(today, offset + 1),
        }),
      );
      await ownerAct(a.token, c.id, 'submit').expect(200);
      await staffAct(superToken, c.id, 'approve').expect(200);
      return c;
    };
    /** Razorpay captured the money, but no webhook is delivered. */
    const capturedAtRazorpay = (orderId: string, paymentId: string, amountPaise: number) =>
      gateway.payments.set(paymentId, {
        id: paymentId,
        orderId,
        amountPaise,
        status: 'captured',
        method: 'upi',
        createdAt: new Date(),
      });
    const check = (token: string, paymentId: string) =>
      t
        .http()
        .post(api(`/admin/ad-payments/${paymentId}/check-gateway`))
        .set(bearer(token));

    // 1. Checkout confirmed in the browser, but Razorpay has not captured anything yet.
    const c1 = await approvedCampaign(20);
    const one = await pay(a.token, c1.id);
    const verified = await t
      .http()
      .post(api(`/advertiser/payments/${one.order.paymentId}/verify`))
      .set(bearer(a.token))
      .send(one.checkout)
      .expect(200);
    expect(verified.body.data.status).toBe('PENDING_CONFIRMATION');

    // Only roles with payment.verify may ask; nothing captured yet changes nothing.
    expect((await check(analyst, one.order.paymentId)).status).toBe(403);
    expect((await check(a.token, one.order.paymentId)).status).toBe(403);
    const notYet = await check(finance, one.order.paymentId).expect(200);
    expect(notYet.body.data).toMatchObject({
      outcome: 'NOT_CAPTURED',
      payment: { status: 'PENDING_CONFIRMATION' },
    });
    expect((await getCampaign(a.token, c1.id)).status).toBe('PAYMENT_PENDING');

    // Razorpay captures it; the webhook is lost. Staff check settles it the normal way.
    capturedAtRazorpay(one.fakeOrder.orderId, one.checkout.razorpay_payment_id, one.order.razorpay.amount);
    const settled = await check(finance, one.order.paymentId).expect(200);
    expect(settled.body.data).toMatchObject({
      outcome: 'SETTLED',
      gatewayStatuses: ['captured'],
      payment: { status: 'SUCCESS', needsRefund: false, invoiceNo: expect.any(String) },
    });
    expect(await getCampaign(a.token, c1.id)).toMatchObject({
      status: 'SCHEDULED',
      paidAt: expect.any(String),
    });
    const audit = await t.connection.collection('audit_logs').findOne({
      action: 'ad_payment.gateway_checked',
      entityId: one.order.paymentId,
      'after.outcome': 'SETTLED',
    });
    expect(audit).not.toBeNull();

    // Asking again, or the webhook arriving late, changes nothing: one invoice, one journal.
    expect((await check(finance, one.order.paymentId).expect(200)).body.data.outcome).toBe('ALREADY_FINAL');
    await capture(one.fakeOrder, one.checkout.razorpay_payment_id);
    const invoices = await t.http().get(api('/advertiser/invoices')).set(bearer(a.token)).expect(200);
    expect(invoices.body.data.filter((i: { campaignId: string }) => i.campaignId === c1.id)).toHaveLength(1);
    const journals = await t.connection
      .collection('ledger_entries')
      .countDocuments({ book: 'ADVERTISING', refId: one.order.paymentId, account: 'ADVERTISING_REVENUE' });
    expect(journals).toBe(1);

    // 2. Captured for a different amount: flagged, never settled.
    const c2 = await approvedCampaign(30);
    const two = await pay(a.token, c2.id);
    capturedAtRazorpay(
      two.fakeOrder.orderId,
      two.checkout.razorpay_payment_id,
      two.order.razorpay.amount - 100,
    );
    const mismatch = await check(finance, two.order.paymentId).expect(200);
    expect(mismatch.body.data).toMatchObject({ outcome: 'AMOUNT_MISMATCH', payment: { status: 'CREATED' } });
    expect((await getCampaign(a.token, c2.id)).status).toBe('PAYMENT_PENDING');

    // 3. Already captured when the browser confirms: settled at checkout, no webhook needed.
    const c3 = await approvedCampaign(40);
    const three = await pay(a.token, c3.id);
    capturedAtRazorpay(
      three.fakeOrder.orderId,
      three.checkout.razorpay_payment_id,
      three.order.razorpay.amount,
    );
    const instant = await t
      .http()
      .post(api(`/advertiser/payments/${three.order.paymentId}/verify`))
      .set(bearer(a.token))
      .send(three.checkout)
      .expect(200);
    expect(instant.body.data).toMatchObject({ status: 'SUCCESS', invoiceNo: expect.any(String) });
    expect((await getCampaign(a.token, c3.id)).status).toBe('SCHEDULED');
  });

  it('never oversells the last booking when two approvals race', async () => {
    await setCapacity('AD_CATEGORY_TOP', 1);
    const pkg = await newPackage({ placementIds: ['AD_CATEGORY_TOP'] });
    const a = await advertiser();
    const b = await advertiser();
    const dates = {
      placementIds: ['AD_CATEGORY_TOP'],
      startDate: addDays(today, 20),
      endDate: addDays(today, 21),
    };
    const ca = await draft(a.token, campaignBody(pkg.id, await creative(a.token), dates));
    const cb = await draft(b.token, campaignBody(pkg.id, await creative(b.token), dates));
    await ownerAct(a.token, ca.id, 'submit').expect(200);
    await ownerAct(b.token, cb.id, 'submit').expect(200);
    const results = await Promise.all([
      staffAct(superToken, ca.id, 'approve'),
      staffAct(superToken, cb.id, 'approve'),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const rows = await t.connection
      .collection('ad_slot_inventory')
      .find({ placementId: 'AD_CATEGORY_TOP', date: { $in: [dates.startDate, dates.endDate] } })
      .toArray();
    expect(rows.map((r) => r.reserved)).toEqual([1, 1]);
    // Rejecting the approved one gives the days back.
    const winner = results[0]!.status === 200 ? ca : cb;
    await staffAct(superToken, winner.id, 'reject', 'Brand guidelines not met').expect(200);
    const freed = await t.connection
      .collection('ad_slot_inventory')
      .find({ placementId: 'AD_CATEGORY_TOP', date: { $in: [dates.startDate, dates.endDate] } })
      .toArray();
    expect(freed.map((r) => r.reserved)).toEqual([0, 0]);
  });

  it('stops a CPM campaign when its prepaid budget is spent', async () => {
    const pkg = await newPackage({
      name: 'Category CPM',
      pricingModel: 'CPM',
      placementIds: ['AD_CATEGORY_TOP'],
      pricePaise: 10_000,
      minBudgetPaise: 100_000,
    });
    const a = await advertiser();
    const asset = await creative(a.token);
    const dates = {
      placementIds: ['AD_CATEGORY_TOP'],
      startDate: addDays(today, 30),
      endDate: addDays(today, 40),
    };
    const low = await t
      .http()
      .post(api('/advertiser/campaigns'))
      .set(bearer(a.token))
      .send(campaignBody(pkg.id, asset, { ...dates, budgetPaise: 50_000 }));
    expect(low.status).toBe(400);
    const c = await draft(a.token, campaignBody(pkg.id, asset, { ...dates, budgetPaise: 100_000 }));
    expect(c.price.totalPaise).toBe(118_000);
    await ownerAct(a.token, c.id, 'submit').expect(200);
    await staffAct(superToken, c.id, 'approve').expect(200);
    const { order, fakeOrder, checkout } = await pay(a.token, c.id);
    await capture(fakeOrder, checkout.razorpay_payment_id);
    expect(order.razorpay.amount).toBe(118_000);
    const runner = t.app.get(AdvCampaignsService);
    await runner.tick(noonIst(dates.startDate));
    const live = await getCampaign(a.token, c.id);
    expect(live.status).toBe('ACTIVE');
    // 10,000 impressions at ₹100 per 1,000 = ₹1,000 = the whole budget.
    await t.connection.collection('ad_daily_stats').insertOne({
      date: dates.startDate,
      adId: new Types.ObjectId(),
      placementId: 'AD_CATEGORY_TOP',
      device: 'DESKTOP',
      campaignId: new Types.ObjectId(live.adCampaignId),
      impressions: 10_000,
      clicks: 25,
      updatedAt: new Date(),
    });
    const stats = await t
      .http()
      .get(api(`/advertiser/campaigns/${c.id}/stats`))
      .set(bearer(a.token))
      .expect(200);
    expect(stats.body.data.totals).toMatchObject({
      impressions: 10_000,
      clicks: 25,
      spendPaise: 100_000,
      remainingPaise: 0,
    });
    expect((await runner.tick(noonIst(dates.startDate))).exhausted).toBe(1);
    expect((await getCampaign(a.token, c.id)).status).toBe('BUDGET_EXHAUSTED');
  });
});

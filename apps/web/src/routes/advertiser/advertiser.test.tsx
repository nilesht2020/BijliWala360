import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http as mswHttp, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { AdvCampaignView, AdvertiserView, Permission, SessionUser } from '@bijliwala/contracts';
import { AuthProvider } from '@/app/auth';
import { routes } from '@/app/router';
import { tokenStore } from '@/lib/api-client';

const base = '/api/v1';
const ok = (data: unknown, meta?: unknown) =>
  HttpResponse.json({ success: true, data, ...(meta ? { meta } : {}) });
const fail = (status: number, code: string, message = code) =>
  HttpResponse.json({ success: false, error: { code, message } }, { status });

const advertiserId = '4'.repeat(24);
const sessionUser = (userType: SessionUser['userType'], permissions: Permission[]): SessionUser => ({
  id: 'a'.repeat(24),
  name: 'Neha Rao',
  userType,
  roleCodes: [],
  permissions,
  scopes: userType === 'ADMIN' ? [{ type: 'PLATFORM' }] : [{ type: 'ADVERTISER', advertiserId }],
  mfaEnabled: userType === 'ADMIN',
});

let me: SessionUser = sessionUser('ADVERTISER', []);
let profile: AdvertiserView | null = null;
const seen: Array<{ path: string; headers: Record<string, string>; body?: unknown }> = [];

const advertiser: AdvertiserView = {
  id: advertiserId,
  advertiserNo: 'ADV-000007',
  companyName: 'Volt Cables Pvt Ltd',
  brandName: 'VoltLine',
  contactPerson: 'Neha Rao',
  email: 'neha@voltline.example',
  address: {
    line1: '12 MG Road',
    city: 'Pune',
    state: 'Maharashtra',
    stateCode: '27',
    pincode: '411001',
    country: 'IN',
  },
  categories: [{ id: '5'.repeat(24), name: 'Cables and wires' }],
  description: 'Industrial cables for building sites.',
  logoUrl: null,
  status: 'APPROVED',
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
  version: 1,
};

const campaign: AdvCampaignView = {
  id: '6'.repeat(24),
  campaignNo: 'ADC-000011',
  advertiserId,
  advertiserName: 'VoltLine',
  name: 'Winter cable sale',
  objective: 'PRODUCT_PROMOTION',
  placementIds: ['AD_HOME_TOP'],
  startDate: '2026-12-20',
  endDate: '2026-12-26',
  targeting: { states: [], devices: [] },
  creative: {
    altText: 'VoltLine cable drums',
    desktop: { assetId: '7'.repeat(24), url: null, width: 970, height: 250 },
    destinationUrl: 'https://voltline.example/sale',
  },
  package: {
    packageId: '8'.repeat(24),
    code: 'PKG-000001',
    name: 'Home banner weekly',
    pricingModel: 'FIXED_WEEKLY',
    placementIds: ['AD_HOME_TOP'],
    pricePaise: 1_500_000,
    gstRateBp: 1800,
  },
  price: { days: 7, units: 1, subtotalPaise: 1_500_000, gstPaise: 270_000, totalPaise: 1_770_000 },
  status: 'APPROVED',
  history: [
    { status: 'DRAFT', at: '2026-12-02T10:00:00Z', bySide: 'ADVERTISER' },
    { status: 'APPROVED', at: '2026-12-03T10:00:00Z', bySide: 'STAFF' },
  ],
  paymentDueAt: '2026-12-05T10:00:00Z',
  createdAt: '2026-12-02T10:00:00Z',
  updatedAt: '2026-12-03T10:00:00Z',
  version: 3,
};

const server = setupServer(
  mswHttp.post(`${base}/auth/refresh`, () => ok({ accessToken: 'at', expiresIn: 900 })),
  mswHttp.get(`${base}/auth/me`, () => ok(me)),
  mswHttp.get(`${base}/notifications/unread-count`, () => ok({ count: 0 })),
  mswHttp.get(`${base}/advertiser/profile`, () =>
    profile ? ok(profile) : fail(404, 'ADVERTISER_PROFILE_MISSING', 'Register your business first.'),
  ),
  mswHttp.get(`${base}/advertiser/categories`, () =>
    ok([{ id: '5'.repeat(24), code: 'APC-001', name: 'Cables and wires', active: true, sortOrder: 0 }]),
  ),
  mswHttp.get(`${base}/advertiser/dashboard`, () =>
    ok({
      advertiser: null,
      campaigns: {},
      totals: { impressions: 0, clicks: 0, ctr: 0, spendPaise: 0 },
      awaitingPayment: [],
    }),
  ),
  mswHttp.get(`${base}/advertiser/campaigns/:id`, () => ok(campaign)),
  mswHttp.get(`${base}/advertiser/campaigns/:id/payments`, () => ok([])),
  mswHttp.post(`${base}/advertiser/campaigns/:id/pay`, ({ request }) => {
    seen.push({ path: '/pay', headers: Object.fromEntries(request.headers.entries()) });
    return ok({
      paymentId: '9'.repeat(24),
      mode: 'fake',
      razorpay: {
        keyId: 'k',
        orderId: 'order_9',
        amount: 1_770_000,
        currency: 'INR',
        name: 'x',
        description: 'y',
      },
    });
  }),
  mswHttp.post(`${base}/dev/payments/simulate`, () =>
    ok({ razorpay_order_id: 'order_9', razorpay_payment_id: 'pay_9', razorpay_signature: 'sig' }),
  ),
  mswHttp.post(`${base}/advertiser/payments/:id/verify`, ({ params }) => {
    seen.push({ path: `/verify/${String(params.id)}`, headers: {} });
    return ok({ id: params.id, status: 'PENDING_CONFIRMATION' });
  }),
  mswHttp.get(`${base}/admin/advertiser-campaigns/:id`, () => ok({ ...campaign, status: 'SUBMITTED' })),
  mswHttp.get(`${base}/admin/advertiser-campaigns/:id/payments`, () => ok([])),
  mswHttp.post(`${base}/admin/advertiser-campaigns/:id/actions`, async ({ request }) => {
    const body = (await request.json()) as { action: string };
    seen.push({ path: '/admin-action', headers: {}, body });
    return ok({ ...campaign, status: body.action === 'approve' ? 'APPROVED' : 'CHANGES_REQUIRED' });
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }));
afterEach(() => {
  server.resetHandlers();
  seen.length = 0;
  profile = null;
  tokenStore.set(null);
});
afterAll(() => server.close());

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>,
  );
  return router;
}

describe('advertiser portal (FR-ADV-01, FR-CAMP-05)', () => {
  it('asks a new advertiser to register the business first', async () => {
    me = sessionUser('ADVERTISER', []);
    tokenStore.set('at');
    renderAt('/advertiser');
    expect(
      await screen.findByRole('button', { name: 'Send for approval' }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(await screen.findByLabelText('Cables and wires')).toBeInTheDocument();
    // Submitting empty shows field errors instead of calling the API.
    await userEvent.click(screen.getByRole('button', { name: 'Send for approval' }));
    expect(await screen.findByText('Choose at least one product category')).toBeInTheDocument();
  });

  it('pays an approved campaign with an idempotency key and confirms the checkout', async () => {
    me = sessionUser('ADVERTISER', ['advertiser.manage', 'advertiser.campaign.manage', 'advertiser.billing']);
    profile = advertiser;
    tokenStore.set('at');
    renderAt(`/advertiser/campaigns/${campaign.id}`);
    const pay = await screen.findByRole('button', { name: /Pay ₹17,700/ }, { timeout: 5000 });
    await userEvent.click(pay);
    await waitFor(() => expect(seen.map((s) => s.path)).toContain(`/verify/${'9'.repeat(24)}`));
    expect(seen.find((s) => s.path === '/pay')?.headers['idempotency-key']).toBeTruthy();
  });

  it('hides payment from an advertiser user without billing rights', async () => {
    me = sessionUser('ADVERTISER', ['advertiser.campaign.manage']);
    profile = advertiser;
    tokenStore.set('at');
    renderAt(`/advertiser/campaigns/${campaign.id}`);
    expect(await screen.findByText('Winter cable sale', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Pay/ })).not.toBeInTheDocument();
  });
});

describe('staff campaign review (FR-CAMP-02/03)', () => {
  it('lets a reviewer approve, and asks for a note before requesting changes', async () => {
    me = sessionUser('ADMIN', ['ad.read', 'ad.approve']);
    tokenStore.set('at');
    renderAt(`/admin/advertising/bookings/${campaign.id}`);
    await userEvent.click(await screen.findByRole('button', { name: /Approve/ }, { timeout: 5000 }));
    await waitFor(() =>
      expect(seen.find((s) => s.path === '/admin-action')?.body).toEqual({ action: 'approve' }),
    );

    await userEvent.click(screen.getByRole('button', { name: 'Ask for changes' }));
    await userEvent.type(screen.getByLabelText('Note for the advertiser'), 'Use a sharper image');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() =>
      expect(seen.filter((s) => s.path === '/admin-action').map((s) => s.body)).toContainEqual({
        action: 'request_changes',
        note: 'Use a sharper image',
      }),
    );
  });

  it('shows no review actions to staff who cannot approve ads', async () => {
    me = sessionUser('ADMIN', ['ad.read']);
    tokenStore.set('at');
    renderAt(`/admin/advertising/bookings/${campaign.id}`);
    expect(await screen.findByText('Winter cable sale', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Approve/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ask for changes' })).not.toBeInTheDocument();
  });
});

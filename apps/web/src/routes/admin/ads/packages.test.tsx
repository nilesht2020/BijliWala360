import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http as mswHttp, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { AdCampaignView, AdPackageView, Permission, SessionUser } from '@bijliwala/contracts';
import { AuthProvider } from '@/app/auth';
import { routes } from '@/app/router';
import { ToastProvider } from '@/components/ui/toast';
import { tokenStore } from '@/lib/api-client';

const base = '/api/v1';
const ok = (data: unknown, meta?: unknown) =>
  HttpResponse.json({ success: true, data, ...(meta ? { meta } : {}) });

const AD_ADMIN: Permission[] = ['ad.read', 'ad.manage', 'ad.publish', 'ad.campaign.manage'];
const SUPER: Permission[] = [...AD_ADMIN, 'ad.package.manage'];

const daily: AdPackageView = {
  id: 'a'.repeat(24),
  code: 'PKG-0001',
  name: 'Home top daily',
  pricingModel: 'FIXED_DAILY',
  placementIds: ['AD_HOME_TOP'],
  pricePaise: 50_000,
  gstRateBp: 1800,
  exclusive: false,
  effectiveFrom: '2026-12-01',
  status: 'ACTIVE',
  campaignCount: 2,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  version: 3,
};

const campaign: AdCampaignView = {
  id: 'c'.repeat(24),
  campaignNo: 'CMP-00001',
  campaignName: 'Winter',
  startDate: '2026-12-01',
  endDate: '2026-12-10',
  status: 'DRAFT',
  adCounts: { total: 0, active: 0 },
  package: null,
  estimate: null,
  createdBy: 'u1',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  version: 0,
};

let me: SessionUser;
let calls: Array<{ method: string; path: string; body?: unknown; ifMatch?: string | null }> = [];

const record = async (request: Request) => {
  const body = await request.json().catch(() => undefined);
  calls.push({
    method: request.method,
    path: new URL(request.url).pathname,
    body,
    ifMatch: request.headers.get('if-match'),
  });
  return body as Record<string, unknown>;
};

const server = setupServer(
  mswHttp.post(`${base}/auth/refresh`, () => ok({ accessToken: 'at', expiresIn: 900 })),
  mswHttp.get(`${base}/auth/me`, () => ok(me)),
  mswHttp.get(`${base}/notifications/unread-count`, () => ok({ count: 0 })),
  mswHttp.get(`${base}/admin/ad-packages`, () => ok([daily], { page: 1, pageSize: 20, total: 1 })),
  mswHttp.post(`${base}/admin/ad-packages`, async ({ request }) =>
    ok({ ...daily, ...(await record(request)), id: 'b'.repeat(24) }),
  ),
  mswHttp.put(`${base}/admin/ad-packages/:id`, async ({ request }) =>
    ok({ ...daily, ...(await record(request)), version: 4 }),
  ),
  mswHttp.patch(`${base}/admin/ad-packages/:id/status`, async ({ request }) =>
    ok({ ...daily, ...(await record(request)) }),
  ),
  mswHttp.get(`${base}/admin/ad-campaigns`, () => ok([campaign], { page: 1, pageSize: 20, total: 1 })),
  mswHttp.post(`${base}/admin/ad-campaigns`, async ({ request }) =>
    ok({ ...campaign, ...(await record(request)) }),
  ),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }));
afterEach(() => {
  server.resetHandlers();
  tokenStore.set(null);
  calls = [];
});
afterAll(() => server.close());

function renderAt(path: string, permissions: Permission[]) {
  me = {
    id: 'u1',
    name: 'Staff',
    userType: 'ADMIN',
    roleCodes: [],
    permissions,
    scopes: [{ type: 'PLATFORM' }],
    mfaEnabled: true,
  };
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthProvider>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );
  return router;
}

describe('ad packages', () => {
  it('lists packages with their price for anyone who can read ads, without edit controls', async () => {
    renderAt('/admin/advertising/packages', AD_ADMIN);
    expect((await screen.findAllByText('Home top daily', {}, { timeout: 5000 })).length).toBeGreaterThan(0);
    expect(screen.getAllByText('₹500.00 / day + 18% GST').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /New package/ })).not.toBeInTheDocument();
  });

  it('creates a package, leaving GST to the default', async () => {
    renderAt('/admin/advertising/packages', SUPER);
    await userEvent.click(await screen.findByRole('button', { name: /New package/ }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Name'), 'Footer weekly');
    await userEvent.selectOptions(within(dialog).getByLabelText('Pricing model'), 'FIXED_WEEKLY');
    await userEvent.type(within(dialog).getByLabelText('Price per week'), '2500');
    await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Site footer' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create' }));
    await waitFor(() =>
      expect(calls).toContainEqual(
        expect.objectContaining({
          method: 'POST',
          path: '/api/v1/admin/ad-packages',
          body: expect.objectContaining({
            name: 'Footer weekly',
            pricingModel: 'FIXED_WEEKLY',
            pricePaise: 250_000,
            placementIds: ['AD_FOOTER'],
          }),
        }),
      ),
    );
    expect((calls[0]?.body as Record<string, unknown>).gstRateBp).toBeUndefined();
  });

  it('validates before saving', async () => {
    renderAt('/admin/advertising/packages', SUPER);
    await userEvent.click(await screen.findByRole('button', { name: /New package/ }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Name'), 'No placements');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create' }));
    expect(await within(dialog).findAllByRole('alert')).not.toHaveLength(0);
    expect(calls).toHaveLength(0);
  });

  it('switches a package off with its version', async () => {
    renderAt('/admin/advertising/packages', SUPER);
    await userEvent.click((await screen.findAllByText('Home top daily'))[0]!);
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: /Switch off/ }));
    await waitFor(() =>
      expect(calls).toContainEqual({
        method: 'PATCH',
        path: `/api/v1/admin/ad-packages/${daily.id}/status`,
        body: { status: 'INACTIVE' },
        ifMatch: '3',
      }),
    );
  });
});

describe('campaign package', () => {
  it('picks a package, shows the estimate and sends the package id', async () => {
    renderAt('/admin/advertising/campaigns', AD_ADMIN);
    await userEvent.click(await screen.findByRole('button', { name: /New campaign/ }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Name'), 'Winter');
    const start = within(dialog).getByLabelText('Start date');
    await userEvent.clear(start);
    await userEvent.type(start, '2026-12-01');
    await userEvent.type(within(dialog).getByLabelText('End date'), '2026-12-10');
    await waitFor(() =>
      expect(within(dialog).getByRole('option', { name: /Home top daily/ })).toBeInTheDocument(),
    );
    await userEvent.selectOptions(within(dialog).getByLabelText('Package'), daily.id);
    // 10 days × ₹500 = ₹5,000 + ₹900 GST.
    const estimate = within(dialog).getByLabelText('Estimated cost');
    expect(within(estimate).getByText('₹5,900.00')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create' }));
    await waitFor(() =>
      expect(calls).toContainEqual(
        expect.objectContaining({
          method: 'POST',
          path: '/api/v1/admin/ad-campaigns',
          body: expect.objectContaining({ packageId: daily.id }),
        }),
      ),
    );
  });
});

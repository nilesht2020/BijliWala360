import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http as mswHttp, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  AD_PLACEMENT_REGISTRY,
  type AdCampaignView,
  type AdPlacementView,
  type Permission,
  type SessionUser,
} from '@bijliwala/contracts';
import { AuthProvider } from '@/app/auth';
import { routes } from '@/app/router';
import { ToastProvider } from '@/components/ui/toast';
import { tokenStore } from '@/lib/api-client';

const base = '/api/v1';
const ok = (data: unknown, meta?: unknown) =>
  HttpResponse.json({ success: true, data, ...(meta ? { meta } : {}) });

const AD_ADMIN: Permission[] = [
  'ad.read',
  'ad.manage',
  'ad.publish',
  'ad.campaign.manage',
  'ad.analytics.read',
];
const ANALYST: Permission[] = ['ad.read', 'ad.analytics.read'];
const SUPER: Permission[] = [...AD_ADMIN, 'ad.approve', 'ad.placement.manage', 'ad.settings.manage'];

let me: SessionUser;
const placements: AdPlacementView[] = AD_PLACEMENT_REGISTRY.map((p, i) => ({
  id: String(i).padStart(24, '0'),
  placementId: p.placementId,
  name: p.name,
  location: p.location,
  pages: [...p.pages],
  recommendedSize: p.recommendedSize,
  allowedFormats: [...p.defaults.allowedFormats],
  supportedDevices: [...p.defaults.supportedDevices],
  maxAds: p.defaults.maxAds,
  rotationStrategy: p.defaults.rotationStrategy,
  dailyCapacity: null,
  status: 'ACTIVE',
  adCounts: { total: i === 0 ? 3 : 0, active: i === 0 ? 1 : 0 },
  createdAt: '2026-11-29T00:00:00.000Z',
  updatedAt: '2026-11-29T00:00:00.000Z',
  version: 4,
}));

const campaign = (over: Partial<AdCampaignView> = {}): AdCampaignView => ({
  id: 'c'.repeat(24),
  campaignNo: 'CMP-00001',
  campaignName: 'Diwali 2026',
  startDate: '2026-11-01',
  endDate: '2026-11-30',
  status: 'DRAFT',
  adCounts: { total: 0, active: 0 },
  package: null,
  estimate: null,
  createdBy: 'u1',
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-01T00:00:00.000Z',
  version: 0,
  ...over,
});

let calls: Array<{ method: string; path: string; body?: unknown; ifMatch?: string | null }> = [];
let current: AdCampaignView = campaign();

const record = async (request: Request) => {
  const body = request.method === 'GET' ? undefined : await request.json().catch(() => undefined);
  calls.push({
    method: request.method,
    path: new URL(request.url).pathname,
    body,
    ifMatch: request.headers.get('if-match'),
  });
  return body as Record<string, unknown> | undefined;
};

const server = setupServer(
  mswHttp.post(`${base}/auth/refresh`, () => ok({ accessToken: 'at', expiresIn: 900 })),
  mswHttp.get(`${base}/auth/me`, () => ok(me)),
  mswHttp.get(`${base}/notifications/unread-count`, () => ok({ count: 0 })),
  mswHttp.get(`${base}/admin/ad-analytics/overview`, () =>
    ok({
      range: { from: '2026-11-01', to: '2026-11-30' },
      ads: { total: 0, active: 0, paused: 0, scheduled: 0, expired: 0, pendingApproval: 0, draft: 0 },
      totals: { impressions: 0, clicks: 0, ctr: 0 },
      hasEvents: false,
    }),
  ),
  mswHttp.get(`${base}/admin/ad-analytics/trends`, () => ok([])),
  mswHttp.get(`${base}/admin/ads`, () => ok([], { page: 1, pageSize: 20, total: 0 })),
  mswHttp.get(`${base}/admin/ad-placements`, () => ok(placements)),
  mswHttp.get(`${base}/admin/ad-placements/:id`, ({ params }) =>
    ok(placements.find((p) => p.placementId === params.id)),
  ),
  mswHttp.put(`${base}/admin/ad-placements/:id`, async ({ request, params }) => {
    const body = await record(request);
    return ok({ ...placements.find((p) => p.placementId === params.id), ...body, version: 5 });
  }),
  mswHttp.patch(`${base}/admin/ad-placements/:id/status`, async ({ request, params }) => {
    const body = await record(request);
    return ok({ ...placements.find((p) => p.placementId === params.id), ...body });
  }),
  mswHttp.get(`${base}/admin/ad-campaigns`, () => ok([current], { page: 1, pageSize: 20, total: 1 })),
  mswHttp.post(`${base}/admin/ad-campaigns`, async ({ request }) => {
    const body = await record(request);
    current = campaign({ ...(body as Partial<AdCampaignView>) });
    return ok(current);
  }),
  mswHttp.get(`${base}/admin/ad-campaigns/:id`, () => ok(current)),
  mswHttp.patch(`${base}/admin/ad-campaigns/:id/status`, async ({ request }) => {
    const body = (await record(request)) as { action: string };
    current = {
      ...current,
      status: body.action === 'activate' ? 'ACTIVE' : current.status,
      version: current.version + 1,
    };
    return ok(current);
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }));
afterEach(() => {
  server.resetHandlers();
  tokenStore.set(null);
  calls = [];
  current = campaign();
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

describe('placements', () => {
  it('lists every placement with its size, formats and ad counts', async () => {
    renderAt('/admin/advertising/placements', ANALYST);
    const card = (await screen.findByRole('link', { name: 'Home — below hero' }, { timeout: 5000 })).closest(
      'li',
    )!;
    expect(within(card).getByText('1 live of 3 · up to 1 at a time')).toBeInTheDocument();
    expect(within(card).getByText('AD_HOME_TOP')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').length).toBeGreaterThanOrEqual(AD_PLACEMENT_REGISTRY.length);
  });

  it('lets a user with placement rights change settings and switch it off', async () => {
    renderAt('/admin/advertising/placements/AD_HOME_TOP', SUPER);
    const name = await screen.findByLabelText('Name');
    await userEvent.clear(name);
    await userEvent.type(name, 'Hero banner');
    await userEvent.selectOptions(screen.getByLabelText('When several ads qualify'), 'ROUND_ROBIN');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(calls).toContainEqual(
        expect.objectContaining({
          method: 'PUT',
          path: '/api/v1/admin/ad-placements/AD_HOME_TOP',
          ifMatch: '4',
          body: expect.objectContaining({ name: 'Hero banner', rotationStrategy: 'ROUND_ROBIN' }),
        }),
      ),
    );

    await userEvent.click(screen.getByRole('button', { name: /Switch off/ }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/1 live ad\(s\) stop showing/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Switch off' }));
    await waitFor(() =>
      expect(calls).toContainEqual(
        expect.objectContaining({ method: 'PATCH', body: { status: 'INACTIVE' } }),
      ),
    );
  });

  it('is read-only without placement rights (the default for the Advertising Admin)', async () => {
    renderAt('/admin/advertising/placements/AD_HOME_TOP', AD_ADMIN);
    expect(await screen.findByLabelText('Name')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Switch off/ })).not.toBeInTheDocument();
    expect(await screen.findByText('Empty — nothing is shown here')).toBeInTheDocument();
  });

  it('validates before saving', async () => {
    renderAt('/admin/advertising/placements/AD_FOOTER', SUPER);
    await screen.findByLabelText('Name');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Banner' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(calls.filter((c) => c.method === 'PUT')).toHaveLength(0);
  });
});

describe('campaigns', () => {
  it('creates a campaign from the list and opens it', async () => {
    const router = renderAt('/admin/advertising/campaigns', AD_ADMIN);
    await userEvent.click(await screen.findByRole('button', { name: /New campaign/ }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Name'), 'Monsoon');
    await userEvent.type(within(dialog).getByLabelText('End date'), '2026-12-31');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create' }));
    await waitFor(() =>
      expect(calls).toContainEqual(
        expect.objectContaining({
          method: 'POST',
          path: '/api/v1/admin/ad-campaigns',
          body: expect.objectContaining({ campaignName: 'Monsoon', endDate: '2026-12-31' }),
        }),
      ),
    );
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/admin/advertising/campaigns/${'c'.repeat(24)}`),
    );
  });

  it('rejects an end date before the start date in the browser', async () => {
    renderAt('/admin/advertising/campaigns', AD_ADMIN);
    await userEvent.click(await screen.findByRole('button', { name: /New campaign/ }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Name'), 'Backwards');
    await userEvent.clear(within(dialog).getByLabelText('Start date'));
    await userEvent.type(within(dialog).getByLabelText('Start date'), '2026-12-10');
    await userEvent.type(within(dialog).getByLabelText('End date'), '2026-12-01');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create' }));
    expect(await within(dialog).findByText('End date is before start date')).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it('activates a draft and offers delete only for drafts', async () => {
    renderAt(`/admin/advertising/campaigns/${'c'.repeat(24)}`, AD_ADMIN);
    expect(await screen.findByRole('button', { name: 'Delete campaign' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Activate/ }));
    await waitFor(() =>
      expect(calls).toContainEqual(
        expect.objectContaining({ method: 'PATCH', body: { action: 'activate' } }),
      ),
    );
    expect(await screen.findByRole('button', { name: /Pause/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete campaign' })).not.toBeInTheDocument();
  });

  it('is read-only for the analyst', async () => {
    renderAt(`/admin/advertising/campaigns/${'c'.repeat(24)}`, ANALYST);
    expect(await screen.findByRole('heading', { name: 'Diwali 2026' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Activate/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Add ads/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Edit/ })).not.toBeInTheDocument();
  });
});

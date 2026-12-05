import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http as mswHttp, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  AD_PLACEMENT_REGISTRY,
  type AdPlacementView,
  type AdPreviewView,
  type AdvertisementView,
  type Permission,
  type SessionUser,
} from '@bijliwala/contracts';
import { AuthProvider } from '@/app/auth';
import { routes } from '@/app/router';
import { ToastProvider } from '@/components/ui/toast';
import { tokenStore } from '@/lib/api-client';
import { defaultsFrom, fieldForPath, toPayload } from './ad-form';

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
const SUPER: Permission[] = [...AD_ADMIN, 'ad.approve', 'ad.settings.manage'];

let me: SessionUser;
const user = (permissions: Permission[]): SessionUser => ({
  id: 'u1',
  name: 'Staff',
  userType: 'ADMIN',
  roleCodes: [],
  permissions,
  scopes: [{ type: 'PLATFORM' }],
  mfaEnabled: true,
});

const makeAd = (over: Partial<AdvertisementView> = {}): AdvertisementView => ({
  id: 'a'.repeat(24),
  adNo: 'AD-000001',
  title: 'Monsoon cable offer',
  advertiserName: 'Acme Cables',
  adType: 'IMAGE_BANNER',
  creative: {
    assetId: 'b'.repeat(24),
    imageUrl: `/api/v1/public/ads/creatives/${'b'.repeat(24)}`,
    altText: 'Cable drums',
    width: 970,
    height: 250,
    fileSize: 40_000,
    mimeType: 'image/png',
  },
  destinationUrl: 'https://example.com/offer',
  placementIds: ['AD_HOME_TOP'],
  campaignId: null,
  targeting: null,
  schedule: { startAt: '2026-12-01T00:00:00.000Z', endAt: '2026-12-31T00:00:00.000Z' },
  priority: 50,
  rotationWeight: 1,
  status: 'DRAFT',
  approvalStatus: 'PENDING',
  createdBy: 'u1',
  createdAt: '2026-11-29T00:00:00.000Z',
  updatedAt: '2026-11-29T00:00:00.000Z',
  version: 0,
  ...over,
});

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
  adCounts: { total: 0, active: 0 },
  createdAt: '2026-11-29T00:00:00.000Z',
  updatedAt: '2026-11-29T00:00:00.000Z',
  version: 0,
}));

let ads: AdvertisementView[] = [];
let bulkCalls: unknown[] = [];
let statusCalls: unknown[] = [];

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
  mswHttp.get(`${base}/admin/ad-placements`, () => ok(placements)),
  mswHttp.get(`${base}/admin/ad-settings`, () => ok([])),
  mswHttp.get(`${base}/admin/ad-campaigns`, () => ok([], { page: 1, pageSize: 100, total: 0 })),
  mswHttp.get(`${base}/admin/ad-campaigns/:id`, () => ok(null)),
  mswHttp.get(`${base}/admin/ads`, ({ request }) => {
    const status = new URL(request.url).searchParams.get('status');
    const items = status ? ads.filter((a) => a.status === status) : ads;
    return ok(items, { page: 1, pageSize: 20, total: items.length });
  }),
  mswHttp.post(`${base}/admin/ads/bulk-status`, async ({ request }) => {
    const body = (await request.json()) as { ids: string[] };
    bulkCalls.push(body);
    return ok({ updated: body.ids, failed: [] });
  }),
  mswHttp.get(`${base}/admin/ads/:id`, ({ params }) => ok(ads.find((a) => a.id === params.id))),
  mswHttp.post(`${base}/admin/ads/:id/preview`, ({ params }) => {
    const ad = ads.find((a) => a.id === params.id)!;
    const preview: AdPreviewView = {
      ad,
      warnings: ad.status === 'ACTIVE' ? [] : [`Not live: the ad is ${ad.status.toLowerCase()}.`],
      placements: [
        {
          placementId: 'AD_HOME_TOP',
          name: 'Home — below hero',
          status: 'ACTIVE',
          recommendedSize: { width: 970, height: 250 },
          supportedDevices: ['MOBILE', 'DESKTOP'],
          canServe: true,
          warnings: [],
        },
      ],
    };
    return ok(preview);
  }),
  mswHttp.patch(`${base}/admin/ads/:id/status`, async ({ request, params }) => {
    const body = (await request.json()) as { action: string };
    statusCalls.push(body);
    const ad = ads.find((a) => a.id === params.id)!;
    return ok({ ...ad, status: body.action === 'approve' ? 'APPROVED' : ad.status, version: ad.version + 1 });
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }));
afterEach(() => {
  server.resetHandlers();
  tokenStore.set(null);
  bulkCalls = [];
  statusCalls = [];
});
afterAll(() => server.close());

function renderAt(path: string, permissions: Permission[]) {
  me = user(permissions);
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

describe('Advertisement Management navigation', () => {
  it('adds a grouped section for staff with ad permissions only', async () => {
    renderAt('/admin/advertising/ads', ANALYST);
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    expect(within(nav).getByText('Advertisement Management')).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Advertisements' })).toHaveAttribute(
      'href',
      '/admin/advertising/ads',
    );
    expect(within(nav).getByRole('link', { name: 'Analytics' })).toBeInTheDocument();
  });

  it('is hidden from staff without ad permissions', async () => {
    renderAt('/admin', ['job.read']);
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    expect(within(nav).queryByText('Advertisement Management')).not.toBeInTheDocument();
  });

  it('opens a section from its sidebar route', async () => {
    renderAt('/admin/advertising/campaigns', ANALYST);
    expect(await screen.findByRole('heading', { name: 'Campaigns' }, { timeout: 5000 })).toBeInTheDocument();
  });

  it('lets the sidebar menu scroll when it is taller than the screen', async () => {
    renderAt('/admin/advertising/ads', ANALYST);
    const nav = await screen.findByRole('navigation', { name: 'Main' }, { timeout: 5000 });
    expect(nav.parentElement).toHaveClass('overflow-y-auto', 'min-h-0', 'flex-1');
  });
});

describe('advertisement list', () => {
  it('lists ads; the Advertising Admin can create and bulk activate', async () => {
    ads = [
      makeAd(),
      makeAd({ id: 'c'.repeat(24), adNo: 'AD-000002', title: 'Pump sale', status: 'APPROVED' }),
    ];
    renderAt('/admin/advertising/ads', AD_ADMIN);
    expect((await screen.findAllByText('Pump sale')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Monsoon cable offer').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /New advertisement/ })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('checkbox', { name: 'Select Pump sale' }));
    await userEvent.click(screen.getByRole('button', { name: /Activate/ }));
    await waitFor(() => expect(bulkCalls).toEqual([{ ids: ['c'.repeat(24)], action: 'activate' }]));
    expect(await screen.findByText('1 ad activated')).toBeInTheDocument();
  });

  it('is read-only for the analyst', async () => {
    ads = [makeAd()];
    renderAt('/admin/advertising/ads', ANALYST);
    expect((await screen.findAllByText('Monsoon cable offer')).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /New advertisement/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /Select/ })).not.toBeInTheDocument();
  });

  it('filters by status through the URL', async () => {
    ads = [makeAd(), makeAd({ id: 'c'.repeat(24), title: 'Pump sale', status: 'ACTIVE' })];
    const router = renderAt('/admin/advertising/ads', ANALYST);
    await screen.findAllByText('Pump sale');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Status' }), 'ACTIVE');
    await waitFor(() => expect(router.state.location.search).toContain('status=ACTIVE'));
    await waitFor(() => expect(screen.queryAllByText('Monsoon cable offer')).toHaveLength(0));
  });
});

describe('advertisement detail actions follow permissions', () => {
  it('lets the Super Admin approve a pending ad', async () => {
    ads = [makeAd({ status: 'PENDING_APPROVAL' })];
    renderAt(`/admin/advertising/ads/${'a'.repeat(24)}`, SUPER);
    await userEvent.click(await screen.findByRole('button', { name: /Approve/ }));
    await waitFor(() => expect(statusCalls).toEqual([{ action: 'approve' }]));
    expect(await screen.findByText('Approved')).toBeInTheDocument();
  });

  it('does not offer approval to the Advertising Admin', async () => {
    ads = [makeAd({ status: 'PENDING_APPROVAL' })];
    renderAt(`/admin/advertising/ads/${'a'.repeat(24)}`, AD_ADMIN);
    expect(await screen.findByRole('button', { name: /Edit/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Approve/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Reject/ })).not.toBeInTheDocument();
  });

  it('shows the preview and warnings but no actions to the analyst', async () => {
    ads = [makeAd({ status: 'APPROVED' })];
    renderAt(`/admin/advertising/ads/${'a'.repeat(24)}`, ANALYST);
    expect(await screen.findByText(/Not live: the ad is approved/)).toBeInTheDocument();
    expect(screen.getAllByRole('img', { name: 'Cable drums' }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /Activate/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Edit/ })).not.toBeInTheDocument();
  });

  it('never offers delete for a live ad', async () => {
    ads = [makeAd({ status: 'ACTIVE' })];
    renderAt(`/admin/advertising/ads/${'a'.repeat(24)}`, AD_ADMIN);
    expect(await screen.findByRole('button', { name: /Pause/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete advertisement' })).not.toBeInTheDocument();
  });
});

describe('advertisement form', () => {
  it('validates with the shared contract before calling the API', async () => {
    let posted = false;
    server.use(
      mswHttp.post(`${base}/admin/ads`, () => {
        posted = true;
        return ok(makeAd());
      }),
    );
    renderAt('/admin/advertising/ads/new', AD_ADMIN);
    await userEvent.click(await screen.findByRole('button', { name: 'Create draft' }));
    expect(await screen.findByText('Please fix the highlighted fields.')).toBeInTheDocument();
    expect(screen.getAllByRole('alert').length).toBeGreaterThan(1);
    expect(posted).toBe(false);
  });

  it('greys out placements that do not take the chosen format', async () => {
    renderAt('/admin/advertising/ads/new', AD_ADMIN);
    const homeTop = await screen.findByRole('checkbox', { name: /Home — below hero/ });
    expect(homeTop).toBeEnabled();
    await userEvent.selectOptions(screen.getByRole('combobox', { name: /Format/ }), 'NATIVE');
    expect(screen.getByRole('checkbox', { name: /Home — below hero/ })).toBeDisabled();
    expect(screen.getByRole('textbox', { name: /Headline/ })).toBeInTheDocument();
  });

  it('maps form values to the API payload and errors back to fields', () => {
    const v = {
      ...defaultsFrom(),
      title: ' Sale ',
      assetId: 'b'.repeat(24),
      altText: 'Drums',
      destinationUrl: 'https://example.com',
      placementIds: ['AD_FOOTER'],
      startAt: '2026-12-01T10:00',
      dailyStart: '22:00',
      dailyEnd: '06:00',
      daysOfWeek: [5, 1],
      conditions: [
        { field: 'deviceType' as const, operator: 'IN' as const, values: ['MOBILE'], text: '' },
        {
          field: 'pageCategory' as const,
          operator: 'NOT_IN' as const,
          values: [],
          text: 'electrical, plumbing',
        },
      ],
    };
    const p = toPayload(v, []);
    expect(p).toMatchObject({
      title: 'Sale',
      creative: { assetId: 'b'.repeat(24), altText: 'Drums' },
      schedule: { dailyStartMin: 1320, dailyEndMin: 360, daysOfWeek: [1, 5], endAt: null },
      targeting: {
        operator: 'AND',
        conditions: [
          { field: 'deviceType', operator: 'IN', value: ['MOBILE'] },
          { field: 'pageCategory', operator: 'NOT_IN', value: ['electrical', 'plumbing'] },
        ],
        groups: [],
      },
    });
    expect(p.native).toBeUndefined();
    expect(toPayload({ ...v, conditions: [] }, []).targeting).toBeNull();

    expect(fieldForPath(['schedule', 'endAt'])).toBe('endAt');
    expect(fieldForPath(['creative', 'assetId'])).toBe('assetId');
    expect(fieldForPath(['native', 'ctaLabel'])).toBe('nativeCta');
    expect(fieldForPath(['targeting', 'conditions', 1, 'value'])).toBe('conditions.1.text');
    expect(fieldForPath(['destinationUrl'])).toBe('destinationUrl');
    expect(fieldForPath(['somethingElse'])).toBe('root');
  });
});

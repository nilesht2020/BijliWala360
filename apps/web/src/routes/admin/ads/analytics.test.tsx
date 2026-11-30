import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http as mswHttp, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type {
  AdAnalyticsOverview,
  AdPerformanceRow,
  AdTrendPoint,
  Permission,
  PlacementPerformanceRow,
  SessionUser,
} from '@bijliwala/contracts';
import { AuthProvider } from '@/app/auth';
import { routes } from '@/app/router';
import { LineChart } from '@/components/charts/charts';
import { ToastProvider } from '@/components/ui/toast';
import { rangeFor } from '@/features/ads/api';
import { tokenStore } from '@/lib/api-client';

const base = '/api/v1';
const ok = (data: unknown, meta?: unknown) =>
  HttpResponse.json({ success: true, data, ...(meta ? { meta } : {}) });
const ANALYST: Permission[] = ['ad.read', 'ad.analytics.read'];
const EXPORTER: Permission[] = [...ANALYST, 'ad.analytics.export'];

let me: SessionUser;
let hasEvents = true;
let requests: URL[] = [];

const overview = (): AdAnalyticsOverview => ({
  range: { from: '2026-11-01', to: '2026-11-30' },
  ads: { total: 12, active: 5, paused: 2, scheduled: 1, expired: 3, pendingApproval: 1, draft: 0 },
  totals: hasEvents ? { impressions: 24_500, clicks: 490, ctr: 2 } : { impressions: 0, clicks: 0, ctr: 0 },
  hasEvents,
});
const trend = (): AdTrendPoint[] =>
  ['2026-11-28', '2026-11-29', '2026-11-30'].map((date, i) => ({
    date,
    impressions: hasEvents ? (i + 1) * 100 : 0,
    clicks: hasEvents ? i + 1 : 0,
    ctr: hasEvents ? 1 : 0,
  }));
const adsRows: AdPerformanceRow[] = [
  {
    adId: 'a'.repeat(24),
    adNo: 'AD-000001',
    title: 'Cable sale',
    status: 'ACTIVE',
    adType: 'IMAGE_BANNER',
    impressions: 900,
    clicks: 18,
    ctr: 2,
  },
];
const placementRows: PlacementPerformanceRow[] = [
  { placementId: 'AD_HOME_TOP', name: 'Home — below hero', impressions: 900, clicks: 18, ctr: 2 },
  { placementId: 'AD_FOOTER', name: 'Site footer', impressions: 0, clicks: 0, ctr: 0 },
];

const track = (request: Request) => {
  requests.push(new URL(request.url));
};
const server = setupServer(
  mswHttp.post(`${base}/auth/refresh`, () => ok({ accessToken: 'at', expiresIn: 900 })),
  mswHttp.get(`${base}/auth/me`, () => ok(me)),
  mswHttp.get(`${base}/notifications/unread-count`, () => ok({ count: 0 })),
  mswHttp.get(`${base}/admin/ad-campaigns`, () => ok([], { page: 1, pageSize: 100, total: 0 })),
  mswHttp.get(`${base}/admin/ad-analytics/overview`, ({ request }) => (track(request), ok(overview()))),
  mswHttp.get(`${base}/admin/ad-analytics/trends`, ({ request }) => (track(request), ok(trend()))),
  mswHttp.get(`${base}/admin/ad-analytics/ads`, () => ok(hasEvents ? adsRows : [])),
  mswHttp.get(`${base}/admin/ad-analytics/placements`, () => ok(placementRows)),
  mswHttp.get(`${base}/admin/ad-analytics/campaigns`, () => ok([])),
  mswHttp.get(`${base}/admin/ad-analytics/export`, ({ request }) => {
    track(request);
    return new HttpResponse('Ad number,Title\r\n', {
      headers: {
        'Content-Type': 'text/csv',
        'Content-Disposition': 'attachment; filename="ad-report-ads-2026-11-01-to-2026-11-30.csv"',
      },
    });
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }));
afterEach(() => {
  server.resetHandlers();
  tokenStore.set(null);
  hasEvents = true;
  requests = [];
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

describe('advertising dashboard', () => {
  it('shows the eight summary figures from the API', async () => {
    renderAt('/admin/advertising', ANALYST);
    const summary = await screen.findByRole('region', { name: 'Summary' }, { timeout: 5000 });
    await within(summary).findByText('24.5K');
    const expected: Array<[string, string]> = [
      ['Total advertisements', '12'],
      ['Active', '5'],
      ['Paused', '2'],
      ['Scheduled', '1'],
      ['Expired', '3'],
      ['Impressions', '24.5K'],
      ['Clicks', '490'],
      ['Average CTR', '2.00%'],
    ];
    for (const [label, value] of expected)
      expect(within(summary).getByText(label).parentElement).toHaveTextContent(value);
    expect(screen.getByText('Daily impressions')).toBeInTheDocument();
    expect(screen.getByText('CTR (%) by day')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Cable sale/ })).toHaveAttribute(
      'href',
      `/admin/advertising/ads/${'a'.repeat(24)}`,
    );
    expect(screen.queryByText(/No impressions or clicks have been recorded yet/)).toBeNull();
  });

  it('says plainly when nothing has been recorded instead of inventing numbers', async () => {
    hasEvents = false;
    renderAt('/admin/advertising', ANALYST);
    expect(
      await screen.findByText(/No impressions or clicks have been recorded yet/, {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Nothing recorded in this period.').length).toBeGreaterThan(0);
  });

  it('changes the date range through the URL', async () => {
    const router = renderAt('/admin/advertising', ANALYST);
    await screen.findByRole('region', { name: 'Summary' }, { timeout: 5000 });
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Date range' }), '7d');
    await waitFor(() => expect(router.state.location.search).toContain('range=7d'));
    const expected = rangeFor('7d');
    await waitFor(() =>
      expect(
        requests.some(
          (r) => r.searchParams.get('from') === expected.from && r.searchParams.get('to') === expected.to,
        ),
      ).toBe(true),
    );
  });
});

describe('advertising analytics', () => {
  it('offers export only with the export permission, and downloads with the filters', async () => {
    const createUrl = vi.fn(() => 'blob:report');
    URL.createObjectURL = createUrl;
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    renderAt('/admin/advertising/analytics?range=30d&placementId=AD_HOME_TOP', EXPORTER);
    await screen.findByRole('region', { name: 'Totals' }, { timeout: 5000 });
    await userEvent.click(screen.getByRole('button', { name: /CSV/ }));
    await waitFor(() => expect(click).toHaveBeenCalled());
    const exportReq = requests.find((r) => r.pathname.endsWith('/export'))!;
    expect(Object.fromEntries(exportReq.searchParams)).toMatchObject({
      report: 'ads',
      format: 'csv',
      placementId: 'AD_HOME_TOP',
    });
    expect(createUrl).toHaveBeenCalled();
    click.mockRestore();
  });

  it('hides export for the analyst by default', async () => {
    renderAt('/admin/advertising/analytics', ANALYST);
    await screen.findByRole('region', { name: 'Totals' }, { timeout: 5000 });
    expect(await screen.findByText('By advertisement')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /CSV/ })).toBeNull();
  });
});

describe('line chart', () => {
  const points = [
    { x: '2026-11-28', y: 100 },
    { x: '2026-11-29', y: 250 },
    { x: '2026-11-30', y: 0 },
  ];

  it('reads each day with the arrow keys', async () => {
    render(<LineChart title="Daily impressions" points={points} />);
    const plot = screen.getByRole('img', { name: /Daily impressions: 3 days, highest 250/ });
    plot.focus();
    fireEvent.keyDown(plot, { key: 'ArrowRight' });
    expect(screen.getByRole('status')).toHaveTextContent('100');
    fireEvent.keyDown(plot, { key: 'ArrowRight' });
    expect(screen.getByRole('status')).toHaveTextContent('250');
    fireEvent.keyDown(plot, { key: 'Escape' });
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('has a table view and an empty state', async () => {
    const { unmount } = render(<LineChart title="Daily clicks" points={points} />);
    await userEvent.click(screen.getByRole('button', { name: 'Table' }));
    expect(screen.getByRole('cell', { name: '250' })).toBeInTheDocument();
    unmount();
    render(<LineChart title="Daily clicks" points={points.map((p) => ({ ...p, y: 0 }))} />);
    expect(screen.getByText('Nothing recorded in this period.')).toBeInTheDocument();
  });

  it('computes inclusive IST ranges for the presets', () => {
    expect(rangeFor('today', {}, '2026-11-30')).toEqual({ from: '2026-11-30', to: '2026-11-30' });
    expect(rangeFor('yesterday', {}, '2026-12-01')).toEqual({ from: '2026-11-30', to: '2026-11-30' });
    expect(rangeFor('7d', {}, '2026-11-30')).toEqual({ from: '2026-11-24', to: '2026-11-30' });
    expect(rangeFor('30d', {}, '2026-11-30')).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(rangeFor('custom', { from: '2026-10-01', to: '2026-10-05' })).toEqual({
      from: '2026-10-01',
      to: '2026-10-05',
    });
  });
});

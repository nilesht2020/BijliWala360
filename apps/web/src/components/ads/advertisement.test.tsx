import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http as mswHttp, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { ServedAdView, ServedPlacementView } from '@bijliwala/contracts';
import { AuthProvider } from '@/app/auth';
import { routes } from '@/app/router';
import { tokenStore } from '@/lib/api-client';
import { Advertisement, AdSlotsProvider, adPageFor, isAdFreePath } from './advertisement';

const base = '/api/v1';
const ok = (data: unknown) => HttpResponse.json({ success: true, data });

const served = (adId: string, over: Partial<ServedAdView> = {}): ServedAdView => ({
  adId,
  adType: 'IMAGE_BANNER',
  image: { url: `/api/v1/public/ads/creatives/${adId}`, altText: `Ad ${adId}`, width: 970, height: 250 },
  impressionToken: `imp-${adId}`,
  clickUrl: `/api/v1/public/ads/click/tok-${adId}`,
  ...over,
});

/** placementId -> ads to serve (or a status code to fail with). */
let serveMap: Record<string, ServedAdView[] | number> = {};
let requests: URL[] = [];

const server = setupServer(
  mswHttp.post(`${base}/auth/refresh`, () => HttpResponse.json({ success: false }, { status: 401 })),
  mswHttp.get(`${base}/public/categories`, () => ok([])),
  mswHttp.get(`${base}/public/ads/:placementId`, ({ request, params }) => {
    requests.push(new URL(request.url));
    const entry = serveMap[params.placementId as string] ?? [];
    if (typeof entry === 'number') return HttpResponse.json({ success: false }, { status: entry });
    const view: ServedPlacementView = {
      placementId: params.placementId as ServedPlacementView['placementId'],
      recommendedSize: { width: 970, height: 250 },
      ads: entry,
      frequencyCapPerDay: 0,
    };
    return ok(view);
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }));
afterEach(() => {
  server.resetHandlers();
  tokenStore.set(null);
  serveMap = {};
  requests = [];
  sessionStorage.clear();
  window.innerWidth = 1280;
});
afterAll(() => server.close());

function renderSlot(ui: React.ReactNode, path = '/') {
  return render(<MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>);
}

function renderSite(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('<Advertisement>', () => {
  it('renders a served banner as a sponsored link to the click redirect', async () => {
    serveMap.AD_HOME_TOP = [served('a1')];
    renderSlot(<Advertisement placementId="AD_HOME_TOP" />);
    const slot = await screen.findByRole('complementary', { name: 'Advertisement' });
    const link = within(slot).getByRole('link');
    expect(link).toHaveAttribute('href', '/api/v1/public/ads/click/tok-a1');
    expect(link).toHaveAttribute('rel', 'sponsored noopener noreferrer');
    expect(link).toHaveAttribute('target', '_blank');
    expect(within(slot).getByRole('img', { name: 'Ad a1' })).toBeInTheDocument();
    expect(requests[0]!.searchParams.get('page')).toBe('home');
    expect(requests[0]!.searchParams.get('device')).toBe('DESKTOP');
  });

  it('renders native ads with headline, text and button', async () => {
    serveMap.AD_HOME_MIDDLE = [
      served('n1', {
        adType: 'NATIVE',
        native: { headline: 'Copper wire sale', body: 'Save 20%.', ctaLabel: 'Shop now' },
      }),
    ];
    renderSlot(<Advertisement placementId="AD_HOME_MIDDLE" />);
    expect(await screen.findByText('Copper wire sale')).toBeInTheDocument();
    expect(screen.getByText('Shop now')).toBeInTheDocument();
    expect(screen.getByText('Sponsored')).toBeInTheDocument();
  });

  it('reserves space while loading, then disappears when there is no ad', async () => {
    serveMap.AD_FOOTER = [];
    const { container } = renderSlot(<Advertisement placementId="AD_FOOTER" />);
    expect(container.querySelector('[data-ad-slot="AD_FOOTER"]')).toHaveStyle({ aspectRatio: '728 / 90' });
    await waitFor(() => expect(container.querySelector('[data-ad-slot]')).toBeNull());
    expect(requests).toHaveLength(1);
  });

  it('renders nothing when the ad service fails', async () => {
    serveMap.AD_HOME_TOP = 500;
    const { container } = renderSlot(<Advertisement placementId="AD_HOME_TOP" />);
    await waitFor(() => expect(requests).toHaveLength(1));
    await waitFor(() => expect(container.querySelector('[data-ad-slot]')).toBeNull());
  });

  it('hides itself when the image fails to load', async () => {
    serveMap.AD_HOME_TOP = [served('a1')];
    const { container } = renderSlot(<Advertisement placementId="AD_HOME_TOP" />);
    fireEvent.error(await screen.findByRole('img', { name: 'Ad a1' }));
    await waitFor(() => expect(container.querySelector('[data-ad-slot]')).toBeNull());
  });

  it('never shows the same ad twice on one page', async () => {
    serveMap.AD_HOME_TOP = [served('same')];
    serveMap.AD_FOOTER = [served('same')];
    renderSlot(
      <AdSlotsProvider>
        <Advertisement placementId="AD_HOME_TOP" />
        <Advertisement placementId="AD_FOOTER" />
      </AdSlotsProvider>,
    );
    await waitFor(() => expect(requests).toHaveLength(2));
    await waitFor(() => expect(screen.getAllByRole('img', { name: 'Ad same' })).toHaveLength(1));
  });

  it('sends the category and the device class', async () => {
    window.innerWidth = 375;
    renderSlot(
      <Advertisement placementId="AD_CATEGORY_TOP" pageCategory="electrical" />,
      '/services/electrical',
    );
    await waitFor(() => expect(requests).toHaveLength(1));
    expect(Object.fromEntries(requests[0]!.searchParams)).toMatchObject({
      page: 'category',
      pageCategory: 'electrical',
      device: 'MOBILE',
    });
  });

  it('maps routes to page ids and keeps sign-in pages ad free', () => {
    expect(adPageFor('/')).toBe('home');
    expect(adPageFor('/services/plumbing')).toBe('category');
    expect(adPageFor('/electrical-services')).toBe('category');
    expect(adPageFor('/technical-manpower')).toBe('category');
    expect(adPageFor('/services')).toBe('category');
    expect(adPageFor('/industries')).toBe('category');
    expect(adPageFor('/request-a-quote')).toBe('request-a-quote');
    expect(adPageFor('/anything-else')).toBe('other');
    expect(isAdFreePath('/login')).toBe(true);
    expect(isAdFreePath('/admin/login')).toBe(true);
    expect(isAdFreePath('/reset-password')).toBe(true);
    expect(isAdFreePath('/services/x')).toBe(false);
  });
});

describe('ads on the website', () => {
  it('shows live ads on the home page (scenarios 5–6)', async () => {
    serveMap.AD_HOME_TOP = [served('top')];
    serveMap.AD_FOOTER = [served('foot')];
    renderSite('/');
    expect(await screen.findByRole('img', { name: 'Ad top' }, { timeout: 5000 })).toBeInTheDocument();
    expect(await screen.findByRole('img', { name: 'Ad foot' })).toBeInTheDocument();
    const asked = requests.map((r) => r.pathname.split('/').pop()).sort();
    expect(asked).toEqual([
      'AD_FOOTER',
      'AD_HOME_BOTTOM',
      'AD_HOME_MIDDLE',
      'AD_HOME_TOP',
      'AD_MOBILE_STICKY',
    ]);
  });

  it('keeps the page working when every ad request fails (scenario 12)', async () => {
    for (const id of ['AD_HOME_TOP', 'AD_HOME_MIDDLE', 'AD_HOME_BOTTOM', 'AD_FOOTER', 'AD_MOBILE_STICKY'])
      serveMap[id] = 503;
    renderSite('/');
    expect(await screen.findByRole('heading', { level: 1 }, { timeout: 5000 })).toBeInTheDocument();
    await waitFor(() => expect(requests.length).toBeGreaterThanOrEqual(5));
    await waitFor(() => expect(screen.queryByRole('complementary', { name: 'Advertisement' })).toBeNull());
    expect(
      screen.getByRole('heading', { name: 'Explore Technical Trades & Field Services' }),
    ).toBeInTheDocument();
  });

  it('asks for no ads on sign-in pages', async () => {
    renderSite('/login');
    expect(await screen.findByRole('button', { name: 'Send code' })).toBeInTheDocument();
    expect(requests).toHaveLength(0);
  });

  it('lets a phone visitor close the sticky ad for the session', async () => {
    window.innerWidth = 375;
    serveMap.AD_MOBILE_STICKY = [served('sticky')];
    renderSite('/request-a-quote');
    expect(await screen.findByRole('img', { name: 'Ad sticky' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Close advertisement' }));
    expect(screen.queryByRole('img', { name: 'Ad sticky' })).toBeNull();
    expect(sessionStorage.getItem('bw-ad-sticky-dismissed')).toBe('1');
  });
});

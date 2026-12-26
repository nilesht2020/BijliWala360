import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ServedPlacementView } from '@bijliwala/contracts';
import { AdvStatsPanel } from '@/features/advertising/components';
import { Advertisement } from './advertisement';

/** Lets a test say how much of each watched element is on screen. */
class FakeObserver {
  static all: FakeObserver[] = [];
  targets: Element[] = [];
  constructor(private readonly callback: IntersectionObserverCallback) {
    FakeObserver.all.push(this);
  }
  observe(el: Element) {
    this.targets.push(el);
  }
  disconnect() {
    this.targets = [];
  }
  static show(el: Element, ratio: number) {
    for (const o of FakeObserver.all)
      if (o.targets.includes(el))
        o.callback(
          [
            {
              target: el,
              isIntersecting: ratio > 0,
              intersectionRatio: ratio,
            } as unknown as IntersectionObserverEntry,
          ],
          o as unknown as IntersectionObserver,
        );
  }
}

const view: ServedPlacementView = {
  placementId: 'AD_HOME_TOP',
  recommendedSize: { width: 970, height: 250 },
  ads: [
    {
      adId: 'a1',
      adType: 'IMAGE_BANNER',
      image: { url: '/x.png', altText: 'Cable sale', width: 970, height: 250 },
      impressionToken: 'token-a1',
      clickUrl: '/api/v1/public/ads/click/c1',
    },
  ],
  frequencyCapPerDay: 0,
};

describe('counting a view', () => {
  const fetchMock = vi.fn((url: URL, _init?: RequestInit) =>
    Promise.resolve(
      url.pathname.endsWith('/impression')
        ? new Response(null, { status: 204 })
        : Response.json({ success: true, data: view }),
    ),
  );
  const sent = () => fetchMock.mock.calls.filter(([url]) => url.pathname.endsWith('/impression'));
  const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

  beforeEach(() => {
    vi.useFakeTimers();
    FakeObserver.all = [];
    vi.stubGlobal('IntersectionObserver', FakeObserver);
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function renderAd() {
    const ui = render(
      <MemoryRouter>
        <Advertisement placementId="AD_HOME_TOP" eager />
      </MemoryRouter>,
    );
    await wait(0);
    return { ...ui, ad: screen.getByRole('link'), image: screen.getByRole('img', { name: 'Cable sale' }) };
  }

  it('reports once after half the ad has been visible for a second', async () => {
    const { ad, image } = await renderAd();
    fireEvent.load(image);
    act(() => FakeObserver.show(ad, 0.6));
    await wait(900);
    expect(sent()).toHaveLength(0);
    await wait(200);
    expect(sent()).toHaveLength(1);
    expect(sent()[0]![1]).toMatchObject({
      method: 'POST',
      keepalive: true,
      body: JSON.stringify({ token: 'token-a1' }),
    });
    act(() => FakeObserver.show(ad, 1));
    await wait(5000);
    expect(sent()).toHaveLength(1);
  });

  it('does not count a glimpse, a sliver, an unloaded image or a page that was left', async () => {
    const { ad, image, unmount } = await renderAd();
    act(() => FakeObserver.show(ad, 1));
    await wait(3000); // image not loaded yet
    fireEvent.load(image);
    act(() => FakeObserver.show(ad, 0.4));
    await wait(3000);
    act(() => FakeObserver.show(ad, 1));
    await wait(800);
    act(() => FakeObserver.show(ad, 0));
    await wait(3000);
    act(() => FakeObserver.show(ad, 1));
    await wait(500);
    unmount();
    await wait(3000);
    expect(sent()).toHaveLength(0);
  });

  it('waits while the browser tab is in the background', async () => {
    const { ad, image } = await renderAd();
    fireEvent.load(image);
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    act(() => FakeObserver.show(ad, 1));
    await wait(3000);
    expect(sent()).toHaveLength(0);
    visibility.mockReturnValue('visible');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    await wait(1100);
    expect(sent()).toHaveLength(1);
  });
});

it('shows an advertiser the click rate as the API sends it, already a percentage', () => {
  render(
    <AdvStatsPanel
      stats={{
        campaignId: 'c1',
        range: { from: '2026-12-01', to: '2026-12-02' },
        totals: { impressions: 200, clicks: 10, ctr: 5, spendPaise: 0, remainingPaise: null },
        daily: [],
        byPlacement: [],
        byDevice: [],
        hasEvents: true,
      }}
    />,
  );
  expect(screen.getByText('5.00%')).toBeInTheDocument();
});

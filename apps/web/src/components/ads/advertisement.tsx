import {
  Component,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useLocation } from 'react-router-dom';
import {
  placementDefinition,
  type AdDevice,
  type AdPage,
  type AdPlacementId,
  type ServedAdView,
  type ServedPlacementView,
} from '@bijliwala/contracts';
import { cn } from '@/lib/utils';
import { AdCreative } from './ad-creative';
import { sendImpression, watchViewed } from './ad-tracking';

const API_BASE = '/api/v1';
/** Start loading when the slot is this close to the viewport, so it is ready before it is seen. */
const PRELOAD_MARGIN = '400px';

/* ------------------------------------------------------------------ page and device */

/** Normalised page id for targeting (never the raw URL). */
/**
 * Designed service pages that carry the "Service category" ad slots. The ad server only serves a
 * placement on the page ids it is registered for, so these must map to 'category'.
 */
const CATEGORY_PAGES = new Set([
  '/services',
  '/electrical-services',
  '/technical-manpower',
  '/hire-manpower',
  '/industrial-manpower',
  '/civil-mechanical-services',
  '/security-services',
  '/services/security',
  '/hvac-services',
  '/services/hvac',
  '/industries',
  '/locations',
]);

export function adPageFor(pathname: string): AdPage {
  if (pathname === '/') return 'home';
  if (pathname.startsWith('/services/') || CATEGORY_PAGES.has(pathname)) return 'category';
  if (pathname === '/request-a-quote') return 'request-a-quote';
  if (pathname === '/become-a-provider') return 'become-a-provider';
  return 'other';
}

/** Pages where no ads are shown at all (sign-in and account flows). */
export function isAdFreePath(pathname: string): boolean {
  return /^\/(login|admin\/login|forgot-password|reset-password|provider\/onboarding)(\/|$)/.test(pathname);
}

export function currentDevice(): AdDevice {
  const width =
    typeof window === 'undefined' ? 1280 : window.innerWidth || document.documentElement.clientWidth || 1280;
  if (width < 768) return 'MOBILE';
  if (width < 1024) return 'TABLET';
  return 'DESKTOP';
}

/* ------------------------------------------------------------------ one ad per page */

interface AdRegistry {
  /** Returns the ads this slot may show: those not already shown by another slot on the page. */
  claim: (slot: string, ads: ServedAdView[]) => ServedAdView[];
  release: (slot: string) => void;
}

const AdRegistryContext = createContext<AdRegistry | null>(null);

/** Wrap a page (PublicLayout does) so the same ad never appears in two slots at once. */
export function AdSlotsProvider({ children }: { children: ReactNode }) {
  const owners = useRef(new Map<string, string>());
  const registry = useMemo<AdRegistry>(
    () => ({
      claim: (slot, ads) =>
        ads.filter((ad) => {
          const owner = owners.current.get(ad.adId);
          if (owner && owner !== slot) return false;
          owners.current.set(ad.adId, slot);
          return true;
        }),
      release: (slot) => {
        for (const [adId, owner] of owners.current) if (owner === slot) owners.current.delete(adId);
      },
    }),
    [],
  );
  return <AdRegistryContext.Provider value={registry}>{children}</AdRegistryContext.Provider>;
}

/* ------------------------------------------------------------------ component */

export interface AdvertisementProps {
  placementId: AdPlacementId;
  /** Service category slug on category pages (used for category targeting). */
  pageCategory?: string;
  className?: string;
  /** Rendered around the ads when there is something to show (e.g. a section wrapper). */
  frame?: (children: ReactNode) => ReactNode;
  /** Reserve the slot's box while loading so content below does not jump. Default true. */
  reserveSpace?: boolean;
  /** Load immediately instead of when the slot nears the viewport (fixed/sticky slots). */
  eager?: boolean;
  /**
   * Shown while loading and when no ad is booked (e.g. an "Advertise here" house box). Without it
   * an empty slot renders nothing.
   */
  fallback?: ReactNode;
}

type State =
  | { phase: 'waiting' | 'loading' }
  | { phase: 'ready'; ads: ServedAdView[]; size: { width: number; height: number } }
  | { phase: 'empty' };

/**
 * A website ad slot. Loads only when near the viewport, renders the served creative(s), and renders
 * nothing at all when there is no ad or anything goes wrong: an ad must never break a page.
 */
export function Advertisement(props: AdvertisementProps) {
  return (
    <AdErrorBoundary>
      <AdvertisementSlot {...props} />
    </AdErrorBoundary>
  );
}

function AdvertisementSlot({
  placementId,
  pageCategory,
  className,
  frame,
  reserveSpace = true,
  eager = false,
  fallback,
}: AdvertisementProps) {
  const { pathname } = useLocation();
  const registry = useContext(AdRegistryContext);
  const slot = useId();
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<State>({ phase: 'waiting' });
  const [broken, setBroken] = useState<Set<string>>(new Set());
  const def = placementDefinition(placementId);
  const page = adPageFor(pathname);

  const load = useCallback(
    async (signal: AbortSignal) => {
      setState({ phase: 'loading' });
      const params = new URLSearchParams({ page, device: currentDevice() });
      if (pageCategory) params.set('pageCategory', pageCategory);
      const lang = typeof navigator !== 'undefined' ? navigator.language : '';
      if (/^[a-zA-Z-]{2,10}$/.test(lang)) params.set('lang', lang);
      const url = new URL(
        `${API_BASE}/public/ads/${placementId}?${params.toString()}`,
        window.location.origin,
      );
      const res = await fetch(url, {
        credentials: 'omit',
        signal,
      });
      if (!res.ok) throw new Error(`Ad request failed (${res.status})`);
      const body = (await res.json()) as { data?: ServedPlacementView };
      const served = body.data?.ads ?? [];
      const ads = registry ? registry.claim(slot, served) : served;
      setState(
        ads.length > 0
          ? {
              phase: 'ready',
              ads,
              size: body.data?.recommendedSize ?? def?.recommendedSize ?? { width: 728, height: 90 },
            }
          : { phase: 'empty' },
      );
    },
    [page, pageCategory, placementId, registry, slot, def],
  );

  useEffect(() => {
    if (!def) return;
    const controller = new AbortController();
    const start = () =>
      load(controller.signal).catch(() => {
        if (!controller.signal.aborted) setState({ phase: 'empty' });
      });
    const el = ref.current;
    if (eager || !el || typeof IntersectionObserver === 'undefined') {
      void start();
    } else {
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            observer.disconnect();
            void start();
          }
        },
        { rootMargin: PRELOAD_MARGIN },
      );
      observer.observe(el);
      return () => {
        observer.disconnect();
        controller.abort();
        registry?.release(slot);
      };
    }
    return () => {
      controller.abort();
      registry?.release(slot);
    };
  }, [def, eager, load, registry, slot]);

  if (!def) return null;
  if (state.phase === 'empty') return <>{fallback ?? null}</>;

  if (state.phase !== 'ready' && fallback !== undefined)
    return (
      <div ref={ref} data-ad-slot={placementId} data-state={state.phase}>
        {fallback}
      </div>
    );

  if (state.phase !== 'ready') {
    const { width, height } = def.recommendedSize;
    return (
      <div
        ref={ref}
        aria-hidden
        data-ad-slot={placementId}
        data-state={state.phase}
        className={cn('mx-auto w-full', className)}
        style={reserveSpace ? { maxWidth: width, aspectRatio: `${width} / ${height}` } : undefined}
      />
    );
  }

  const visible = state.ads.filter((ad) => !broken.has(ad.adId));
  if (visible.length === 0) return <>{fallback ?? null}</>;

  const content = (
    <aside
      aria-label="Advertisement"
      data-ad-slot={placementId}
      data-state="ready"
      className={cn('flex w-full flex-col items-center gap-1', className)}
    >
      <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        Advertisement
      </span>
      <div className={cn('grid gap-4', visible.length > 1 && 'sm:grid-cols-2')}>
        {visible.map((ad) => (
          <ServedCreative
            key={ad.adId}
            ad={ad}
            size={state.size}
            onImageError={() => setBroken((prev) => new Set(prev).add(ad.adId))}
          />
        ))}
      </div>
    </aside>
  );
  return <>{frame ? frame(content) : content}</>;
}

/** One served ad. Reports a view once its image has loaded and it has really been on screen. */
function ServedCreative({
  ad,
  size,
  onImageError,
}: {
  ad: ServedAdView;
  size: { width: number; height: number };
  onImageError: () => void;
}) {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [loaded, setLoaded] = useState(false);
  const token = ad.impressionToken;
  useEffect(() => {
    if (!el || !loaded) return;
    return watchViewed(el, () => sendImpression(token));
  }, [el, loaded, token]);
  return (
    <AdCreative
      className="mx-auto"
      adType={ad.adType}
      size={size}
      image={ad.image}
      href={ad.clickUrl}
      rootRef={setEl}
      onImageLoad={() => setLoaded(true)}
      onImageError={onImageError}
      {...(ad.native ? { native: ad.native } : {})}
      {...(ad.callToAction ? { callToAction: ad.callToAction } : {})}
    />
  );
}

/** Any rendering error inside an ad slot is swallowed so the host page keeps working. */
class AdErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override componentDidCatch(): void {
    // Intentionally silent: ad failures must not surface to visitors.
  }

  override render(): ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}

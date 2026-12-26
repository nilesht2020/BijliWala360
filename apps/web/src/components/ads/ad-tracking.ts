/** An ad counts as seen when at least half of it has been on screen for one second without a break. */
const VISIBLE_RATIO = 0.5;
const VISIBLE_MS = 1000;

/** Calls `onViewed` once, when `el` has been seen. Returns a function that stops watching. */
export function watchViewed(el: HTMLElement, onViewed: () => void): () => void {
  if (typeof IntersectionObserver === 'undefined') return () => undefined;
  let onScreen = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const stop = () => {
    clearTimeout(timer);
    observer.disconnect();
    document.removeEventListener('visibilitychange', update);
  };
  const update = () => {
    // A background tab is not being looked at, even though the ad is still in its viewport.
    if (!onScreen || document.visibilityState === 'hidden') {
      clearTimeout(timer);
      timer = undefined;
      return;
    }
    timer ??= setTimeout(() => {
      stop();
      onViewed();
    }, VISIBLE_MS);
  };
  const observer = new IntersectionObserver(
    (entries) => {
      const latest = entries[entries.length - 1];
      onScreen = !!latest?.isIntersecting && latest.intersectionRatio >= VISIBLE_RATIO;
      update();
    },
    { threshold: [0, VISIBLE_RATIO] },
  );
  observer.observe(el);
  document.addEventListener('visibilitychange', update);
  return stop;
}

/** Tells the server an ad was seen. A failure is ignored: it must never affect the page. */
export function sendImpression(token: string): void {
  try {
    void fetch(new URL('/api/v1/public/ads/impression', window.location.origin), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
      credentials: 'omit',
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Old browser or blocked request: the view is simply not counted.
  }
}

import { afterEach, describe, expect, it, vi } from 'vitest';
import { reloadOnScriptBoundary } from './site-scripts';

function setup(served: string | null, start: string) {
  document.head.innerHTML = served ? `<meta name="site-scripts" content="${served}">` : '';
  let listener: ((s: { location: { pathname: string } }) => void) | undefined;
  const reload = vi.fn();
  reloadOnScriptBoundary(
    {
      state: { location: { pathname: start } },
      subscribe: (fn) => {
        listener = fn;
        return () => undefined;
      },
    },
    reload,
  );
  return { reload, go: (pathname: string) => listener?.({ location: { pathname } }) };
}

describe('reloadOnScriptBoundary', () => {
  afterEach(() => {
    document.head.innerHTML = '';
  });

  it('loads a fresh document when leaving the public site', () => {
    const { reload, go } = setup('on', '/');
    go('/about');
    expect(reload).not.toHaveBeenCalled();
    go('/login');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('loads a fresh document when coming back to it, not between private pages', () => {
    const { reload, go } = setup('off', '/login');
    go('/admin');
    expect(reload).not.toHaveBeenCalled();
    go('/');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does nothing when the site has no scripts', () => {
    const { reload, go } = setup(null, '/');
    go('/login');
    expect(reload).not.toHaveBeenCalled();
  });
});

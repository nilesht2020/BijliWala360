import { SITE_SCRIPTS_META, siteScriptsAllowedOn } from '@bijliwala/contracts';

interface RouterLike {
  state: { location: { pathname: string } };
  subscribe(fn: (state: { location: { pathname: string } }) => void): () => void;
}

/**
 * The website's header, body and footer scripts (FR-CMS-05) stay loaded while the app changes pages
 * by itself. When a visitor moves between public pages and the portals or sign-in, load the new
 * address as a fresh document, so scripts never follow them into a portal and do start again on the
 * public site. The server says how this document was served; without the tag there is nothing to do.
 */
export function reloadOnScriptBoundary(router: RouterLike, reload = () => window.location.reload()): void {
  const served = document.querySelector<HTMLMetaElement>(`meta[name="${SITE_SCRIPTS_META}"]`)?.content;
  if (!served) return;
  let pathname = router.state.location.pathname;
  router.subscribe((state) => {
    if (state.location.pathname === pathname) return;
    pathname = state.location.pathname;
    if (siteScriptsAllowedOn(pathname) !== (served === 'on')) reload();
  });
}

import type { LucideIcon } from 'lucide-react';
import { ChevronDown, LogOut, Menu, ShieldCheck, X } from 'lucide-react';
import { APP_NAME, APP_TAGLINE, APP_WORDMARK, type CmsMenuItem, type Permission } from '@bijliwala/contracts';
import { Fragment, useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Advertisement, AdSlotsProvider, isAdFreePath } from '@/components/ads/advertisement';
import { useAuth } from '@/app/auth';
import { SiteLink } from '@/components/cms/site-link';
import { useSite } from '@/features/cms/api';
import { NotificationBell } from '@/routes/shared/notifications';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
  /** Hide the entry unless the user holds this permission (the API enforces it anyway). */
  permission?: Permission;
  /** Show the entry when the user holds any of these permissions. */
  permissions?: Permission[];
  /** Optional sidebar section heading; consecutive items with the same group are listed under it. */
  group?: string;
}

function useVisibleNav(items: NavItem[]): NavItem[] {
  const { can } = useAuth();
  return items.filter(
    (i) => (!i.permission || can(i.permission)) && (!i.permissions || i.permissions.some((p) => can(p))),
  );
}

/**
 * Brand mark: the yellow bolt inside a circular "360°" arrow on a navy tile. Same drawing as
 * public/favicon.svg, so keep the two in sync.
 */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn('size-8 shrink-0', className)} aria-hidden>
      <rect width="32" height="32" rx="8" className="fill-primary" />
      <path
        d="M24.2 10.5A10 10 0 1 0 26 16"
        fill="none"
        className="stroke-bolt"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path d="m26.6 7.6-.4 4.6-4.5-1.1z" className="fill-bolt" />
      <path d="M17.6 7.5 11 17h4.3l-1 7.5L21 15h-4.4z" className="fill-bolt" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <Link
      to="/"
      className={cn('flex items-center gap-2 font-bold tracking-tight', className)}
      aria-label={`${APP_NAME} home`}
    >
      <BrandMark />
      <span className="text-lg">
        {APP_WORDMARK.base}
        <span className="text-accent-foreground">{APP_WORDMARK.accent}</span>
      </span>
    </Link>
  );
}

/** Header links used until the CMS menu loads (or when the CMS cannot be reached). */
const PUBLIC_LINKS: CmsMenuItem[] = [
  { href: '/request-a-quote', label: 'Hire Us', children: [] },
  { href: '/become-a-provider', label: 'Register', children: [] },
  { href: '/advertise', label: 'Advertise', children: [] },
];

const menuLinkClass =
  'inline-flex h-10 items-center gap-1 rounded-lg px-3 text-sm font-medium transition-colors hover:bg-muted';

/** A desktop header entry; entries with children open a small menu on hover or keyboard focus. */
function HeaderMenuItem({ item }: { item: CmsMenuItem }) {
  if (!item.children?.length)
    return (
      <SiteLink href={item.href} className={menuLinkClass}>
        {item.label}
      </SiteLink>
    );
  return (
    <div className="group relative">
      <SiteLink href={item.href} className={menuLinkClass}>
        {item.label}
        <ChevronDown className="size-4 text-muted-foreground" aria-hidden />
      </SiteLink>
      <div className="invisible absolute left-0 top-full z-50 min-w-56 pt-1 opacity-0 transition-opacity group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100">
        <ul className="rounded-xl border bg-popover p-1 shadow-lg">
          {item.children.map((child) => (
            <li key={child.href + child.label}>
              <SiteLink href={child.href} className="block rounded-lg px-3 py-2 text-sm hover:bg-muted">
                {child.label}
              </SiteLink>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function PublicLayout() {
  const { status } = useAuth();
  const { pathname } = useLocation();
  const showAds = !isAdFreePath(pathname);
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = () => setMenuOpen(false);
  const site = useSite();
  const header = site.data?.header.length ? site.data.header : PUBLIC_LINKS;
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur">
        <div className="container flex h-16 items-center justify-between gap-4">
          <Logo />
          <nav className="flex items-center gap-2" aria-label="Main">
            <div className="hidden items-center gap-1 lg:flex">
              {header.map((item) => (
                <HeaderMenuItem key={item.href + item.label} item={item} />
              ))}
            </div>
            {status === 'authenticated' ? (
              <Button asChild>
                <Link to="/app" onClick={closeMenu}>
                  Dashboard
                </Link>
              </Button>
            ) : (
              <Button asChild>
                <Link to="/login" onClick={closeMenu}>
                  Sign in
                </Link>
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
              aria-controls="public-mobile-menu"
              onClick={() => setMenuOpen((open) => !open)}
            >
              {menuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
            </Button>
          </nav>
        </div>
        {menuOpen && (
          <nav
            id="public-mobile-menu"
            className="max-h-[calc(100dvh-4rem)] overflow-y-auto border-t bg-background lg:hidden"
            aria-label="Mobile"
          >
            <ul className="container flex flex-col gap-1 py-3">
              {header.map((item) => (
                <li key={item.href + item.label}>
                  <SiteLink
                    href={item.href}
                    onClick={closeMenu}
                    className={cn(
                      'block rounded-lg px-3 py-2.5 text-base font-medium text-foreground transition-colors hover:bg-muted',
                      pathname === item.href && 'bg-accent text-primary',
                    )}
                  >
                    {item.label}
                  </SiteLink>
                  {item.children?.length > 0 && (
                    <ul className="ml-3 border-l pl-2">
                      {item.children.map((child) => (
                        <li key={child.href + child.label}>
                          <SiteLink
                            href={child.href}
                            onClick={closeMenu}
                            className="block rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-muted"
                          >
                            {child.label}
                          </SiteLink>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </nav>
        )}
      </header>
      {/* Keyed by page so an ad is never shown twice on one page, but can appear again on the next. */}
      <AdSlotsProvider key={pathname}>
        <main className="flex-1">
          <Outlet />
        </main>
        {showAds && (
          <div className="container">
            <Advertisement placementId="AD_FOOTER" frame={(ad) => <div className="py-6">{ad}</div>} />
          </div>
        )}
        {showAds && <MobileStickyAd />}
      </AdSlotsProvider>
      <footer className="border-t-4 border-bolt bg-primary text-primary-foreground">
        {(site.data?.footer.length ?? 0) > 0 && (
          <nav aria-label="Footer" className="container grid gap-8 py-10 sm:grid-cols-2 lg:grid-cols-4">
            {site.data?.footer.map((group) => (
              <div key={group.href + group.label}>
                <h2 className="text-sm font-semibold text-primary-foreground">{group.label}</h2>
                <ul className="mt-3 space-y-2 text-sm">
                  {(group.children?.length ? group.children : [group]).map((link) => (
                    <li key={link.href + link.label}>
                      <SiteLink
                        href={link.href}
                        className="text-primary-foreground/75 hover:text-primary-foreground hover:underline"
                      >
                        {link.label}
                      </SiteLink>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        )}
        <div className="container flex flex-col gap-3 border-t border-primary-foreground/10 py-6 text-sm text-primary-foreground/75 sm:flex-row sm:items-center sm:justify-between">
          <span className="font-semibold text-primary-foreground">
            © {new Date().getFullYear()} {APP_NAME}
          </span>
          {(site.data?.footerLegal.length ?? 0) > 0 ? (
            <ul className="flex flex-wrap gap-x-4 gap-y-1">
              {site.data?.footerLegal.map((link) => (
                <li key={link.href + link.label}>
                  <SiteLink href={link.href} className="hover:text-primary-foreground hover:underline">
                    {link.label}
                  </SiteLink>
                </li>
              ))}
            </ul>
          ) : (
            <span>{APP_TAGLINE}</span>
          )}
        </div>
      </footer>
    </div>
  );
}

function SideNav({ items: all, onNavigate }: { items: NavItem[]; onNavigate?: () => void }) {
  const items = useVisibleNav(all);
  return (
    <nav className="flex flex-col gap-1" aria-label="Main">
      {items.map((item, i) => (
        <Fragment key={item.to}>
          {item.group && item.group !== items[i - 1]?.group && (
            <p className="mt-4 px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {item.group}
            </p>
          )}
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground',
                isActive && 'bg-accent text-primary shadow-[inset_3px_0_0_hsl(var(--bolt))] hover:bg-accent',
              )
            }
          >
            <item.icon className="size-4" aria-hidden />
            {item.label}
          </NavLink>
        </Fragment>
      ))}
    </nav>
  );
}

/**
 * Authenticated shell for company and admin portals: collapsible sidebar on small screens,
 * persistent sidebar from `lg` (ARCHITECTURE §8.2).
 */
export function AppShell({
  nav,
  title,
  notificationsPath,
  children,
}: {
  nav: NavItem[];
  title: string;
  notificationsPath: string;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const { user, signOut } = useAuth();

  return (
    <div className="min-h-dvh bg-muted/40">
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r bg-background p-4 transition-transform lg:translate-x-0',
          open ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="mb-6 flex items-center justify-between">
          <Logo />
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            onClick={() => setOpen(false)}
            aria-label="Close menu"
          >
            <X />
          </Button>
        </div>
        <p className="mb-2 px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {title}
        </p>
        {/* The menu scrolls on its own when it is taller than the screen; the logo stays put. */}
        <div className="-mx-2 min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-4">
          <SideNav items={nav} onNavigate={() => setOpen(false)} />
        </div>
      </aside>
      {open && (
        <div
          className="fixed inset-0 z-40 bg-black/30 lg:hidden"
          onClick={() => setOpen(false)}
          aria-hidden
        />
      )}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b bg-background/90 px-4 backdrop-blur sm:px-6">
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            onClick={() => setOpen(true)}
            aria-label="Open menu"
          >
            <Menu />
          </Button>
          <div className="flex-1" />
          <PrivacyLink notificationsPath={notificationsPath} />
          <NotificationBell to={notificationsPath} />
          {user && <span className="hidden text-sm font-medium sm:inline">{user.name}</span>}
          <Button variant="ghost" size="icon" aria-label="Sign out" onClick={() => void signOut()}>
            <LogOut />
          </Button>
        </header>
        <main className="mx-auto w-full max-w-7xl p-4 sm:p-6 lg:p-8">{children ?? <Outlet />}</main>
      </div>
    </div>
  );
}

/** Header link to the portal's "Privacy and my data" page (a sibling of its notifications page). */
function PrivacyLink({ notificationsPath }: { notificationsPath: string }) {
  return (
    <Button asChild variant="ghost" size="icon" aria-label="Privacy and my data">
      <Link to={notificationsPath.replace(/notifications$/, 'privacy')}>
        <ShieldCheck />
      </Link>
    </Button>
  );
}

/** Mobile-first provider layout with bottom navigation under 768px (ARCHITECTURE §8.2). */
export function ProviderMobileLayout({
  nav,
  notificationsPath,
}: {
  nav: NavItem[];
  notificationsPath: string;
}) {
  const { signOut } = useAuth();
  const items = useVisibleNav(nav);
  return (
    <div className="min-h-dvh bg-muted/40 pb-20 md:pb-0">
      <header className="sticky top-0 z-30 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
          <Logo />
          <nav className="hidden gap-1 md:flex">
            {items.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    'rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-muted',
                    isActive && 'text-primary',
                  )
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
          <div className="flex items-center gap-1">
            <PrivacyLink notificationsPath={notificationsPath} />
            <NotificationBell to={notificationsPath} />
            <Button variant="ghost" size="icon" aria-label="Sign out" onClick={() => void signOut()}>
              <LogOut />
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl p-4 sm:p-6">
        <Outlet />
      </main>
      <nav
        className="fixed inset-x-0 bottom-0 z-30 grid border-t bg-background md:hidden"
        style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
        aria-label="Provider"
      >
        {items.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              cn(
                'flex flex-col items-center gap-1 py-2 text-[11px] font-medium text-muted-foreground',
                isActive && 'text-primary',
              )
            }
          >
            <item.icon className="size-5" aria-hidden />
            {item.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

const STICKY_DISMISSED_KEY = 'bw-ad-sticky-dismissed';

/** Dismissible bottom bar for the AD_MOBILE_STICKY placement (phones only; stays closed for the session). */
function MobileStickyAd() {
  const [dismissed, setDismissed] = useState(() => {
    try {
      return sessionStorage.getItem(STICKY_DISMISSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  if (dismissed) return null;
  return (
    <Advertisement
      placementId="AD_MOBILE_STICKY"
      eager
      reserveSpace={false}
      frame={(ad) => (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 p-2 shadow-[0_-4px_12px_rgb(0_0_0/0.08)] backdrop-blur md:hidden">
          <button
            type="button"
            className="absolute right-1 top-1 rounded-full bg-background p-1 text-muted-foreground shadow hover:text-foreground"
            aria-label="Close advertisement"
            onClick={() => {
              setDismissed(true);
              try {
                sessionStorage.setItem(STICKY_DISMISSED_KEY, '1');
              } catch {
                // storage unavailable: closed for this page view only
              }
            }}
          >
            <X className="size-4" />
          </button>
          {ad}
        </div>
      )}
    />
  );
}

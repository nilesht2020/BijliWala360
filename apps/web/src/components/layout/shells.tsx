import type { LucideIcon } from 'lucide-react';
import { LogOut, Menu, ShieldCheck, X } from 'lucide-react';
import { APP_NAME, APP_WORDMARK, type Permission } from '@bijliwala/contracts';
import { Fragment, useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '@/app/auth';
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
  /** Draw a thin rule above this entry (admin sidebar), separating related blocks of the menu. */
  divider?: boolean;
  /** Leave the entry out of the phone tab bar (it stays in the side menu). */
  sideMenuOnly?: boolean;
}

export function useVisibleNav(items: NavItem[]): NavItem[] {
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

/** The public website shell (announcement bar, header, footer) lives in its own module. */
export { PublicLayout } from './public-shell';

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
export function PrivacyLink({ notificationsPath }: { notificationsPath: string }) {
  return (
    <Button asChild variant="ghost" size="icon" aria-label="Privacy and my data">
      <Link to={notificationsPath.replace(/notifications$/, 'privacy')}>
        <ShieldCheck />
      </Link>
    </Button>
  );
}

/** Labels the side menu spells out in full (the phone tab bar keeps the short ones). */
const LONG_LABELS: Record<string, string> = {
  '/provider/profile': 'View Profile',
  '/provider/complaints': 'My complaints',
};

/**
 * The provider portal's left-hand menu (approved BijliWala360 technician design): a white card with
 * the current page in a dark pill. Shown on every provider page from tablet width up.
 */
export interface SideMenuBadge {
  label: string;
  /** amber for something to answer, green for something running. */
  tone: 'amber' | 'green';
}

export function ProviderSideMenu({
  nav,
  badges = {},
  className,
}: {
  nav: NavItem[];
  badges?: Record<string, SideMenuBadge | undefined>;
  className?: string;
}) {
  const items = useVisibleNav(nav);
  return (
    <nav
      aria-label="Provider menu"
      className={cn(
        'rounded-[28px] border border-slate-200/90 bg-white p-4 shadow-[0_8px_30px_rgb(15,23,42,0.04)] print:hidden',
        className,
      )}
    >
      <ul className="space-y-1">
        {items.map((item) => (
          <li key={item.to}>
            <NavLink
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50',
                  isActive && 'bg-slate-900 font-bold text-white hover:bg-slate-900',
                )
              }
            >
              <span className="flex-1">{LONG_LABELS[item.to] ?? item.label}</span>
              {badges[item.to] && (
                <span
                  className={cn(
                    'rounded-full px-2 py-0.5 text-[10px] font-bold',
                    badges[item.to]!.tone === 'amber'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-emerald-100 text-emerald-800',
                  )}
                >
                  {badges[item.to]!.label}
                </span>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Mobile-first provider layout with bottom navigation under 768px (ARCHITECTURE §8.2). */
export function ProviderMobileLayout({
  nav,
  notificationsPath,
  band,
  badges,
}: {
  nav: NavItem[];
  notificationsPath: string;
  /** Full-width strip under the header: who is signed in and which page this is. */
  band?: ReactNode;
  badges?: Record<string, SideMenuBadge | undefined>;
}) {
  const { signOut } = useAuth();
  const items = useVisibleNav(nav).filter((i) => !i.sideMenuOnly);
  return (
    <div className="min-h-dvh bg-slate-50/70 pb-20 md:pb-0">
      <header className="sticky top-0 z-30 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Logo />
          <div className="flex items-center gap-1">
            <PrivacyLink notificationsPath={notificationsPath} />
            <NotificationBell to={notificationsPath} />
            <Button variant="ghost" size="icon" aria-label="Sign out" onClick={() => void signOut()}>
              <LogOut />
            </Button>
          </div>
        </div>
      </header>
      {band}
      <div className="mx-auto grid w-full max-w-7xl items-start gap-6 px-4 py-4 sm:px-6 sm:py-6 md:grid-cols-[200px_minmax(0,1fr)] lg:grid-cols-[220px_minmax(0,1fr)] lg:px-8 lg:py-8">
        <ProviderSideMenu
          nav={nav}
          {...(badges ? { badges } : {})}
          className="sticky top-20 hidden md:block"
        />
        <main className="wrap-long min-w-0">
          <Outlet />
        </main>
      </div>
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

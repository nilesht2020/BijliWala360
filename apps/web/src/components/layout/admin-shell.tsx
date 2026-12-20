import { LogOut, Menu, X } from 'lucide-react';
import { APP_NAME } from '@bijliwala/contracts';
import { Fragment, useMemo, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '@/app/auth';
import { NotificationBell } from '@/routes/shared/notifications';
import { Logo, PrivacyLink, useVisibleNav, type NavItem } from '@/components/layout/shells';
import { cn } from '@/lib/utils';

/** A count shown beside a menu entry; `urgent` uses the amber tone (things waiting on a decision). */
export interface NavBadge {
  count: number;
  urgent?: boolean;
}

/** "SUPER_ADMIN" → "Super Admin". */
function roleLabel(code: string | undefined): string {
  if (!code) return 'Admin';
  return code
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

/** The menu entry the current address belongs to (longest matching path wins). */
function useCurrentItem(items: NavItem[]): NavItem | undefined {
  const { pathname } = useLocation();
  return useMemo(() => {
    let best: NavItem | undefined;
    for (const item of items) {
      const hit = item.end
        ? pathname === item.to || pathname === `${item.to}/`
        : pathname === item.to || pathname.startsWith(`${item.to}/`);
      if (hit && (!best || item.to.length > best.to.length)) best = item;
    }
    return best;
  }, [items, pathname]);
}

function AdminSideNav({
  items,
  badges,
  title,
  onNavigate,
}: {
  items: NavItem[];
  badges: Record<string, NavBadge>;
  title: string;
  onNavigate: () => void;
}) {
  return (
    <>
      <p className="px-2.5 pb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">{title}</p>
      <nav aria-label="Main" className="space-y-0.5 text-[13px] font-medium">
        {items.map((item, i) => {
          const prev = items[i - 1];
          const startsGroup = item.group && item.group !== prev?.group;
          const badge = badges[item.to];
          return (
            <Fragment key={item.to}>
              {startsGroup && (
                <p className="!mt-5 border-t border-slate-200/80 px-2.5 pb-2 pt-4 text-[11px] font-bold uppercase leading-snug tracking-wider text-slate-400">
                  {item.group}
                </p>
              )}
              {!startsGroup && item.divider && prev && <div className="!my-2.5 border-t border-slate-100" />}
              <NavLink
                to={item.to}
                end={item.end}
                onClick={onNavigate}
                className={({ isActive }) =>
                  cn(
                    'flex items-center justify-between gap-3 rounded-xl px-3 py-2 transition',
                    isActive
                      ? 'bg-amber-50/90 font-semibold text-amber-950 ring-1 ring-amber-200/70'
                      : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900',
                  )
                }
              >
                <span className="flex min-w-0 items-center gap-3">
                  <item.icon className="size-4 shrink-0" aria-hidden />
                  <span className="truncate">{item.label}</span>
                </span>
                {badge && badge.count > 0 && (
                  <span
                    className={cn(
                      'rounded-full px-2 py-0.5 text-[11px] tabular-nums',
                      badge.urgent
                        ? 'bg-amber-100 font-bold text-amber-900'
                        : 'bg-slate-100 font-semibold text-slate-700',
                    )}
                    aria-label={`${badge.count} waiting`}
                  >
                    {badge.count > 99 ? '99+' : badge.count}
                  </span>
                )}
              </NavLink>
            </Fragment>
          );
        })}
      </nav>
    </>
  );
}

/**
 * Admin portal shell, styled to the approved admin dashboard design: white sidebar with amber
 * active entry and waiting-count badges, and a top bar with the section breadcrumb and role.
 */
export function AdminShell({
  nav,
  title,
  notificationsPath,
  badges = {},
}: {
  nav: NavItem[];
  title: string;
  notificationsPath: string;
  badges?: Record<string, NavBadge>;
}) {
  const [open, setOpen] = useState(false);
  const { user, signOut } = useAuth();
  const items = useVisibleNav(nav);
  const current = useCurrentItem(items);
  const section =
    current?.to === nav[0]?.to
      ? 'Operations overview'
      : [current?.group, current?.label].filter(Boolean).join(' · ');

  return (
    <div className="min-h-dvh bg-[#F4F6FA] text-slate-900">
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-slate-200/90 bg-white transition-transform duration-200 lg:translate-x-0',
          open ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-200/80 px-4">
          <Logo />
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close menu"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 lg:hidden"
          >
            <X className="size-5" />
          </button>
        </div>
        {/* The menu scrolls on its own when it is taller than the screen; the logo stays put. */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4">
          <AdminSideNav items={items} badges={badges} title={title} onNavigate={() => setOpen(false)} />
        </div>
      </aside>
      {open && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-[2px] lg:hidden"
          onClick={() => setOpen(false)}
          aria-hidden
        />
      )}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200/80 bg-white/95 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-label="Open menu"
              className="rounded-xl border border-slate-200 bg-white p-2 text-slate-700 hover:bg-slate-50 lg:hidden"
            >
              <Menu className="size-5" />
            </button>
            <div className="hidden min-w-0 items-center gap-2 text-xs text-slate-500 sm:flex">
              <span className="font-semibold text-slate-700">{APP_NAME}</span>
              {section && (
                <>
                  <span aria-hidden>/</span>
                  <span className="truncate rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                    {section}
                  </span>
                </>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1 sm:gap-2">
            <PrivacyLink notificationsPath={notificationsPath} />
            <NotificationBell to={notificationsPath} />
            <div className="mx-0.5 h-5 w-px bg-slate-200" aria-hidden />
            {user && (
              <div
                className="flex items-center gap-2 rounded-xl border border-slate-200/90 bg-slate-50/80 px-3 py-1.5"
                title={user.name}
              >
                <span className="size-2 rounded-full bg-teal-600" aria-hidden />
                <span className="text-xs font-bold text-slate-800">
                  <span className="sr-only">{user.name}, </span>
                  {roleLabel(user.roleCodes[0])}
                </span>
              </div>
            )}
            <button
              type="button"
              aria-label="Sign out"
              onClick={() => void signOut()}
              className="rounded-xl p-2 text-slate-500 transition hover:bg-rose-50 hover:text-rose-700"
            >
              <LogOut className="size-5" />
            </button>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1440px] px-4 py-7 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

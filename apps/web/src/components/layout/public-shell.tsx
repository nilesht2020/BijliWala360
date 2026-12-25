import { LogOut, X } from 'lucide-react';
import { APP_NAME, type CmsMenuItem } from '@bijliwala/contracts';
import { Fragment, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/app/auth';
import { Advertisement, AdSlotsProvider, isAdFreePath } from '@/components/ads/advertisement';
import { withBold } from '@/components/cms/rich-html';
import { SiteLink } from '@/components/cms/site-link';
import { CityProvider, useActiveCity } from '@/components/marketing/city-picker';
import { HEADER_FOOTER_DEFAULT } from '@/content/site/header-footer';
import { useSite } from '@/features/cms/api';
import { useRegistrationGate } from '@/features/providers/registration-gate';
import { cn } from '@/lib/utils';

/** Signs out from any public page, e.g. a provider still on Registration who cannot open the portal yet. */
function SignOutButton({ className }: { className?: string }) {
  const { signOut } = useAuth();
  // Signed-in pages (Registration) then send the visitor to the login page by themselves.
  return (
    <button
      type="button"
      onClick={() => void signOut().catch(() => undefined)}
      className={cn(
        'items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-700 transition hover:bg-slate-50',
        className,
      )}
    >
      <LogOut className="h-4 w-4" aria-hidden />
      <span>Sign out</span>
    </button>
  );
}

/** Signed-in users open their portal here; disabled while a provider's registration is unfinished. */
function DashboardButton() {
  const { incomplete } = useRegistrationGate();
  if (incomplete)
    return (
      <button
        type="button"
        disabled
        title="Finish your registration to open the dashboard"
        className="inline-flex cursor-not-allowed items-center rounded-xl bg-slate-200 px-3.5 py-2 text-sm font-bold text-slate-500"
      >
        Dashboard
      </button>
    );
  return (
    <Link
      to="/app"
      className="inline-flex items-center rounded-xl bg-amber-500 px-3.5 py-2 text-sm font-bold text-slate-950 transition hover:bg-amber-400"
    >
      Dashboard
    </Link>
  );
}

/** Header links used until the CMS menu loads (or when the CMS cannot be reached). */
const PUBLIC_LINKS: CmsMenuItem[] = [
  {
    href: '/#services',
    label: 'Services',
    children: [
      { href: '/services/electrical', label: 'Electrical' },
      { href: '/services/hvac', label: 'HVAC' },
      { href: '/services/security', label: 'Security' },
      { href: '/civil-mechanical-services', label: 'Civil & Mechanical' },
      { href: '/technical-manpower', label: 'Technical Manpower' },
      { href: '/industrial-manpower', label: 'Industrial Manpower' },
    ],
  },
];

/** Footer columns used until the CMS footer menu is set up. */
const FALLBACK_FOOTER: CmsMenuItem[] = [
  {
    href: '/#services',
    label: 'Services & Info',
    children: [
      { href: '/about', label: 'About Us' },
      { href: '/how-it-works', label: 'How It Works' },
      { href: '/services', label: 'Services & Trades' },
      { href: '/industries', label: 'Industries' },
      { href: '/advertise', label: 'Advertise' },
      { href: '/#budget-planner', label: 'Budget Planner' },
      { href: '/locations', label: 'Locations & City Hubs' },
      { href: '/#faq', label: 'FAQs' },
      { href: '/blog', label: 'Blog' },
      { href: '/contact', label: 'Contact Us' },
    ],
  },
  {
    href: '/login',
    label: 'Portals',
    children: [
      { href: '/login/builder-contractor', label: 'Builder / Contractor Portal' },
      { href: '/login/technician', label: 'Professional Portal' },
      { href: '/login/advertiser', label: 'Advertiser Portal' },
    ],
  },
];

/** In-page sections of the home page, listed in the mobile menu. */
const HOME_ANCHORS = [
  { href: '/#services', label: 'Services' },
  { href: '/#operational-control', label: 'Why BijliWala360' },
  { href: '/#budget-planner', label: 'Budget Planner' },
  { href: '/#how-it-works', label: 'How It Works' },
  { href: '/#for-partners', label: 'For Partners' },
  { href: '/#testimonials', label: 'Testimonials' },
  { href: '/#blog', label: 'Blog' },
  { href: '/locations', label: 'Cities & States' },
];

const PORTALS = [
  {
    code: 'B2B',
    tone: 'bg-amber-100 text-amber-800',
    title: 'Builder / Contractor',
    text: 'Hire manpower, work orders & billing',
    to: '/login/builder-contractor',
  },
  {
    code: 'PRO',
    tone: 'bg-teal-100 text-teal-900',
    title: 'Professional Technician',
    text: 'BWE ID, job offers & payslips',
    to: '/login/technician',
  },
  {
    code: 'ADS',
    tone: 'bg-rose-100 text-rose-900',
    title: 'Advertiser',
    text: 'Campaigns, placements & GST invoices',
    to: '/login/advertiser',
  },
];

const container = 'mx-auto max-w-7xl px-4 sm:px-6 lg:px-8';

/* ------------------------------------------------------------------ small icons */

function BoltIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      viewBox="0 0 24 24"
      aria-hidden
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
    </svg>
  );
}

function ChevronIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      viewBox="0 0 24 24"
      aria-hidden
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
    </svg>
  );
}

function PinIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      viewBox="0 0 24 24"
      aria-hidden
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"
      />
      <path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
    </svg>
  );
}

/** Wordmark "Bijli<amber>Wala</amber>360" with the amber bolt tile. */
export function PublicLogo() {
  const { tagline } = useHeaderFooter();
  return (
    <Link
      to="/"
      className="group flex items-center gap-2 min-[360px]:gap-2.5"
      aria-label={`${APP_NAME} home`}
    >
      <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-slate-950 shadow-sm transition group-hover:bg-amber-400">
        <BoltIcon className="h-5 w-5" />
      </span>
      <span className="leading-tight">
        <span className="text-base font-extrabold tracking-tight text-slate-900 min-[360px]:text-xl">
          Bijli<span className="text-amber-600">Wala</span>360
        </span>
        {tagline && (
          <span className="hidden text-[10px] font-medium uppercase tracking-wider text-slate-500 sm:block">
            {tagline}
          </span>
        )}
      </span>
    </Link>
  );
}

/** Closes a popover on outside click or Escape. */
function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, close]);
  return ref;
}

/* ------------------------------------------------------------------ header parts */

/** Saved header/footer text, or the starting text while it loads or when the CMS cannot be reached. */
function useHeaderFooter() {
  const site = useSite();
  return site.data?.headerFooter ?? HEADER_FOOTER_DEFAULT;
}

function AnnouncementBar() {
  const { announcement } = useHeaderFooter();
  if (!announcement.enabled || (!announcement.text && announcement.links.length === 0)) return null;
  return (
    <div className="border-b border-slate-800 bg-slate-950 px-4 py-2 text-xs text-slate-200">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {announcement.badge && (
            <span className="hidden shrink-0 items-center rounded-full bg-amber-500/20 px-2 py-0.5 text-[11px] font-semibold text-amber-400 sm:inline-flex">
              {announcement.badge}
            </span>
          )}
          {announcement.text && <span>{withBold(announcement.text)}</span>}
        </div>
        {announcement.links.length > 0 && (
          <div className="hidden items-center gap-4 text-slate-300 sm:flex">
            {announcement.links.map((link, i) => (
              <Fragment key={link.href + link.label}>
                {i > 0 && (
                  <span className="text-slate-600" aria-hidden>
                    |
                  </span>
                )}
                <SiteLink
                  href={link.href}
                  className={
                    i === announcement.links.length - 1 && i > 0
                      ? 'font-semibold text-amber-400 hover:underline'
                      : 'transition hover:text-amber-400'
                  }
                >
                  {link.label}
                </SiteLink>
              </Fragment>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

const topLinkClass = 'text-sm font-medium text-slate-600 transition hover:text-slate-950';

/** A desktop header entry; entries with children open a menu on hover or keyboard focus. */
function HeaderMenuItem({ item }: { item: CmsMenuItem }) {
  if (!item.children?.length)
    return (
      <SiteLink href={item.href} className={topLinkClass}>
        {item.label}
      </SiteLink>
    );
  return (
    <div className="group relative">
      <SiteLink
        href={item.href}
        className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100/90 px-3.5 py-2 text-sm font-semibold text-slate-900 transition hover:bg-amber-50 hover:text-amber-950"
      >
        <span>{item.label}</span>
        <ChevronIcon className="h-4 w-4 text-slate-600 transition-transform duration-200 group-focus-within:rotate-180 group-hover:rotate-180" />
      </SiteLink>
      <div className="pointer-events-none invisible absolute left-0 top-full z-50 w-64 -translate-y-1 pt-2 opacity-0 transition-all duration-150 group-focus-within:pointer-events-auto group-focus-within:visible group-focus-within:translate-y-0 group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:visible group-hover:translate-y-0 group-hover:opacity-100">
        <ul className="rounded-2xl border border-slate-200 bg-white py-2 shadow-xl">
          {item.children.map((child) => (
            <li key={child.href + child.label}>
              <SiteLink
                href={child.href}
                className="flex items-center justify-between px-4 py-2.5 text-sm font-medium text-slate-800 transition hover:bg-amber-50/80 hover:text-slate-950"
              >
                <span>{child.label}</span>
                <span className="text-xs text-amber-600" aria-hidden>
                  →
                </span>
              </SiteLink>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function PortalMenu() {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls="portal-menu"
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
      >
        <span>Sign In</span>
        <ChevronIcon className="h-4 w-4 text-slate-400" />
      </button>
      {open && (
        <div
          id="portal-menu"
          className="absolute right-0 z-50 mt-2 w-64 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl"
        >
          <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Choose Your Portal
          </div>
          {PORTALS.map((p) => (
            <Link
              key={p.code}
              to={p.to}
              onClick={() => setOpen(false)}
              className="flex items-start gap-3 rounded-xl p-2.5 transition hover:bg-slate-50"
            >
              <span
                className={cn(
                  'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold',
                  p.tone,
                )}
                aria-hidden
              >
                {p.code}
              </span>
              <span>
                <span className="block text-sm font-semibold text-slate-900">{p.title}</span>
                <span className="block text-xs text-slate-500">{p.text}</span>
              </span>
            </Link>
          ))}
          <div className="my-1 border-t border-slate-100" />
          <Link
            to="/admin/login"
            onClick={() => setOpen(false)}
            className="flex items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 hover:text-slate-900"
          >
            <span>Staff &amp; Operations Portal</span>
            <span className="text-slate-400" aria-hidden>
              /admin →
            </span>
          </Link>
        </div>
      )}
    </div>
  );
}

function HeaderSearch() {
  const navigate = useNavigate();
  const [term, setTerm] = useState('');
  return (
    <form
      role="search"
      className="relative w-full"
      onSubmit={(e) => {
        e.preventDefault();
        const q = term.trim();
        navigate(q ? `/?q=${encodeURIComponent(q)}#services` : '/#services');
      }}
    >
      <svg
        className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        viewBox="0 0 24 24"
        aria-hidden
      >
        <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
      </svg>
      <input
        type="search"
        aria-label="Search services"
        placeholder="Search Electrician, HVAC, Carpenter..."
        value={term}
        onChange={(e) => setTerm(e.target.value)}
        className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-amber-500 focus:bg-white focus:outline-none"
      />
    </form>
  );
}

function PublicHeader() {
  const { status } = useAuth();
  const { city, openPicker } = useActiveCity();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = () => setMenuOpen(false);
  const site = useSite();
  const header = site.data?.header.length ? site.data.header : PUBLIC_LINKS;

  useEffect(() => setMenuOpen(false), [pathname]);

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/90 bg-white/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-3.5 min-[360px]:gap-3 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3 lg:gap-4">
          <PublicLogo />
          <button
            type="button"
            onClick={openPicker}
            aria-label={`Location: ${city}. Change`}
            className="hidden items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-amber-400 hover:bg-amber-50/40 sm:inline-flex"
          >
            <PinIcon className="h-4 w-4 shrink-0 text-amber-600" />
            <span className="max-w-[11rem] truncate">{city}</span>
            <ChevronIcon className="h-3.5 w-3.5 text-slate-400" />
          </button>
        </div>

        <div className="mx-2 hidden max-w-xs flex-1 items-center xl:flex">
          <HeaderSearch />
        </div>

        <nav className="hidden items-center gap-5 lg:flex" aria-label="Main">
          {header.map((item) => (
            <HeaderMenuItem key={item.href + item.label} item={item} />
          ))}
          <Link to="/#how-it-works" className={topLinkClass}>
            How It Works
          </Link>
        </nav>

        <div className="flex items-center gap-2 min-[360px]:gap-2.5">
          {status === 'authenticated' ? (
            <>
              <DashboardButton />
              {/* Phones have no room for it here; it is at the end of the menu instead. */}
              <SignOutButton className="hidden sm:inline-flex" />
            </>
          ) : (
            <PortalMenu />
          )}
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            aria-controls="public-mobile-menu"
            className="rounded-xl border border-slate-200 p-2 text-slate-700 hover:bg-slate-50 lg:hidden"
          >
            {menuOpen ? (
              <X className="h-5 w-5" />
            ) : (
              <svg
                className="h-5 w-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                viewBox="0 0 24 24"
                aria-hidden
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            )}
          </button>
        </div>
      </div>

      {menuOpen && (
        <nav
          id="public-mobile-menu"
          aria-label="Mobile"
          className="max-h-[calc(100dvh-5rem)] space-y-3 overflow-y-auto border-t border-slate-200 bg-white px-4 py-4 lg:hidden"
        >
          <button
            type="button"
            onClick={() => {
              closeMenu();
              openPicker();
            }}
            className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-800"
          >
            <span>
              📍 Location: <span>{city}</span>
            </span>
            <span className="text-amber-700">Change</span>
          </button>
          <ul className="space-y-1">
            {header.map((item) => (
              <li key={item.href + item.label}>
                <SiteLink
                  href={item.href}
                  onClick={closeMenu}
                  className="block rounded-lg px-3 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50"
                >
                  {item.label}
                </SiteLink>
                {item.children?.length > 0 && (
                  <ul className="ml-3 border-l border-slate-200 pl-2">
                    {item.children.map((child) => (
                      <li key={child.href + child.label}>
                        <SiteLink
                          href={child.href}
                          onClick={closeMenu}
                          className="block rounded-lg px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50"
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
          <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 text-sm font-medium text-slate-700">
            {HOME_ANCHORS.map((a) => (
              <Link
                key={a.href}
                to={a.href}
                onClick={closeMenu}
                className="rounded-lg px-3 py-2 hover:bg-slate-50"
              >
                {a.label}
              </Link>
            ))}
          </div>
          {status === 'authenticated' && <SignOutButton className="flex w-full sm:hidden" />}
        </nav>
      )}
    </header>
  );
}

/* ------------------------------------------------------------------ footer */

const SOCIAL_ICONS: Array<{ match: RegExp; icon: ReactNode }> = [
  {
    match: /twitter|^x$/i,
    icon: (
      <svg className="h-3.5 w-3.5 fill-current" viewBox="0 0 24 24" aria-hidden>
        <path d="M22.46 6c-.77.35-1.6.58-2.46.69.88-.53 1.56-1.37 1.88-2.38-.83.5-1.75.85-2.72 1.05C18.37 4.5 17.26 4 16 4c-2.35 0-4.27 1.92-4.27 4.29 0 .34.04.67.11.98C8.28 9.09 5.11 7.38 3 4.79c-.37.63-.58 1.37-.58 2.15 0 1.49.75 2.81 1.91 3.56-.71 0-1.37-.2-1.95-.5v.03c0 2.08 1.48 3.82 3.44 4.21a4.22 4.22 0 0 1-1.93.07 4.28 4.28 0 0 0 4 2.98 8.521 8.521 0 0 1-5.33 1.84c-.34 0-.68-.02-1.02-.06C3.44 20.29 5.7 21 8.12 21 16 21 20.33 14.46 20.33 8.79c0-.19 0-.37-.01-.56.84-.6 1.56-1.36 2.14-2.23z" />
      </svg>
    ),
  },
  {
    match: /facebook/i,
    icon: (
      <svg className="h-3.5 w-3.5 fill-current" viewBox="0 0 24 24" aria-hidden>
        <path d="M13.5 9H16V6h-2.5C11.57 6 10 7.57 10 9.5V12H8v3h2v7h3v-7h2.2l.8-3H13V9.5c0-.28.22-.5.5-.5z" />
      </svg>
    ),
  },
  {
    match: /instagram/i,
    icon: (
      <svg
        className="h-3.5 w-3.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        viewBox="0 0 24 24"
        aria-hidden
      >
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
  {
    match: /linkedin/i,
    icon: (
      <svg className="h-3.5 w-3.5 fill-current" viewBox="0 0 24 24" aria-hidden>
        <path d="M6.94 8.5H3.56V19.5H6.94V8.5ZM5.25 3.5C4.14 3.5 3.25 4.39 3.25 5.5C3.25 6.6 4.14 7.5 5.25 7.5C6.35 7.5 7.25 6.6 7.25 5.5C7.25 4.39 6.35 3.5 5.25 3.5ZM20.44 13.02C20.44 9.88 18.76 8.22 16.16 8.22C14.37 8.22 13.48 9.2 13.02 9.93V8.5H9.65C9.7 9.48 9.65 19.5 9.65 19.5H13.02V13.36C13.02 13.02 13.05 12.69 13.15 12.45C13.42 11.78 14.03 11.09 15.07 11.09C16.41 11.09 17.06 12.11 17.06 13.6V19.5H20.44V13.02Z" />
      </svg>
    ),
  },
  {
    match: /youtube|youtu\.be/i,
    icon: (
      <svg className="h-3.5 w-3.5 fill-current" viewBox="0 0 24 24" aria-hidden>
        <path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31 31 0 0 0 0 12a31 31 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1A31 31 0 0 0 24 12a31 31 0 0 0-.5-5.8zM9.6 15.6V8.4l6.3 3.6-6.3 3.6z" />
      </svg>
    ),
  },
];

/**
 * Shown until real profile links are saved in Admin › Website › Footer links; the order matches the approved footer design.
 */
const FALLBACK_SOCIAL: Array<{ label: string; href: string }> = [
  { label: 'Facebook', href: 'https://facebook.com' },
  { label: 'Twitter', href: 'https://twitter.com' },
  { label: 'Instagram', href: 'https://instagram.com' },
  { label: 'LinkedIn', href: 'https://linkedin.com' },
];

function socialIcon(label: string, href: string): ReactNode {
  const hit = SOCIAL_ICONS.find((s) => s.match.test(label) || s.match.test(href));
  return hit?.icon ?? <span className="text-[11px] font-bold">{label.charAt(0).toUpperCase()}</span>;
}

const appBadgeClass =
  'flex w-full max-w-[220px] items-center gap-3 rounded-xl border border-slate-700/80 bg-black px-4 py-2.5 transition';

/**
 * App download button. Links to the store page saved in Admin › Website › Footer links; until then it
 * shows as "coming soon" without a link.
 */
function AppBadge({ href, name, children }: { href: string; name: string; children: ReactNode }) {
  return href ? (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Download on ${name}`}
      className={cn(appBadgeClass, 'hover:border-slate-500')}
    >
      {children}
    </a>
  ) : (
    <div title="Coming soon" className={appBadgeClass}>
      {children}
      <span className="sr-only">(coming soon)</span>
    </div>
  );
}

/** Footer columns with more links than this are split into two columns. */
const LONG_FOOTER_COLUMN = 6;

function PublicFooter() {
  const site = useSite();
  // The fallback columns appear only once the CMS has answered, so its links never flash in first.
  const groups = site.data?.footer.length ? site.data.footer : site.isPending ? [] : FALLBACK_FOOTER;
  const configured = (site.data?.social ?? []).filter((s) => s.href);
  const social = configured.length ? configured : site.isPending ? [] : FALLBACK_SOCIAL;
  const legal = site.data?.footerLegal ?? [];
  const appLinks = site.data?.appLinks ?? { appStore: '', playStore: '' };
  const { footer } = site.data?.headerFooter ?? HEADER_FOOTER_DEFAULT;
  const linksOf = (g: (typeof groups)[number]) => (g.children?.length ? g.children : [g]);
  // A column with many links (such as Services & Info) lists them in two columns and gets more room.
  const isLong = (g: (typeof groups)[number]) => linksOf(g).length > LONG_FOOTER_COLUMN;
  const footerCols = ['1.5fr', ...groups.map((g) => (isLong(g) ? '1.8fr' : '1fr')), '1fr'].join(' ');

  return (
    <footer className="border-t border-slate-800 bg-[#05060f] pb-10 pt-14 text-[15px] text-slate-300">
      <div className={container}>
        <div
          style={{ '--footer-cols': footerCols } as CSSProperties}
          className="grid grid-cols-1 gap-10 border-b border-slate-800/80 pb-12 md:grid-cols-2 lg:grid-cols-[var(--footer-cols)] lg:gap-12"
        >
          <div className="space-y-5">
            <div className="flex items-center gap-2.5 text-2xl font-extrabold tracking-tight text-white">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-amber-500 text-slate-950">
                <BoltIcon className="h-5 w-5" />
              </span>
              <span>
                Bijli<span className="text-amber-400">Wala</span>360
              </span>
            </div>
            {footer.blurb && <p className="max-w-md leading-relaxed text-slate-300">{footer.blurb}</p>}
            {footer.badges.length > 0 && (
              <div className="flex flex-wrap gap-2.5 pt-1 text-sm font-semibold text-slate-200">
                {footer.badges.map((b) => (
                  <span key={b} className="rounded-md border border-slate-700/70 bg-slate-900 px-3 py-2">
                    {b}
                  </span>
                ))}
              </div>
            )}
          </div>

          {groups.length > 0 ? (
            <nav aria-label="Footer" className="grid grid-cols-2 gap-10 md:col-span-2 lg:contents">
              {groups.map((group) => (
                <div
                  key={group.href + group.label}
                  className={cn('space-y-4', isLong(group) && 'col-span-2 lg:col-span-1')}
                >
                  <h2 className="text-sm font-extrabold uppercase tracking-wide text-white">{group.label}</h2>
                  <ul
                    className={cn(
                      'leading-6',
                      isLong(group) ? 'grid grid-cols-2 gap-x-6 gap-y-1.5' : 'space-y-1.5',
                    )}
                  >
                    {linksOf(group).map((link) => (
                      <li key={link.href + link.label}>
                        <SiteLink href={link.href} className="transition hover:text-amber-400">
                          {link.label}
                        </SiteLink>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </nav>
          ) : (
            <div className="hidden lg:col-span-2 lg:block" />
          )}

          <div className="space-y-4">
            {social.length > 0 && (
              <>
                <h2 className="text-sm font-extrabold uppercase tracking-wide text-white">Social Links</h2>
                <div className="flex flex-wrap items-center gap-2.5">
                  {social.map((s) => (
                    <a
                      key={s.href}
                      href={s.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={s.label}
                      className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-800 bg-slate-900 text-white transition hover:border-amber-400 hover:text-amber-400 [&_svg]:h-4 [&_svg]:w-4"
                    >
                      {socialIcon(s.label, s.href)}
                    </a>
                  ))}
                </div>
              </>
            )}
            {!site.isPending && (
              <div className="space-y-3 pt-2">
                <AppBadge href={appLinks.appStore} name="App Store">
                  <svg className="h-7 w-7 shrink-0 fill-white" viewBox="0 0 24 24" aria-hidden>
                    <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.96 6.33c.67-.81 1.12-1.94 1-3.08-.96.04-2.13.64-2.82 1.45-.61.71-1.15 1.86-1.01 2.97 1.07.08 2.16-.53 2.83-1.34z" />
                  </svg>
                  <span className="leading-tight">
                    <span className="block text-xs text-slate-300">Download on the</span>
                    <span className="block text-lg font-bold text-white">App Store</span>
                  </span>
                </AppBadge>
                <AppBadge href={appLinks.playStore} name="Google Play">
                  <svg className="h-7 w-7 shrink-0" viewBox="0 0 24 24" aria-hidden>
                    <path
                      fill="#4285F4"
                      d="M3.61 1.814L13.793 12 3.61 22.186a1.98 1.98 0 0 1-.61-1.436V3.25c0-.56.233-1.066.61-1.436z"
                    />
                    <path
                      fill="#34A853"
                      d="M17.207 8.586L13.793 12l3.414 3.414 3.858-2.19c.73-.414.73-1.414 0-1.828l-3.858-2.81z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M13.793 12L3.61 1.814A1.99 1.99 0 0 1 5.95 1.5l11.257 7.086L13.793 12z"
                    />
                    <path
                      fill="#EA4335"
                      d="M13.793 12l3.414 3.414L5.95 22.5a1.99 1.99 0 0 1-2.34-.314L13.793 12z"
                    />
                  </svg>
                  <span className="leading-tight">
                    <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-300">
                      Get it on
                    </span>
                    <span className="block text-lg font-bold text-white">Google Play</span>
                  </span>
                </AppBadge>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-col items-center justify-between gap-4 pt-8 text-sm text-slate-400 sm:flex-row">
          <div>{footer.copyright.replace(/\{year\}/g, String(new Date().getFullYear()))}</div>
          {legal.length > 0 && (
            <ul className="flex flex-wrap items-center gap-6">
              {legal.map((link) => (
                <li key={link.href + link.label}>
                  <SiteLink href={link.href} className="transition hover:text-amber-400">
                    {link.label}
                  </SiteLink>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </footer>
  );
}

/* ------------------------------------------------------------------ layout */

export function PublicLayout() {
  const { pathname } = useLocation();
  const showAds = !isAdFreePath(pathname);
  return (
    <CityProvider>
      <div className="flex min-h-dvh flex-col">
        <AnnouncementBar />
        <PublicHeader />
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
        <PublicFooter />
      </div>
    </CityProvider>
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

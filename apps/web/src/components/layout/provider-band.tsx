import { Check } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import type { ProviderStatus } from '@bijliwala/contracts';
import { useAuth } from '@/app/auth';
import type { SideMenuBadge } from '@/components/layout/shells';
import { useMyAssignments, useMyInvitations } from '@/features/allocation/api';
import {
  useCategories,
  useDocumentImageUrl,
  useDocuments,
  useMyProfessional,
  useMyVendor,
} from '@/features/providers/api';
import { cn } from '@/lib/utils';

/** Page title shown in the band, by the start of the address (longest match wins). */
const TITLES: Array<[string, string]> = [
  ['/provider/invitations', 'Job Offers'],
  ['/provider/assignments', 'My Work'],
  ['/provider/check-in', 'Site Check-in'],
  ['/provider/earnings', 'Earnings & Payouts'],
  ['/provider/leave', 'Leave'],
  ['/provider/profile', 'View Profile'],
  ['/provider/complaints', 'My Complaints'],
  ['/provider/workers', 'Workers'],
  ['/provider/notifications', 'Notifications'],
  ['/provider/privacy', 'Privacy & My Data'],
  ['/provider', 'Home'],
];

export function providerPageTitle(pathname: string): string {
  return TITLES.find(([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`))?.[1] ?? 'Home';
}

const STATUS: Partial<Record<ProviderStatus, { label: string; className: string }>> = {
  APPROVED: { label: 'Active & Verified', className: 'border-emerald-200 bg-emerald-50 text-emerald-700' },
  PENDING_VERIFICATION: {
    label: 'Under verification',
    className: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  PENDING_PAYMENT: { label: 'Fee pending', className: 'border-amber-200 bg-amber-50 text-amber-800' },
  CHANGES_REQUESTED: { label: 'Changes requested', className: 'border-amber-200 bg-amber-50 text-amber-800' },
  DRAFT: { label: 'Registration incomplete', className: 'border-slate-200 bg-slate-50 text-slate-600' },
  REJECTED: { label: 'Not approved', className: 'border-red-200 bg-red-50 text-red-700' },
  SUSPENDED: { label: 'Suspended', className: 'border-red-200 bg-red-50 text-red-700' },
};

function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase())
      .join('') || '?'
  );
}

/** Open offers (not yet answered) and running assignments, for the band and the menu badges. */
export function useProviderCounts() {
  const { can } = useAuth();
  const offers = useMyInvitations({ pageSize: 50 }, can('invitation.respond'));
  const live = useMyAssignments({ pageSize: 1, status: 'ACTIVE' }, can('assignment.read'));
  const openOffers = (offers.data?.items ?? []).filter(
    (i) => i.status === 'SENT' || i.status === 'VIEWED',
  ).length;
  const liveWork = live.data?.meta.total ?? 0;
  const badges: Record<string, SideMenuBadge | undefined> = {
    '/provider/invitations': openOffers > 0 ? { label: String(openOffers), tone: 'amber' } : undefined,
    '/provider/assignments': liveWork > 0 ? { label: `${liveWork} Live`, tone: 'green' } : undefined,
  };
  return { openOffers, canSeeOffers: can('invitation.respond'), badges };
}

/**
 * The strip at the top of every provider page (approved BijliWala360 technician portal design):
 * photo or initials, dashboard label, employee ID and status, the page title, and quick actions.
 */
export function ProviderBand({ openOffers, canSeeOffers }: { openOffers: number; canSeeOffers: boolean }) {
  const { user, can } = useAuth();
  const { pathname } = useLocation();
  const isVendor = user?.userType === 'VENDOR';
  const isProfessional = user?.userType === 'PROFESSIONAL';
  const pro = useMyProfessional(isProfessional);
  const vendor = useMyVendor(isVendor);
  const categories = useCategories();
  const docs = useDocuments('PROFESSIONAL', pro.data?.id);
  const photo = docs.data?.find(
    (d) => d.typeCode === 'PHOTO' && d.status !== 'REJECTED' && d.status !== 'SUPERSEDED',
  );
  const photoUrl = useDocumentImageUrl(photo?.id);
  const [broken, setBroken] = useState(false);

  const name = pro.data?.fullName ?? vendor.data?.tradeName ?? vendor.data?.legalName ?? user?.name ?? '';
  const status = pro.data?.status ?? vendor.data?.status;
  const pill = status ? STATUS[status] : undefined;
  const trade = pro.data?.categoryIds
    .map((id) => categories.data?.find((c) => c.id === id)?.name)
    .find(Boolean);
  const years = pro.data?.experienceYears;
  // The band's title is the person's own name on every page, so the subtitle leaves it out.
  const title = name || providerPageTitle(pathname);
  const subtitle = [
    trade,
    years !== undefined ? `${years} ${years === 1 ? 'Year' : 'Years'} Experience` : undefined,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <section className="wrap-long border-b border-slate-200/80 bg-white print:hidden">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-5 sm:px-6 sm:py-6 md:flex-row md:items-center md:justify-between lg:px-8">
        <div className="flex min-w-0 items-center gap-4">
          <div className="relative shrink-0">
            <div className="flex size-14 items-center justify-center overflow-hidden rounded-2xl border-2 border-amber-400 bg-[#0F172A] text-xl font-black text-amber-400 sm:size-20 sm:text-2xl">
              {photoUrl.data && !broken ? (
                <img
                  src={photoUrl.data}
                  alt=""
                  className="size-full object-cover"
                  onError={() => setBroken(true)}
                />
              ) : (
                <span aria-hidden>{initials(name)}</span>
              )}
            </div>
            {status === 'APPROVED' && (
              <span
                className="absolute -bottom-1.5 -right-1.5 flex size-6 items-center justify-center rounded-full border-2 border-white bg-emerald-600 text-white"
                title="Verified"
              >
                <Check className="size-3.5" aria-hidden />
              </span>
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] sm:text-xs">
              <Link
                to="/provider"
                className="font-extrabold uppercase tracking-wider text-amber-700 hover:underline"
              >
                {isVendor ? 'Vendor dashboard' : 'Technician dashboard'}
              </Link>
              {pro.data?.employeeNo && (
                <span className="font-semibold text-slate-500">ID: {pro.data.employeeNo}</span>
              )}
              {pill && (
                <span
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-bold',
                    pill.className,
                  )}
                >
                  <span aria-hidden className="size-1.5 rounded-full bg-current" />
                  {pill.label}
                </span>
              )}
            </div>
            {/* Not a heading: each page keeps its own h1 below. */}
            <p className="mt-1 text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">
              {title}
            </p>
            {subtitle && <p className="truncate text-xs text-slate-600 sm:text-sm">{subtitle}</p>}
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2.5">
          {canSeeOffers && (
            <Link
              to="/provider/invitations"
              className="inline-flex items-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-800 transition hover:bg-slate-50"
            >
              Offers ({openOffers})
            </Link>
          )}
          {can('complaint.create') && (
            <Link
              to="/provider/complaints/new"
              className="inline-flex items-center rounded-xl bg-[#F59E0B] px-4 py-2.5 text-sm font-extrabold text-slate-950 shadow-sm transition hover:bg-[#D97706]"
            >
              + Raise Complaint
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}

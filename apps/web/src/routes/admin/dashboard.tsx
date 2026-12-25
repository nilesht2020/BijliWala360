import {
  AlertTriangle,
  Briefcase,
  Building2,
  ArrowRight,
  ClipboardList,
  FileCheck2,
  FilePen,
  FileSignature,
  HardHat,
  RotateCcw,
  ShieldCheck,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import type { WorkQueueItem, WorkQueueKey } from '@bijliwala/contracts';
import { Alert, Skeleton } from '@/components/ui/primitives';
import type { AdminKpisView } from '@bijliwala/contracts';
import { useCan } from '@/app/auth';
import { useWorkQueue } from '@/features/admin/dashboard-api';
import { useAdminKpis } from '@/features/admin/org-api';
import { formatDateTime, formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';

interface QueueMeta {
  label: string;
  hint: string;
  to: string;
  icon: LucideIcon;
  group: 'Providers' | 'Finance' | 'Clients and work';
}

/** Presentation for each queue; the link opens the admin list filtered to the waiting items. */
const QUEUES: Record<WorkQueueKey, QueueMeta> = {
  REGISTRATIONS_TO_VERIFY: {
    label: 'Registrations to verify',
    hint: 'Submitted and paid, waiting for a decision',
    to: '/admin/verification',
    icon: ShieldCheck,
    group: 'Providers',
  },
  DOCUMENTS_TO_REVIEW: {
    label: 'Documents to review',
    hint: 'Uploaded and not yet verified or rejected',
    to: '/admin/verification',
    icon: FileCheck2,
    group: 'Providers',
  },
  WORKERS_TO_VERIFY: {
    label: 'Vendor workers to verify',
    hint: 'Added by vendors, waiting for checks',
    to: '/admin/verification?tab=workers',
    icon: HardHat,
    group: 'Providers',
  },
  IDENTITY_CONFLICTS: {
    label: 'Identity conflicts',
    hint: 'The same ID number on more than one person',
    to: '/admin/verification?tab=conflicts',
    icon: AlertTriangle,
    group: 'Providers',
  },
  OFFLINE_PAYMENTS_TO_VERIFY: {
    label: 'Offline payments to verify',
    hint: 'Bank transfers and cheques with proof attached',
    to: '/admin/finance',
    icon: Wallet,
    group: 'Finance',
  },
  REFUNDS_TO_APPROVE: {
    label: 'Refunds to approve',
    hint: 'Requested and waiting for an approver',
    to: '/admin/finance?tab=refunds',
    icon: RotateCcw,
    group: 'Finance',
  },
  COMPANIES_TO_ACTIVATE: {
    label: 'Companies to activate',
    hint: 'Registered and waiting for verification',
    to: '/admin/companies?status=PENDING_VERIFICATION',
    icon: Building2,
    group: 'Clients and work',
  },
  NEW_ENQUIRIES: {
    label: 'New enquiries',
    hint: 'Not yet picked up by the team',
    to: '/admin/enquiries?status=NEW',
    icon: ClipboardList,
    group: 'Clients and work',
  },
  DRAFT_QUOTATIONS: {
    label: 'Draft quotations',
    hint: 'Prepared but not sent to the client',
    to: '/admin/enquiries?status=IN_REVIEW',
    icon: FilePen,
    group: 'Clients and work',
  },
  QUOTATIONS_AWAITING_CLIENT: {
    label: 'Quotations awaiting client',
    hint: 'Sent and waiting for acceptance',
    to: '/admin/enquiries?status=QUOTED',
    icon: FileSignature,
    group: 'Clients and work',
  },
  JOBS_TO_STAFF: {
    label: 'Jobs to staff',
    hint: 'Open, matching or partly staffed',
    to: '/admin/jobs',
    icon: Briefcase,
    group: 'Clients and work',
  },
};

const GROUPS: QueueMeta['group'][] = ['Providers', 'Finance', 'Clients and work'];

function waitingFor(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days < 1) return 'Oldest: today';
  return days === 1 ? 'Oldest: 1 day' : `Oldest: ${days} days`;
}

/** Small uppercase section heading with a note on the right, as in the approved design. */
function SectionHead({
  id,
  title,
  note,
  urgent,
}: {
  id: string;
  title: string;
  note: string;
  urgent?: boolean;
}) {
  return (
    <div className="flex items-center justify-between">
      <h2 id={id} className="text-[11px] font-extrabold uppercase tracking-widest text-slate-500">
        {title}
      </h2>
      <span
        className={cn(
          'text-xs tabular-nums',
          urgent ? 'font-semibold text-amber-800' : 'font-medium text-slate-400',
        )}
      >
        {note}
      </span>
    </div>
  );
}

function QueueTile({ item, highlight }: { item: WorkQueueItem; highlight: boolean }) {
  const meta = QUEUES[item.key];
  const Icon = meta.icon;
  const waiting = item.count > 0;
  return (
    <Link
      to={meta.to}
      title={meta.hint}
      aria-label={`${meta.label}: ${item.count}`}
      className={cn(
        'group flex items-start gap-4 rounded-2xl border p-5 shadow-sm transition focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400',
        !waiting && 'border-slate-200/80 bg-white/80 hover:border-slate-300',
        waiting && !highlight && 'border-amber-200/90 bg-white hover:border-amber-400 hover:shadow',
        waiting &&
          highlight &&
          'border-amber-300/90 bg-gradient-to-br from-white to-amber-50/35 hover:border-amber-400 hover:shadow',
      )}
    >
      <span
        className={cn(
          'flex size-11 shrink-0 items-center justify-center rounded-xl',
          !waiting && 'bg-slate-100 text-slate-400',
          waiting && !highlight && 'bg-amber-50 text-amber-700 ring-1 ring-amber-200/80',
          waiting && highlight && 'bg-amber-100/80 text-amber-800 ring-1 ring-amber-300/70',
        )}
      >
        <Icon className="size-5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className={cn('text-xs', waiting ? 'font-semibold text-slate-600' : 'font-medium text-slate-500')}>
          {meta.label}
        </p>
        {waiting ? (
          <div className="mt-1 flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-3xl font-extrabold tracking-tight text-slate-900 tabular-nums">
              {item.count}
            </span>
            <span
              className={cn(
                'rounded-full px-2.5 py-0.5 text-[11px] ring-1',
                highlight
                  ? 'bg-amber-100 font-bold text-amber-950 ring-amber-300/80'
                  : 'bg-amber-50 font-semibold text-amber-900 ring-amber-200/70',
              )}
              title={item.oldestAt ? formatDateTime(item.oldestAt) : undefined}
            >
              {item.oldestAt ? waitingFor(item.oldestAt) : 'Waiting'}
            </span>
          </div>
        ) : (
          <>
            <p className="mt-1 text-3xl font-extrabold tracking-tight text-slate-900 tabular-nums">0</p>
            <p className="mt-1.5 text-xs font-medium text-slate-400">Nothing waiting</p>
          </>
        )}
      </div>
    </Link>
  );
}

interface KpiTile {
  key: keyof AdminKpisView;
  label: string;
  to: string;
  money?: boolean;
  /** Amber "Action" tile when above zero, or the teal tile with a status dot. */
  tone?: 'action' | 'good';
}

/** Row 1: operations; row 2: directory and money (approved design). */
const KPI_ROWS: KpiTile[][] = [
  [
    { key: 'activeManpower', label: 'Active manpower', to: '/admin/reports?report=employees' },
    { key: 'presentToday', label: 'Present today', to: '/admin/reports?report=deployment' },
    { key: 'activeProjects', label: 'Active projects', to: '/admin/jobs' },
    { key: 'openEnquiries', label: 'Open enquiries', to: '/admin/enquiries', tone: 'action' },
    { key: 'activeClients', label: 'Active clients', to: '/admin/companies' },
  ],
  [
    { key: 'approvedTechnicians', label: 'Approved technicians', to: '/admin/professionals', tone: 'good' },
    { key: 'approvedVendors', label: 'Approved vendors', to: '/admin/vendors' },
    { key: 'outstandingPaise', label: 'Outstanding receivables', to: '/admin/receivables', money: true },
    {
      key: 'collectedThisMonthPaise',
      label: 'Collected this month',
      to: '/admin/reports?report=revenue-payouts',
      money: true,
    },
  ],
];

function Kpi({ tile, value }: { tile: KpiTile; value: number }) {
  const action = tile.tone === 'action' && value > 0;
  const good = tile.tone === 'good';
  return (
    <Link
      to={tile.to}
      className={cn(
        // On phones amounts get a full row, so large ones fit.
        tile.money && 'max-sm:col-span-2',
        'rounded-2xl border p-4 shadow-sm transition focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400',
        action && 'border-amber-200/90 bg-gradient-to-br from-white to-amber-50/40 hover:border-amber-300',
        good && 'border-teal-200/80 bg-gradient-to-br from-white to-teal-50/35 hover:border-teal-300',
        !action && !good && 'border-slate-200/90 bg-white hover:border-slate-300',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className={cn(
            'text-xs',
            action || good ? 'font-semibold text-slate-700' : 'font-medium text-slate-500',
          )}
        >
          {tile.label}
        </span>
        {action && (
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
            Action
          </span>
        )}
        {good && <span className="size-2 rounded-full bg-teal-600" aria-hidden />}
      </div>
      <p className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 tabular-nums">
        {tile.money ? formatMoney(value) : value.toLocaleString('en-IN')}
      </p>
    </Link>
  );
}

/** Headline figures from live records (AC-21), limited to the admin's locations when scoped. */
function KpiTiles() {
  const kpis = useAdminKpis(true);
  if (kpis.isLoading) return <Skeleton className="h-48 rounded-2xl" />;
  if (!kpis.data) return null;
  const data = kpis.data;
  const rows = KPI_ROWS.map((row) => row.filter((t) => typeof data[t.key] === 'number')).filter(
    (r) => r.length,
  );
  return (
    <section aria-labelledby="kpi-heading" className="space-y-3.5">
      <SectionHead
        id="kpi-heading"
        title={`At a glance${data.locationLimited ? ' · your locations' : ''}`}
        note="Live platform snapshot"
      />
      {rows.map((row, i) => (
        <div
          key={i}
          className={cn(
            'grid grid-cols-2 gap-3 sm:gap-3.5',
            row.length >= 5 ? 'md:grid-cols-3 xl:grid-cols-5' : 'lg:grid-cols-4',
          )}
        >
          {row.map((t) => (
            <Kpi key={t.key} tile={t} value={data[t.key] as number} />
          ))}
        </div>
      ))}
    </section>
  );
}

/** Admin home: what is waiting for this admin, grouped by area, each tile linking to the list. */
export function AdminDashboardPage() {
  const canReports = useCan('report.read');
  const queue = useWorkQueue();
  const items = queue.data?.items ?? [];
  const total = items.reduce((sum, i) => sum + i.count, 0);
  const providersWaiting = items
    .filter((i) => QUEUES[i.key]?.group === 'Providers')
    .reduce((sum, i) => sum + i.count, 0);

  return (
    <div className="space-y-9">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">Dashboard</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2.5 text-xs text-slate-600 sm:text-sm">
            {queue.data ? (
              <>
                {total > 0 ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/90 bg-amber-50 px-3 py-1 font-bold text-amber-950 tabular-nums">
                    <span className="size-2 rounded-full bg-amber-500" aria-hidden />
                    {total} item{total === 1 ? '' : 's'} waiting
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-200 bg-teal-50 px-3 py-1 font-bold text-teal-900">
                    <span className="size-2 rounded-full bg-teal-600" aria-hidden />
                    All clear. Nothing is waiting for you.
                  </span>
                )}
                <span className="text-slate-400" aria-hidden>
                  ·
                </span>
                <span className="text-slate-500">updated {formatDateTime(queue.data.generatedAt)}</span>
              </>
            ) : (
              <span className="text-slate-500">What is waiting for you</span>
            )}
          </div>
        </div>
        {providersWaiting > 0 && (
          <Link
            to="/admin/verification"
            className="inline-flex items-center gap-1.5 self-start rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 sm:self-auto"
          >
            Review {providersWaiting} verification{providersWaiting === 1 ? '' : 's'}
            <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        )}
      </div>

      {canReports && <KpiTiles />}

      {queue.isLoading && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-28 rounded-2xl" />
          ))}
        </div>
      )}
      {queue.isError && <Alert tone="danger">The work queue could not be loaded. Try again shortly.</Alert>}
      {queue.data && items.length === 0 && (
        <Alert tone="info">
          Your role has no work queues. Use the menu to open the sections you can access.
        </Alert>
      )}

      {GROUPS.map((group) => {
        const groupItems = items.filter((i) => QUEUES[i.key]?.group === group);
        if (groupItems.length === 0) return null;
        const waiting = groupItems.reduce((sum, i) => sum + i.count, 0);
        const top = Math.max(...groupItems.map((i) => i.count));
        const id = `queue-${group.toLowerCase().replace(/\W+/g, '-')}`;
        return (
          <section key={group} aria-labelledby={id} className="space-y-3.5">
            <SectionHead
              id={id}
              title={group}
              note={waiting > 0 ? `${waiting} pending` : 'Nothing waiting'}
              urgent={waiting > 0}
            />
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {groupItems.map((item) => (
                <QueueTile
                  key={item.key}
                  item={item}
                  highlight={
                    item.count > 0 && item.count === top && groupItems.filter((i) => i.count > 0).length > 1
                  }
                />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

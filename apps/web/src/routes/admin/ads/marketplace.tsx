import type { ColumnDef } from '@tanstack/react-table';
import {
  Check,
  CircleStop,
  FileText,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldOff,
  X,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ADV_CAMPAIGN_STATUSES,
  ADVERTISER_STATUSES,
  AD_PAYMENT_STATUSES,
  AD_REFUND_STATUSES,
  adProductCategoryInputSchema,
  adRefundRequestSchema,
  type AdPaymentCheckOutcome,
  type AdPaymentStatus,
  type AdPaymentView,
  type AdProductCategoryView,
  type AdRefundView,
  type AdvCampaignAdminActionInput,
  type AdvCampaignView,
  type AdvertiserAction,
  type AdvertiserView,
} from '@bijliwala/contracts';
import { useCan } from '@/app/auth';
import { DataTable, useListParams } from '@/components/data-table/data-table';
import { MoneyInput } from '@/components/forms/inputs';
import { ConfirmDialog } from '@/components/layout/confirm-dialog';
import { PageHeader, StatusBadge } from '@/components/layout/page-parts';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Alert,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Checkbox,
  Input,
  Label,
  Select,
  Skeleton,
  Textarea,
} from '@/components/ui/primitives';
import { useToast } from '@/components/ui/toast';
import {
  openAdInvoicePdf,
  useAdInventory,
  useAdminAdvCampaign,
  useAdminAdvCampaignAction,
  useAdminAdvCampaigns,
  useAdPaymentRefunds,
  useAdPayments,
  useCheckAdPaymentWithGateway,
  useAdProductCategories,
  useAdRefundActions,
  useAdRefunds,
  useAdvCampaignPayments,
  useAdvCampaignStats,
  useAdvertiser,
  useAdvertiserAction,
  useAdvertisers,
  useSaveAdProductCategory,
} from '@/features/advertising/api';
import {
  addDays,
  AdPaymentList,
  AdvCampaignSummary,
  AdvStatsPanel,
  DateRangeInputs,
  InventoryGrid,
  placementName,
  todayIst,
} from '@/features/advertising/components';
import { ActionError, ReasonDialog } from '@/features/allocation/components';
import { Detail } from '@/features/demand/components';
import { formatDate, formatDateTime, formatMobile, formatMoney, humanize } from '@/lib/format';
import { AD_BASE, BackLink } from './shared';

/** Staff side of the advertiser marketplace (DEVELOPMENT_PLAN Phase 8b, SRS §17). */

const ADVERTISERS = `${AD_BASE}/advertisers`;
const BOOKINGS = `${AD_BASE}/bookings`;

function SearchBox({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (v: string | undefined) => void;
  label: string;
}) {
  return (
    <div className="relative sm:w-64">
      <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" aria-hidden />
      <Input
        aria-label={label}
        placeholder={label}
        className="pl-8"
        defaultValue={value}
        onKeyDown={(e) => {
          if (e.key === 'Enter') onChange((e.target as HTMLInputElement).value.trim() || undefined);
        }}
        onBlur={(e) => onChange(e.target.value.trim() || undefined)}
      />
    </div>
  );
}

/* ================================================================ advertisers (FR-ADV-02) */

const advertiserColumns: ColumnDef<AdvertiserView, unknown>[] = [
  {
    id: 'name',
    header: 'Advertiser',
    cell: ({ row }) => (
      <div>
        <Link className="font-medium underline" to={`${ADVERTISERS}/${row.original.id}`}>
          {row.original.brandName}
        </Link>
        <p className="text-xs text-muted-foreground">
          {row.original.advertiserNo} · {row.original.companyName}
        </p>
      </div>
    ),
  },
  {
    id: 'contact',
    header: 'Contact',
    cell: ({ row }) => (
      <div className="text-sm">
        {row.original.contactPerson}
        <p className="text-xs text-muted-foreground">{row.original.email}</p>
      </div>
    ),
  },
  { id: 'cats', header: 'Sells', cell: ({ row }) => row.original.categories.map((c) => c.name).join(', ') },
  { id: 'joined', header: 'Registered', cell: ({ row }) => formatDate(row.original.createdAt) },
  { id: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
];

export function AdvertisersPage() {
  const { page, pageSize, filters, setPage, setFilter } = useListParams(['status', 'search'] as const);
  const list = useAdvertisers({ page, pageSize, ...filters });
  return (
    <>
      <PageHeader
        title="Advertisers"
        description="Businesses that registered to advertise. Approve them before they can send campaigns."
        actions={
          <Button asChild variant="outline">
            <Link to={`${AD_BASE}/product-categories`}>Product categories</Link>
          </Button>
        }
      />
      <DataTable
        columns={advertiserColumns}
        data={list.data?.items}
        meta={list.data?.meta}
        isLoading={list.isLoading}
        onPageChange={setPage}
        emptyTitle="No advertisers"
        emptyDescription="Advertisers appear here when they register from the Advertise With Us page."
        toolbar={
          <>
            <SearchBox
              value={filters.search ?? ''}
              onChange={(v) => setFilter('search', v)}
              label="Search name or number"
            />
            <Select
              value={filters.status ?? ''}
              onChange={(e) => setFilter('status', e.target.value || undefined)}
              className="sm:w-44"
              aria-label="Status"
            >
              <option value="">All statuses</option>
              {ADVERTISER_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {humanize(s)}
                </option>
              ))}
            </Select>
          </>
        }
      />
    </>
  );
}

const ACTIONS_FOR: Record<AdvertiserView['status'], AdvertiserAction[]> = {
  PENDING: ['approve', 'reject'],
  REJECTED: [], // the advertiser re-applies by saving the profile
  APPROVED: ['suspend'],
  ACTIVE: ['suspend'],
  SUSPENDED: ['reactivate'],
};

export function AdvertiserDetailPage() {
  const { id = '' } = useParams();
  const a = useAdvertiser(id);
  const act = useAdvertiserAction(id);
  const canReview = useCan('advertiser.review');
  const toast = useToast();
  const [reasonFor, setReasonFor] = useState<'reject' | 'suspend' | null>(null);
  const campaigns = useAdminAdvCampaigns({ page: 1, pageSize: 50, advertiserId: id });
  if (a.isLoading) return <Skeleton className="h-96 w-full" />;
  if (!a.data) return <ActionError error={a.error} />;
  const v = a.data;
  const run = (action: AdvertiserAction, reason?: string) =>
    act
      .mutateAsync({ action, ...(reason ? { reason } : {}) })
      .then(() => toast({ title: `Advertiser ${humanize(action).toLowerCase()}d`, tone: 'success' }));
  return (
    <>
      <BackLink to={ADVERTISERS} label="Advertisers" />
      <PageHeader
        title={v.brandName}
        description={
          <span className="flex flex-wrap items-center gap-2">
            {v.advertiserNo} <StatusBadge status={v.status} />
          </span>
        }
        actions={
          canReview &&
          ACTIONS_FOR[v.status].map((action) =>
            action === 'reject' || action === 'suspend' ? (
              <Button key={action} variant="outline" onClick={() => setReasonFor(action)}>
                {action === 'reject' ? <X aria-hidden /> : <ShieldOff aria-hidden />} {humanize(action)}
              </Button>
            ) : (
              <Button key={action} loading={act.isPending} onClick={() => void run(action)}>
                {action === 'approve' ? <Check aria-hidden /> : <RotateCcw aria-hidden />} {humanize(action)}
              </Button>
            ),
          )
        }
      />
      <ActionError error={act.error} onReload={() => void a.refetch()} />
      {v.statusReason && (
        <Alert tone="warning" className="mb-4">
          {v.statusReason}
        </Alert>
      )}
      <Card>
        <CardContent className="pt-6">
          <dl className="grid gap-4 sm:grid-cols-3">
            <Detail label="Registered name">{v.companyName}</Detail>
            <Detail label="Contact">
              {v.contactPerson}
              {v.designation ? `, ${v.designation}` : ''}
            </Detail>
            <Detail label="Mobile">{v.mobile ? formatMobile(v.mobile) : '—'}</Detail>
            <Detail label="Email">{v.email}</Detail>
            <Detail label="Website">
              {v.website ? (
                <a className="underline" href={v.website} target="_blank" rel="noreferrer noopener">
                  {v.website}
                </a>
              ) : (
                '—'
              )}
            </Detail>
            <Detail label="GSTIN">{v.gstin ?? '—'}</Detail>
            <Detail label="Address">
              {v.address.line1}, {v.address.city}, {v.address.state} {v.address.pincode}
            </Detail>
            <Detail label="Sells">{v.categories.map((c) => c.name).join(', ')}</Detail>
            <Detail label="Registered">{formatDateTime(v.createdAt)}</Detail>
            <div className="sm:col-span-3">
              <Detail label="About">{v.description}</Detail>
            </div>
          </dl>
        </CardContent>
      </Card>
      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-base">Campaigns</CardTitle>
        </CardHeader>
        <CardContent>
          {(campaigns.data?.items ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No campaigns yet.</p>
          ) : (
            <ul className="divide-y">
              {campaigns.data!.items.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                  <Link className="underline" to={`${BOOKINGS}/${c.id}`}>
                    {c.campaignNo} · {c.name}
                  </Link>
                  <StatusBadge status={c.status} />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      <ReasonDialog
        open={reasonFor !== null}
        onOpenChange={(o) => !o && setReasonFor(null)}
        title={reasonFor === 'reject' ? 'Reject this advertiser?' : 'Suspend this advertiser?'}
        confirmLabel={reasonFor === 'reject' ? 'Reject' : 'Suspend'}
        label="Reason (shown to the advertiser)"
        onConfirm={(reason) => run(reasonFor!, reason)}
      />
    </>
  );
}

/* ================================================================ product categories */

export function AdProductCategoriesPage() {
  const list = useAdProductCategories();
  const canEdit = useCan('advertiser.review');
  const [editing, setEditing] = useState<AdProductCategoryView | 'new' | null>(null);
  return (
    <>
      <BackLink to={ADVERTISERS} label="Advertisers" />
      <PageHeader
        title="Product categories"
        description="What advertisers say they sell. Shown on the registration form."
        actions={
          canEdit && (
            <Button onClick={() => setEditing('new')}>
              <Plus aria-hidden /> Add category
            </Button>
          )
        }
      />
      <Card>
        <CardContent className="pt-6">
          {list.isLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : (
            <ul className="divide-y">
              {(list.data ?? []).map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                  <span className="min-w-0">
                    <span className="mr-2 font-medium">{c.name}</span>
                    <span className="block break-words text-xs text-muted-foreground sm:inline">
                      {c.code}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <StatusBadge status={c.active ? 'ACTIVE' : 'INACTIVE'} />
                    {canEdit && (
                      <Button size="sm" variant="ghost" onClick={() => setEditing(c)}>
                        Edit
                      </Button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      {editing && (
        <CategoryDialog category={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />
      )}
    </>
  );
}

function CategoryDialog({
  category,
  onClose,
}: {
  category: AdProductCategoryView | null;
  onClose: () => void;
}) {
  const save = useSaveAdProductCategory();
  const [name, setName] = useState(category?.name ?? '');
  const [active, setActive] = useState(category?.active ?? true);
  const [sortOrder, setSortOrder] = useState(String(category?.sortOrder ?? 0));
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const check = adProductCategoryInputSchema.safeParse({ name, active, sortOrder: Number(sortOrder) || 0 });
    if (!check.success) return setError(check.error.issues[0]?.message ?? 'Check the details');
    setError(null);
    await save.mutateAsync({ id: category?.id, input: check.data });
    onClose();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <form onSubmit={submit} noValidate>
          <DialogHeader>
            <DialogTitle>{category ? 'Edit category' : 'Add category'}</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-4 py-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cat-name">Name</Label>
              <Input id="cat-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cat-sort">Order</Label>
              <Input
                id="cat-sort"
                type="number"
                min={0}
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value)}
              />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={active} onChange={(e) => setActive(e.target.checked)} /> Shown to advertisers
            </label>
            {error && <Alert>{error}</Alert>}
            <ActionError error={save.error} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={save.isPending}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ================================================================ campaign review (FR-CAMP-02/03) */

const bookingColumns: ColumnDef<AdvCampaignView, unknown>[] = [
  {
    id: 'name',
    header: 'Campaign',
    cell: ({ row }) => (
      <div>
        <Link className="font-medium underline" to={`${BOOKINGS}/${row.original.id}`}>
          {row.original.name}
        </Link>
        <p className="text-xs text-muted-foreground">
          {row.original.campaignNo} · {row.original.advertiserName}
        </p>
      </div>
    ),
  },
  {
    id: 'dates',
    header: 'Dates',
    cell: ({ row }) => `${formatDate(row.original.startDate)} – ${formatDate(row.original.endDate)}`,
  },
  {
    id: 'where',
    header: 'Placements',
    cell: ({ row }) => row.original.placementIds.map(placementName).join(', '),
  },
  { id: 'pkg', header: 'Package', cell: ({ row }) => row.original.package.name },
  {
    id: 'total',
    header: 'Total',
    cell: ({ row }) => (
      <span className="tabular-nums">
        {row.original.price ? formatMoney(row.original.price.totalPaise) : '—'}
      </span>
    ),
  },
  { id: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
];

export function AdvBookingsPage() {
  const { page, pageSize, filters, setPage, setFilter } = useListParams(['status', 'search'] as const);
  const list = useAdminAdvCampaigns({ page, pageSize, ...filters });
  return (
    <>
      <PageHeader
        title="Advertiser campaigns"
        description="Campaigns booked by advertisers. Review new ones; paid ones run on the ad engine."
        actions={
          <Button asChild variant="outline">
            <Link to={`${AD_BASE}/inventory`}>Inventory</Link>
          </Button>
        }
      />
      <DataTable
        columns={bookingColumns}
        data={list.data?.items}
        meta={list.data?.meta}
        isLoading={list.isLoading}
        onPageChange={setPage}
        emptyTitle="No campaigns"
        toolbar={
          <>
            <SearchBox
              value={filters.search ?? ''}
              onChange={(v) => setFilter('search', v)}
              label="Search name or number"
            />
            <Select
              value={filters.status ?? ''}
              onChange={(e) => setFilter('status', e.target.value || undefined)}
              className="sm:w-48"
              aria-label="Status"
            >
              <option value="">All statuses</option>
              {ADV_CAMPAIGN_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {humanize(s)}
                </option>
              ))}
            </Select>
          </>
        }
      />
    </>
  );
}

type NoteAction = 'request_changes' | 'reject' | 'stop';
const NOTE_TITLES: Record<NoteAction, string> = {
  request_changes: 'Ask the advertiser for changes',
  reject: 'Reject this campaign',
  stop: 'Stop this campaign',
};

export function AdvBookingPage() {
  const { id = '' } = useParams();
  const c = useAdminAdvCampaign(id);
  const act = useAdminAdvCampaignAction(id);
  const canApprove = useCan('ad.approve');
  const canPublish = useCan('ad.publish');
  const toast = useToast();
  const [noteFor, setNoteFor] = useState<NoteAction | null>(null);
  const paid = !!c.data?.paidAt;
  const stats = useAdvCampaignStats('admin', paid ? id : undefined);
  const payments = useAdvCampaignPayments('admin', id);
  if (c.isLoading) return <Skeleton className="h-96 w-full" />;
  if (!c.data) return <ActionError error={c.error} />;
  const v = c.data;
  const run = (input: AdvCampaignAdminActionInput) =>
    act.mutateAsync(input).then(() => toast({ title: 'Campaign updated', tone: 'success' }));
  const inReview = v.status === 'SUBMITTED' || v.status === 'UNDER_REVIEW';
  const rejectable = [
    'SUBMITTED',
    'UNDER_REVIEW',
    'CHANGES_REQUIRED',
    'APPROVED',
    'PAYMENT_PENDING',
  ].includes(v.status);
  return (
    <>
      <BackLink to={BOOKINGS} label="Advertiser campaigns" />
      <PageHeader
        title={v.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            {v.campaignNo} ·{' '}
            <Link className="underline" to={`${ADVERTISERS}/${v.advertiserId}`}>
              {v.advertiserName}
            </Link>
            <StatusBadge status={v.status} />
          </span>
        }
        actions={
          <>
            {canApprove && v.status === 'SUBMITTED' && (
              <Button
                variant="outline"
                loading={act.isPending}
                onClick={() => void run({ action: 'start_review' })}
              >
                Start review
              </Button>
            )}
            {canApprove && inReview && (
              <>
                <Button loading={act.isPending} onClick={() => void run({ action: 'approve' })}>
                  <Check aria-hidden /> Approve
                </Button>
                <Button variant="outline" onClick={() => setNoteFor('request_changes')}>
                  Ask for changes
                </Button>
              </>
            )}
            {canApprove && rejectable && (
              <Button variant="ghost" onClick={() => setNoteFor('reject')}>
                <X aria-hidden /> Reject
              </Button>
            )}
            {canPublish && (v.status === 'ACTIVE' || v.status === 'SCHEDULED') && (
              <Button variant="outline" loading={act.isPending} onClick={() => void run({ action: 'pause' })}>
                <Pause aria-hidden /> Pause
              </Button>
            )}
            {canPublish && v.status === 'PAUSED' && (
              <Button
                variant="outline"
                loading={act.isPending}
                onClick={() => void run({ action: 'resume' })}
              >
                <Play aria-hidden /> Resume
              </Button>
            )}
            {canPublish && ['ACTIVE', 'SCHEDULED', 'PAUSED'].includes(v.status) && (
              <Button variant="ghost" onClick={() => setNoteFor('stop')}>
                <CircleStop aria-hidden /> Stop
              </Button>
            )}
          </>
        }
      />
      <ActionError error={act.error} onReload={() => void c.refetch()} />
      {v.adCampaignId && (
        <p className="mb-4 text-sm">
          Runs on the ad engine as{' '}
          <Link className="underline" to={`${AD_BASE}/campaigns/${v.adCampaignId}`}>
            this campaign
          </Link>
          .
        </p>
      )}
      <AdvCampaignSummary c={v} />
      {paid && stats.data && (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle className="text-base">Performance</CardTitle>
          </CardHeader>
          <CardContent>
            <AdvStatsPanel stats={stats.data} />
          </CardContent>
        </Card>
      )}
      {payments.data && payments.data.length > 0 && (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle className="text-base">Payments</CardTitle>
          </CardHeader>
          <CardContent>
            <AdPaymentList payments={payments.data} />
          </CardContent>
        </Card>
      )}
      <ReasonDialog
        open={noteFor !== null}
        onOpenChange={(o) => !o && setNoteFor(null)}
        title={noteFor ? NOTE_TITLES[noteFor] : ''}
        confirmLabel={noteFor === 'request_changes' ? 'Send' : noteFor === 'stop' ? 'Stop' : 'Reject'}
        label="Note for the advertiser"
        onConfirm={(note) => run({ action: noteFor!, note })}
      />
    </>
  );
}

/* ================================================================ inventory (FR-ADS-01..03) */

export function AdInventoryPage() {
  const [range, setRange] = useState(() => ({ from: todayIst(), to: addDays(todayIst(), 13) }));
  const [exclusive, setExclusive] = useState(false);
  const inv = useAdInventory('admin', { ...range, exclusive });
  return (
    <>
      <BackLink to={BOOKINGS} label="Advertiser campaigns" />
      <PageHeader
        title="Inventory"
        description="Advertiser bookings still free per placement and day. Set the daily limit on each placement."
      />
      <Card>
        <CardContent className="flex flex-col gap-4 pt-6">
          <div className="flex flex-wrap items-end gap-4">
            <DateRangeInputs from={range.from} to={range.to} onChange={setRange} />
            <label className="flex items-center gap-2 pb-2 text-sm">
              <Checkbox checked={exclusive} onChange={(e) => setExclusive(e.target.checked)} /> Exclusive
              bookings
            </label>
          </div>
          <ActionError error={inv.error} />
          {inv.isLoading ? (
            <Skeleton className="h-48 w-full" />
          ) : (
            inv.data && <InventoryGrid rows={inv.data} />
          )}
        </CardContent>
      </Card>
    </>
  );
}

/* ================================================================ payments and refunds */

export function AdPaymentsPage() {
  const { page, pageSize, filters, setPage, setFilter } = useListParams(['status', 'tab'] as const);
  const tab = filters.tab === 'refunds' ? 'refunds' : 'payments';
  return (
    <>
      <PageHeader title="Advertising payments" description="Advertiser payments, GST invoices and refunds." />
      <div role="tablist" className="mb-4 flex gap-2">
        {(['payments', 'refunds'] as const).map((t) => (
          <Button
            key={t}
            role="tab"
            aria-selected={tab === t}
            variant={tab === t ? 'default' : 'outline'}
            size="sm"
            onClick={() => {
              setFilter('status', undefined);
              setFilter('tab', t === 'payments' ? undefined : t);
            }}
          >
            {humanize(t)}
          </Button>
        ))}
      </div>
      {tab === 'payments' ? (
        <PaymentsTab
          page={page}
          pageSize={pageSize}
          status={filters.status}
          setPage={setPage}
          setStatus={(s) => setFilter('status', s)}
        />
      ) : (
        <RefundsTab
          page={page}
          pageSize={pageSize}
          status={filters.status}
          setPage={setPage}
          setStatus={(s) => setFilter('status', s)}
        />
      )}
    </>
  );
}

interface TabProps {
  page: number;
  pageSize: number;
  status?: string;
  setPage: (p: number) => void;
  setStatus: (s: string | undefined) => void;
}

/** Payments not yet settled: Razorpay may hold a captured payment whose webhook never arrived. */
const UNSETTLED: readonly AdPaymentStatus[] = ['CREATED', 'PENDING_CONFIRMATION', 'FAILED'];

const CHECK_MESSAGES: Record<
  AdPaymentCheckOutcome,
  (
    paymentNo: string,
    statuses: string[],
  ) => { title: string; description?: string; tone: 'success' | 'warning' | 'info' }
> = {
  SETTLED: (no) => ({
    title: `${no} is paid`,
    description: 'Razorpay confirmed the payment. The invoice is issued and the campaign is booked.',
    tone: 'success',
  }),
  NOT_CAPTURED: (no, statuses) => ({
    title: `${no} is not paid at Razorpay yet`,
    description: statuses.length
      ? `Razorpay reports: ${statuses.map(humanize).join(', ')}.`
      : 'Razorpay has no payment for this order.',
    tone: 'info',
  }),
  AMOUNT_MISMATCH: (no) => ({
    title: `${no} needs checking`,
    description:
      'Razorpay captured a different amount, so it was not settled. It is flagged for reconciliation.',
    tone: 'warning',
  }),
  ALREADY_FINAL: (no) => ({ title: `${no} was already settled`, tone: 'info' }),
};

function PaymentsTab({ page, pageSize, status, setPage, setStatus }: TabProps) {
  const list = useAdPayments({ page, pageSize, ...(status ? { status } : {}) });
  const canRefund = useCan('refund.request');
  const canCheck = useCan('payment.verify');
  const checkGateway = useCheckAdPaymentWithGateway();
  const toast = useToast();
  const [refunding, setRefunding] = useState<AdPaymentView | null>(null);
  const runCheck = (p: AdPaymentView) =>
    checkGateway.mutate(p.id, {
      onSuccess: (r) => toast(CHECK_MESSAGES[r.outcome](p.paymentNo, r.gatewayStatuses)),
    });
  const columns: ColumnDef<AdPaymentView, unknown>[] = [
    {
      id: 'no',
      header: 'Payment',
      cell: ({ row }) => (
        <div>
          <p className="font-medium">{row.original.paymentNo}</p>
          <p className="text-xs text-muted-foreground">
            {formatDateTime(row.original.paidAt ?? row.original.createdAt)}
          </p>
        </div>
      ),
    },
    {
      id: 'who',
      header: 'Advertiser / campaign',
      cell: ({ row }) => (
        <div className="text-sm">
          {row.original.advertiserName}
          <Link className="block text-xs underline" to={`${BOOKINGS}/${row.original.campaignId}`}>
            {row.original.campaignNo}
          </Link>
        </div>
      ),
    },
    {
      id: 'amount',
      header: 'Amount',
      cell: ({ row }) => (
        <span className="tabular-nums">
          {formatMoney(row.original.amountPaise)}
          {row.original.refundedPaise > 0 && (
            <span className="block text-xs text-muted-foreground">
              {formatMoney(row.original.refundedPaise)} refunded
            </span>
          )}
        </span>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      cell: ({ row }) => (
        <span className="flex flex-wrap gap-1">
          <StatusBadge status={row.original.status} />
          {row.original.needsRefund && <StatusBadge status="NEEDS_REFUND" label="Needs refund" />}
        </span>
      ),
    },
    {
      id: 'actions',
      header: '',
      cell: ({ row }) => {
        const p = row.original;
        const refundable =
          (p.status === 'SUCCESS' || p.status === 'PARTIALLY_REFUNDED') && p.amountPaise > p.refundedPaise;
        return (
          <span className="flex justify-end gap-1">
            {p.invoiceId && p.invoiceNo && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => openAdInvoicePdf({ id: p.invoiceId!, invoiceNo: p.invoiceNo! }, 'admin')}
              >
                <FileText aria-hidden /> Invoice
              </Button>
            )}
            {canCheck && UNSETTLED.includes(p.status) && (
              <Button
                size="sm"
                variant="outline"
                loading={checkGateway.isPending && checkGateway.variables === p.id}
                onClick={() => runCheck(p)}
              >
                <RefreshCw aria-hidden /> Check with Razorpay
              </Button>
            )}
            {canRefund && refundable && (
              <Button size="sm" variant="outline" onClick={() => setRefunding(p)}>
                Refund
              </Button>
            )}
          </span>
        );
      },
    },
  ];
  return (
    <>
      <ActionError error={checkGateway.error} />
      <DataTable
        columns={columns}
        data={list.data?.items}
        meta={list.data?.meta}
        isLoading={list.isLoading}
        onPageChange={setPage}
        emptyTitle="No advertising payments"
        toolbar={
          <Select
            value={status ?? ''}
            onChange={(e) => setStatus(e.target.value || undefined)}
            className="sm:w-48"
            aria-label="Status"
          >
            <option value="">All statuses</option>
            {AD_PAYMENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {humanize(s)}
              </option>
            ))}
          </Select>
        }
      />
      {refunding && <RefundDialog payment={refunding} onClose={() => setRefunding(null)} />}
    </>
  );
}

function RefundDialog({ payment, onClose }: { payment: AdPaymentView; onClose: () => void }) {
  const { request } = useAdRefundActions();
  const earlier = useAdPaymentRefunds(payment.id);
  const max = payment.amountPaise - payment.refundedPaise;
  const [amount, setAmount] = useState<number | null>(max);
  const [reason, setReason] = useState(payment.needsRefund ? 'Paid after the reservation lapsed' : '');
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const check = adRefundRequestSchema.safeParse({ amountPaise: amount ?? 0, reason });
    if (!check.success) return setError(check.error.issues[0]?.message ?? 'Check the details');
    if (check.data.amountPaise > max) return setError(`At most ${formatMoney(max)} can be refunded.`);
    setError(null);
    await request.mutateAsync({ paymentId: payment.id, input: check.data });
    toast({ title: 'Refund requested', description: 'A second person must approve it.', tone: 'success' });
    onClose();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <form onSubmit={submit} noValidate>
          <DialogHeader>
            <DialogTitle>Refund {payment.paymentNo}</DialogTitle>
            <DialogDescription>
              {payment.advertiserName} · paid {formatMoney(payment.amountPaise)}. Another person approves the
              refund before it is sent.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4 py-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="rf-amount">Amount</Label>
              <MoneyInput id="rf-amount" value={amount} onChange={setAmount} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="rf-reason">Reason</Label>
              <Textarea id="rf-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
            </div>
            {(earlier.data ?? []).length > 0 && (
              <ul className="text-xs text-muted-foreground">
                {earlier.data!.map((r) => (
                  <li key={r.id}>
                    {r.refundNo}: {formatMoney(r.amountPaise)} · {humanize(r.status)}
                  </li>
                ))}
              </ul>
            )}
            {error && <Alert>{error}</Alert>}
            <ActionError error={request.error} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={request.isPending}>
              Request refund
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RefundsTab({ page, pageSize, status, setPage, setStatus }: TabProps) {
  const list = useAdRefunds({ page, pageSize, ...(status ? { status } : {}) });
  const canApprove = useCan('refund.approve');
  const { approve, reject } = useAdRefundActions();
  const [approving, setApproving] = useState<AdRefundView | null>(null);
  const [rejecting, setRejecting] = useState<AdRefundView | null>(null);
  const columns: ColumnDef<AdRefundView, unknown>[] = [
    {
      id: 'no',
      header: 'Refund',
      cell: ({ row }) => (
        <div>
          <p className="font-medium">{row.original.refundNo}</p>
          <p className="text-xs text-muted-foreground">{formatDateTime(row.original.createdAt)}</p>
        </div>
      ),
    },
    {
      id: 'who',
      header: 'Advertiser',
      cell: ({ row }) => (
        <div className="text-sm">
          {row.original.advertiserName}
          <p className="text-xs text-muted-foreground">
            {row.original.paymentNo} · {row.original.campaignNo}
          </p>
        </div>
      ),
    },
    {
      id: 'amount',
      header: 'Amount',
      cell: ({ row }) => <span className="tabular-nums">{formatMoney(row.original.amountPaise)}</span>,
    },
    {
      id: 'reason',
      header: 'Reason',
      cell: ({ row }) => (
        <div className="max-w-xs text-sm">
          {row.original.reason}
          {row.original.rejectionReason && (
            <p className="text-xs text-destructive">Rejected: {row.original.rejectionReason}</p>
          )}
        </div>
      ),
    },
    { id: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: 'actions',
      header: '',
      cell: ({ row }) =>
        canApprove && row.original.status === 'REQUESTED' ? (
          <span className="flex justify-end gap-1">
            <Button size="sm" onClick={() => setApproving(row.original)}>
              Approve
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setRejecting(row.original)}>
              Reject
            </Button>
          </span>
        ) : null,
    },
  ];
  return (
    <>
      <ActionError error={approve.error ?? reject.error} />
      <DataTable
        columns={columns}
        data={list.data?.items}
        meta={list.data?.meta}
        isLoading={list.isLoading}
        onPageChange={setPage}
        emptyTitle="No refunds"
        toolbar={
          <Select
            value={status ?? ''}
            onChange={(e) => setStatus(e.target.value || undefined)}
            className="sm:w-48"
            aria-label="Status"
          >
            <option value="">All statuses</option>
            {AD_REFUND_STATUSES.map((s) => (
              <option key={s} value={s}>
                {humanize(s)}
              </option>
            ))}
          </Select>
        }
      />
      <ConfirmDialog
        open={approving !== null}
        onOpenChange={(o) => !o && setApproving(null)}
        title={
          approving ? `Send ${formatMoney(approving.amountPaise)} back to ${approving.advertiserName}?` : ''
        }
        description="The refund is sent through the payment gateway. You cannot approve a refund you requested yourself."
        confirmLabel="Approve refund"
        onConfirm={async () => {
          await approve.mutateAsync(approving!.id);
          setApproving(null);
        }}
      />
      <ReasonDialog
        open={rejecting !== null}
        onOpenChange={(o) => !o && setRejecting(null)}
        title="Reject this refund?"
        confirmLabel="Reject"
        onConfirm={(reason) => reject.mutateAsync({ id: rejecting!.id, reason })}
      />
    </>
  );
}

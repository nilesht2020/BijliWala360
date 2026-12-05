import { zodResolver } from '@hookform/resolvers/zod';
import type { ColumnDef } from '@tanstack/react-table';
import {
  ArrowLeft,
  CreditCard,
  FileText,
  Megaphone,
  Pause,
  Pencil,
  Play,
  Plus,
  Send,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { useForm, type Resolver } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ADV_CAMPAIGN_EDITABLE,
  ADV_CAMPAIGN_PAYABLE,
  ADV_CAMPAIGN_STATUSES,
  ADVERTISER_CAN_SUBMIT,
  APP_NAME,
  advertiserProfileSchema,
  type AdvCampaignView,
  type AdvertiserProfileInput,
  type AdvertiserView,
  type AdPaymentView,
} from '@bijliwala/contracts';
import { useAuth, useCan } from '@/app/auth';
import { StatTile, formatCount } from '@/components/charts/charts';
import { DataTable, useListParams } from '@/components/data-table/data-table';
import { applyServerErrors, FormField } from '@/components/forms/form-field';
import { ConfirmDialog } from '@/components/layout/confirm-dialog';
import { EmptyState, PageHeader, StatusBadge } from '@/components/layout/page-parts';
import { Button } from '@/components/ui/button';
import {
  Alert,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  Input,
  Select,
  Skeleton,
  Textarea,
} from '@/components/ui/primitives';
import { useToast } from '@/components/ui/toast';
import {
  openAdInvoicePdf,
  useAdvCampaignOwnerActions,
  useAdvCampaignPayments,
  useAdvCampaignStats,
  useAdvertiserCategories,
  useAdvertiserDashboard,
  useAdvertiserProfile,
  useMyAdInvoices,
  useMyAdPayments,
  useMyAdvCampaign,
  useMyAdvCampaigns,
  usePayAdvCampaign,
  useSaveAdvertiserProfile,
} from '@/features/advertising/api';
import {
  AdPaymentList,
  AdvCampaignSummary,
  AdvStatsPanel,
  placementName,
} from '@/features/advertising/components';
import { ActionError } from '@/features/allocation/components';
import { GstAddressFields } from '@/features/demand/components';
import { toApiError } from '@/lib/api-client';
import { formatDate, formatDateTime, formatMoney, humanize } from '@/lib/format';

export { AdvCampaignFormPage } from './campaign-form';

/* ================================================================ profile */

const EMPTY_PROFILE: AdvertiserProfileInput = {
  companyName: '',
  brandName: '',
  contactPerson: '',
  email: '',
  address: { line1: '', city: '', state: '', stateCode: '', pincode: '', country: 'IN' },
  categoryIds: [],
  description: '',
};

function toInput(a: AdvertiserView): AdvertiserProfileInput {
  return {
    companyName: a.companyName,
    brandName: a.brandName,
    contactPerson: a.contactPerson,
    ...(a.designation ? { designation: a.designation } : {}),
    email: a.email,
    ...(a.website ? { website: a.website } : {}),
    ...(a.gstin ? { gstin: a.gstin } : {}),
    address: a.address,
    categoryIds: a.categories.map((c) => c.id),
    description: a.description,
    ...(a.logoAssetId ? { logoAssetId: a.logoAssetId } : {}),
  };
}

/** Optional text inputs send `undefined` rather than an empty string. */
const optional = (v: string) => (v.trim() ? v : undefined);

/** Business profile, used for registration (FR-ADV-01) and later edits. */
function ProfileForm({ advertiser }: { advertiser: AdvertiserView | null }) {
  const { refreshUser } = useAuth();
  const toast = useToast();
  const canEdit = useCan('advertiser.manage');
  const mode = advertiser ? 'update' : 'register';
  const save = useSaveAdvertiserProfile(mode, refreshUser);
  const categories = useAdvertiserCategories();
  const form = useForm<AdvertiserProfileInput>({
    resolver: zodResolver(advertiserProfileSchema) as unknown as Resolver<AdvertiserProfileInput>,
    defaultValues: advertiser ? toInput(advertiser) : EMPTY_PROFILE,
  });
  const readOnly = mode === 'update' && !canEdit;
  const legalLocked = !!advertiser && advertiser.status !== 'PENDING' && advertiser.status !== 'REJECTED';
  const error = save.error ? toApiError(save.error) : null;
  const chosen = form.watch('categoryIds');
  return (
    <form
      noValidate
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={form.handleSubmit((v) =>
        save.mutate(v, {
          onSuccess: () =>
            toast({
              title: mode === 'register' ? 'Registration sent' : 'Profile saved',
              ...(mode === 'register' ? { description: 'Our team will review your business shortly.' } : {}),
              tone: 'success',
            }),
          onError: (e) => applyServerErrors(e, form.setError),
        }),
      )}
    >
      <fieldset disabled={readOnly} className="contents">
        <FormField
          control={form.control}
          name="companyName"
          label="Registered business name"
          required
          hint={legalLocked ? 'Locked after approval. Ask our team to change it.' : undefined}
          render={(f, a) => <Input {...a} {...f} readOnly={legalLocked} />}
        />
        <FormField
          control={form.control}
          name="brandName"
          label="Brand name"
          required
          render={(f, a) => <Input {...a} {...f} />}
        />
        <FormField
          control={form.control}
          name="contactPerson"
          label="Contact person"
          required
          render={(f, a) => <Input {...a} {...f} />}
        />
        <FormField
          control={form.control}
          name="designation"
          label="Designation"
          render={(f, a) => (
            <Input
              {...a}
              {...f}
              value={f.value ?? ''}
              onChange={(e) => f.onChange(optional(e.target.value))}
            />
          )}
        />
        <FormField
          control={form.control}
          name="email"
          label="Email"
          required
          render={(f, a) => <Input {...a} {...f} type="email" />}
        />
        <FormField
          control={form.control}
          name="website"
          label="Website"
          render={(f, a) => (
            <Input
              {...a}
              {...f}
              type="url"
              placeholder="https://"
              value={f.value ?? ''}
              onChange={(e) => f.onChange(optional(e.target.value))}
            />
          )}
        />
        <FormField
          control={form.control}
          name="gstin"
          label="GSTIN"
          hint="Needed for a GST invoice with your GSTIN on it."
          render={(f, a) => (
            <Input
              {...a}
              {...f}
              value={f.value ?? ''}
              onChange={(e) => f.onChange(optional(e.target.value.toUpperCase()))}
              maxLength={15}
              readOnly={legalLocked && !!advertiser?.gstin}
            />
          )}
        />
        <div className="hidden sm:block" />
        <GstAddressFields
          control={form.control}
          prefix="address"
          label="Business address"
          setValue={(n, v) => form.setValue(n, v)}
        />
        <fieldset className="sm:col-span-2">
          <legend className="mb-1.5 text-sm font-medium">
            What do you sell?<span className="ml-0.5 text-destructive">*</span>
          </legend>
          {categories.isLoading ? (
            <Skeleton className="h-10 w-full" />
          ) : (
            <div className="grid gap-2 sm:grid-cols-3">
              {(categories.data ?? []).map((c) => (
                <label key={c.id} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={chosen.includes(c.id)}
                    onChange={(e) =>
                      form.setValue(
                        'categoryIds',
                        e.target.checked ? [...chosen, c.id] : chosen.filter((x) => x !== c.id),
                        { shouldValidate: form.formState.isSubmitted },
                      )
                    }
                  />
                  {c.name}
                </label>
              ))}
            </div>
          )}
          {form.formState.errors.categoryIds && (
            <p role="alert" className="mt-1 text-xs font-medium text-destructive">
              {form.formState.errors.categoryIds.message}
            </p>
          )}
        </fieldset>
        <FormField
          control={form.control}
          name="description"
          label="About your business"
          required
          className="sm:col-span-2"
          render={(f, a) => <Textarea {...a} {...f} rows={3} maxLength={1000} />}
        />
      </fieldset>
      {error && !(error.status === 400 && error.details.length > 0) && (
        <Alert className="sm:col-span-2">{error.message}</Alert>
      )}
      {!readOnly && (
        <div className="sm:col-span-2">
          <Button type="submit" loading={save.isPending}>
            {mode === 'register' ? 'Send for approval' : 'Save profile'}
          </Button>
        </div>
      )}
    </form>
  );
}

function AdvertiserStatusBanner({ status, reason }: { status: AdvertiserView['status']; reason?: string }) {
  if (status === 'APPROVED' || status === 'ACTIVE') return null;
  const text: Record<string, string> = {
    PENDING:
      'Our team is reviewing your business. You can prepare campaigns meanwhile; you can send them for review once you are approved.',
    REJECTED: 'Your registration was not approved. Update your details and save to ask again.',
    SUSPENDED: 'Your advertiser account is suspended. Your campaigns are not shown.',
  };
  return (
    <Alert tone={status === 'PENDING' ? 'info' : 'danger'} className="mb-4">
      {text[status]}
      {reason && <span className="mt-1 block font-normal">Reason: {reason}</span>}
    </Alert>
  );
}

/* ================================================================ dashboard */

export function AdvertiserHomePage() {
  const profile = useAdvertiserProfile();
  const dash = useAdvertiserDashboard();
  if (profile.isLoading) return <Skeleton className="h-96 w-full" />;
  if (!profile.data)
    return (
      <Card className="mx-auto max-w-3xl">
        <CardHeader>
          <CardTitle>Advertise on {APP_NAME}</CardTitle>
          <CardDescription>
            Tell us about your business. Once our team approves it, you can book ad placements, pay online and
            track how your ads perform.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ProfileForm advertiser={null} />
        </CardContent>
      </Card>
    );
  const a = profile.data;
  const d = dash.data;
  const counts = d?.campaigns ?? {};
  const live = (counts.ACTIVE ?? 0) + (counts.SCHEDULED ?? 0);
  const inReview = (counts.SUBMITTED ?? 0) + (counts.UNDER_REVIEW ?? 0);
  return (
    <>
      <PageHeader
        title={a.brandName}
        description={`${a.advertiserNo} · ${a.companyName}`}
        actions={
          <Button asChild>
            <Link to="/advertiser/campaigns/new">
              <Plus aria-hidden /> New campaign
            </Link>
          </Button>
        }
      />
      <AdvertiserStatusBanner status={a.status} reason={a.statusReason} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Live or scheduled" value={live} />
        <StatTile
          label="In review"
          value={inReview}
          hint={counts.CHANGES_REQUIRED ? `${counts.CHANGES_REQUIRED} need changes` : undefined}
        />
        <StatTile label="Impressions" value={formatCount(d?.totals.impressions ?? 0)} />
        <StatTile label="Spent" value={formatMoney(d?.totals.spendPaise ?? 0)} />
      </div>
      {d && d.awaitingPayment.length > 0 && (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle className="text-base">Waiting for payment</CardTitle>
            <CardDescription>
              Approved campaigns. Pay before the hold ends to keep your placement days.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {d.awaitingPayment.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <div>
                    <Link className="font-medium underline" to={`/advertiser/campaigns/${c.id}`}>
                      {c.name}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {c.campaignNo}
                      {c.paymentDueAt ? ` · held until ${formatDateTime(c.paymentDueAt)}` : ''}
                    </p>
                  </div>
                  <span className="tabular-nums font-medium">{formatMoney(c.totalPaise)}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
      {dash.data && Object.keys(counts).length === 0 && (
        <EmptyState
          className="mt-6"
          icon={Megaphone}
          title="No campaigns yet"
          description="Pick a package, choose where and when your ad shows, upload your banner and send it for review."
          action={
            <Button asChild>
              <Link to="/advertiser/campaigns/new">Create a campaign</Link>
            </Button>
          }
        />
      )}
    </>
  );
}

export function AdvertiserProfilePage() {
  const profile = useAdvertiserProfile();
  if (profile.isLoading) return <Skeleton className="h-96 w-full" />;
  return (
    <>
      <PageHeader
        title="Business profile"
        description={
          profile.data ? `${profile.data.advertiserNo} · ${humanize(profile.data.status)}` : undefined
        }
      />
      {profile.data && (
        <AdvertiserStatusBanner status={profile.data.status} reason={profile.data.statusReason} />
      )}
      <Card>
        <CardContent className="pt-6">
          <ProfileForm advertiser={profile.data ?? null} />
        </CardContent>
      </Card>
    </>
  );
}

/** Pages other than the dashboard need a registered advertiser. */
function NeedsProfile({ children }: { children: JSX.Element }) {
  const profile = useAdvertiserProfile();
  if (profile.isLoading) return <Skeleton className="h-64 w-full" />;
  if (!profile.data)
    return (
      <EmptyState
        icon={Megaphone}
        title="Register your business first"
        description="Your business details are needed before you can book ads."
        action={
          <Button asChild>
            <Link to="/advertiser">Register</Link>
          </Button>
        }
      />
    );
  return children;
}

/* ================================================================ campaigns */

const campaignColumns: ColumnDef<AdvCampaignView, unknown>[] = [
  {
    id: 'name',
    header: 'Campaign',
    cell: ({ row }) => (
      <div>
        <Link className="font-medium underline" to={`/advertiser/campaigns/${row.original.id}`}>
          {row.original.name}
        </Link>
        <p className="text-xs text-muted-foreground">{row.original.campaignNo}</p>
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
  {
    id: 'price',
    header: 'Total',
    cell: ({ row }) => (
      <span className="tabular-nums">
        {row.original.price ? formatMoney(row.original.price.totalPaise) : '—'}
      </span>
    ),
  },
  { id: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
];

export function AdvCampaignsPage() {
  const { page, pageSize, filters, setPage, setFilter } = useListParams(['status'] as const);
  const list = useMyAdvCampaigns({ page, pageSize, ...filters });
  const canManage = useCan('advertiser.campaign.manage');
  return (
    <NeedsProfile>
      <>
        <PageHeader
          title="Campaigns"
          description="Draft, send for review, pay and track your ads."
          actions={
            canManage && (
              <Button asChild>
                <Link to="/advertiser/campaigns/new">
                  <Plus aria-hidden /> New campaign
                </Link>
              </Button>
            )
          }
        />
        <DataTable
          columns={campaignColumns}
          data={list.data?.items}
          meta={list.data?.meta}
          isLoading={list.isLoading}
          onPageChange={setPage}
          emptyTitle="No campaigns"
          emptyDescription="Create a campaign to book your first placement."
          renderMobileCard={(c) => (
            <div className="flex items-start justify-between gap-3">
              <div>
                <Link className="font-medium underline" to={`/advertiser/campaigns/${c.id}`}>
                  {c.name}
                </Link>
                <p className="text-xs text-muted-foreground">
                  {formatDate(c.startDate)} – {formatDate(c.endDate)}
                </p>
              </div>
              <StatusBadge status={c.status} />
            </div>
          )}
          toolbar={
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
          }
        />
      </>
    </NeedsProfile>
  );
}

function CampaignActions({ c, canSubmit }: { c: AdvCampaignView; canSubmit: boolean }) {
  const navigate = useNavigate();
  const toast = useToast();
  const canManage = useCan('advertiser.campaign.manage');
  const canBill = useCan('advertiser.billing');
  const { act, remove } = useAdvCampaignOwnerActions(c.id);
  const pay = usePayAdvCampaign(c.id);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const editable = ADV_CAMPAIGN_EDITABLE.includes(c.status);
  const payable = ADV_CAMPAIGN_PAYABLE.includes(c.status);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {canManage && editable && (
          <>
            <Button asChild variant="outline">
              <Link to={`/advertiser/campaigns/${c.id}/edit`}>
                <Pencil aria-hidden /> Edit
              </Link>
            </Button>
            <Button
              disabled={!canSubmit}
              loading={act.isPending && act.variables === 'submit'}
              onClick={() =>
                act.mutate('submit', {
                  onSuccess: () => toast({ title: 'Sent for review', tone: 'success' }),
                })
              }
            >
              <Send aria-hidden /> Send for review
            </Button>
          </>
        )}
        {canBill && payable && c.price && (
          <Button
            loading={pay.isPending}
            onClick={() =>
              pay.mutate(undefined, {
                onSuccess: (r) =>
                  r === 'paid' &&
                  toast({
                    title: 'Payment received',
                    description:
                      'We are confirming it with the bank. Your campaign is scheduled in a moment.',
                    tone: 'success',
                  }),
              })
            }
          >
            <CreditCard aria-hidden /> Pay {formatMoney(c.price.totalPaise)}
          </Button>
        )}
        {canManage && (c.status === 'ACTIVE' || c.status === 'SCHEDULED') && (
          <Button
            variant="outline"
            loading={act.isPending && act.variables === 'pause'}
            onClick={() => act.mutate('pause')}
          >
            <Pause aria-hidden /> Pause
          </Button>
        )}
        {canManage && c.status === 'PAUSED' && (
          <Button
            variant="outline"
            loading={act.isPending && act.variables === 'resume'}
            onClick={() => act.mutate('resume')}
          >
            <Play aria-hidden /> Resume
          </Button>
        )}
        {canManage && c.status === 'DRAFT' && (
          <Button variant="ghost" onClick={() => setConfirmDelete(true)}>
            <Trash2 aria-hidden /> Delete
          </Button>
        )}
      </div>
      {editable && !canSubmit && (
        <p className="text-xs text-muted-foreground">
          You can send campaigns for review once your business is approved.
        </p>
      )}
      <ActionError error={act.error ?? pay.error ?? remove.error} />
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete this draft?"
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          await remove.mutateAsync();
          navigate('/advertiser/campaigns');
        }}
      />
    </div>
  );
}

export function AdvCampaignPage() {
  const { id } = useParams();
  const c = useMyAdvCampaign(id);
  const profile = useAdvertiserProfile();
  const canBill = useCan('advertiser.billing');
  const paid = !!c.data?.paidAt;
  const stats = useAdvCampaignStats('advertiser', paid ? id : undefined);
  const payments = useAdvCampaignPayments('advertiser', id, canBill);
  if (c.isLoading) return <Skeleton className="h-96 w-full" />;
  if (!c.data) return <ActionError error={c.error} />;
  const v = c.data;
  const canSubmit = !!profile.data && ADVERTISER_CAN_SUBMIT.includes(profile.data.status);
  return (
    <>
      <Link
        to="/advertiser/campaigns"
        className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden /> Campaigns
      </Link>
      <PageHeader
        title={v.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            {v.campaignNo} <StatusBadge status={v.status} />
          </span>
        }
      />
      {v.reviewNote &&
        (v.status === 'CHANGES_REQUIRED' || v.status === 'REJECTED' || v.status === 'EXPIRED') && (
          <Alert tone={v.status === 'CHANGES_REQUIRED' ? 'warning' : 'danger'} className="mb-4">
            {v.status === 'CHANGES_REQUIRED' ? 'Our team asked for changes: ' : ''}
            {v.reviewNote}
          </Alert>
        )}
      <div className="mb-6">
        <CampaignActions c={v} canSubmit={canSubmit} />
      </div>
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
      {canBill && payments.data && payments.data.length > 0 && (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle className="text-base">Payments</CardTitle>
          </CardHeader>
          <CardContent>
            <AdPaymentList
              payments={payments.data}
              actions={(p) =>
                p.invoiceId && p.invoiceNo ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      openAdInvoicePdf({ id: p.invoiceId!, invoiceNo: p.invoiceNo! }, 'advertiser')
                    }
                  >
                    <FileText aria-hidden /> Invoice
                  </Button>
                ) : null
              }
            />
          </CardContent>
        </Card>
      )}
    </>
  );
}

/* ================================================================ billing */

const paymentColumns: ColumnDef<AdPaymentView, unknown>[] = [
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
    id: 'campaign',
    header: 'Campaign',
    cell: ({ row }) => (
      <Link className="underline" to={`/advertiser/campaigns/${row.original.campaignId}`}>
        {row.original.campaignName}
      </Link>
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
  { id: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
];

export function AdvBillingPage() {
  const { page, pageSize, setPage } = useListParams();
  const payments = useMyAdPayments({ page, pageSize });
  const invoices = useMyAdInvoices();
  return (
    <NeedsProfile>
      <>
        <PageHeader title="Billing" description="Your payments and GST invoices for advertising." />
        <DataTable
          columns={paymentColumns}
          data={payments.data?.items}
          meta={payments.data?.meta}
          isLoading={payments.isLoading}
          onPageChange={setPage}
          emptyTitle="No payments yet"
          emptyDescription="Payments appear here once you pay for an approved campaign."
        />
        <Card className="mt-6">
          <CardHeader>
            <CardTitle className="text-base">Invoices</CardTitle>
          </CardHeader>
          <CardContent>
            {invoices.isLoading ? (
              <Skeleton className="h-24 w-full" />
            ) : (invoices.data ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">No invoices yet.</p>
            ) : (
              <ul className="divide-y">
                {invoices.data!.map((inv) => (
                  <li key={inv.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <div>
                      <p className="font-medium">{inv.invoiceNo}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatDate(inv.issueDate)} · {inv.campaignNo}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="tabular-nums">{formatMoney(inv.totalPaise)}</span>
                      <Button size="sm" variant="outline" onClick={() => openAdInvoicePdf(inv, 'advertiser')}>
                        <FileText aria-hidden /> PDF
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </>
    </NeedsProfile>
  );
}

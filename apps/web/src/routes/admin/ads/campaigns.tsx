import type { ColumnDef } from '@tanstack/react-table';
import { BarChart3, CircleStop, Pause, Pencil, Play, Plus, Trash2, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AD_CAMPAIGN_STATUSES,
  adCampaignInputSchema,
  adPackageEstimate,
  type AdPackageEstimate,
  type AdCampaignAction,
  type AdCampaignInput,
  type AdCampaignStatus,
  type AdCampaignView,
} from '@bijliwala/contracts';
import { useCan } from '@/app/auth';
import { DataTable, useListParams } from '@/components/data-table/data-table';
import { ConfirmDialog } from '@/components/layout/confirm-dialog';
import { EmptyState, PageHeader, StatusBadge } from '@/components/layout/page-parts';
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
  useAds,
  useCampaign,
  useCampaignAds,
  useCampaignStatus,
  useCampaigns,
  useDeleteCampaign,
  usePackages,
  useSaveCampaign,
} from '@/features/ads/api';
import { formatDate, formatMoney, humanize } from '@/lib/format';
import { priceLabel } from './packages';
import { PerformancePanel } from './analytics';
import { AD_BASE, BackLink, Detail, errorMessage } from './shared';

const BASE = `${AD_BASE}/campaigns`;

const ACTIONS_BY_STATUS: Record<AdCampaignStatus, AdCampaignAction[]> = {
  DRAFT: ['activate'],
  ACTIVE: ['pause', 'end'],
  PAUSED: ['activate', 'end'],
  ENDED: [],
};
const ACTION_UI: Record<AdCampaignAction, { label: string; icon: typeof Play; done: string }> = {
  activate: { label: 'Activate', icon: Play, done: 'Campaign active' },
  pause: { label: 'Pause', icon: Pause, done: 'Campaign paused — its ads stop showing' },
  end: { label: 'End', icon: CircleStop, done: 'Campaign ended' },
};

const columns: ColumnDef<AdCampaignView, unknown>[] = [
  {
    id: 'name',
    header: 'Campaign',
    cell: ({ row }) => (
      <div>
        <p className="font-medium">{row.original.campaignName}</p>
        <p className="text-xs text-muted-foreground">{row.original.campaignNo}</p>
      </div>
    ),
  },
  {
    id: 'dates',
    header: 'Dates',
    cell: ({ row }) => (
      <span className="text-xs">
        {formatDate(row.original.startDate)} – {formatDate(row.original.endDate)}
      </span>
    ),
  },
  {
    id: 'ads',
    header: 'Ads',
    cell: ({ row }) => `${row.original.adCounts.active} live / ${row.original.adCounts.total}`,
  },
  { id: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
];

/* =============================================================== list */

export function CampaignsPage() {
  const navigate = useNavigate();
  const canManage = useCan('ad.campaign.manage');
  const [creating, setCreating] = useState(false);
  const { page, pageSize, filters, setPage, setFilter } = useListParams(['search', 'status'] as const);
  const list = useCampaigns({ page, pageSize, ...filters });

  return (
    <>
      <PageHeader
        title="Campaigns"
        description="Optional groups of ads with their own dates. Ads in a campaign only show while it is active."
        actions={
          canManage && (
            <Button onClick={() => setCreating(true)}>
              <Plus aria-hidden /> New campaign
            </Button>
          )
        }
      />
      {list.isError ? (
        <Alert>{errorMessage(list.error, 'Could not load campaigns.')}</Alert>
      ) : (
        <DataTable
          columns={columns}
          data={list.data?.items}
          meta={list.data?.meta}
          isLoading={list.isLoading}
          onPageChange={setPage}
          getRowId={(r) => r.id}
          onRowClick={(r) => navigate(`${BASE}/${r.id}`)}
          emptyTitle={Object.keys(filters).length ? 'No campaigns match' : 'No campaigns yet'}
          renderMobileCard={(c) => (
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{c.campaignName}</p>
                <p className="text-xs text-muted-foreground">
                  {formatDate(c.startDate)} – {formatDate(c.endDate)} · {c.adCounts.total} ads
                </p>
              </div>
              <StatusBadge status={c.status} />
            </div>
          )}
          toolbar={
            <>
              <Input
                aria-label="Search"
                placeholder="Name or number"
                className="sm:w-60"
                defaultValue={filters.search ?? ''}
                onKeyDown={(e) =>
                  e.key === 'Enter' && setFilter('search', e.currentTarget.value.trim() || undefined)
                }
              />
              <Select
                aria-label="Status"
                className="sm:w-44"
                value={filters.status ?? ''}
                onChange={(e) => setFilter('status', e.target.value || undefined)}
              >
                <option value="">All statuses</option>
                {AD_CAMPAIGN_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {humanize(s)}
                  </option>
                ))}
              </Select>
            </>
          }
        />
      )}
      <CampaignDialog
        open={creating}
        onOpenChange={setCreating}
        onSaved={(c) => navigate(`${BASE}/${c.id}`)}
      />
    </>
  );
}

/* =============================================================== create / edit dialog */

function CampaignDialog({
  open,
  onOpenChange,
  campaign,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  campaign?: AdCampaignView;
  onSaved?: (c: AdCampaignView) => void;
}) {
  const toast = useToast();
  const save = useSaveCampaign(campaign?.id);
  const today = new Date().toISOString().slice(0, 10);
  const initial = (): AdCampaignInput => ({
    campaignName: campaign?.campaignName ?? '',
    description: campaign?.description ?? '',
    startDate: campaign?.startDate ?? today,
    endDate: campaign?.endDate ?? '',
    packageId: campaign?.package?.packageId ?? null,
  });
  const [value, setValue] = useState<AdCampaignInput>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const onSale = usePackages({ page: 1, pageSize: 100, status: 'ACTIVE', sort: 'name' }, open);
  // The attached package stays selectable even if it has since been switched off.
  const options = [
    ...(campaign?.package && !onSale.data?.items.some((p) => p.id === campaign.package?.packageId)
      ? [{ ...campaign.package, id: campaign.package.packageId }]
      : []),
    ...(onSale.data?.items ?? []),
  ];
  const chosen = options.find((p) => p.id === value.packageId);
  const estimate =
    chosen && value.startDate && value.endDate >= value.startDate
      ? adPackageEstimate(chosen, value.startDate, value.endDate)
      : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const check = adCampaignInputSchema.safeParse({
      ...value,
      description: value.description?.trim() || undefined,
    });
    if (!check.success) {
      setErrors(Object.fromEntries(check.error.issues.map((i) => [String(i.path[0] ?? 'form'), i.message])));
      return;
    }
    setErrors({});
    try {
      const saved = await save.mutateAsync({ input: check.data, version: campaign?.version });
      toast({ title: campaign ? 'Campaign saved' : 'Campaign created' });
      onOpenChange(false);
      onSaved?.(saved);
    } catch (err) {
      setErrors({ form: errorMessage(err, 'Could not save the campaign.') });
    }
  };

  const err = (k: string) =>
    errors[k] && (
      <p role="alert" className="text-xs font-medium text-destructive">
        {errors[k]}
      </p>
    );

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) setValue(initial());
        setErrors({});
        onOpenChange(o);
      }}
    >
      <DialogContent>
        <form onSubmit={submit} noValidate>
          <DialogHeader>
            <DialogTitle>{campaign ? 'Edit campaign' : 'New campaign'}</DialogTitle>
            <DialogDescription>
              Ads in the campaign only show between these dates while it is active.
            </DialogDescription>
          </DialogHeader>
          <div className="my-4 flex flex-col gap-4">
            {errors.form && <Alert>{errors.form}</Alert>}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cmp-name">Name</Label>
              <Input
                id="cmp-name"
                value={value.campaignName}
                maxLength={120}
                onChange={(e) => setValue({ ...value, campaignName: e.target.value })}
              />
              {err('campaignName')}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cmp-desc">Description</Label>
              <Textarea
                id="cmp-desc"
                rows={2}
                maxLength={1000}
                value={value.description ?? ''}
                onChange={(e) => setValue({ ...value, description: e.target.value })}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="cmp-start">Start date</Label>
                <Input
                  id="cmp-start"
                  type="date"
                  value={value.startDate}
                  onChange={(e) => setValue({ ...value, startDate: e.target.value })}
                />
                {err('startDate')}
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="cmp-end">End date</Label>
                <Input
                  id="cmp-end"
                  type="date"
                  value={value.endDate}
                  onChange={(e) => setValue({ ...value, endDate: e.target.value })}
                />
                {err('endDate')}
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cmp-package">Package</Label>
              <Select
                id="cmp-package"
                value={value.packageId ?? ''}
                onChange={(e) => setValue({ ...value, packageId: e.target.value || null })}
              >
                <option value="">No package</option>
                {options.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — {priceLabel(p)}
                  </option>
                ))}
              </Select>
              {chosen && (
                <p className="text-xs text-muted-foreground">
                  Ads in this campaign can only use the package's placements.
                </p>
              )}
              {err('packageId')}
            </div>
            {estimate && <EstimateLines estimate={estimate} />}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={save.isPending}>
              {campaign ? 'Save' : 'Create'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EstimateLines({ estimate }: { estimate: AdPackageEstimate }) {
  return (
    <dl
      aria-label="Estimated cost"
      className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 rounded-md border bg-muted/40 p-3 text-sm"
    >
      <dt className="text-muted-foreground">
        {estimate.days} day{estimate.days === 1 ? '' : 's'} · {estimate.units} unit
        {estimate.units === 1 ? '' : 's'}
      </dt>
      <dd className="tabular text-right">{formatMoney(estimate.subtotalPaise)}</dd>
      <dt className="text-muted-foreground">GST</dt>
      <dd className="tabular text-right">{formatMoney(estimate.gstPaise)}</dd>
      <dt className="font-medium">Estimated total</dt>
      <dd className="tabular text-right font-medium">{formatMoney(estimate.totalPaise)}</dd>
    </dl>
  );
}

/* =============================================================== detail */

export function CampaignDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const canManage = useCan('ad.campaign.manage');
  const campaign = useCampaign(id);
  const status = useCampaignStatus(id);
  const remove = useDeleteCampaign();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [adding, setAdding] = useState(false);

  if (campaign.isLoading) return <Skeleton className="h-96 w-full" />;
  if (campaign.isError || !campaign.data)
    return <EmptyState title="Campaign not found" action={<Link to={BASE}>Back to campaigns</Link>} />;
  const c = campaign.data;

  const run = async (action: AdCampaignAction) => {
    try {
      await status.mutateAsync({ action, version: c.version });
      toast({ title: ACTION_UI[action].done });
    } catch (e) {
      toast({ tone: 'danger', title: 'Could not change the campaign', description: errorMessage(e, '') });
    }
  };

  return (
    <>
      <BackLink to={BASE} label="Campaigns" />
      <PageHeader
        title={c.campaignName}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span>{c.campaignNo}</span>
            <StatusBadge status={c.status} />
          </span>
        }
        actions={
          canManage && (
            <>
              {ACTIONS_BY_STATUS[c.status].map((action) => {
                const { label, icon: Icon } = ACTION_UI[action];
                return (
                  <Button
                    key={action}
                    variant={action === 'activate' ? 'default' : 'outline'}
                    disabled={status.isPending}
                    onClick={() => void run(action)}
                  >
                    <Icon aria-hidden /> {label}
                  </Button>
                );
              })}
              {c.status !== 'ENDED' && (
                <Button variant="outline" onClick={() => setEditing(true)}>
                  <Pencil aria-hidden /> Edit
                </Button>
              )}
              {c.status === 'DRAFT' && (
                <Button variant="ghost" onClick={() => setDeleting(true)} aria-label="Delete campaign">
                  <Trash2 aria-hidden />
                </Button>
              )}
            </>
          )
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-6">
          <CampaignAdsCard campaign={c} canManage={canManage} onAdd={() => setAdding(true)} />
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <BarChart3 className="size-4" aria-hidden /> Performance
              </CardTitle>
            </CardHeader>
            <CardContent>
              <PerformancePanel filter={{ campaignId: c.id }} />
            </CardContent>
          </Card>
        </div>
        <Card className="self-start">
          <CardHeader>
            <CardTitle className="text-base">Details</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2.5 text-sm">
              <Detail label="Dates">
                {formatDate(c.startDate)} – {formatDate(c.endDate)}
              </Detail>
              <Detail label="Ads">
                {c.adCounts.active} live of {c.adCounts.total}
              </Detail>
              <Detail label="Package">
                {c.package ? (
                  <>
                    <span className="block">{c.package.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {c.package.code} · {priceLabel(c.package)}
                    </span>
                  </>
                ) : (
                  'None'
                )}
              </Detail>
              {c.estimate && (
                <Detail label="Estimated cost">
                  <span className="tabular">{formatMoney(c.estimate.totalPaise)}</span>
                  <span className="block text-xs text-muted-foreground">
                    {c.estimate.units} × {formatMoney(c.package?.pricePaise)} + GST{' '}
                    {formatMoney(c.estimate.gstPaise)}
                  </span>
                </Detail>
              )}
              {c.description && <Detail label="Description">{c.description}</Detail>}
              <Detail label="Created">{formatDate(c.createdAt)}</Detail>
            </dl>
          </CardContent>
        </Card>
      </div>

      <CampaignDialog key={c.version} open={editing} onOpenChange={setEditing} campaign={c} />
      <AddAdsDialog open={adding} onOpenChange={setAdding} campaign={c} />
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title="Delete this draft campaign?"
        description="Its ads are kept and simply no longer belong to a campaign."
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          try {
            await remove.mutateAsync(c.id);
            toast({ title: 'Campaign deleted' });
            navigate(BASE);
          } catch (e) {
            toast({ tone: 'danger', title: 'Could not delete', description: errorMessage(e, '') });
            throw e;
          }
        }}
      />
    </>
  );
}

function CampaignAdsCard({
  campaign,
  canManage,
  onAdd,
}: {
  campaign: AdCampaignView;
  canManage: boolean;
  onAdd: () => void;
}) {
  const toast = useToast();
  const ads = useAds({ page: 1, pageSize: 100, campaignId: campaign.id, sort: '-priority' });
  const change = useCampaignAds(campaign.id);
  const items = ads.data?.items ?? [];
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-base">Ads in this campaign ({ads.data?.meta.total ?? '…'})</CardTitle>
          {canManage && campaign.status !== 'ENDED' && (
            <Button size="sm" variant="outline" onClick={onAdd}>
              <Plus aria-hidden /> Add ads
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {ads.isLoading ? (
          <Skeleton className="h-24 w-full" />
        ) : items.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No ads yet. Add existing ads, or pick this campaign when editing an ad.
          </p>
        ) : (
          <ul className="divide-y">
            {items.map((ad) => (
              <li key={ad.id} className="flex items-center gap-3 py-2">
                <img
                  src={ad.creative.imageUrl}
                  alt=""
                  className="h-9 w-14 shrink-0 rounded bg-muted object-contain"
                />
                <Link
                  to={`${AD_BASE}/ads/${ad.id}`}
                  className="min-w-0 flex-1 truncate text-sm font-medium hover:underline"
                >
                  {ad.title}
                </Link>
                <StatusBadge status={ad.status} />
                {canManage && (
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Remove ${ad.title} from the campaign`}
                    disabled={change.isPending}
                    onClick={() =>
                      change.mutate(
                        { adIds: [ad.id], remove: true },
                        {
                          onSuccess: () => toast({ title: 'Removed from the campaign' }),
                          onError: (e) =>
                            toast({
                              tone: 'danger',
                              title: 'Could not remove',
                              description: errorMessage(e, ''),
                            }),
                        },
                      )
                    }
                  >
                    <X aria-hidden />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function AddAdsDialog({
  open,
  onOpenChange,
  campaign,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  campaign: AdCampaignView;
}) {
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const ads = useAds({ page: 1, pageSize: 50, ...(search ? { search } : {}) });
  const change = useCampaignAds(campaign.id);
  const candidates = (ads.data?.items ?? []).filter((a) => a.campaignId !== campaign.id);

  const close = (o: boolean) => {
    if (!o) {
      setChosen(new Set());
      setSearch('');
    }
    onOpenChange(o);
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Add ads to {campaign.campaignName}</DialogTitle>
          <DialogDescription>
            An ad belongs to one campaign at most; adding it here moves it.
          </DialogDescription>
        </DialogHeader>
        <Input
          aria-label="Search ads"
          placeholder="Search by title, number or advertiser"
          defaultValue={search}
          onKeyDown={(e) => e.key === 'Enter' && setSearch(e.currentTarget.value.trim())}
        />
        <div className="max-h-80 overflow-y-auto">
          {ads.isLoading ? (
            <Skeleton className="h-24 w-full" />
          ) : candidates.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No other ads found.</p>
          ) : (
            <ul className="divide-y">
              {candidates.map((ad) => (
                <li key={ad.id}>
                  <label className="flex cursor-pointer items-center gap-3 py-2">
                    <Checkbox
                      checked={chosen.has(ad.id)}
                      onChange={(e) =>
                        setChosen((prev) => {
                          const next = new Set(prev);
                          if (e.target.checked) next.add(ad.id);
                          else next.delete(ad.id);
                          return next;
                        })
                      }
                    />
                    <img
                      src={ad.creative.imageUrl}
                      alt=""
                      className="h-8 w-12 shrink-0 rounded bg-muted object-contain"
                    />
                    <span className="min-w-0 flex-1 truncate text-sm">{ad.title}</span>
                    {ad.campaignId && (
                      <span className="text-xs text-muted-foreground">in another campaign</span>
                    )}
                    <StatusBadge status={ad.status} />
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => close(false)}>
            Cancel
          </Button>
          <Button
            disabled={chosen.size === 0}
            loading={change.isPending}
            onClick={() =>
              change.mutate(
                { adIds: [...chosen] },
                {
                  onSuccess: () => {
                    toast({ title: `${chosen.size} ad${chosen.size === 1 ? '' : 's'} added` });
                    close(false);
                  },
                  onError: (e) =>
                    toast({ tone: 'danger', title: 'Could not add', description: errorMessage(e, '') }),
                },
              )
            }
          >
            Add {chosen.size || ''}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

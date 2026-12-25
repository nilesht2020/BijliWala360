import type { ColumnDef } from '@tanstack/react-table';
import { BarChart3, Pause, Pencil, Play, Plus, Send, ShieldCheck, ShieldX, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AD_PLACEMENT_REGISTRY,
  AD_STATUSES,
  AD_STATUS_ACTION_PERMISSIONS,
  SUPPORTED_AD_TYPES,
  type AdStatus,
  type AdStatusAction,
  type AdvertisementView,
} from '@bijliwala/contracts';
import { useAuth, useCan } from '@/app/auth';
import { AdCreative } from '@/components/ads/ad-creative';
import { DataTable, useListParams } from '@/components/data-table/data-table';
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
  Label,
  Select,
  Skeleton,
  Textarea,
} from '@/components/ui/primitives';
import { useToast } from '@/components/ui/toast';
import {
  adKeys,
  useAd,
  useAdPreview,
  useAdSettings,
  useAdStatus,
  useAds,
  useBulkAdStatus,
  useCampaign,
  useDeleteAd,
} from '@/features/ads/api';
import { formatDateTime, humanize } from '@/lib/format';
import { ConfigEditor } from '@/routes/admin/platform';
import { AdForm } from './ad-form';
import { PerformancePanel } from './analytics';
import { AD_BASE, BackLink, Detail, errorMessage, placementName, typeLabel } from './shared';

const BASE = `${AD_BASE}/ads`;

const SORTS = [
  { value: '', label: 'Newest first' },
  { value: 'createdAt', label: 'Oldest first' },
  { value: '-priority', label: 'Highest priority' },
  { value: 'title', label: 'Title A–Z' },
  { value: 'schedule.startAt', label: 'Starting soonest' },
] as const;

/** Next actions offered for each status (the API enforces the same rules). */
const ACTIONS_BY_STATUS: Partial<Record<AdStatus, AdStatusAction[]>> = {
  DRAFT: ['submit'],
  REJECTED: ['submit'],
  PENDING_APPROVAL: ['approve', 'reject'],
  APPROVED: ['activate'],
  ACTIVE: ['pause'],
  PAUSED: ['resume'],
};

const ACTION_UI: Record<AdStatusAction, { label: string; icon: typeof Play; done: string }> = {
  submit: { label: 'Submit for approval', icon: Send, done: 'Submitted' },
  approve: { label: 'Approve', icon: ShieldCheck, done: 'Approved' },
  reject: { label: 'Reject', icon: ShieldX, done: 'Rejected' },
  activate: { label: 'Activate', icon: Play, done: 'Activated — the ad can now be shown' },
  pause: { label: 'Pause', icon: Pause, done: 'Paused' },
  resume: { label: 'Resume', icon: Play, done: 'Resumed' },
};

function scheduleText(ad: AdvertisementView): string {
  const start = formatDateTime(ad.schedule.startAt);
  return ad.schedule.endAt ? `${start} – ${formatDateTime(ad.schedule.endAt)}` : `From ${start}`;
}

/* =============================================================== list */

export function AdsListPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const canManage = useCan('ad.manage');
  const canPublish = useCan('ad.publish');
  const { page, pageSize, filters, setPage, setFilter } = useListParams([
    'search',
    'status',
    'adType',
    'placementId',
    'sort',
  ] as const);
  const list = useAds({ page, pageSize, ...filters });
  const bulk = useBulkAdStatus();
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const toggle = (id: string, on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const runBulk = (action: 'activate' | 'pause') =>
    bulk.mutate(
      { ids: [...selected], action },
      {
        onSuccess: (r) => {
          setSelected(new Set());
          toast({
            tone: r.failed.length ? 'warning' : 'success',
            title: `${r.updated.length} ad${r.updated.length === 1 ? '' : 's'} ${action === 'activate' ? 'activated' : 'paused'}`,
            description: r.failed.length
              ? `${r.failed.length} skipped: ${[...new Set(r.failed.map((f) => f.message))].join(' ')}`
              : undefined,
          });
        },
        onError: (e) =>
          toast({ tone: 'danger', title: 'Nothing was changed', description: errorMessage(e, '') }),
      },
    );

  const columns = useMemo<ColumnDef<AdvertisementView, unknown>[]>(
    () => [
      ...(canPublish
        ? [
            {
              id: 'select',
              header: () => <span className="sr-only">Select</span>,
              cell: ({ row }) => (
                <Checkbox
                  aria-label={`Select ${row.original.title}`}
                  checked={selected.has(row.original.id)}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => toggle(row.original.id, e.target.checked)}
                />
              ),
            } satisfies ColumnDef<AdvertisementView, unknown>,
          ]
        : []),
      {
        id: 'ad',
        header: 'Advertisement',
        cell: ({ row }) => (
          <div className="flex items-center gap-3">
            <img
              src={row.original.creative.imageUrl}
              alt=""
              loading="lazy"
              className="h-10 w-16 shrink-0 rounded bg-muted object-contain"
            />
            <div className="min-w-0">
              <p className="truncate font-medium">{row.original.title}</p>
              <p className="text-xs text-muted-foreground">
                {row.original.adNo}
                {row.original.advertiserName ? ` · ${row.original.advertiserName}` : ''}
              </p>
            </div>
          </div>
        ),
      },
      { id: 'type', header: 'Format', cell: ({ row }) => typeLabel(row.original.adType) },
      {
        id: 'placements',
        header: 'Placements',
        cell: ({ row }) => (
          <span title={row.original.placementIds.map(placementName).join(', ')}>
            {row.original.placementIds.length}
          </span>
        ),
      },
      {
        id: 'schedule',
        header: 'Schedule',
        cell: ({ row }) => <span className="text-xs">{scheduleText(row.original)}</span>,
      },
      { id: 'priority', header: 'Priority', cell: ({ row }) => row.original.priority },
      { id: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    ],
    [canPublish, selected],
  );

  return (
    <>
      <PageHeader
        title="Advertisements"
        description="Ads shown on the public website, their approval and their schedule."
        actions={
          canManage && (
            <Button onClick={() => navigate(`${BASE}/new`)}>
              <Plus aria-hidden /> New advertisement
            </Button>
          )
        }
      />
      {canPublish && selected.size > 0 && (
        <Card className="mb-4 flex flex-wrap items-center gap-3 p-3">
          <span className="text-sm font-medium">{selected.size} selected</span>
          <Button size="sm" onClick={() => runBulk('activate')} loading={bulk.isPending}>
            <Play aria-hidden /> Activate
          </Button>
          <Button size="sm" variant="outline" onClick={() => runBulk('pause')} disabled={bulk.isPending}>
            <Pause aria-hidden /> Pause
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
            Clear
          </Button>
        </Card>
      )}
      {list.isError ? (
        <Alert>{errorMessage(list.error, 'Could not load advertisements.')}</Alert>
      ) : (
        <DataTable
          columns={columns}
          data={list.data?.items}
          meta={list.data?.meta}
          isLoading={list.isLoading}
          onPageChange={setPage}
          getRowId={(r) => r.id}
          onRowClick={(r) => navigate(`${BASE}/${r.id}`)}
          emptyTitle={Object.keys(filters).length ? 'No ads match these filters' : 'No advertisements yet'}
          emptyDescription={
            canManage && !Object.keys(filters).length ? 'Create the first one to get started.' : undefined
          }
          renderMobileCard={(ad) => (
            <div className="flex items-center gap-3">
              <img
                src={ad.creative.imageUrl}
                alt=""
                className="h-12 w-20 shrink-0 rounded bg-muted object-contain"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{ad.title}</p>
                <p className="text-xs text-muted-foreground">
                  {ad.adNo} · {typeLabel(ad.adType)}
                </p>
              </div>
              <StatusBadge status={ad.status} />
            </div>
          )}
          toolbar={
            <div className="flex w-full flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
              <Input
                aria-label="Search"
                placeholder="Title, number or advertiser"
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
                {AD_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {humanize(s)}
                  </option>
                ))}
              </Select>
              <Select
                aria-label="Format"
                className="sm:w-36"
                value={filters.adType ?? ''}
                onChange={(e) => setFilter('adType', e.target.value || undefined)}
              >
                <option value="">All formats</option>
                {SUPPORTED_AD_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {typeLabel(t)}
                  </option>
                ))}
              </Select>
              <Select
                aria-label="Placement"
                className="sm:w-52"
                value={filters.placementId ?? ''}
                onChange={(e) => setFilter('placementId', e.target.value || undefined)}
              >
                <option value="">All placements</option>
                {AD_PLACEMENT_REGISTRY.map((p) => (
                  <option key={p.placementId} value={p.placementId}>
                    {p.name}
                  </option>
                ))}
              </Select>
              <Select
                aria-label="Sort"
                className="sm:ml-auto sm:w-44"
                value={filters.sort ?? ''}
                onChange={(e) => setFilter('sort', e.target.value || undefined)}
              >
                {SORTS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </div>
          }
        />
      )}
    </>
  );
}

/* =============================================================== create / edit */

export function NewAdPage() {
  return (
    <>
      <BackLink to={BASE} label="Advertisements" />
      <PageHeader title="New advertisement" description="It is saved as a draft until you submit it." />
      <AdForm />
    </>
  );
}

export function EditAdPage() {
  const { id = '' } = useParams();
  const ad = useAd(id);
  return (
    <>
      <BackLink to={`${BASE}/${id}`} label="Advertisement" />
      {ad.isLoading ? (
        <Skeleton className="h-96 w-full" />
      ) : ad.isError || !ad.data ? (
        <EmptyState title="Advertisement not found" action={<Link to={BASE}>Back to the list</Link>} />
      ) : (
        <>
          <PageHeader title={`Edit ${ad.data.adNo}`} description={ad.data.title} />
          <AdForm key={`${ad.data.id}:${ad.data.version}`} ad={ad.data} />
        </>
      )}
    </>
  );
}

/* =============================================================== detail */

export function AdDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { can } = useAuth();
  const ad = useAd(id);
  const preview = useAdPreview(id);
  const statusChange = useAdStatus(id);
  const remove = useDeleteAd();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [deleting, setDeleting] = useState(false);

  if (ad.isLoading) return <Skeleton className="h-96 w-full" />;
  if (ad.isError || !ad.data)
    return (
      <EmptyState
        title="Advertisement not found"
        description="It may have been deleted."
        action={<Link to={BASE}>Back to the list</Link>}
      />
    );
  const a = ad.data;
  const actions = (ACTIONS_BY_STATUS[a.status] ?? []).filter((x) => can(AD_STATUS_ACTION_PERMISSIONS[x]));

  const run = async (action: AdStatusAction, why?: string) => {
    try {
      await statusChange.mutateAsync({
        input: { action, ...(why ? { reason: why } : {}) },
        version: a.version,
      });
      toast({ title: ACTION_UI[action].done });
      await preview.refetch();
    } catch (e) {
      toast({ tone: 'danger', title: 'Could not change the status', description: errorMessage(e, '') });
      throw e;
    }
  };

  return (
    <>
      <BackLink to={BASE} label="Advertisements" />
      <PageHeader
        title={a.title}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span>{a.adNo}</span>
            <StatusBadge status={a.status} />
            {a.approvalStatus === 'NOT_REQUIRED' && <span className="text-xs">(no approval needed)</span>}
          </span>
        }
        actions={
          <>
            {actions.map((action) => {
              const { label, icon: Icon } = ACTION_UI[action];
              return (
                <Button
                  key={action}
                  variant={action === 'reject' || action === 'pause' ? 'outline' : 'default'}
                  disabled={statusChange.isPending}
                  onClick={() =>
                    action === 'reject' ? setRejecting(true) : void run(action).catch(() => undefined)
                  }
                >
                  <Icon aria-hidden /> {label}
                </Button>
              );
            })}
            {can('ad.manage') && (
              <Button variant="outline" onClick={() => navigate(`${BASE}/${a.id}/edit`)}>
                <Pencil aria-hidden /> Edit
              </Button>
            )}
            {can('ad.manage') && a.status !== 'ACTIVE' && (
              <Button variant="ghost" onClick={() => setDeleting(true)} aria-label="Delete advertisement">
                <Trash2 aria-hidden />
              </Button>
            )}
          </>
        }
      />

      {a.status === 'REJECTED' && a.rejectionReason && (
        <Alert className="mb-4">Rejected: {a.rejectionReason}. Edit the ad and submit it again.</Alert>
      )}
      {preview.data && preview.data.warnings.length > 0 && (
        <Alert tone="warning" className="mb-4">
          <ul className="list-inside list-disc">
            {preview.data.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Preview by placement</CardTitle>
              <CardDescription>Rendered at each placement's size, as visitors will see it.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-6">
              {preview.isLoading ? (
                <Skeleton className="h-40 w-full" />
              ) : preview.isError ? (
                <Alert>{errorMessage(preview.error, 'Could not load the preview.')}</Alert>
              ) : (
                preview.data?.placements.map((p) => (
                  <figure key={p.placementId} className="flex flex-col gap-2">
                    <figcaption className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-medium">{p.name}</span>
                      <span className="text-xs text-muted-foreground">
                        {p.recommendedSize.width}×{p.recommendedSize.height} ·{' '}
                        {p.supportedDevices.map(humanize).join(', ')}
                      </span>
                      {!p.canServe && <StatusBadge status="INACTIVE" label="Will not show here" />}
                    </figcaption>
                    <AdCreative
                      adType={a.adType === 'NATIVE' ? 'NATIVE' : 'IMAGE_BANNER'}
                      size={p.recommendedSize}
                      image={{
                        url: a.creative.imageUrl,
                        altText: a.creative.altText,
                        width: a.creative.width,
                        height: a.creative.height,
                      }}
                      {...(a.native ? { native: a.native } : {})}
                      {...(a.callToAction ? { callToAction: a.callToAction } : {})}
                    />
                    {p.warnings.length > 0 && (
                      <ul className="list-inside list-disc text-xs text-muted-foreground">
                        {p.warnings.map((w) => (
                          <li key={w}>{w}</li>
                        ))}
                      </ul>
                    )}
                  </figure>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <BarChart3 className="size-4" aria-hidden /> Performance
              </CardTitle>
            </CardHeader>
            <CardContent>
              <PerformancePanel filter={{ adId: a.id }} />
            </CardContent>
          </Card>
        </div>

        <Card className="self-start">
          <CardHeader>
            <CardTitle className="text-base">Details</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2.5 text-sm">
              <Detail label="Format">{typeLabel(a.adType)}</Detail>
              {a.advertiserName && <Detail label="Advertiser">{a.advertiserName}</Detail>}
              <Detail label="Link">
                <a
                  href={a.destinationUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="break-all text-primary underline"
                >
                  {a.destinationUrl}
                </a>
              </Detail>
              <Detail label="Placements">{a.placementIds.map(placementName).join(', ')}</Detail>
              {a.campaignId && (
                <Detail label="Campaign">
                  <CampaignLink id={a.campaignId} />
                </Detail>
              )}
              <Detail label="Schedule">{scheduleText(a)}</Detail>
              {a.schedule.daysOfWeek && (
                <Detail label="Days">
                  {a.schedule.daysOfWeek
                    .map((d) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d])
                    .join(', ')}
                </Detail>
              )}
              {a.schedule.dailyStartMin !== undefined && (
                <Detail label="Hours">
                  {formatMinutes(a.schedule.dailyStartMin)}–{formatMinutes(a.schedule.dailyEndMin ?? 0)} (IST)
                </Detail>
              )}
              <Detail label="Targeting">
                {a.targeting ? (
                  <ul className="flex flex-col gap-0.5">
                    {a.targeting.conditions.map((c, i) => (
                      <li key={i}>
                        {humanize(c.field)} {c.operator === 'IN' ? 'is' : 'is not'} {c.value.join(', ')}
                      </li>
                    ))}
                    {a.targeting.groups.length > 0 && <li>+ {a.targeting.groups.length} rule group(s)</li>}
                    {a.targeting.conditions.length + a.targeting.groups.length > 1 && (
                      <li className="text-xs text-muted-foreground">
                        Matching {a.targeting.operator === 'AND' ? 'all' : 'any'}
                      </li>
                    )}
                  </ul>
                ) : (
                  'Everyone'
                )}
              </Detail>
              <Detail label="Priority">{a.priority}</Detail>
              <Detail label="Rotation weight">{a.rotationWeight}</Detail>
              <Detail label="Image">
                {a.creative.width}×{a.creative.height} · {(a.creative.fileSize / 1024).toFixed(0)} KB
              </Detail>
              {a.approvedAt && <Detail label="Approved">{formatDateTime(a.approvedAt)}</Detail>}
              <Detail label="Updated">{formatDateTime(a.updatedAt)}</Detail>
            </dl>
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={rejecting}
        onOpenChange={(o) => {
          setRejecting(o);
          if (!o) setReason('');
        }}
        title="Reject this advertisement?"
        description="The reason is shown to whoever edits the ad next."
        confirmLabel="Reject"
        destructive
        onConfirm={async () => {
          if (!reason.trim()) {
            toast({ tone: 'warning', title: 'Give a reason for rejecting' });
            throw new Error('reason required');
          }
          await run('reject', reason.trim());
        }}
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="reject-reason">Reason</Label>
          <Textarea
            id="reject-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={500}
          />
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title="Delete this advertisement?"
        description="It is removed from lists and can no longer be shown. Past statistics are kept."
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          try {
            await remove.mutateAsync(a.id);
            toast({ title: 'Advertisement deleted' });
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

function formatMinutes(m: number): string {
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/* =============================================================== settings */

export function AdSettingsPage() {
  const settings = useAdSettings();
  const canEdit = useCan('ad.settings.manage');
  return (
    <>
      <PageHeader
        title="Advertisement settings"
        description={
          canEdit
            ? 'Rules for approval, uploads and tracking. Every change is validated, versioned and audited.'
            : 'Rules for approval, uploads and tracking. Only a Super Admin can change them.'
        }
      />
      {settings.isLoading ? (
        <Skeleton className="h-96 w-full" />
      ) : settings.isError ? (
        <Alert>{errorMessage(settings.error, 'Could not load the settings.')}</Alert>
      ) : (
        <Card>
          <CardContent className="pt-2 sm:pt-2">
            {(settings.data ?? []).map((e) => (
              <ConfigEditor
                key={`${e.key}:${e.version}`}
                entry={e}
                canEdit={canEdit}
                basePath="/admin/ad-settings"
                invalidate={adKeys.settings}
              />
            ))}
          </CardContent>
        </Card>
      )}
    </>
  );
}

function CampaignLink({ id }: { id: string }) {
  const campaign = useCampaign(id);
  return (
    <Link to={`${AD_BASE}/campaigns/${id}`} className="text-primary underline">
      {campaign.data ? campaign.data.campaignName : 'View campaign'}
    </Link>
  );
}

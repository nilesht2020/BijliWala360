import { BarChart3, Power } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AD_DEVICES,
  AD_ROTATION_STRATEGIES,
  SUPPORTED_AD_TYPES,
  adPlacementUpdateSchema,
  type AdPlacementUpdateInput,
  type AdPlacementView,
} from '@bijliwala/contracts';
import { useCan } from '@/app/auth';
import { AdCreative } from '@/components/ads/ad-creative';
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
  useAdPlacement,
  useAdPlacements,
  useAds,
  useSetPlacementStatus,
  useUpdatePlacement,
} from '@/features/ads/api';
import { humanize } from '@/lib/format';
import { PerformancePanel } from './analytics';
import { AD_BASE, BackLink, Detail, errorMessage, ROTATION_LABELS, typeLabel } from './shared';

const BASE = `${AD_BASE}/placements`;

/* =============================================================== list */

export function PlacementsPage() {
  const navigate = useNavigate();
  const placements = useAdPlacements();
  return (
    <>
      <PageHeader
        title="Placements"
        description="The places on the website where ads can appear. Each one is built into a page, so they can be configured or switched off but not added or removed here."
      />
      {placements.isLoading ? (
        <Skeleton className="h-96 w-full" />
      ) : placements.isError ? (
        <Alert>{errorMessage(placements.error, 'Could not load placements.')}</Alert>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {(placements.data ?? []).map((p) => (
            <li key={p.placementId}>
              <Card
                className="flex h-full cursor-pointer flex-col transition-shadow hover:shadow-md"
                onClick={() => navigate(`${BASE}/${p.placementId}`)}
              >
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <CardTitle className="text-base">
                      <Link to={`${BASE}/${p.placementId}`} onClick={(e) => e.stopPropagation()}>
                        {p.name}
                      </Link>
                    </CardTitle>
                    <StatusBadge status={p.status} label={p.status === 'ACTIVE' ? 'On' : 'Off'} />
                  </div>
                  <CardDescription>{p.location}</CardDescription>
                </CardHeader>
                <CardContent className="mt-auto flex flex-col gap-3">
                  <SlotSketch placement={p} />
                  <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                    <Detail label="Size">
                      {p.recommendedSize.width}×{p.recommendedSize.height}
                    </Detail>
                    <Detail label="Formats">{p.allowedFormats.map(typeLabel).join(', ')}</Detail>
                    <Detail label="Devices">{p.supportedDevices.map(humanize).join(', ')}</Detail>
                    <Detail label="Ads">
                      {p.adCounts.active} live of {p.adCounts.total} · up to {p.maxAds} at a time
                    </Detail>
                  </dl>
                  <code className="text-[11px] text-muted-foreground">{p.placementId}</code>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** Scaled outline of the slot's shape, so admins can compare placements at a glance. */
function SlotSketch({ placement }: { placement: AdPlacementView }) {
  const { width, height } = placement.recommendedSize;
  return (
    <div className="flex h-20 items-center justify-center rounded-lg bg-muted/50 p-2">
      <div
        className="flex max-h-full max-w-full items-center justify-center rounded border-2 border-dashed border-muted-foreground/40 text-[10px] text-muted-foreground"
        style={{
          aspectRatio: `${width} / ${height}`,
          width: width >= height ? '100%' : 'auto',
          height: width >= height ? 'auto' : '100%',
        }}
        aria-hidden
      >
        {width}×{height}
      </div>
    </div>
  );
}

/* =============================================================== detail */

export function PlacementDetailPage() {
  const { placementId = '' } = useParams();
  const placement = useAdPlacement(placementId);
  const canManage = useCan('ad.placement.manage');

  if (placement.isLoading) return <Skeleton className="h-96 w-full" />;
  if (placement.isError || !placement.data)
    return <EmptyState title="Placement not found" action={<Link to={BASE}>Back to placements</Link>} />;
  const p = placement.data;

  return (
    <>
      <BackLink to={BASE} label="Placements" />
      <PageHeader
        title={p.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <code className="text-xs">{p.placementId}</code>
            <StatusBadge status={p.status} label={p.status === 'ACTIVE' ? 'On' : 'Off'} />
            <span>{p.location}</span>
          </span>
        }
        actions={canManage && <StatusToggle placement={p} />}
      />
      {p.status !== 'ACTIVE' && (
        <Alert tone="warning" className="mb-4">
          This placement is switched off. None of its ads are shown on the website.
        </Alert>
      )}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-6">
          <LivePreview placement={p} />
          <PlacementAds placement={p} />
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <BarChart3 className="size-4" aria-hidden /> Performance
              </CardTitle>
            </CardHeader>
            <CardContent>
              <PerformancePanel filter={{ placementId: p.placementId }} />
            </CardContent>
          </Card>
        </div>
        <Card className="self-start">
          <CardHeader>
            <CardTitle className="text-base">Settings</CardTitle>
            {!canManage && (
              <CardDescription>Only users allowed to manage placements can change these.</CardDescription>
            )}
          </CardHeader>
          <CardContent>
            <PlacementForm key={p.version} placement={p} readOnly={!canManage} />
          </CardContent>
        </Card>
      </div>
    </>
  );
}

function StatusToggle({ placement }: { placement: AdPlacementView }) {
  const toast = useToast();
  const setStatus = useSetPlacementStatus(placement.placementId);
  const [confirming, setConfirming] = useState(false);
  const turningOff = placement.status === 'ACTIVE';
  return (
    <>
      <Button variant={turningOff ? 'outline' : 'default'} onClick={() => setConfirming(true)}>
        <Power aria-hidden /> {turningOff ? 'Switch off' : 'Switch on'}
      </Button>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={turningOff ? `Switch off ${placement.name}?` : `Switch on ${placement.name}?`}
        description={
          turningOff
            ? `${placement.adCounts.active} live ad(s) stop showing here straight away. The ads themselves are not changed.`
            : 'Live ads assigned to this placement start showing again.'
        }
        confirmLabel={turningOff ? 'Switch off' : 'Switch on'}
        destructive={turningOff}
        onConfirm={async () => {
          try {
            await setStatus.mutateAsync(turningOff ? 'INACTIVE' : 'ACTIVE');
            toast({ title: turningOff ? 'Placement switched off' : 'Placement switched on' });
          } catch (e) {
            toast({
              tone: 'danger',
              title: 'Could not change the placement',
              description: errorMessage(e, ''),
            });
            throw e;
          }
        }}
      />
    </>
  );
}

function PlacementForm({ placement, readOnly }: { placement: AdPlacementView; readOnly: boolean }) {
  const toast = useToast();
  const save = useUpdatePlacement(placement.placementId);
  const [value, setValue] = useState<AdPlacementUpdateInput>({
    name: placement.name,
    description: placement.description ?? '',
    allowedFormats: placement.allowedFormats,
    supportedDevices: placement.supportedDevices,
    maxAds: placement.maxAds,
    rotationStrategy: placement.rotationStrategy,
    dailyCapacity: placement.dailyCapacity,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const toggle = <T extends string>(list: T[], item: T, on: boolean) =>
    on ? [...new Set([...list, item])] : list.filter((x) => x !== item);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const input = {
      ...value,
      description: value.description?.trim() || undefined,
      maxAds: Number(value.maxAds),
      dailyCapacity:
        value.dailyCapacity == null || Number.isNaN(value.dailyCapacity) ? null : Number(value.dailyCapacity),
    };
    const check = adPlacementUpdateSchema.safeParse(input);
    if (!check.success) {
      setErrors(Object.fromEntries(check.error.issues.map((i) => [String(i.path[0] ?? 'form'), i.message])));
      return;
    }
    setErrors({});
    try {
      await save.mutateAsync({ input: check.data, version: placement.version });
      toast({ title: 'Placement saved' });
    } catch (err) {
      toast({ tone: 'danger', title: 'Could not save the placement', description: errorMessage(err, '') });
    }
  };

  const err = (k: string) =>
    errors[k] && (
      <p role="alert" className="text-xs font-medium text-destructive">
        {errors[k]}
      </p>
    );

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <fieldset disabled={readOnly} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="pl-name">Name</Label>
          <Input
            id="pl-name"
            value={value.name}
            maxLength={100}
            onChange={(e) => setValue({ ...value, name: e.target.value })}
          />
          {err('name')}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="pl-desc">Description</Label>
          <Textarea
            id="pl-desc"
            rows={2}
            value={value.description ?? ''}
            maxLength={500}
            onChange={(e) => setValue({ ...value, description: e.target.value })}
          />
        </div>
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">Formats accepted</legend>
          <div className="flex flex-wrap gap-4">
            {SUPPORTED_AD_TYPES.map((t) => (
              <label key={t} className="flex items-center gap-1.5 text-sm">
                <Checkbox
                  checked={value.allowedFormats.includes(t)}
                  onChange={(e) =>
                    setValue({ ...value, allowedFormats: toggle(value.allowedFormats, t, e.target.checked) })
                  }
                />
                {typeLabel(t)}
              </label>
            ))}
          </div>
          {err('allowedFormats')}
        </fieldset>
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">Devices</legend>
          <div className="flex flex-wrap gap-4">
            {AD_DEVICES.map((d) => (
              <label key={d} className="flex items-center gap-1.5 text-sm">
                <Checkbox
                  checked={value.supportedDevices.includes(d)}
                  onChange={(e) =>
                    setValue({
                      ...value,
                      supportedDevices: toggle(value.supportedDevices, d, e.target.checked),
                    })
                  }
                />
                {humanize(d)}
              </label>
            ))}
          </div>
          {err('supportedDevices')}
        </fieldset>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="pl-max">Ads shown at once (1–5)</Label>
          <Input
            id="pl-max"
            type="number"
            min={1}
            max={5}
            value={value.maxAds}
            onChange={(e) => setValue({ ...value, maxAds: Number(e.target.value) })}
          />
          {err('maxAds')}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="pl-rot">When several ads qualify</Label>
          <Select
            id="pl-rot"
            value={value.rotationStrategy}
            onChange={(e) =>
              setValue({
                ...value,
                rotationStrategy: e.target.value as AdPlacementUpdateInput['rotationStrategy'],
              })
            }
          >
            {AD_ROTATION_STRATEGIES.map((r) => (
              <option key={r} value={r}>
                {ROTATION_LABELS[r]}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="pl-cap">Advertiser bookings per day</Label>
          <Input
            id="pl-cap"
            type="number"
            min={0}
            max={50}
            placeholder="Default from settings"
            value={value.dailyCapacity ?? ''}
            onChange={(e) =>
              setValue({ ...value, dailyCapacity: e.target.value === '' ? null : Number(e.target.value) })
            }
          />
          <p className="text-xs text-muted-foreground">
            How many advertisers can book this placement on one day. 0 stops selling it; blank uses the
            default.
          </p>
          {err('dailyCapacity')}
        </div>
      </fieldset>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t pt-3 text-xs">
        <Detail label="Size">
          {placement.recommendedSize.width}×{placement.recommendedSize.height} (set by the page)
        </Detail>
        <Detail label="Pages">{placement.pages.map(humanize).join(', ')}</Detail>
      </dl>
      {!readOnly && (
        <Button type="submit" loading={save.isPending} className="w-fit">
          Save
        </Button>
      )}
    </form>
  );
}

/** What the slot shows now: live ads, best first, up to the slot's limit. */
function LivePreview({ placement }: { placement: AdPlacementView }) {
  const live = useAds({
    page: 1,
    pageSize: placement.maxAds,
    placementId: placement.placementId,
    status: 'ACTIVE',
    sort: '-priority',
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Preview</CardTitle>
        <CardDescription>
          Live ads at this placement's size, highest priority first. Schedules, targeting and rotation decide
          what each visitor actually sees.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {live.isLoading ? (
          <Skeleton className="h-32 w-full" />
        ) : (live.data?.items ?? []).length === 0 ? (
          <div
            className="flex w-full items-center justify-center rounded-lg border-2 border-dashed text-sm text-muted-foreground"
            style={{
              maxWidth: placement.recommendedSize.width,
              aspectRatio: `${placement.recommendedSize.width} / ${placement.recommendedSize.height}`,
            }}
          >
            Empty — nothing is shown here
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {live.data?.items.map((ad) => (
              <AdCreative
                key={ad.id}
                adType={ad.adType === 'NATIVE' ? 'NATIVE' : 'IMAGE_BANNER'}
                size={placement.recommendedSize}
                image={{
                  url: ad.creative.imageUrl,
                  altText: ad.creative.altText,
                  width: ad.creative.width,
                  height: ad.creative.height,
                }}
                {...(ad.native ? { native: ad.native } : {})}
              />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function PlacementAds({ placement }: { placement: AdPlacementView }) {
  const ads = useAds({ page: 1, pageSize: 50, placementId: placement.placementId, sort: '-priority' });
  const items = ads.data?.items ?? [];
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Ads in this placement ({ads.data?.meta.total ?? '…'})</CardTitle>
      </CardHeader>
      <CardContent>
        {ads.isLoading ? (
          <Skeleton className="h-24 w-full" />
        ) : items.length === 0 ? (
          <p className="text-sm text-muted-foreground">No ads use this placement yet.</p>
        ) : (
          <ul className="divide-y">
            {items.map((ad) => {
              const fits = placement.allowedFormats.includes(
                ad.adType as (typeof placement.allowedFormats)[number],
              );
              return (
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
                  {!fits && <span className="text-xs text-warning">format no longer accepted</span>}
                  <span className="text-xs text-muted-foreground">P{ad.priority}</span>
                  <StatusBadge status={ad.status} />
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

import { Download, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AD_DEVICES,
  AD_PLACEMENT_REGISTRY,
  AD_REPORT_TYPES,
  type AdReportType,
  type AdTrendPoint,
} from '@bijliwala/contracts';
import { useCan } from '@/app/auth';
import { BarList, formatCount, LineChart, StatTile } from '@/components/charts/charts';
import { PageHeader, StatusBadge } from '@/components/layout/page-parts';
import { Button } from '@/components/ui/button';
import {
  Alert,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Select,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/primitives';
import { useToast } from '@/components/ui/toast';
import {
  downloadAdReport,
  RANGE_LABELS,
  rangeFor,
  useAdOverview,
  useAdPerformance,
  useAdTrends,
  useCampaignPerformance,
  useCampaigns,
  usePlacementPerformance,
  type AdRangePreset,
  type AnalyticsFilters,
} from '@/features/ads/api';
import { humanize } from '@/lib/format';
import { AD_BASE, errorMessage } from './shared';

const pct = (n: number) => `${n.toFixed(2)}%`;
const PRESETS = Object.keys(RANGE_LABELS) as AdRangePreset[];

/* =============================================================== URL-synced filters */

function useAnalyticsFilters(extraKeys: ReadonlyArray<keyof AnalyticsFilters> = []) {
  const [params, setParams] = useSearchParams();
  const preset = (
    PRESETS.includes(params.get('range') as AdRangePreset) ? params.get('range') : '30d'
  ) as AdRangePreset;
  const { from, to } = rangeFor(preset, {
    from: params.get('from') ?? undefined,
    to: params.get('to') ?? undefined,
  });
  const filters: AnalyticsFilters = { from, to };
  for (const k of extraKeys) {
    const v = params.get(k);
    if (v) (filters as unknown as Record<string, string>)[k] = v;
  }
  const set = (patch: Record<string, string | undefined>) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [k, v] of Object.entries(patch)) {
        if (v) next.set(k, v);
        else next.delete(k);
      }
      return next;
    });
  return { preset, filters, set };
}

function RangeControls({
  preset,
  filters,
  set,
}: {
  preset: AdRangePreset;
  filters: AnalyticsFilters;
  set: (patch: Record<string, string | undefined>) => void;
}) {
  return (
    <>
      <Select
        aria-label="Date range"
        className="sm:w-44"
        value={preset}
        onChange={(e) => {
          const next = e.target.value as AdRangePreset;
          set(
            next === 'custom'
              ? { range: next, from: filters.from, to: filters.to }
              : { range: next, from: undefined, to: undefined },
          );
        }}
      >
        {PRESETS.map((p) => (
          <option key={p} value={p}>
            {RANGE_LABELS[p]}
          </option>
        ))}
      </Select>
      {preset === 'custom' && (
        <>
          <Input
            type="date"
            aria-label="From"
            className="sm:w-40"
            value={filters.from}
            max={filters.to}
            onChange={(e) => e.target.value && set({ from: e.target.value })}
          />
          <Input
            type="date"
            aria-label="To"
            className="sm:w-40"
            value={filters.to}
            min={filters.from}
            onChange={(e) => e.target.value && set({ to: e.target.value })}
          />
        </>
      )}
    </>
  );
}

const trendPoints = (data: AdTrendPoint[] | undefined, key: 'impressions' | 'clicks' | 'ctr') =>
  (data ?? []).map((p) => ({ x: p.date, y: p[key] }));

function NoEventsNotice() {
  return (
    <Alert tone="info" className="mb-6">
      No impressions or clicks have been recorded yet, so performance figures are zero. They fill in
      automatically once view and click tracking is switched on.
    </Alert>
  );
}

/* =============================================================== dashboard */

export function AdDashboardPage() {
  const { preset, filters, set } = useAnalyticsFilters();
  const overview = useAdOverview(filters);
  const trends = useAdTrends(filters);
  const ads = useAdPerformance(filters);
  const placements = usePlacementPerformance(filters);
  const o = overview.data;

  return (
    <>
      <PageHeader
        title="Advertising dashboard"
        description={`${filters.from} to ${filters.to} (India time)`}
      />
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center">
        <RangeControls preset={preset} filters={filters} set={set} />
        <Button asChild variant="outline" className="sm:ml-auto">
          <Link
            to={`${AD_BASE}/analytics?range=${preset}${preset === 'custom' ? `&from=${filters.from}&to=${filters.to}` : ''}`}
          >
            Detailed analytics
          </Link>
        </Button>
      </div>

      {overview.isError ? (
        <Alert>{errorMessage(overview.error, 'Could not load the dashboard.')}</Alert>
      ) : (
        <>
          {o && !o.hasEvents && <NoEventsNotice />}
          <section aria-label="Summary" className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
            {!o ? (
              Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-24" />)
            ) : (
              <>
                <StatTile
                  label="Total advertisements"
                  value={formatCount(o.ads.total)}
                  hint={`${o.ads.draft} draft · ${o.ads.pendingApproval} awaiting approval`}
                />
                <StatTile label="Active" value={formatCount(o.ads.active)} hint="Live now" />
                <StatTile label="Paused" value={formatCount(o.ads.paused)} />
                <StatTile
                  label="Scheduled"
                  value={formatCount(o.ads.scheduled)}
                  hint="Approved, starting later"
                />
                <StatTile label="Expired" value={formatCount(o.ads.expired)} />
                <StatTile
                  label="Impressions"
                  value={formatCount(o.totals.impressions)}
                  hint="In this period"
                />
                <StatTile label="Clicks" value={formatCount(o.totals.clicks)} hint="In this period" />
                <StatTile label="Average CTR" value={pct(o.totals.ctr)} hint="Clicks ÷ impressions" />
              </>
            )}
          </section>

          <div className="grid gap-6 lg:grid-cols-3">
            {(['impressions', 'clicks', 'ctr'] as const).map((k) => (
              <Card key={k}>
                <CardContent className="pt-5 sm:pt-6">
                  {trends.isLoading ? (
                    <Skeleton className="h-48" />
                  ) : trends.isError ? (
                    <Alert>{errorMessage(trends.error, 'Could not load the trend.')}</Alert>
                  ) : (
                    <LineChart
                      title={k === 'ctr' ? 'CTR (%) by day' : `Daily ${k}`}
                      points={trendPoints(trends.data, k)}
                      {...(k === 'ctr' ? { format: pct } : {})}
                    />
                  )}
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Top advertisements</CardTitle>
                <CardDescription>By impressions in this period</CardDescription>
              </CardHeader>
              <CardContent>
                {ads.isLoading ? (
                  <Skeleton className="h-40" />
                ) : (
                  <BarList
                    items={(ads.data ?? []).slice(0, 5).map((a) => ({
                      key: a.adId,
                      label: a.title,
                      value: a.impressions,
                      detail: `· ${formatCount(a.clicks)} clicks · ${pct(a.ctr)}`,
                    }))}
                    renderLink={(item, row) => (
                      <Link
                        to={`${AD_BASE}/ads/${item.key}`}
                        className="block rounded hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {row}
                      </Link>
                    )}
                  />
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Placement performance</CardTitle>
                <CardDescription>Impressions per placement in this period</CardDescription>
              </CardHeader>
              <CardContent>
                {placements.isLoading ? (
                  <Skeleton className="h-40" />
                ) : (
                  <BarList
                    items={(placements.data ?? [])
                      .filter((p) => p.impressions > 0)
                      .sort((a, b) => b.impressions - a.impressions)
                      .map((p) => ({
                        key: p.placementId,
                        label: p.name,
                        value: p.impressions,
                        detail: `· ${pct(p.ctr)} CTR`,
                      }))}
                    renderLink={(item, row) => (
                      <Link
                        to={`${AD_BASE}/placements/${item.key}`}
                        className="block rounded hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {row}
                      </Link>
                    )}
                  />
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </>
  );
}

/* =============================================================== analytics */

export function AdAnalyticsPage() {
  const toast = useToast();
  const canExport = useCan('ad.analytics.export');
  const { preset, filters, set } = useAnalyticsFilters(['adId', 'campaignId', 'placementId', 'device']);
  const overview = useAdOverview(filters);
  const trends = useAdTrends(filters);
  const ads = useAdPerformance(filters);
  const placements = usePlacementPerformance(filters);
  const campaigns = useCampaignPerformance(filters);
  const campaignList = useCampaigns({ page: 1, pageSize: 100, sort: '-createdAt' });
  const [report, setReport] = useState<AdReportType>('ads');
  const [busy, setBusy] = useState<string | null>(null);
  const filteredAd = filters.adId ? ads.data?.find((a) => a.adId === filters.adId) : undefined;

  const download = async (format: 'csv' | 'xlsx') => {
    setBusy(format);
    try {
      await downloadAdReport(filters, report, format);
    } catch (e) {
      toast({ tone: 'danger', title: 'Could not export the report', description: errorMessage(e, '') });
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <PageHeader
        title="Advertising analytics"
        description="Impressions, clicks and CTR from recorded events. Dates are India time."
      />
      <Card className="mb-6 flex flex-col gap-3 p-4 sm:flex-row sm:flex-wrap sm:items-center">
        <RangeControls preset={preset} filters={filters} set={set} />
        <Select
          aria-label="Campaign"
          className="sm:w-48"
          value={filters.campaignId ?? ''}
          onChange={(e) => set({ campaignId: e.target.value || undefined })}
        >
          <option value="">All campaigns</option>
          {(campaignList.data?.items ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.campaignName}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Placement"
          className="sm:w-52"
          value={filters.placementId ?? ''}
          onChange={(e) => set({ placementId: e.target.value || undefined })}
        >
          <option value="">All placements</option>
          {AD_PLACEMENT_REGISTRY.map((p) => (
            <option key={p.placementId} value={p.placementId}>
              {p.name}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Device"
          className="sm:w-36"
          value={filters.device ?? ''}
          onChange={(e) => set({ device: e.target.value || undefined })}
        >
          <option value="">All devices</option>
          {AD_DEVICES.map((d) => (
            <option key={d} value={d}>
              {humanize(d)}
            </option>
          ))}
        </Select>
        {filters.adId && (
          <span className="inline-flex items-center gap-1 rounded-full bg-accent px-3 py-1 text-sm">
            Ad: {filteredAd?.title ?? filters.adId.slice(-6)}
            <button type="button" aria-label="Clear ad filter" onClick={() => set({ adId: undefined })}>
              <X className="size-3.5" />
            </button>
          </span>
        )}
      </Card>

      {overview.isError ? (
        <Alert>{errorMessage(overview.error, 'Could not load analytics.')}</Alert>
      ) : (
        <>
          {overview.data && !overview.data.hasEvents && <NoEventsNotice />}
          <section aria-label="Totals" className="mb-6 grid grid-cols-3 gap-3">
            {!overview.data ? (
              Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-24" />)
            ) : (
              <>
                <StatTile label="Impressions" value={formatCount(overview.data.totals.impressions)} />
                <StatTile label="Clicks" value={formatCount(overview.data.totals.clicks)} />
                <StatTile label="CTR" value={pct(overview.data.totals.ctr)} />
              </>
            )}
          </section>

          <div className="mb-6 grid gap-6 lg:grid-cols-2">
            {(['impressions', 'clicks'] as const).map((k) => (
              <Card key={k}>
                <CardContent className="pt-5 sm:pt-6">
                  {trends.isLoading ? (
                    <Skeleton className="h-48" />
                  ) : (
                    <LineChart title={`Daily ${k}`} points={trendPoints(trends.data, k)} />
                  )}
                </CardContent>
              </Card>
            ))}
          </div>

          {canExport && (
            <Card className="mb-6 flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
              <span className="text-sm font-medium">Export</span>
              <Select
                aria-label="Report"
                className="sm:w-48"
                value={report}
                onChange={(e) => setReport(e.target.value as AdReportType)}
              >
                {AD_REPORT_TYPES.map((r) => (
                  <option key={r} value={r}>
                    {r === 'daily' ? 'Daily totals' : `By ${r === 'ads' ? 'advertisement' : r.slice(0, -1)}`}
                  </option>
                ))}
              </Select>
              <Button
                variant="outline"
                onClick={() => void download('csv')}
                loading={busy === 'csv'}
                disabled={!!busy}
              >
                <Download aria-hidden /> CSV
              </Button>
              <Button
                variant="outline"
                onClick={() => void download('xlsx')}
                loading={busy === 'xlsx'}
                disabled={!!busy}
              >
                <Download aria-hidden /> Excel
              </Button>
              <span className="text-xs text-muted-foreground sm:ml-auto">Uses the filters above.</span>
            </Card>
          )}

          <ReportTable
            title="By advertisement"
            loading={ads.isLoading}
            head={['Advertisement', 'Status', 'Impressions', 'Clicks', 'CTR']}
            rows={(ads.data ?? []).map((a) => ({
              key: a.adId,
              cells: [
                a.status === 'DELETED' ? (
                  <span>{a.title}</span>
                ) : (
                  <Link to={`${AD_BASE}/ads/${a.adId}`} className="font-medium hover:underline">
                    {a.title} <span className="text-xs text-muted-foreground">{a.adNo}</span>
                  </Link>
                ),
                <StatusBadge key="s" status={a.status} />,
                formatCount(a.impressions),
                formatCount(a.clicks),
                pct(a.ctr),
              ],
            }))}
          />
          <ReportTable
            title="By placement"
            loading={placements.isLoading}
            head={['Placement', 'Impressions', 'Clicks', 'CTR']}
            rows={(placements.data ?? []).map((p) => ({
              key: p.placementId,
              cells: [
                <Link
                  key="n"
                  to={`${AD_BASE}/placements/${p.placementId}`}
                  className="font-medium hover:underline"
                >
                  {p.name}
                </Link>,
                formatCount(p.impressions),
                formatCount(p.clicks),
                pct(p.ctr),
              ],
            }))}
          />
          <ReportTable
            title="By campaign"
            loading={campaigns.isLoading}
            head={['Campaign', 'Status', 'Impressions', 'Clicks', 'CTR']}
            rows={(campaigns.data ?? []).map((c) => ({
              key: c.campaignId,
              cells: [
                c.status === 'DELETED' ? (
                  c.campaignName
                ) : (
                  <Link
                    key="n"
                    to={`${AD_BASE}/campaigns/${c.campaignId}`}
                    className="font-medium hover:underline"
                  >
                    {c.campaignName}
                  </Link>
                ),
                <StatusBadge key="s" status={c.status} />,
                formatCount(c.impressions),
                formatCount(c.clicks),
                pct(c.ctr),
              ],
            }))}
          />
        </>
      )}
    </>
  );
}

function ReportTable({
  title,
  head,
  rows,
  loading,
}: {
  title: string;
  head: string[];
  rows: Array<{ key: string; cells: ReactNode[] }>;
  loading: boolean;
}) {
  return (
    <Card className="mb-6 overflow-hidden">
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      {loading ? (
        <CardContent>
          <Skeleton className="h-24" />
        </CardContent>
      ) : rows.length === 0 ? (
        <CardContent>
          <p className="text-sm text-muted-foreground">Nothing recorded in this period.</p>
        </CardContent>
      ) : (
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {head.map((h, i) => (
                <TableHead key={h} className={i >= head.length - 3 ? 'text-right' : undefined}>
                  {h}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.key}>
                {r.cells.map((c, i) => (
                  <TableCell
                    key={i}
                    className={i >= r.cells.length - 3 ? 'text-right tabular-nums' : undefined}
                  >
                    {c}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Card>
  );
}

/* =============================================================== performance panel (detail pages) */

/** Last-30-days impressions, clicks and CTR for one ad, campaign or placement. */
export function PerformancePanel({
  filter,
}: {
  filter: Pick<AnalyticsFilters, 'adId' | 'campaignId' | 'placementId'>;
}) {
  const range = rangeFor('30d');
  const filters: AnalyticsFilters = { ...range, ...filter };
  const canRead = useCan('ad.analytics.read');
  const overview = useAdOverview(filters, canRead);
  const trends = useAdTrends(filters, canRead);
  const query = new URLSearchParams(
    Object.entries(filter).filter(([, v]) => v) as Array<[string, string]>,
  ).toString();

  if (!canRead) return <p className="text-sm text-muted-foreground">You do not have access to analytics.</p>;
  if (overview.isError) return <Alert>{errorMessage(overview.error, 'Could not load performance.')}</Alert>;
  const t = overview.data?.totals;
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-3 gap-3">
        <StatTile label="Impressions" value={t ? formatCount(t.impressions) : '…'} />
        <StatTile label="Clicks" value={t ? formatCount(t.clicks) : '…'} />
        <StatTile label="CTR" value={t ? pct(t.ctr) : '…'} />
      </div>
      {trends.isLoading ? (
        <Skeleton className="h-40" />
      ) : (
        <LineChart
          title="Daily impressions, last 30 days"
          points={trendPoints(trends.data, 'impressions')}
          height={120}
          emptyText="No impressions recorded in the last 30 days."
        />
      )}
      <Link to={`${AD_BASE}/analytics?${query}`} className="text-sm text-primary hover:underline">
        Open in analytics
      </Link>
    </div>
  );
}

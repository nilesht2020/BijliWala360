import { Download, FileSpreadsheet, MapPin, RefreshCw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  PROVIDER_TYPES,
  type ReportCell,
  type ReportColumnView,
  type ReportDefinition,
  type ReportExportFormat,
  type ReportFilter,
  type ReportKey,
  type ReportResult,
} from '@bijliwala/contracts';
import { useCan } from '@/app/auth';
import { EmptyState, PageHeader, StatusBadge } from '@/components/layout/page-parts';
import { Button } from '@/components/ui/button';
import {
  Alert,
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Select,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/primitives';
import {
  exportDownloadUrl,
  useCreateReportExport,
  useReport,
  useReportCatalogue,
  useReportExports,
} from '@/features/admin/org-api';
import { useGeoCitiesByStateCode, useGeoStates } from '@/features/cms/api';
import type { ApiError } from '@/lib/api-client';
import { formatDate, formatDateTime, formatMoney } from '@/lib/format';

const FILTER_KEYS = ['from', 'to', 'stateId', 'cityId', 'providerType', 'groupBy'] as const;

export function formatCell(value: ReportCell | undefined, kind: ReportColumnView['kind']): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'number') {
    if (kind === 'money') return formatMoney(value);
    if (kind === 'percent') return `${value.toLocaleString('en-IN')}%`;
    return value.toLocaleString('en-IN');
  }
  if (kind === 'date') return formatDate(value);
  return String(value);
}

/**
 * One measure as horizontal bars (single series, so no legend: the heading names it). Each bar
 * shows its value on hover and focus; the table below is the accessible view of the same data.
 */
function ReportChart({ result }: { result: ReportResult }) {
  const valueKeys = result.chart?.valueKeys ?? [];
  const [measure, setMeasure] = useState(valueKeys[0] ?? '');
  const labelKey = result.chart?.labelKey;
  const column = result.columns.find((c) => c.key === measure);
  const bars = useMemo(() => {
    if (!labelKey || !measure) return [];
    return result.rows.slice(0, 20).map((r) => ({
      label: String(r[labelKey] ?? '—'),
      value: typeof r[measure] === 'number' ? (r[measure] as number) : 0,
    }));
  }, [result.rows, labelKey, measure]);
  if (!column || bars.length === 0) return null;
  const max = Math.max(...bars.map((b) => b.value), 0);

  return (
    <Card className="mb-4">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle className="text-base">{column.label}</CardTitle>
        {valueKeys.length > 1 && (
          <Select
            aria-label="Measure to chart"
            className="w-auto"
            value={measure}
            onChange={(e) => setMeasure(e.target.value)}
          >
            {valueKeys.map((k) => (
              <option key={k} value={k}>
                {result.columns.find((c) => c.key === k)?.label ?? k}
              </option>
            ))}
          </Select>
        )}
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col gap-0.5" aria-label={`${column.label} chart`}>
          {bars.map((b, i) => {
            const text = formatCell(b.value, column.kind);
            return (
              <li
                key={`${b.label}-${i}`}
                tabIndex={0}
                title={`${b.label}: ${text}`}
                className="group grid grid-cols-[minmax(6rem,12rem)_1fr_auto] items-center gap-3 rounded py-1 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="truncate text-muted-foreground">{b.label}</span>
                <span className="relative h-3">
                  <span
                    className="absolute inset-y-0 left-0 rounded-r bg-primary/80 group-hover:bg-primary group-focus-visible:bg-primary"
                    style={{
                      width: max > 0 ? `${Math.max((b.value / max) * 100, b.value > 0 ? 1 : 0)}%` : '0%',
                    }}
                  />
                </span>
                <span className="tabular w-24 text-right">{text}</span>
              </li>
            );
          })}
        </ul>
        {result.rows.length > 20 && (
          <p className="mt-2 text-xs text-muted-foreground">
            Chart shows the first 20 rows; the table has them all.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function ReportTable({ result }: { result: ReportResult }) {
  if (result.rows.length === 0)
    return (
      <EmptyState title="No records match these filters" description="Widen the dates or remove a filter." />
    );
  return (
    <div className="overflow-x-auto rounded-xl border">
      <Table>
        <TableHeader>
          <TableRow>
            {result.columns.map((c) => (
              <TableHead key={c.key} className={c.kind === 'text' || c.kind === 'date' ? '' : 'text-right'}>
                {c.label}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {result.rows.map((r, i) => (
            <TableRow key={i}>
              {result.columns.map((c) => (
                <TableCell
                  key={c.key}
                  className={c.kind === 'text' || c.kind === 'date' ? '' : 'tabular text-right'}
                >
                  {formatCell(r[c.key], c.kind)}
                </TableCell>
              ))}
            </TableRow>
          ))}
          {result.totals && (
            <TableRow className="bg-muted/50 font-semibold">
              {result.columns.map((c, i) => (
                <TableCell
                  key={c.key}
                  className={c.kind === 'text' || c.kind === 'date' ? '' : 'tabular text-right'}
                >
                  {i === 0
                    ? 'Total'
                    : c.key in result.totals!
                      ? formatCell(result.totals![c.key], c.kind)
                      : ''}
                </TableCell>
              ))}
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}

function Filters({
  def,
  filter,
  onChange,
}: {
  def: ReportDefinition;
  filter: ReportFilter;
  onChange: (patch: Partial<Record<(typeof FILTER_KEYS)[number], string | undefined>>) => void;
}) {
  const states = useGeoStates();
  const state = states.data?.find((s) => s.id === filter.stateId);
  const cities = useGeoCitiesByStateCode(state?.gstStateCode);
  const has = (f: ReportDefinition['filters'][number]) => def.filters.includes(f);
  return (
    <div className="mb-4 flex flex-wrap items-end gap-3">
      {has('dateRange') && (
        <>
          <label className="flex flex-col gap-1 text-sm">
            <Label htmlFor="rpt-from">From</Label>
            <Input
              id="rpt-from"
              type="date"
              value={filter.from ?? ''}
              onChange={(e) => onChange({ from: e.target.value || undefined })}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <Label htmlFor="rpt-to">To</Label>
            <Input
              id="rpt-to"
              type="date"
              value={filter.to ?? ''}
              onChange={(e) => onChange({ to: e.target.value || undefined })}
            />
          </label>
        </>
      )}
      {has('location') && (
        <>
          <label className="flex flex-col gap-1 text-sm">
            <Label htmlFor="rpt-state">State</Label>
            <Select
              id="rpt-state"
              value={filter.stateId ?? ''}
              onChange={(e) => onChange({ stateId: e.target.value || undefined, cityId: undefined })}
            >
              <option value="">All states</option>
              {(states.data ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <Label htmlFor="rpt-city">City</Label>
            <Select
              id="rpt-city"
              value={filter.cityId ?? ''}
              disabled={!filter.stateId}
              onChange={(e) => onChange({ cityId: e.target.value || undefined })}
            >
              <option value="">All cities</option>
              {(cities.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </label>
        </>
      )}
      {has('providerType') && (
        <label className="flex flex-col gap-1 text-sm">
          <Label htmlFor="rpt-ptype">Provider type</Label>
          <Select
            id="rpt-ptype"
            value={filter.providerType ?? ''}
            onChange={(e) => onChange({ providerType: e.target.value || undefined })}
          >
            <option value="">Technicians and vendors</option>
            {PROVIDER_TYPES.map((p) => (
              <option key={p} value={p}>
                {p === 'PROFESSIONAL' ? 'Technicians' : 'Vendors'}
              </option>
            ))}
          </Select>
        </label>
      )}
      {has('groupBy') && (
        <label className="flex flex-col gap-1 text-sm">
          <Label htmlFor="rpt-group">Group by</Label>
          <Select
            id="rpt-group"
            value={filter.groupBy ?? ''}
            onChange={(e) => onChange({ groupBy: e.target.value || undefined })}
          >
            <option value="">Automatic</option>
            <option value="state">State</option>
            <option value="city">City</option>
          </Select>
        </label>
      )}
    </div>
  );
}

function ExportsPanel() {
  const exports = useReportExports(true);
  const [error, setError] = useState<string | null>(null);
  const items = exports.data ?? [];
  if (items.length === 0) return null;
  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle className="text-base">Your exports</CardTitle>
        <CardDescription>Files are built in the background and kept for a few days.</CardDescription>
      </CardHeader>
      <CardContent>
        {error && <Alert className="mb-3">{error}</Alert>}
        <ul className="divide-y rounded-lg border">
          {items.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2 text-sm">
              <div className="min-w-0">
                <p className="font-medium">
                  {e.title} · {e.format}
                </p>
                <p className="text-xs text-muted-foreground">
                  Requested {formatDateTime(e.createdAt)}
                  {e.rowCount !== undefined ? ` · ${e.rowCount} rows` : ''}
                  {e.error ? ` · ${e.error}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={e.status} />
                {e.status === 'READY' && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={async () => {
                      setError(null);
                      try {
                        const { url } = await exportDownloadUrl(e.id);
                        window.location.assign(url);
                      } catch (err) {
                        setError((err as ApiError).message);
                      }
                    }}
                  >
                    <Download /> Download
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

/** Admin reports hub (FR-RPT-01..14): pick a report, filter it, read it, chart it, export it. */
export function ReportsPage() {
  const catalogue = useReportCatalogue();
  const canExport = useCan('report.export');
  const createExport = useCreateReportExport();
  const [params, setParams] = useSearchParams();
  const [exportError, setExportError] = useState<string | null>(null);
  const defs = catalogue.data ?? [];
  const key = (params.get('report') ?? defs[0]?.key) as ReportKey | undefined;
  const def = defs.find((d) => d.key === key);
  const filter: ReportFilter = Object.fromEntries(
    FILTER_KEYS.flatMap((k) => (params.get(k) ? [[k, params.get(k)]] : [])),
  ) as ReportFilter;
  const report = useReport(def ? key : undefined, filter);

  const setFilter = (patch: Partial<Record<string, string | undefined>>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setParams(next, { replace: true });
  };
  const choose = (k: string) => {
    const next = new URLSearchParams(params);
    next.set('report', k);
    setParams(next);
  };
  const requestExport = (format: ReportExportFormat) => {
    if (!def) return;
    setExportError(null);
    createExport.mutate(
      { reportKey: def.key, format, filters: filter },
      { onError: (e) => setExportError((e as ApiError).message) },
    );
  };

  const groups = [...new Set(defs.map((d) => d.group))];

  return (
    <>
      <PageHeader
        title="Reports"
        description="Business reports from live records. Filter, read on screen, or export for every row."
        actions={
          canExport && def ? (
            <>
              <Button variant="outline" onClick={() => requestExport('CSV')} loading={createExport.isPending}>
                <FileSpreadsheet /> Export CSV
              </Button>
              <Button
                variant="outline"
                onClick={() => requestExport('XLSX')}
                loading={createExport.isPending}
              >
                <FileSpreadsheet /> Export Excel
              </Button>
            </>
          ) : undefined
        }
      />
      {catalogue.isLoading && <Skeleton className="h-64 w-full" />}
      {catalogue.isError && <Alert>Reports could not be loaded. Try again shortly.</Alert>}
      {catalogue.data && defs.length === 0 && <EmptyState title="No reports are available to your role" />}
      {exportError && <Alert className="mb-4">{exportError}</Alert>}
      {createExport.isSuccess && (
        <Alert tone="success" className="mb-4">
          Export requested. It appears under “Your exports” when ready.
        </Alert>
      )}

      {def && (
        <div className="grid gap-6 lg:grid-cols-[16rem_1fr]">
          <nav aria-label="Reports" className="hidden lg:block">
            {groups.map((g) => (
              <div key={g} className="mb-4">
                <p className="mb-1 text-xs font-semibold uppercase text-muted-foreground">{g}</p>
                <ul className="flex flex-col">
                  {defs
                    .filter((d) => d.group === g)
                    .map((d) => (
                      <li key={d.key}>
                        <button
                          type="button"
                          onClick={() => choose(d.key)}
                          aria-current={d.key === def.key ? 'page' : undefined}
                          className={
                            'w-full rounded-lg px-3 py-1.5 text-left text-sm hover:bg-accent ' +
                            (d.key === def.key ? 'bg-accent font-medium text-primary' : '')
                          }
                        >
                          {d.title}
                        </button>
                      </li>
                    ))}
                </ul>
              </div>
            ))}
          </nav>

          <div className="min-w-0">
            <label className="mb-4 flex flex-col gap-1 text-sm lg:hidden">
              <Label htmlFor="rpt-pick">Report</Label>
              <Select id="rpt-pick" value={def.key} onChange={(e) => choose(e.target.value)}>
                {defs.map((d) => (
                  <option key={d.key} value={d.key}>
                    {d.title}
                  </option>
                ))}
              </Select>
            </label>
            <div className="mb-3">
              <h2 className="text-xl font-semibold">{def.title}</h2>
              <p className="text-sm text-muted-foreground">
                {def.description} <span className="text-xs">({def.requirements.join(', ')})</span>
              </p>
            </div>
            <Filters def={def} filter={filter} onChange={setFilter} />

            {report.isLoading && <Skeleton className="h-64 w-full" />}
            {report.isError && <Alert>{(report.error as ApiError).message}</Alert>}
            {report.data && (
              <>
                <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span>
                    {formatDate(report.data.filters.from)} to {formatDate(report.data.filters.to)} · generated{' '}
                    {formatDateTime(report.data.generatedAt)}
                  </span>
                  {report.data.locationLimited && (
                    <Badge tone="info">
                      <MapPin className="mr-1 size-3" aria-hidden /> Your assigned locations only
                    </Badge>
                  )}
                  {report.isFetching && <RefreshCw className="size-3 animate-spin" aria-label="Updating" />}
                </div>
                {report.data.truncated && (
                  <Alert tone="warning" className="mb-3">
                    Showing the first {report.data.rows.length} rows. Export the report for every row.
                  </Alert>
                )}
                <ReportChart key={report.data.key} result={report.data} />
                <ReportTable result={report.data} />
              </>
            )}
            {canExport && <ExportsPanel />}
          </div>
        </div>
      )}
    </>
  );
}

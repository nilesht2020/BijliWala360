import { Table as TableIcon, LineChart as LineIcon } from 'lucide-react';
import {
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { cn } from '@/lib/utils';

/**
 * Small, dependency-free charts for admin reports (decision D-4). One measure per chart, one axis,
 * one hue (the brand primary), recessive hairline grid, text in text colours. Every chart has a
 * keyboard-reachable tooltip and a table view, so no value depends on hover or colour.
 */

const compact = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 });
const full = new Intl.NumberFormat('en-IN');

export function formatCount(n: number): string {
  return n >= 10_000 ? compact.format(n) : full.format(n);
}

/** Round an axis maximum up to 1, 2 or 5 × 10^k so ticks are clean numbers. */
export function niceMax(value: number): number {
  if (value <= 0) return 1;
  const exp = 10 ** Math.floor(Math.log10(value));
  const f = value / exp;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * exp;
}

const shortDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });

/* ------------------------------------------------------------------ stat tile */

export function StatTile({
  label,
  value,
  hint,
  className,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('rounded-xl border bg-card p-4', className)}>
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ line chart */

export interface SeriesPoint {
  x: string;
  y: number;
}

/**
 * Single-series line over dates: 2px line, 10% area wash, end dot, crosshair tooltip that snaps to
 * the nearest day (pointer or arrow keys), and a table toggle.
 */
export function LineChart({
  title,
  points,
  format = formatCount,
  height = 160,
  emptyText = 'Nothing recorded in this period.',
}: {
  title: string;
  points: SeriesPoint[];
  format?: (n: number) => string;
  height?: number;
  emptyText?: string;
}) {
  const id = useId();
  const plot = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);
  const max = useMemo(() => niceMax(Math.max(0, ...points.map((p) => p.y))), [points]);
  const allZero = points.every((p) => p.y === 0);
  const n = points.length;
  const xAt = (i: number) => (n <= 1 ? 50 : (i / (n - 1)) * 100);
  const yAt = (v: number) => 100 - (v / max) * 100;
  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i)},${yAt(p.y)}`).join(' ');
  const area = n > 0 ? `${line} L${xAt(n - 1)},100 L${xAt(0)},100 Z` : '';
  const last = points[n - 1];

  const pick = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    setActive(n <= 1 ? 0 : Math.round(ratio * (n - 1)));
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (n === 0) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const step = e.key === 'ArrowRight' ? 1 : -1;
      setActive((cur) => Math.min(n - 1, Math.max(0, (cur ?? (step > 0 ? -1 : n)) + step)));
    }
    if (e.key === 'Escape') setActive(null);
  };
  const shown = active !== null ? points[active] : undefined;

  return (
    <figure className="flex flex-col gap-2" aria-labelledby={`${id}-t`}>
      <figcaption className="flex items-center justify-between gap-2">
        <span id={`${id}-t`} className="text-sm font-medium">
          {title}
        </span>
        {!allZero && (
          <button
            type="button"
            onClick={() => setAsTable((v) => !v)}
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-pressed={asTable}
          >
            {asTable ? (
              <LineIcon className="size-3.5" aria-hidden />
            ) : (
              <TableIcon className="size-3.5" aria-hidden />
            )}
            {asTable ? 'Chart' : 'Table'}
          </button>
        )}
      </figcaption>

      {allZero ? (
        <div
          className="flex items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground"
          style={{ height }}
        >
          {emptyText}
        </div>
      ) : asTable ? (
        <div className="max-h-64 overflow-y-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-muted text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-1.5 font-medium">Date</th>
                <th className="px-3 py-1.5 text-right font-medium">{title}</th>
              </tr>
            </thead>
            <tbody>
              {points.map((p) => (
                <tr key={p.x} className="border-t">
                  <td className="px-3 py-1">{shortDate(p.x)}</td>
                  <td className="px-3 py-1 text-right tabular-nums">{format(p.y)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="flex gap-2">
          {/* y-axis: 0, half, max */}
          <div
            className="flex shrink-0 flex-col justify-between text-right text-[11px] tabular-nums text-muted-foreground"
            style={{ height }}
          >
            <span>{format(max)}</span>
            <span>{format(max / 2)}</span>
            <span>0</span>
          </div>
          <div className="min-w-0 flex-1">
            <div
              ref={plot}
              className="relative touch-none rounded outline-none focus-visible:ring-2 focus-visible:ring-ring"
              style={{ height }}
              tabIndex={0}
              role="img"
              aria-label={`${title}: ${n} days, highest ${format(Math.max(...points.map((p) => p.y)))}. Use the arrow keys to read each day.`}
              onPointerMove={pick}
              onPointerDown={pick}
              onPointerLeave={() => setActive(null)}
              onKeyDown={onKey}
              onBlur={() => setActive(null)}
            >
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="absolute inset-0 size-full overflow-visible"
                aria-hidden
              >
                {[0, 50, 100].map((y) => (
                  <line
                    key={y}
                    x1={0}
                    x2={100}
                    y1={y}
                    y2={y}
                    className="stroke-border"
                    strokeWidth={1}
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
                <path d={area} className="fill-primary" fillOpacity={0.1} />
                <path
                  d={line}
                  fill="none"
                  className="stroke-primary"
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
              {/* End dot in HTML so it stays round when the SVG stretches. */}
              {last && (
                <span
                  className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary ring-2 ring-background"
                  style={{ left: `${xAt(n - 1)}%`, top: `${yAt(last.y)}%` }}
                  aria-hidden
                />
              )}
              {shown && active !== null && (
                <>
                  <span
                    className="pointer-events-none absolute inset-y-0 w-px bg-foreground/30"
                    style={{ left: `${xAt(active)}%` }}
                    aria-hidden
                  />
                  <span
                    className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary ring-2 ring-background"
                    style={{ left: `${xAt(active)}%`, top: `${yAt(shown.y)}%` }}
                    aria-hidden
                  />
                  <div
                    role="status"
                    className={cn(
                      'pointer-events-none absolute top-0 z-10 whitespace-nowrap rounded-md border bg-card px-2 py-1 text-xs shadow-md',
                      xAt(active) > 60 ? '-translate-x-full -ml-2' : 'ml-2',
                    )}
                    style={{ left: `${xAt(active)}%` }}
                  >
                    <span className="font-semibold tabular-nums">{format(shown.y)}</span>{' '}
                    <span className="text-muted-foreground">{shortDate(shown.x)}</span>
                  </div>
                </>
              )}
            </div>
            <div className="mt-1 flex justify-between text-[11px] text-muted-foreground">
              <span>{points[0] ? shortDate(points[0].x) : ''}</span>
              {n > 2 && <span>{shortDate(points[Math.floor((n - 1) / 2)]!.x)}</span>}
              <span>{last ? shortDate(last.x) : ''}</span>
            </div>
          </div>
        </div>
      )}
    </figure>
  );
}

/* ------------------------------------------------------------------ ranked horizontal bars */

export interface BarItem {
  key: string;
  label: ReactNode;
  value: number;
  /** Extra text after the value, e.g. "· 4.2% CTR". */
  detail?: string;
  href?: string;
}

/**
 * Ranked horizontal bars (one series, one baseline). Bars are ≤ 12px with a rounded data end,
 * value at the tip in text colour; the full row is the hover/focus target.
 */
export function BarList({
  items,
  format = formatCount,
  emptyText = 'Nothing recorded in this period.',
  renderLink,
}: {
  items: BarItem[];
  format?: (n: number) => string;
  emptyText?: string;
  renderLink?: (item: BarItem, children: ReactNode) => ReactNode;
}) {
  const max = Math.max(0, ...items.map((i) => i.value));
  if (items.length === 0 || max === 0)
    return (
      <div className="flex h-24 items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">
        {emptyText}
      </div>
    );
  return (
    <ul className="flex flex-col gap-3">
      {items.map((item) => {
        const row = (
          <div
            className="flex flex-col gap-1"
            title={`${format(item.value)}${item.detail ? ` ${item.detail}` : ''}`}
          >
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate">{item.label}</span>
              <span className="shrink-0 tabular-nums">
                <span className="font-semibold">{format(item.value)}</span>
                {item.detail && <span className="text-xs text-muted-foreground"> {item.detail}</span>}
              </span>
            </div>
            <div className="h-3 w-full">
              <div
                className="h-full rounded-r bg-primary"
                style={{ width: `${Math.max((item.value / max) * 100, item.value > 0 ? 1.5 : 0)}%` }}
              />
            </div>
          </div>
        );
        return <li key={item.key}>{renderLink ? renderLink(item, row) : row}</li>;
      })}
    </ul>
  );
}

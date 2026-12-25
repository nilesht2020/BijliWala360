import { useState, type ReactNode } from 'react';
import {
  AD_PACKAGE_PRICE_UNITS,
  AD_PLACEMENT_REGISTRY,
  stateNameOf,
  type AdInventoryView,
  type AdPackagePricingModel,
  type AdPaymentView,
  type AdPlacementId,
  type AdvCampaignPrice,
  type AdvCampaignStatsView,
  type AdvCampaignView,
} from '@bijliwala/contracts';
import { LineChart, StatTile, formatCount } from '@/components/charts/charts';
import { StatusBadge } from '@/components/layout/page-parts';
import {
  Alert,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Table,
} from '@/components/ui/primitives';
import { Detail } from '@/features/demand/components';
import { formatDate, formatDateTime, formatMoney, humanize } from '@/lib/format';
import { cn } from '@/lib/utils';

/** Shared pieces of the advertiser portal and the staff marketplace screens (Phase 8b). */

export function placementName(id: AdPlacementId): string {
  return AD_PLACEMENT_REGISTRY.find((p) => p.placementId === id)?.name ?? humanize(id);
}

export function packagePriceLabel(p: {
  pricingModel: AdPackagePricingModel;
  pricePaise: number;
  gstRateBp: number;
}) {
  const gst = p.gstRateBp ? ` + ${p.gstRateBp / 100}% GST` : '';
  return `${formatMoney(p.pricePaise)} / ${AD_PACKAGE_PRICE_UNITS[p.pricingModel]}${gst}`;
}

export const isUsagePriced = (m: AdPackagePricingModel) => m === 'CPC' || m === 'CPM';

/** Subtotal, GST and total of a campaign price. */
export function PriceLines({ price, usage }: { price: AdvCampaignPrice; usage: boolean }) {
  const rows: Array<[string, number, boolean?]> = [
    [usage ? 'Prepaid budget' : `${price.units} × package (${price.days} days)`, price.subtotalPaise],
    ['GST', price.gstPaise],
    ['Total to pay', price.totalPaise, true],
  ];
  return (
    <dl className="divide-y rounded-lg border text-sm">
      {rows.map(([label, v, strong]) => (
        <div key={label} className={cn('flex justify-between gap-3 px-3 py-2', strong && 'font-semibold')}>
          <dt>{label}</dt>
          <dd className="tabular-nums">{formatMoney(v)}</dd>
        </div>
      ))}
    </dl>
  );
}

function CreativeImage({
  label,
  url,
  width,
  height,
}: {
  label: string;
  url: string | null;
  width: number | null;
  height: number | null;
}) {
  return (
    <figure className="flex flex-col gap-1">
      {url ? (
        <img src={url} alt="" className="max-h-48 w-full rounded-md border bg-muted object-contain" />
      ) : (
        <div className="flex h-24 items-center justify-center rounded-md border border-dashed text-xs text-muted-foreground">
          Image is being checked
        </div>
      )}
      <figcaption className="text-xs text-muted-foreground">
        {label}
        {width && height ? ` · ${width} × ${height} px` : ''}
      </figcaption>
    </figure>
  );
}

/** Everything about a campaign that the advertiser and the reviewer both need to see. */
export function AdvCampaignSummary({ c }: { c: AdvCampaignView }) {
  const usage = isUsagePriced(c.package.pricingModel);
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Booking</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-3 sm:grid-cols-2">
              <Detail label="Objective">{humanize(c.objective)}</Detail>
              <Detail label="Dates">
                {formatDate(c.startDate)} to {formatDate(c.endDate)}
              </Detail>
              <Detail label="Placements">{c.placementIds.map(placementName).join(', ')}</Detail>
              <Detail label="Package">
                {c.package.name}
                <span className="block text-xs text-muted-foreground">
                  {packagePriceLabel(c.package)}
                  {c.package.exclusive ? ' · exclusive' : ''}
                </span>
              </Detail>
              <Detail label="States">
                {c.targeting.states.length
                  ? c.targeting.states.map((s) => stateNameOf(s) ?? s).join(', ')
                  : 'All India'}
              </Detail>
              <Detail label="Devices">
                {c.targeting.devices.length ? c.targeting.devices.map(humanize).join(', ') : 'All devices'}
              </Detail>
            </dl>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Creative</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <CreativeImage label="Desktop and tablet" {...c.creative.desktop} />
              {c.creative.mobile && <CreativeImage label="Mobile" {...c.creative.mobile} />}
            </div>
            <dl className="grid gap-3 sm:grid-cols-2">
              {c.creative.headline && <Detail label="Headline">{c.creative.headline}</Detail>}
              <Detail label="Image description">{c.creative.altText}</Detail>
              <Detail label="Opens">
                <a
                  href={c.creative.destinationUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="underline"
                >
                  {c.creative.destinationUrl}
                </a>
              </Detail>
              {c.creative.callToAction && <Detail label="Button text">{c.creative.callToAction}</Detail>}
            </dl>
          </CardContent>
        </Card>
      </div>
      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Price</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {c.price ? (
              <PriceLines price={c.price} usage={usage} />
            ) : (
              <p className="text-sm">Not priced yet.</p>
            )}
            {c.paymentDueAt && (
              <p className="text-xs text-muted-foreground">
                Placement days are held for you until {formatDateTime(c.paymentDueAt)}.
              </p>
            )}
            {c.paidAt && <p className="text-xs text-muted-foreground">Paid {formatDateTime(c.paidAt)}.</p>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">History</CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="flex flex-col gap-3">
              {[...c.history].reverse().map((h, i) => (
                <li key={i} className="text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <StatusBadge status={h.status} />
                    <span className="text-xs text-muted-foreground">{formatDateTime(h.at)}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {h.bySide === 'SYSTEM' ? 'Automatic' : h.bySide === 'STAFF' ? 'Our team' : 'Advertiser'}
                  </p>
                  {h.note && <p className="mt-1 text-xs">{h.note}</p>}
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

/** Impressions, clicks, CTR and spend (FR-ADD-05). */
export function AdvStatsPanel({ stats }: { stats: AdvCampaignStatsView }) {
  const t = stats.totals;
  return (
    <div className="flex flex-col gap-4">
      {!stats.hasEvents && (
        <Alert tone="info">
          No views or clicks have been recorded for this campaign yet. Numbers appear here once it is shown on
          the site.
        </Alert>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Impressions" value={formatCount(t.impressions)} />
        <StatTile label="Clicks" value={formatCount(t.clicks)} />
        <StatTile label="Click-through rate" value={`${(t.ctr * 100).toFixed(2)}%`} />
        <StatTile
          label="Spent"
          value={formatMoney(t.spendPaise)}
          hint={t.remainingPaise != null ? `${formatMoney(t.remainingPaise)} left` : undefined}
        />
      </div>
      <LineChart
        title="Impressions by day"
        points={stats.daily.map((d) => ({ x: d.date, y: d.impressions }))}
      />
      {stats.byPlacement.length > 0 && (
        <Table className="w-full text-sm">
          <caption className="mb-2 text-left font-medium">By placement</caption>
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="py-1 font-medium">Placement</th>
              <th className="py-1 text-right font-medium">Impressions</th>
              <th className="py-1 text-right font-medium">Clicks</th>
            </tr>
          </thead>
          <tbody>
            {stats.byPlacement.map((p) => (
              <tr key={p.placementId} className="border-t">
                <td className="py-1.5">{placementName(p.placementId)}</td>
                <td className="py-1.5 text-right tabular-nums">{formatCount(p.impressions)}</td>
                <td className="py-1.5 text-right tabular-nums">{formatCount(p.clicks)}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </div>
  );
}

/** Payments for one campaign, newest first. */
export function AdPaymentList({
  payments,
  actions,
}: {
  payments: AdPaymentView[];
  actions?: (p: AdPaymentView) => ReactNode;
}) {
  if (payments.length === 0) return <p className="text-sm text-muted-foreground">No payments yet.</p>;
  return (
    <ul className="divide-y rounded-lg border">
      {payments.map((p) => (
        <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2 text-sm">
          <div>
            <p className="font-medium">{p.paymentNo}</p>
            <p className="text-xs text-muted-foreground">
              {formatDateTime(p.paidAt ?? p.createdAt)}
              {p.method ? ` · ${humanize(p.method)}` : ''}
              {p.refundedPaise > 0 ? ` · ${formatMoney(p.refundedPaise)} refunded` : ''}
            </p>
            {p.failureReason && <p className="text-xs text-destructive">{p.failureReason}</p>}
          </div>
          <div className="flex items-center gap-2">
            <span className="tabular-nums">{formatMoney(p.amountPaise)}</span>
            <StatusBadge status={p.status} />
            {p.needsRefund && <StatusBadge status="NEEDS_REFUND" label="Needs refund" />}
            {actions?.(p)}
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * Free bookings per placement and day (FR-ADV-04). `highlight` limits the grid to the placements a
 * campaign uses; days with no room are marked.
 */
export function InventoryGrid({ rows, highlight }: { rows: AdInventoryView[]; highlight?: AdPlacementId[] }) {
  const shown = highlight?.length ? rows.filter((r) => highlight.includes(r.placementId)) : rows;
  if (shown.length === 0) return <p className="text-sm text-muted-foreground">No placements to show.</p>;
  const days = shown[0]?.days ?? [];
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-0 text-xs">
        <thead>
          <tr>
            <th className="sticky left-0 bg-card px-2 py-1 text-left font-medium">Placement</th>
            {days.map((d) => (
              <th key={d.date} className="px-1 py-1 text-center font-normal text-muted-foreground">
                {new Date(`${d.date}T00:00:00Z`).toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  timeZone: 'UTC',
                })}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map((r) => (
            <tr key={r.placementId}>
              <th scope="row" className="sticky left-0 bg-card px-2 py-1 text-left font-medium">
                {r.name}
                <span className="block font-normal text-muted-foreground">
                  {r.capacity === 0 ? 'Not for sale' : `${r.capacity} per day`}
                </span>
              </th>
              {r.days.map((d) => (
                <td
                  key={d.date}
                  className={cn(
                    'border border-background px-1 py-1 text-center tabular-nums',
                    d.free === 0 ? 'bg-destructive/15 text-destructive' : 'bg-success/15',
                  )}
                  title={`${d.reserved} booked${d.exclusive ? ' (exclusive)' : ''}, ${d.free} free`}
                >
                  {d.free}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-muted-foreground">Numbers are bookings still free on each day.</p>
    </div>
  );
}

/** From/to date pair for inventory checks. */
export function DateRangeInputs({
  from,
  to,
  onChange,
}: {
  from: string;
  to: string;
  onChange: (v: { from: string; to: string }) => void;
}) {
  const [id] = useState(() => Math.random().toString(36).slice(2));
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-from`}>From</Label>
        <Input
          id={`${id}-from`}
          type="date"
          value={from}
          onChange={(e) => onChange({ from: e.target.value, to })}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-to`}>To</Label>
        <Input
          id={`${id}-to`}
          type="date"
          value={to}
          onChange={(e) => onChange({ from, to: e.target.value })}
        />
      </div>
    </div>
  );
}

export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Today's date in India (YYYY-MM-DD). */
export function todayIst(): string {
  return new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
}

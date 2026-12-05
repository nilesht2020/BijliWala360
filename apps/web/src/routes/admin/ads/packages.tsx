import type { ColumnDef } from '@tanstack/react-table';
import { Plus, Power } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  AD_PACKAGE_PRICE_UNITS,
  AD_PACKAGE_PRICING_MODELS,
  AD_PACKAGE_STATUSES,
  AD_PLACEMENT_REGISTRY,
  adPackageInputSchema,
  type AdPackageInput,
  type AdPackagePricingModel,
  type AdPackageView,
  type AdPlacementId,
} from '@bijliwala/contracts';
import { useCan } from '@/app/auth';
import { MoneyInput } from '@/components/forms/inputs';
import { DataTable, useListParams } from '@/components/data-table/data-table';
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
import { Alert, Checkbox, Input, Label, Select, Textarea } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/toast';
import { usePackages, useSavePackage, useSetPackageStatus } from '@/features/ads/api';
import { packagePriceLabel as priceLabel } from '@/features/advertising/components';
import { formatDate, humanize } from '@/lib/format';
import { errorMessage, placementName } from './shared';

export const PRICING_LABELS: Record<AdPackagePricingModel, string> = {
  FIXED_DAILY: 'Fixed — daily',
  FIXED_WEEKLY: 'Fixed — weekly',
  FIXED_MONTHLY: 'Fixed — monthly',
  CPC: 'Cost per click (CPC)',
  CPM: 'Cost per 1,000 impressions (CPM)',
};

/** "₹500.00 / day + 18% GST" */
/** Kept for existing imports; the label lives with the other advertising helpers. */
export { priceLabel };

const columns: ColumnDef<AdPackageView, unknown>[] = [
  {
    id: 'name',
    header: 'Package',
    cell: ({ row }) => (
      <div>
        <p className="font-medium">{row.original.name}</p>
        <p className="text-xs text-muted-foreground">{row.original.code}</p>
      </div>
    ),
  },
  {
    id: 'price',
    header: 'Price',
    cell: ({ row }) => (
      <div>
        <p className="tabular text-sm">{priceLabel(row.original)}</p>
        <p className="text-xs text-muted-foreground">{PRICING_LABELS[row.original.pricingModel]}</p>
      </div>
    ),
  },
  {
    id: 'placements',
    header: 'Placements',
    cell: ({ row }) => (
      <span className="text-xs">{row.original.placementIds.map(placementName).join(', ')}</span>
    ),
  },
  {
    id: 'valid',
    header: 'On sale',
    cell: ({ row }) => (
      <span className="text-xs">
        {formatDate(row.original.effectiveFrom)} –{' '}
        {row.original.effectiveTo ? formatDate(row.original.effectiveTo) : 'no end'}
      </span>
    ),
  },
  { id: 'campaigns', header: 'Campaigns', cell: ({ row }) => row.original.campaignCount },
  {
    id: 'status',
    header: 'Status',
    cell: ({ row }) => (
      <StatusBadge
        status={row.original.status}
        label={row.original.status === 'ACTIVE' ? 'On sale' : 'Off'}
      />
    ),
  },
];

/* =============================================================== list */

export function PackagesPage() {
  const canManage = useCan('ad.package.manage');
  const [editing, setEditing] = useState<AdPackageView | 'new' | null>(null);
  const { page, pageSize, filters, setPage, setFilter } = useListParams([
    'search',
    'status',
    'pricingModel',
  ] as const);
  const list = usePackages({ page, pageSize, ...filters });

  return (
    <>
      <PageHeader
        title="Packages"
        description="The advertising price list (subscription plans). A campaign keeps the price it was sold on, so changing a price here only affects new campaigns."
        actions={
          canManage && (
            <Button onClick={() => setEditing('new')}>
              <Plus aria-hidden /> New package
            </Button>
          )
        }
      />
      {list.isError ? (
        <Alert>{errorMessage(list.error, 'Could not load packages.')}</Alert>
      ) : (
        <DataTable
          columns={columns}
          data={list.data?.items}
          meta={list.data?.meta}
          isLoading={list.isLoading}
          onPageChange={setPage}
          getRowId={(r) => r.id}
          {...(canManage ? { onRowClick: (r: AdPackageView) => setEditing(r) } : {})}
          emptyTitle={Object.keys(filters).length ? 'No packages match' : 'No packages yet'}
          renderMobileCard={(p) => (
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{p.name}</p>
                <p className="text-xs text-muted-foreground">{priceLabel(p)}</p>
              </div>
              <StatusBadge status={p.status} label={p.status === 'ACTIVE' ? 'On sale' : 'Off'} />
            </div>
          )}
          toolbar={
            <>
              <Input
                aria-label="Search"
                placeholder="Name or code"
                className="sm:w-60"
                defaultValue={filters.search ?? ''}
                onKeyDown={(e) =>
                  e.key === 'Enter' && setFilter('search', e.currentTarget.value.trim() || undefined)
                }
              />
              <Select
                aria-label="Pricing model"
                className="sm:w-56"
                value={filters.pricingModel ?? ''}
                onChange={(e) => setFilter('pricingModel', e.target.value || undefined)}
              >
                <option value="">All pricing models</option>
                {AD_PACKAGE_PRICING_MODELS.map((m) => (
                  <option key={m} value={m}>
                    {PRICING_LABELS[m]}
                  </option>
                ))}
              </Select>
              <Select
                aria-label="Status"
                className="sm:w-40"
                value={filters.status ?? ''}
                onChange={(e) => setFilter('status', e.target.value || undefined)}
              >
                <option value="">All statuses</option>
                {AD_PACKAGE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {humanize(s)}
                  </option>
                ))}
              </Select>
            </>
          }
        />
      )}
      <PackageDialog
        key={editing === 'new' ? 'new' : editing ? `${editing.id}:${editing.version}` : 'closed'}
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        pkg={editing && editing !== 'new' ? editing : undefined}
      />
    </>
  );
}

/* =============================================================== create / edit dialog */

interface FormValue {
  name: string;
  description: string;
  pricingModel: AdPackagePricingModel;
  placementIds: AdPlacementId[];
  pricePaise: number | null;
  gstPercent: string;
  minBudgetPaise: number | null;
  effectiveFrom: string;
  effectiveTo: string;
  exclusive: boolean;
}

function PackageDialog({
  open,
  onOpenChange,
  pkg,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pkg?: AdPackageView;
}) {
  const toast = useToast();
  const save = useSavePackage(pkg?.id);
  const setStatus = useSetPackageStatus();
  const today = new Date().toISOString().slice(0, 10);
  const [value, setValue] = useState<FormValue>(() => ({
    name: pkg?.name ?? '',
    description: pkg?.description ?? '',
    pricingModel: pkg?.pricingModel ?? 'FIXED_MONTHLY',
    placementIds: pkg?.placementIds ?? [],
    pricePaise: pkg?.pricePaise ?? null,
    // Blank on a new package: the server applies the default GST rate from settings.
    gstPercent: pkg ? String(pkg.gstRateBp / 100) : '',
    minBudgetPaise: pkg?.minBudgetPaise ?? null,
    effectiveFrom: pkg?.effectiveFrom ?? today,
    effectiveTo: pkg?.effectiveTo ?? '',
    exclusive: pkg?.exclusive ?? false,
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (patch: Partial<FormValue>) => setValue((v) => ({ ...v, ...patch }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const gst = value.gstPercent.trim();
    const input = {
      name: value.name,
      ...(value.description.trim() ? { description: value.description.trim() } : {}),
      pricingModel: value.pricingModel,
      placementIds: value.placementIds,
      pricePaise: value.pricePaise ?? 0,
      ...(gst ? { gstRateBp: Math.round(Number(gst) * 100) } : {}),
      ...(value.minBudgetPaise != null ? { minBudgetPaise: value.minBudgetPaise } : {}),
      effectiveFrom: value.effectiveFrom,
      ...(value.effectiveTo ? { effectiveTo: value.effectiveTo } : {}),
      exclusive: value.exclusive,
    };
    const check = adPackageInputSchema.safeParse(input);
    if (!check.success) {
      setErrors(Object.fromEntries(check.error.issues.map((i) => [String(i.path[0] ?? 'form'), i.message])));
      return;
    }
    setErrors({});
    try {
      await save.mutateAsync({ input: check.data as AdPackageInput, version: pkg?.version });
      toast({ title: pkg ? 'Package saved' : 'Package created' });
      onOpenChange(false);
    } catch (err) {
      setErrors({ form: errorMessage(err, 'Could not save the package.') });
    }
  };

  const toggle = async () => {
    if (!pkg) return;
    const status = pkg.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    try {
      await setStatus.mutateAsync({ id: pkg.id, status, version: pkg.version });
      toast({ title: status === 'ACTIVE' ? 'Package back on sale' : 'Package switched off' });
      onOpenChange(false);
    } catch (err) {
      setErrors({ form: errorMessage(err, 'Could not change the package.') });
    }
  };

  const err = (k: string) =>
    errors[k] && (
      <p role="alert" className="text-xs font-medium text-destructive">
        {errors[k]}
      </p>
    );

  const usage = value.pricingModel === 'CPC' || value.pricingModel === 'CPM';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <form onSubmit={submit} noValidate>
          <DialogHeader>
            <DialogTitle>{pkg ? `Edit ${pkg.code}` : 'New package'}</DialogTitle>
            <DialogDescription>
              Prices are before GST. Existing campaigns keep the terms they were sold on.
            </DialogDescription>
          </DialogHeader>
          <div className="my-4 flex max-h-[60vh] flex-col gap-4 overflow-y-auto pr-1">
            {errors.form && <Alert>{errors.form}</Alert>}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="pkg-name">Name</Label>
              <Input
                id="pkg-name"
                value={value.name}
                maxLength={100}
                onChange={(e) => set({ name: e.target.value })}
              />
              {err('name')}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="pkg-desc">Description</Label>
              <Textarea
                id="pkg-desc"
                rows={2}
                maxLength={1000}
                value={value.description}
                onChange={(e) => set({ description: e.target.value })}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="pkg-model">Pricing model</Label>
                <Select
                  id="pkg-model"
                  value={value.pricingModel}
                  onChange={(e) => set({ pricingModel: e.target.value as AdPackagePricingModel })}
                >
                  {AD_PACKAGE_PRICING_MODELS.map((m) => (
                    <option key={m} value={m}>
                      {PRICING_LABELS[m]}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="pkg-price">Price per {AD_PACKAGE_PRICE_UNITS[value.pricingModel]}</Label>
                <MoneyInput
                  id="pkg-price"
                  value={value.pricePaise}
                  onChange={(paise) => set({ pricePaise: paise })}
                />
                {err('pricePaise')}
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="pkg-gst">GST %</Label>
                <Input
                  id="pkg-gst"
                  inputMode="decimal"
                  placeholder="Default from settings"
                  value={value.gstPercent}
                  onChange={(e) => set({ gstPercent: e.target.value })}
                />
                {err('gstRateBp')}
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="pkg-min">Minimum budget{usage ? '' : ' (optional)'}</Label>
                <MoneyInput
                  id="pkg-min"
                  value={value.minBudgetPaise}
                  onChange={(paise) => set({ minBudgetPaise: paise })}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="pkg-from">On sale from</Label>
                <Input
                  id="pkg-from"
                  type="date"
                  value={value.effectiveFrom}
                  onChange={(e) => set({ effectiveFrom: e.target.value })}
                />
                {err('effectiveFrom')}
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="pkg-to">Until (optional)</Label>
                <Input
                  id="pkg-to"
                  type="date"
                  value={value.effectiveTo}
                  onChange={(e) => set({ effectiveTo: e.target.value })}
                />
                {err('effectiveTo')}
              </div>
            </div>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-sm font-medium">Placements included</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {AD_PLACEMENT_REGISTRY.map((p) => (
                  <label key={p.placementId} className="flex cursor-pointer items-center gap-2 text-sm">
                    <Checkbox
                      checked={value.placementIds.includes(p.placementId)}
                      onChange={(e) =>
                        set({
                          placementIds: e.target.checked
                            ? [...value.placementIds, p.placementId]
                            : value.placementIds.filter((x) => x !== p.placementId),
                        })
                      }
                    />
                    {p.name}
                  </label>
                ))}
              </div>
              {err('placementIds')}
            </fieldset>
            <label className="flex cursor-pointer items-start gap-2 text-sm">
              <Checkbox checked={value.exclusive} onChange={(e) => set({ exclusive: e.target.checked })} />
              <span>
                Exclusive booking
                <span className="block text-xs text-muted-foreground">
                  An advertiser on this package has each placement to itself for the booked days.
                </span>
              </span>
            </label>
          </div>
          <DialogFooter>
            {pkg && (
              <Button
                type="button"
                variant="ghost"
                className="sm:mr-auto"
                loading={setStatus.isPending}
                onClick={() => void toggle()}
              >
                <Power aria-hidden /> {pkg.status === 'ACTIVE' ? 'Switch off' : 'Put back on sale'}
              </Button>
            )}
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={save.isPending}>
              {pkg ? 'Save' : 'Create'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

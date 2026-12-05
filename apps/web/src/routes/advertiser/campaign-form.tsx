import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AD_CREATIVE_MIME_TYPES,
  AD_DEVICES,
  AD_OBJECTIVES,
  ADV_CAMPAIGN_EDITABLE,
  ADVERTISER_CAN_SUBMIT,
  INDIAN_STATES,
  advCampaignInputSchema,
  advCampaignPrice,
  type AdDevice,
  type AdObjective,
  type AdPlacementId,
  type AdvCampaignInput,
  type AdvCampaignView,
} from '@bijliwala/contracts';
import { FileUpload } from '@/components/forms/file-upload';
import { MoneyInput } from '@/components/forms/inputs';
import { PageHeader } from '@/components/layout/page-parts';
import { Button } from '@/components/ui/button';
import {
  Alert,
  Card,
  CardContent,
  Checkbox,
  Input,
  Label,
  Select,
  Skeleton,
} from '@/components/ui/primitives';
import { useToast } from '@/components/ui/toast';
import {
  advertiserUploadApi,
  useAdInventory,
  useSubmitAdvCampaign,
  useAdvertiserProfile,
  useMyAdvCampaign,
  useOnSalePackages,
  useSaveAdvCampaign,
} from '@/features/advertising/api';
import {
  addDays,
  InventoryGrid,
  isUsagePriced,
  packagePriceLabel,
  placementName,
  PriceLines,
  todayIst,
} from '@/features/advertising/components';
import { ActionError } from '@/features/allocation/components';
import { ApiError } from '@/lib/api-client';
import { formatDate, formatMoney, humanize } from '@/lib/format';
import { cn } from '@/lib/utils';

/**
 * Campaign wizard (FR-CAMP-01): details → package and dates → audience → creative → review.
 * Everything is validated against the shared contract before saving; the server re-checks prices,
 * inventory and the creative.
 */

const STEPS = ['Details', 'Package and dates', 'Audience', 'Creative', 'Review'] as const;

/** Which step owns each field, so a validation error opens the right step. */
const STEP_OF: Record<string, number> = {
  name: 0,
  objective: 0,
  packageId: 1,
  placementIds: 1,
  startDate: 1,
  endDate: 1,
  budgetPaise: 1,
  targeting: 2,
  creative: 3,
};

interface Draft {
  name: string;
  objective: AdObjective;
  packageId: string;
  placementIds: AdPlacementId[];
  startDate: string;
  endDate: string;
  budgetPaise: number | null;
  states: string[];
  devices: AdDevice[];
  headline: string;
  altText: string;
  desktopAssetId: string;
  mobileAssetId: string;
  destinationUrl: string;
  callToAction: string;
}

interface Preview {
  url: string | null;
  width: number | null;
  height: number | null;
}

function draftOf(c?: AdvCampaignView): Draft {
  const start = addDays(todayIst(), 3);
  return {
    name: c?.name ?? '',
    objective: c?.objective ?? 'BRAND_AWARENESS',
    packageId: c?.package.packageId ?? '',
    placementIds: c?.placementIds ?? [],
    startDate: c?.startDate ?? start,
    endDate: c?.endDate ?? addDays(start, 29),
    budgetPaise: c?.budgetPaise ?? null,
    states: c?.targeting.states ?? [],
    devices: c?.targeting.devices ?? [],
    headline: c?.creative.headline ?? '',
    altText: c?.creative.altText ?? '',
    desktopAssetId: c?.creative.desktop.assetId ?? '',
    mobileAssetId: c?.creative.mobile?.assetId ?? '',
    destinationUrl: c?.creative.destinationUrl ?? '',
    callToAction: c?.creative.callToAction ?? '',
  };
}

function inputOf(d: Draft): unknown {
  return {
    name: d.name,
    objective: d.objective,
    placementIds: d.placementIds,
    startDate: d.startDate,
    endDate: d.endDate,
    packageId: d.packageId,
    ...(d.budgetPaise != null ? { budgetPaise: d.budgetPaise } : {}),
    targeting: { states: d.states, devices: d.devices },
    creative: {
      ...(d.headline.trim() ? { headline: d.headline.trim() } : {}),
      altText: d.altText,
      desktopAssetId: d.desktopAssetId,
      ...(d.mobileAssetId ? { mobileAssetId: d.mobileAssetId } : {}),
      destinationUrl: d.destinationUrl.trim(),
      ...(d.callToAction.trim() ? { callToAction: d.callToAction.trim() } : {}),
    },
  };
}

function Field({
  id,
  label,
  error,
  hint,
  children,
}: {
  id?: string;
  label: string;
  error?: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && !error && <p className="text-xs text-muted-foreground">{hint}</p>}
      {error && (
        <p role="alert" className="text-xs font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export function AdvCampaignFormPage() {
  const { id } = useParams();
  const existing = useMyAdvCampaign(id);
  if (id && existing.isLoading) return <Skeleton className="h-96 w-full" />;
  if (id && !existing.data) return <ActionError error={existing.error} />;
  if (existing.data && !ADV_CAMPAIGN_EDITABLE.includes(existing.data.status))
    return (
      <Alert tone="warning">
        This campaign can no longer be changed.{' '}
        <Link className="underline" to={`/advertiser/campaigns/${existing.data.id}`}>
          Back to the campaign
        </Link>
      </Alert>
    );
  return <Wizard key={existing.data?.id ?? 'new'} campaign={existing.data} />;
}

function Wizard({ campaign }: { campaign?: AdvCampaignView }) {
  const navigate = useNavigate();
  const toast = useToast();
  const profile = useAdvertiserProfile();
  const packages = useOnSalePackages();
  const save = useSaveAdvCampaign();
  const submitCampaign = useSubmitAdvCampaign();
  const [step, setStep] = useState(0);
  const [d, setD] = useState<Draft>(() => draftOf(campaign));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [desktop, setDesktop] = useState<Preview | null>(campaign ? campaign.creative.desktop : null);
  const [mobile, setMobile] = useState<Preview | null>(campaign?.creative.mobile ?? null);
  const set = (patch: Partial<Draft>) => setD((v) => ({ ...v, ...patch }));

  const pkg = useMemo(
    () => (packages.data ?? []).find((p) => p.id === d.packageId),
    [packages.data, d.packageId],
  );
  const usage = pkg ? isUsagePriced(pkg.pricingModel) : false;
  const price = pkg ? advCampaignPrice(pkg, d.startDate, d.endDate, d.budgetPaise ?? undefined) : null;
  const inventory = useAdInventory(
    'advertiser',
    pkg && d.startDate && d.endDate && d.endDate >= d.startDate
      ? { from: d.startDate, to: d.endDate, exclusive: !!pkg.exclusive }
      : null,
  );
  const full = (inventory.data ?? []).filter(
    (r) => d.placementIds.includes(r.placementId) && r.minFree === 0,
  );
  const canSubmit = !!profile.data && ADVERTISER_CAN_SUBMIT.includes(profile.data.status);

  const validate = (): AdvCampaignInput | null => {
    const check = advCampaignInputSchema.safeParse(inputOf(d));
    if (check.success) {
      setErrors({});
      return check.data;
    }
    const next: Record<string, string> = {};
    for (const i of check.error.issues) next[i.path.join('.')] ??= i.message;
    setErrors(next);
    const first = check.error.issues[0];
    setStep(STEP_OF[String(first?.path[0])] ?? 0);
    return null;
  };
  const err = (key: string) => errors[key];

  const persist = async (submit: boolean) => {
    const input = validate();
    if (!input) return;
    try {
      const saved = await save.mutateAsync({ id: campaign?.id, version: campaign?.version, input });
      let sent = false;
      if (submit)
        sent = await submitCampaign
          .mutateAsync(saved.id)
          .then(() => true)
          .catch(() => false);
      toast(
        submit && !sent
          ? {
              title: 'Draft saved',
              description: 'It could not be sent for review. Open it to try again.',
              tone: 'warning',
            }
          : { title: sent ? 'Campaign sent for review' : 'Draft saved', tone: 'success' },
      );
      navigate(`/advertiser/campaigns/${saved.id}`);
    } catch (e) {
      if (e instanceof ApiError && e.isValidation) {
        const next: Record<string, string> = {};
        for (const x of e.details) {
          const p = x.path ?? x.field;
          if (typeof p === 'string') next[p] = x.message ?? e.message;
        }
        setErrors(next);
      }
    }
  };

  const choosePackage = (packageId: string) => {
    const p = (packages.data ?? []).find((x) => x.id === packageId);
    set({
      packageId,
      placementIds: p ? [...p.placementIds] : [],
      budgetPaise: p && isUsagePriced(p.pricingModel) ? (p.minBudgetPaise ?? null) : null,
    });
  };

  return (
    <>
      <Link
        to={campaign ? `/advertiser/campaigns/${campaign.id}` : '/advertiser/campaigns'}
        className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden /> {campaign ? 'Campaign' : 'Campaigns'}
      </Link>
      <PageHeader title={campaign ? `Edit ${campaign.name}` : 'New campaign'} />
      <ol className="mb-6 flex flex-wrap gap-2" aria-label="Steps">
        {STEPS.map((s, i) => (
          <li key={s}>
            <button
              type="button"
              onClick={() => setStep(i)}
              aria-current={i === step ? 'step' : undefined}
              className={cn(
                'flex items-center gap-2 rounded-full border px-3 py-1 text-sm',
                i === step ? 'border-primary bg-primary text-primary-foreground' : 'text-muted-foreground',
              )}
            >
              <span className="tabular-nums">{i + 1}</span> {s}
            </button>
          </li>
        ))}
      </ol>
      <Card>
        <CardContent className="flex flex-col gap-4 pt-6">
          {step === 0 && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="c-name" label="Campaign name" error={err('name')}>
                <Input
                  id="c-name"
                  value={d.name}
                  maxLength={120}
                  onChange={(e) => set({ name: e.target.value })}
                />
              </Field>
              <Field id="c-obj" label="Objective" error={err('objective')}>
                <Select
                  id="c-obj"
                  value={d.objective}
                  onChange={(e) => set({ objective: e.target.value as AdObjective })}
                >
                  {AD_OBJECTIVES.map((o) => (
                    <option key={o} value={o}>
                      {humanize(o)}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          )}

          {step === 1 && (
            <div className="flex flex-col gap-4">
              {packages.isLoading ? (
                <Skeleton className="h-24 w-full" />
              ) : (packages.data ?? []).length === 0 ? (
                <Alert tone="info">
                  No advertising packages are on sale right now. Please check back soon.
                </Alert>
              ) : (
                <fieldset>
                  <legend className="mb-2 text-sm font-medium">Package</legend>
                  <div className="grid gap-3 md:grid-cols-2">
                    {packages.data!.map((p) => (
                      <label
                        key={p.id}
                        className={cn(
                          'flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm',
                          d.packageId === p.id && 'border-primary ring-1 ring-primary',
                        )}
                      >
                        <input
                          type="radio"
                          name="package"
                          className="mt-1"
                          checked={d.packageId === p.id}
                          onChange={() => choosePackage(p.id)}
                        />
                        <span>
                          <span className="font-medium">{p.name}</span>
                          <span className="block text-muted-foreground">{packagePriceLabel(p)}</span>
                          <span className="block text-xs text-muted-foreground">
                            {p.placementIds.map(placementName).join(', ')}
                            {p.exclusive ? ' · exclusive' : ''}
                          </span>
                          {p.description && <span className="mt-1 block text-xs">{p.description}</span>}
                        </span>
                      </label>
                    ))}
                  </div>
                  {err('packageId') && (
                    <p role="alert" className="mt-1 text-xs font-medium text-destructive">
                      Choose a package
                    </p>
                  )}
                </fieldset>
              )}
              <div className="grid gap-4 sm:grid-cols-3">
                <Field id="c-start" label="Start date" error={err('startDate')}>
                  <Input
                    id="c-start"
                    type="date"
                    min={todayIst()}
                    value={d.startDate}
                    onChange={(e) => set({ startDate: e.target.value })}
                  />
                </Field>
                <Field id="c-end" label="End date" error={err('endDate')}>
                  <Input
                    id="c-end"
                    type="date"
                    min={d.startDate}
                    value={d.endDate}
                    onChange={(e) => set({ endDate: e.target.value })}
                  />
                </Field>
                {usage && (
                  <Field
                    id="c-budget"
                    label="Budget (before GST)"
                    error={err('budgetPaise')}
                    hint={pkg?.minBudgetPaise ? `At least ${formatMoney(pkg.minBudgetPaise)}` : undefined}
                  >
                    <MoneyInput
                      id="c-budget"
                      value={d.budgetPaise}
                      onChange={(v) => set({ budgetPaise: v })}
                    />
                  </Field>
                )}
              </div>
              {pkg && (
                <fieldset>
                  <legend className="mb-2 text-sm font-medium">Where your ad shows</legend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {pkg.placementIds.map((pid) => (
                      <label key={pid} className="flex items-center gap-2 text-sm">
                        <Checkbox
                          checked={d.placementIds.includes(pid)}
                          onChange={(e) =>
                            set({
                              placementIds: e.target.checked
                                ? [...d.placementIds, pid]
                                : d.placementIds.filter((x) => x !== pid),
                            })
                          }
                        />
                        {placementName(pid)}
                      </label>
                    ))}
                  </div>
                  {err('placementIds') && (
                    <p role="alert" className="mt-1 text-xs font-medium text-destructive">
                      {err('placementIds')}
                    </p>
                  )}
                </fieldset>
              )}
              {pkg && inventory.data && (
                <div className="flex flex-col gap-2">
                  <p className="text-sm font-medium">Availability</p>
                  {full.length > 0 && (
                    <Alert tone="warning">
                      {full.map((r) => r.name).join(', ')} {full.length === 1 ? 'is' : 'are'} fully booked on
                      some of these days. Choose other dates or placements.
                    </Alert>
                  )}
                  <InventoryGrid rows={inventory.data} highlight={d.placementIds} />
                </div>
              )}
              {price && <PriceLines price={price} usage={usage} />}
            </div>
          )}

          {step === 2 && (
            <div className="flex flex-col gap-4">
              <fieldset>
                <legend className="mb-1 text-sm font-medium">States</legend>
                <p className="mb-2 text-xs text-muted-foreground">
                  Leave all unticked to show your ad across India.
                </p>
                <div className="grid max-h-64 gap-1.5 overflow-y-auto rounded-lg border p-3 sm:grid-cols-3">
                  {INDIAN_STATES.map((s) => (
                    <label key={s.code} className="flex items-center gap-2 text-sm">
                      <Checkbox
                        checked={d.states.includes(s.code)}
                        onChange={(e) =>
                          set({
                            states: e.target.checked
                              ? [...d.states, s.code]
                              : d.states.filter((x) => x !== s.code),
                          })
                        }
                      />
                      {s.name}
                    </label>
                  ))}
                </div>
                {err('targeting.states') && (
                  <p role="alert" className="mt-1 text-xs font-medium text-destructive">
                    {err('targeting.states')}
                  </p>
                )}
              </fieldset>
              <fieldset>
                <legend className="mb-1 text-sm font-medium">Devices</legend>
                <p className="mb-2 text-xs text-muted-foreground">
                  Leave all unticked to show your ad on every device.
                </p>
                <div className="flex flex-wrap gap-4">
                  {AD_DEVICES.map((dev) => (
                    <label key={dev} className="flex items-center gap-2 text-sm">
                      <Checkbox
                        checked={d.devices.includes(dev)}
                        onChange={(e) =>
                          set({
                            devices: e.target.checked
                              ? [...d.devices, dev]
                              : d.devices.filter((x) => x !== dev),
                          })
                        }
                      />
                      {humanize(dev)}
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>
          )}

          {step === 3 && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <p className="text-sm font-medium">Banner for desktop and tablet</p>
                <FileUpload
                  accept={[...AD_CREATIVE_MIME_TYPES]}
                  maxSizeBytes={10 * 1024 * 1024}
                  hint="JPEG, PNG, WebP or GIF"
                  label={d.desktopAssetId ? 'Replace image' : 'Choose image'}
                  api={advertiserUploadApi((a) => {
                    setDesktop({ url: a.url, width: a.width, height: a.height });
                    set({ desktopAssetId: a.id });
                  })}
                  onUploaded={() => undefined}
                />
                {desktop?.url && (
                  <img src={desktop.url} alt="" className="max-h-40 rounded-md border object-contain" />
                )}
                {err('creative.desktopAssetId') && (
                  <p role="alert" className="text-xs font-medium text-destructive">
                    Upload a banner image.
                  </p>
                )}
              </div>
              <div className="flex flex-col gap-2">
                <p className="text-sm font-medium">Banner for mobile (optional)</p>
                <FileUpload
                  accept={[...AD_CREATIVE_MIME_TYPES]}
                  maxSizeBytes={10 * 1024 * 1024}
                  hint="Used on phones. Without it, the desktop banner is shown."
                  label={d.mobileAssetId ? 'Replace image' : 'Choose image'}
                  api={advertiserUploadApi((a) => {
                    setMobile({ url: a.url, width: a.width, height: a.height });
                    set({ mobileAssetId: a.id });
                  })}
                  onUploaded={() => undefined}
                />
                {mobile?.url && (
                  <img src={mobile.url} alt="" className="max-h-40 rounded-md border object-contain" />
                )}
              </div>
              <Field
                id="c-alt"
                label="Image description"
                error={err('creative.altText')}
                hint="Read aloud by screen readers."
              >
                <Input
                  id="c-alt"
                  value={d.altText}
                  maxLength={150}
                  onChange={(e) => set({ altText: e.target.value })}
                />
              </Field>
              <Field id="c-head" label="Headline (optional)" error={err('creative.headline')}>
                <Input
                  id="c-head"
                  value={d.headline}
                  maxLength={90}
                  onChange={(e) => set({ headline: e.target.value })}
                />
              </Field>
              <Field id="c-url" label="Link opens" error={err('creative.destinationUrl')}>
                <Input
                  id="c-url"
                  type="url"
                  placeholder="https://"
                  value={d.destinationUrl}
                  onChange={(e) => set({ destinationUrl: e.target.value })}
                />
              </Field>
              <Field id="c-cta" label="Button text (optional)" error={err('creative.callToAction')}>
                <Input
                  id="c-cta"
                  value={d.callToAction}
                  maxLength={30}
                  onChange={(e) => set({ callToAction: e.target.value })}
                />
              </Field>
            </div>
          )}

          {step === 4 && (
            <div className="flex flex-col gap-4">
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <Review label="Name">{d.name || '—'}</Review>
                <Review label="Objective">{humanize(d.objective)}</Review>
                <Review label="Package">{pkg ? `${pkg.name} (${packagePriceLabel(pkg)})` : '—'}</Review>
                <Review label="Dates">
                  {formatDate(d.startDate)} to {formatDate(d.endDate)}
                </Review>
                <Review label="Placements">{d.placementIds.map(placementName).join(', ') || '—'}</Review>
                <Review label="Audience">
                  {d.states.length ? `${d.states.length} states` : 'All India'} ·{' '}
                  {d.devices.length ? d.devices.map(humanize).join(', ') : 'all devices'}
                </Review>
                <Review label="Link">{d.destinationUrl || '—'}</Review>
              </dl>
              {desktop?.url && (
                <img src={desktop.url} alt="" className="max-h-48 rounded-md border object-contain" />
              )}
              {price ? (
                <PriceLines price={price} usage={usage} />
              ) : (
                <Alert tone="info">Choose a package{usage ? ' and budget' : ''} to see the price.</Alert>
              )}
              <p className="text-xs text-muted-foreground">
                Our team reviews every campaign. Once approved, you pay online and your placement days are
                held for you until payment.
              </p>
              {!canSubmit && (
                <Alert tone="info">
                  You can save this draft now and send it for review once your business is approved.
                </Alert>
              )}
            </div>
          )}

          {Object.keys(errors).length > 0 && (
            <Alert>Some details need attention. The step with the first problem is open.</Alert>
          )}
          <ActionError
            error={
              save.error && !(save.error instanceof ApiError && save.error.isValidation) ? save.error : null
            }
          />

          <div className="flex flex-wrap justify-between gap-2 border-t pt-4">
            <Button variant="outline" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>
              <ArrowLeft aria-hidden /> Back
            </Button>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" loading={save.isPending} onClick={() => void persist(false)}>
                Save draft
              </Button>
              {step < STEPS.length - 1 ? (
                <Button onClick={() => setStep((s) => s + 1)}>
                  Next <ArrowRight aria-hidden />
                </Button>
              ) : (
                <Button disabled={!canSubmit} loading={save.isPending} onClick={() => void persist(true)}>
                  <Check aria-hidden /> Save and send for review
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>
    </>
  );
}

function Review({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 break-words">{children}</dd>
    </div>
  );
}

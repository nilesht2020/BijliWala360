import { Plus, Trash2 } from 'lucide-react';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { useFieldArray, useForm, useWatch, type FieldPath } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import {
  AD_CREATIVE_MIME_TYPES,
  AD_DEVICES,
  AD_PAGES,
  AD_TARGETING_FIELDS,
  SUPPORTED_AD_TYPES,
  advertisementInputSchema,
  type AdAssetView,
  type AdTargetingField,
  type AdTargetingGroup,
  type AdvertisementView,
  type SupportedAdType,
} from '@bijliwala/contracts';
import { AdCreative } from '@/components/ads/ad-creative';
import { FileUpload } from '@/components/forms/file-upload';
import { FormField } from '@/components/forms/form-field';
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
  Textarea,
} from '@/components/ui/primitives';
import { useToast } from '@/components/ui/toast';
import {
  creativeUploadApi,
  useAdPlacements,
  useCampaigns,
  useAdSettings,
  useSaveAd,
  type AdPayload,
} from '@/features/ads/api';
import { ApiError } from '@/lib/api-client';
import { humanize } from '@/lib/format';

/* ------------------------------------------------------------------ form model */

interface ConditionRow {
  field: AdTargetingField;
  operator: 'IN' | 'NOT_IN';
  values: string[];
  text: string;
}

export interface AdFormValues {
  title: string;
  description: string;
  advertiserName: string;
  adType: SupportedAdType;
  assetId: string;
  altText: string;
  nativeHeadline: string;
  nativeBody: string;
  nativeCta: string;
  destinationUrl: string;
  callToAction: string;
  placementIds: string[];
  campaignId: string;
  startAt: string;
  endAt: string;
  daysOfWeek: number[];
  dailyStart: string;
  dailyEnd: string;
  priority: number;
  rotationWeight: number;
  targetingOperator: 'AND' | 'OR';
  conditions: ConditionRow[];
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** Fields whose values come from a fixed list; the rest are typed (comma separated). */
const CHOICES: Partial<Record<AdTargetingField, ReadonlyArray<{ value: string; label: string }>>> = {
  page: AD_PAGES.map((p) => ({ value: p, label: humanize(p) })),
  deviceType: AD_DEVICES.map((d) => ({ value: d, label: humanize(d) })),
  dayOfWeek: DAYS.map((d, i) => ({ value: String(i), label: d })),
};
const FIELD_LABELS: Record<AdTargetingField, string> = {
  page: 'Page',
  pageCategory: 'Service category (slug)',
  deviceType: 'Device',
  language: 'Language code',
  dayOfWeek: 'Day of week',
  state: 'State (GST code)',
};

/** ISO instant -> value for <input type="datetime-local"> in the browser's time zone. */
export function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

const minutesToTime = (m: number | undefined) =>
  m === undefined ? '' : `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const timeToMinutes = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

export function defaultsFrom(ad?: AdvertisementView): AdFormValues {
  const now = new Date();
  now.setMinutes(0, 0, 0);
  return {
    title: ad?.title ?? '',
    description: ad?.description ?? '',
    advertiserName: ad?.advertiserName ?? '',
    adType: (ad?.adType as SupportedAdType | undefined) ?? 'IMAGE_BANNER',
    assetId: ad?.creative.assetId ?? '',
    altText: ad?.creative.altText ?? '',
    nativeHeadline: ad?.native?.headline ?? '',
    nativeBody: ad?.native?.body ?? '',
    nativeCta: ad?.native?.ctaLabel ?? '',
    destinationUrl: ad?.destinationUrl ?? 'https://',
    callToAction: ad?.callToAction ?? '',
    placementIds: ad?.placementIds ?? [],
    campaignId: ad?.campaignId ?? '',
    startAt: toLocalInput(ad?.schedule.startAt ?? now.toISOString()),
    endAt: toLocalInput(ad?.schedule.endAt),
    daysOfWeek: ad?.schedule.daysOfWeek ?? [],
    dailyStart: minutesToTime(ad?.schedule.dailyStartMin),
    dailyEnd: minutesToTime(ad?.schedule.dailyEndMin),
    priority: ad?.priority ?? 50,
    rotationWeight: ad?.rotationWeight ?? 1,
    targetingOperator: ad?.targeting?.operator ?? 'AND',
    conditions: (ad?.targeting?.conditions ?? []).map((c) => ({
      field: c.field,
      operator: c.operator,
      values: CHOICES[c.field] ? c.value : [],
      text: CHOICES[c.field] ? '' : c.value.join(', '),
    })),
  };
}

/** Form values -> API payload. `groups` are advanced rule groups kept unchanged from the saved ad. */
export function toPayload(v: AdFormValues, groups: AdTargetingGroup[]): AdPayload {
  const conditions = v.conditions.map((c) => ({
    field: c.field,
    operator: c.operator,
    value: CHOICES[c.field]
      ? c.values
      : c.text
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
  }));
  const opt = (s: string) => (s.trim() ? s.trim() : undefined);
  return {
    title: v.title.trim(),
    description: opt(v.description),
    advertiserName: opt(v.advertiserName),
    adType: v.adType,
    creative: { assetId: v.assetId, altText: v.altText.trim() },
    ...(v.adType === 'NATIVE'
      ? {
          native: {
            headline: v.nativeHeadline.trim(),
            body: v.nativeBody.trim(),
            ctaLabel: v.nativeCta.trim(),
          },
        }
      : {}),
    destinationUrl: v.destinationUrl.trim(),
    callToAction: opt(v.callToAction),
    placementIds: v.placementIds as AdPayload['placementIds'],
    campaignId: v.campaignId || null,
    targeting:
      conditions.length > 0 || groups.length > 0
        ? { operator: v.targetingOperator, conditions, groups }
        : null,
    schedule: {
      startAt: v.startAt ? new Date(v.startAt).toISOString() : '',
      endAt: v.endAt ? new Date(v.endAt).toISOString() : null,
      ...(v.daysOfWeek.length ? { daysOfWeek: [...v.daysOfWeek].sort() } : {}),
      ...(v.dailyStart ? { dailyStartMin: timeToMinutes(v.dailyStart) } : {}),
      ...(v.dailyEnd ? { dailyEndMin: timeToMinutes(v.dailyEnd) } : {}),
    },
    priority: Number(v.priority),
    rotationWeight: Number(v.rotationWeight),
  };
}

/** Contract issue path (e.g. ['schedule','endAt']) -> form field name. */
export function fieldForPath(path: ReadonlyArray<string | number>): FieldPath<AdFormValues> | 'root' {
  const [a, b, c, d] = path;
  if (a === 'creative') return b === 'altText' ? 'altText' : 'assetId';
  if (a === 'native') return b === 'body' ? 'nativeBody' : b === 'ctaLabel' ? 'nativeCta' : 'nativeHeadline';
  if (a === 'schedule') {
    if (b === 'endAt') return 'endAt';
    if (b === 'daysOfWeek') return 'daysOfWeek';
    if (b === 'dailyStartMin') return 'dailyStart';
    if (b === 'dailyEndMin') return 'dailyEnd';
    return 'startAt';
  }
  if (a === 'targeting' && b === 'conditions' && typeof c === 'number')
    return (d === 'field' ? `conditions.${c}.field` : `conditions.${c}.text`) as FieldPath<AdFormValues>;
  if (a === 'targeting') return 'root';
  if (typeof a === 'string' && a in defaultsFrom()) return a as FieldPath<AdFormValues>;
  return 'root';
}

/* ------------------------------------------------------------------ component */

export function AdForm({ ad }: { ad?: AdvertisementView }) {
  const navigate = useNavigate();
  const toast = useToast();
  const save = useSaveAd(ad?.id);
  const placements = useAdPlacements();
  const settings = useAdSettings();
  const campaigns = useCampaigns({ page: 1, pageSize: 100, sort: '-createdAt' });
  // Ended campaigns cannot take new ads; keep the current one selectable when editing.
  const campaignOptions = (campaigns.data?.items ?? []).filter(
    (c) => c.status !== 'ENDED' || c.id === ad?.campaignId,
  );
  // Client check mirrors the server limit (ads.maxCreativeBytes) for a faster message; the server decides.
  const maxBytes =
    (settings.data?.find((e) => e.key === 'ads.maxCreativeBytes')?.value as number | undefined) ??
    2 * 1024 * 1024;
  const form = useForm<AdFormValues>({ defaultValues: defaultsFrom(ad) });
  const { control, register, handleSubmit, setValue, setError, formState } = form;
  const conditions = useFieldArray({ control, name: 'conditions' });
  const keptGroups = useRef<AdTargetingGroup[]>(ad?.targeting?.groups ?? []);
  const [formError, setFormError] = useState<string | null>(null);
  const [asset, setAsset] = useState<Pick<AdAssetView, 'url' | 'width' | 'height'> | null>(
    ad ? { url: ad.creative.imageUrl, width: ad.creative.width, height: ad.creative.height } : null,
  );

  const values = useWatch({ control });
  const adType = values.adType ?? 'IMAGE_BANNER';
  const selected = useMemo(() => values.placementIds ?? [], [values.placementIds]);
  const selectedPlacements = (placements.data ?? []).filter((p) => selected.includes(p.placementId));

  const applyIssues = (issues: Array<{ path: ReadonlyArray<string | number>; message: string }>) => {
    let general: string | null = null;
    for (const issue of issues) {
      const field = fieldForPath(issue.path);
      if (field === 'root') general ??= issue.message;
      else setError(field, { type: 'validate', message: issue.message });
    }
    setFormError(general ?? 'Please fix the highlighted fields.');
  };

  const onSubmit = handleSubmit(async (v) => {
    setFormError(null);
    const payload = toPayload(v, keptGroups.current);
    const check = advertisementInputSchema.safeParse(payload);
    if (!check.success) {
      applyIssues(check.error.issues);
      return;
    }
    try {
      const saved = await save.mutateAsync({ input: payload, version: ad?.version });
      toast({
        title: ad ? 'Advertisement saved' : 'Advertisement created',
        description:
          ad && saved.status !== ad.status
            ? `Status is now ${humanize(saved.status).toLowerCase()}.`
            : ad
              ? undefined
              : 'It is a draft. Submit it for approval when it is ready.',
      });
      navigate(`/admin/advertising/ads/${saved.id}`);
    } catch (e) {
      if (e instanceof ApiError && e.details.length > 0) {
        applyIssues(
          e.details.map((d) => ({
            path: String(d.path ?? d.field ?? '')
              .split('.')
              .filter(Boolean),
            message: d.message ?? e.message,
          })),
        );
        setFormError(e.message);
      } else setFormError(e instanceof ApiError ? e.message : 'Could not save the advertisement.');
    }
  });

  const togglePlacement = (id: string, on: boolean) =>
    setValue('placementIds', on ? [...selected, id] : selected.filter((p) => p !== id), {
      shouldDirty: true,
    });

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="flex min-w-0 flex-col gap-6">
        {formError && <Alert>{formError}</Alert>}
        {ad && ['APPROVED', 'ACTIVE', 'PAUSED'].includes(ad.status) && (
          <Alert tone="info">
            Changing the image, text or link sends this ad back for approval. Schedule, targeting, placements
            and priority changes do not.
          </Alert>
        )}

        <Section title="Basics">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              control={control}
              name="title"
              label="Title"
              required
              hint="Internal name shown in lists and reports."
              className="sm:col-span-2"
              render={(f, a) => <Input {...f} {...a} maxLength={120} />}
            />
            <FormField
              control={control}
              name="advertiserName"
              label="Advertiser"
              render={(f, a) => <Input {...f} {...a} maxLength={120} />}
            />
            <FormField
              control={control}
              name="adType"
              label="Format"
              required
              render={(f, a) => (
                <Select
                  {...f}
                  {...a}
                  onChange={(e) => {
                    f.onChange(e);
                    const type = e.target.value as SupportedAdType;
                    const ok = (placements.data ?? [])
                      .filter((p) => p.allowedFormats.includes(type))
                      .map((p) => p.placementId as string);
                    setValue(
                      'placementIds',
                      selected.filter((p) => ok.includes(p)),
                    );
                  }}
                >
                  {SUPPORTED_AD_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t === 'IMAGE_BANNER' ? 'Image banner' : 'Native card (image + text)'}
                    </option>
                  ))}
                </Select>
              )}
            />
            <FormField
              control={control}
              name="campaignId"
              label="Campaign"
              hint="Optional. Ads in a campaign only show while the campaign is active."
              className="sm:col-span-2"
              render={(f, a) => (
                <Select {...f} {...a}>
                  <option value="">No campaign</option>
                  {campaignOptions.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.campaignName} ({c.campaignNo}
                      {c.status !== 'ACTIVE' ? `, ${humanize(c.status).toLowerCase()}` : ''})
                    </option>
                  ))}
                </Select>
              )}
            />
            <FormField
              control={control}
              name="description"
              label="Notes"
              className="sm:col-span-2"
              render={(f, a) => <Textarea {...f} {...a} rows={2} maxLength={1000} />}
            />
          </div>
        </Section>

        <Section
          title="Creative"
          description="JPEG, PNG, WebP or GIF. The file is checked before it can be used."
        >
          <div className="flex flex-col gap-4">
            <FileUpload
              accept={[...AD_CREATIVE_MIME_TYPES]}
              maxSizeBytes={maxBytes}
              hint="JPEG, PNG, WebP or GIF"
              label={asset ? 'Replace image' : 'Choose image'}
              api={creativeUploadApi((a) => {
                setAsset({ url: a.url, width: a.width, height: a.height });
                setValue('assetId', a.id, { shouldDirty: true, shouldValidate: false });
                form.clearErrors('assetId');
              })}
              onUploaded={() => undefined}
            />
            {formState.errors.assetId && (
              <p role="alert" className="text-xs font-medium text-destructive">
                {formState.errors.assetId.message ?? 'Upload an image.'}
              </p>
            )}
            {asset?.width && (
              <p className="text-xs text-muted-foreground">
                Uploaded image: {asset.width} × {asset.height} px
              </p>
            )}
            <FormField
              control={control}
              name="altText"
              label="Image description (alt text)"
              required
              hint="Read aloud by screen readers. Describe what the image shows."
              render={(f, a) => <Input {...f} {...a} maxLength={200} />}
            />
            {adType === 'NATIVE' && (
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  control={control}
                  name="nativeHeadline"
                  label="Headline"
                  required
                  className="sm:col-span-2"
                  render={(f, a) => <Input {...f} {...a} maxLength={90} />}
                />
                <FormField
                  control={control}
                  name="nativeBody"
                  label="Text"
                  required
                  className="sm:col-span-2"
                  render={(f, a) => <Textarea {...f} {...a} rows={3} maxLength={300} />}
                />
                <FormField
                  control={control}
                  name="nativeCta"
                  label="Button label"
                  required
                  render={(f, a) => <Input {...f} {...a} maxLength={30} placeholder="Shop now" />}
                />
              </div>
            )}
          </div>
        </Section>

        <Section title="Destination">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              control={control}
              name="destinationUrl"
              label="Link"
              required
              hint="Must start with https:// and point to a public website."
              className="sm:col-span-2"
              render={(f, a) => <Input {...f} {...a} type="url" inputMode="url" />}
            />
            {adType === 'IMAGE_BANNER' && (
              <FormField
                control={control}
                name="callToAction"
                label="Call to action (for screen readers)"
                render={(f, a) => <Input {...f} {...a} maxLength={30} placeholder="Learn more" />}
              />
            )}
          </div>
        </Section>

        <Section title="Placements" description="Where on the website this ad can appear.">
          {placements.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading placements…</p>
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2">
              {(placements.data ?? []).map((p) => {
                const accepts = p.allowedFormats.includes(adType);
                return (
                  <li key={p.placementId}>
                    <label
                      className={`flex h-full items-start gap-3 rounded-lg border p-3 text-sm ${accepts ? 'cursor-pointer hover:bg-muted/50' : 'opacity-60'}`}
                    >
                      <Checkbox
                        className="mt-0.5"
                        checked={selected.includes(p.placementId)}
                        disabled={!accepts}
                        onChange={(e) => togglePlacement(p.placementId, e.target.checked)}
                        aria-describedby={`pl-${p.placementId}`}
                      />
                      <span>
                        <span className="font-medium">{p.name}</span>
                        <span id={`pl-${p.placementId}`} className="block text-xs text-muted-foreground">
                          {p.recommendedSize.width}×{p.recommendedSize.height} ·{' '}
                          {p.supportedDevices.map((d) => humanize(d)).join(', ')}
                          {!accepts && ' · does not take this format'}
                          {p.status !== 'ACTIVE' && ' · switched off'}
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
          {formState.errors.placementIds && (
            <p role="alert" className="mt-2 text-xs font-medium text-destructive">
              {formState.errors.placementIds.message ?? 'Choose at least one placement.'}
            </p>
          )}
        </Section>

        <Section
          title="Schedule"
          description="Times are in your local time zone. Day and hour limits use India time."
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              control={control}
              name="startAt"
              label="Start"
              required
              render={(f, a) => <Input {...f} {...a} type="datetime-local" />}
            />
            <FormField
              control={control}
              name="endAt"
              label="End"
              hint="Leave empty to run until paused."
              render={(f, a) => <Input {...f} {...a} type="datetime-local" />}
            />
            <fieldset className="sm:col-span-2">
              <legend className="mb-1.5 text-sm font-medium">Days (optional)</legend>
              <div className="flex flex-wrap gap-3">
                {DAYS.map((d, i) => (
                  <label key={d} className="flex items-center gap-1.5 text-sm">
                    <Checkbox
                      checked={(values.daysOfWeek ?? []).includes(i)}
                      onChange={(e) =>
                        setValue(
                          'daysOfWeek',
                          e.target.checked
                            ? [...(values.daysOfWeek ?? []), i]
                            : (values.daysOfWeek ?? []).filter((x) => x !== i),
                        )
                      }
                    />
                    {d}
                  </label>
                ))}
              </div>
            </fieldset>
            <FormField
              control={control}
              name="dailyStart"
              label="Daily from"
              render={(f, a) => <Input {...f} {...a} type="time" />}
            />
            <FormField
              control={control}
              name="dailyEnd"
              label="Daily until"
              hint="May pass midnight, e.g. 22:00 to 06:00."
              render={(f, a) => <Input {...f} {...a} type="time" />}
            />
          </div>
        </Section>

        <Section
          title="Targeting"
          description="Show the ad only when these rules match. No rules means everywhere the placement appears."
        >
          <div className="flex flex-col gap-3">
            {conditions.fields.length > 1 && (
              <div className="flex items-center gap-2 text-sm">
                <Label htmlFor="targeting-op">Match</Label>
                <Select id="targeting-op" className="w-auto" {...register('targetingOperator')}>
                  <option value="AND">all rules</option>
                  <option value="OR">any rule</option>
                </Select>
              </div>
            )}
            {conditions.fields.map((row, i) => {
              const field = values.conditions?.[i]?.field ?? row.field;
              const choices = CHOICES[field];
              const chosen = values.conditions?.[i]?.values ?? [];
              return (
                <div key={row.id} className="flex flex-col gap-2 rounded-lg border p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Select
                      aria-label={`Rule ${i + 1} field`}
                      className="w-auto"
                      {...register(`conditions.${i}.field`, {
                        onChange: () => setValue(`conditions.${i}.values`, []),
                      })}
                    >
                      {AD_TARGETING_FIELDS.map((f) => (
                        <option key={f} value={f}>
                          {FIELD_LABELS[f]}
                        </option>
                      ))}
                    </Select>
                    <Select
                      aria-label={`Rule ${i + 1} operator`}
                      className="w-auto"
                      {...register(`conditions.${i}.operator`)}
                    >
                      <option value="IN">is one of</option>
                      <option value="NOT_IN">is not</option>
                    </Select>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="ml-auto"
                      onClick={() => conditions.remove(i)}
                      aria-label={`Remove rule ${i + 1}`}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                  {choices ? (
                    <div className="flex flex-wrap gap-3">
                      {choices.map((c) => (
                        <label key={c.value} className="flex items-center gap-1.5 text-sm">
                          <Checkbox
                            checked={chosen.includes(c.value)}
                            onChange={(e) =>
                              setValue(
                                `conditions.${i}.values`,
                                e.target.checked ? [...chosen, c.value] : chosen.filter((x) => x !== c.value),
                              )
                            }
                          />
                          {c.label}
                        </label>
                      ))}
                    </div>
                  ) : (
                    <Input
                      aria-label={`Rule ${i + 1} values`}
                      placeholder={field === 'language' ? 'en, hi' : 'electrical, plumbing'}
                      {...register(`conditions.${i}.text`)}
                    />
                  )}
                  {formState.errors.conditions?.[i]?.text && (
                    <p role="alert" className="text-xs font-medium text-destructive">
                      {formState.errors.conditions[i]?.text?.message}
                    </p>
                  )}
                </div>
              );
            })}
            {keptGroups.current.length > 0 && (
              <Alert tone="info">
                This ad also has {keptGroups.current.length} advanced rule group(s) set through the API. They
                are kept as they are.
              </Alert>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-fit"
              onClick={() => conditions.append({ field: 'page', operator: 'IN', values: [], text: '' })}
            >
              <Plus /> Add rule
            </Button>
          </div>
        </Section>

        <Section title="Delivery">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              control={control}
              name="priority"
              label="Priority (0–100)"
              hint="Higher wins in placements that rotate by priority."
              render={(f, a) => <Input {...f} {...a} type="number" min={0} max={100} />}
            />
            <FormField
              control={control}
              name="rotationWeight"
              label="Rotation weight (1–100)"
              hint="Share of turns in random rotation."
              render={(f, a) => <Input {...f} {...a} type="number" min={1} max={100} />}
            />
          </div>
        </Section>

        <div className="flex gap-2">
          <Button type="submit" loading={formState.isSubmitting}>
            {ad ? 'Save changes' : 'Create draft'}
          </Button>
          <Button type="button" variant="ghost" onClick={() => navigate(-1)}>
            Cancel
          </Button>
        </div>
      </div>

      <aside className="flex flex-col gap-4 lg:sticky lg:top-20 lg:self-start" aria-label="Preview">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Preview</CardTitle>
            <CardDescription>How the ad looks in each chosen placement.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-5">
            {!asset?.url ? (
              <p className="text-sm text-muted-foreground">Upload an image to see a preview.</p>
            ) : selectedPlacements.length === 0 ? (
              <p className="text-sm text-muted-foreground">Choose a placement to see a preview.</p>
            ) : (
              selectedPlacements.map((p) => (
                <figure key={p.placementId} className="flex flex-col gap-1.5">
                  <AdCreative
                    adType={adType}
                    size={p.recommendedSize}
                    image={{
                      url: asset.url ?? '',
                      altText: values.altText || 'Ad image',
                      width: asset.width ?? p.recommendedSize.width,
                      height: asset.height ?? p.recommendedSize.height,
                    }}
                    {...(adType === 'NATIVE'
                      ? {
                          native: {
                            headline: values.nativeHeadline || 'Headline',
                            body: values.nativeBody || 'Ad text',
                            ctaLabel: values.nativeCta || 'Learn more',
                          },
                        }
                      : {})}
                  />
                  <figcaption className="text-xs text-muted-foreground">{p.name}</figcaption>
                </figure>
              ))
            )}
          </CardContent>
        </Card>
      </aside>
    </form>
  );
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

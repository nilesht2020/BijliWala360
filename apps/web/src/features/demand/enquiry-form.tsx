import { zodResolver } from '@hookform/resolvers/zod';
import { FileText, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useFieldArray, useForm, type Resolver } from 'react-hook-form';
import {
  BILLING_PREFERENCES,
  enquiryCreateSchema,
  PROJECT_TYPES,
  publicEnquirySchema,
  QUALIFICATION_LEVELS,
  type ManpowerTerms,
  type ProjectInfo,
  type RequirementCommercial,
  type SiteView,
} from '@bijliwala/contracts';
import { FileUpload } from '@/components/forms/file-upload';
import { applyServerErrors, FormField } from '@/components/forms/form-field';
import { MoneyInput, PhoneInput } from '@/components/forms/inputs';
import { Button } from '@/components/ui/button';
import { Alert, Checkbox, Input, Label, Select, Textarea } from '@/components/ui/primitives';
import { documentUploadApi, useCategories, useSkills } from '@/features/providers/api';
import { toApiError } from '@/lib/api-client';
import { humanize } from '@/lib/format';
import { TimeInput, WeekdayPicker } from './components';

export interface EnquiryFormValues {
  categoryId: string;
  siteId?: string;
  lines: Array<{
    skillId: string;
    headcount: number;
    minExperienceYears?: number | undefined;
    specialisation?: string | undefined;
  }>;
  schedule: {
    startDate: string;
    endDate?: string | undefined;
    weekdays: number[];
    shift: { startMin: number; endMin: number };
  };
  description: string;
  budgetPaise?: number | undefined;
  /** FR-CLR-02 requirement sections, present only when the detailed form is open. */
  project?: ProjectInfo | undefined;
  manpower?: ManpowerTerms | undefined;
  commercial?: RequirementCommercial | undefined;
  attachmentDocIds?: string[] | undefined;
  lead?: { name: string; companyName: string; mobile: string; email?: string | undefined; city: string };
  website?: string;
}

/**
 * Enquiry form (FR-ENQ-01). `company` mode asks for one of the company's sites; `public` mode asks
 * for the visitor's contact details instead and carries a hidden honeypot field.
 */
/** The optional requirement-form fields to forward to the API (FR-CLR-02). */
export function requirementFieldsOf(v: EnquiryFormValues) {
  return {
    ...(v.project ? { project: v.project } : {}),
    ...(v.manpower ? { manpower: v.manpower } : {}),
    ...(v.commercial ? { commercial: v.commercial } : {}),
    ...(v.attachmentDocIds?.length ? { attachmentDocIds: v.attachmentDocIds } : {}),
  };
}

/** Values handed over from elsewhere (e.g. the home page quote desk) to start the form with. */
export interface EnquiryPrefill {
  /** Category slug; selected once the catalogue has loaded. */
  categorySlug?: string;
  headcount?: number;
  description?: string;
  lead?: Partial<NonNullable<EnquiryFormValues['lead']>>;
}

const DEFAULT_MANPOWER: ManpowerTerms = { certificates: [], nightShift: false, weeklyOff: [0] };
const DEFAULT_COMMERCIAL: RequirementCommercial = {
  billingPreference: 'MONTHLY',
  accommodationProvided: false,
  foodProvided: false,
  transportProvided: false,
  safetyEquipmentProvided: false,
};

export function EnquiryForm({
  mode,
  sites = [],
  companyId,
  submitLabel = 'Send enquiry',
  pending,
  error,
  onSubmit,
  prefill,
}: {
  mode: 'company' | 'public';
  sites?: SiteView[];
  /** Needed to upload requirement documents (company mode only). */
  companyId?: string | undefined;
  submitLabel?: string;
  pending?: boolean;
  error?: unknown;
  onSubmit: (values: EnquiryFormValues, setError: (e: unknown) => void) => void;
  prefill?: EnquiryPrefill;
}) {
  const categories = useCategories();
  const skills = useSkills();
  const form = useForm<EnquiryFormValues>({
    resolver: zodResolver(
      mode === 'company' ? enquiryCreateSchema : publicEnquirySchema,
    ) as unknown as Resolver<EnquiryFormValues>,
    defaultValues: {
      categoryId: '',
      ...(mode === 'company'
        ? { siteId: sites[0]?.id ?? '' }
        : { lead: { name: '', companyName: '', mobile: '', city: '', ...prefill?.lead } }),
      lines: [{ skillId: '', headcount: prefill?.headcount ?? 1 }],
      schedule: { startDate: '', weekdays: [1, 2, 3, 4, 5, 6], shift: { startMin: 9 * 60, endMin: 18 * 60 } },
      description: prefill?.description ?? '',
    },
  });
  const prefillSlug = prefill?.categorySlug;
  useEffect(() => {
    if (!prefillSlug || form.getValues('categoryId')) return;
    const match = categories.data?.find((c) => c.slug === prefillSlug);
    if (match) form.setValue('categoryId', match.id);
  }, [prefillSlug, categories.data, form]);
  const lines = useFieldArray({ control: form.control, name: 'lines' });
  const allCategories = categories.data ?? [];
  const apiError = error ? toApiError(error) : null;
  const [detailed, setDetailed] = useState(false);
  const [attachments, setAttachments] = useState<Array<{ id: string; name: string }>>([]);
  const [certText, setCertText] = useState('');

  const toggleDetailed = (on: boolean) => {
    setDetailed(on);
    if (on) {
      form.setValue('project', { name: '', type: 'INDUSTRIAL' });
      form.setValue('manpower', DEFAULT_MANPOWER);
      form.setValue('commercial', DEFAULT_COMMERCIAL);
    } else {
      form.setValue('project', undefined);
      form.setValue('manpower', undefined);
      form.setValue('commercial', undefined);
    }
  };
  const numberOrUndefined = (n: number) => (Number.isNaN(n) ? undefined : n);

  return (
    <form
      noValidate
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={form.handleSubmit((v) => onSubmit(v, (e) => applyServerErrors(e, form.setError)))}
    >
      {mode === 'public' && (
        <>
          <FormField
            control={form.control}
            name="lead.name"
            label="Your name"
            required
            render={(f, a) => <Input {...a} {...f} value={f.value ?? ''} autoComplete="name" />}
          />
          <FormField
            control={form.control}
            name="lead.companyName"
            label="Company"
            required
            render={(f, a) => <Input {...a} {...f} value={f.value ?? ''} autoComplete="organization" />}
          />
          <FormField
            control={form.control}
            name="lead.mobile"
            label="Mobile"
            required
            render={(f, a) => <PhoneInput {...a} value={f.value} onChange={f.onChange} onBlur={f.onBlur} />}
          />
          <FormField
            control={form.control}
            name="lead.email"
            label="Email"
            render={(f, a) => (
              <Input
                {...a}
                {...f}
                type="email"
                value={f.value ?? ''}
                onChange={(e) => f.onChange(e.target.value || undefined)}
                autoComplete="email"
              />
            )}
          />
          <FormField
            control={form.control}
            name="lead.city"
            label="City"
            required
            render={(f, a) => <Input {...a} {...f} value={f.value ?? ''} />}
          />
          {/* Honeypot: hidden from people, tempting for bots. */}
          <div aria-hidden className="absolute -left-[10000px] h-0 w-0 overflow-hidden">
            <label>
              Website
              <input tabIndex={-1} autoComplete="off" {...form.register('website')} />
            </label>
          </div>
        </>
      )}

      <FormField
        control={form.control}
        name="categoryId"
        label="Service"
        required
        render={(f, a) => (
          <Select {...a} value={f.value} onChange={f.onChange}>
            <option value="" disabled>
              Choose a service
            </option>
            {allCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.level > 1 ? '— '.repeat(c.level - 1) : ''}
                {c.name}
              </option>
            ))}
          </Select>
        )}
      />

      {mode === 'company' && (
        <FormField
          control={form.control}
          name="siteId"
          label="Site"
          required
          render={(f, a) => (
            <Select {...a} value={f.value ?? ''} onChange={f.onChange}>
              <option value="" disabled>
                Choose a site
              </option>
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} · {s.address.city}
                </option>
              ))}
            </Select>
          )}
        />
      )}

      <fieldset className="space-y-3 sm:col-span-2">
        <legend className="mb-1 text-sm font-medium">People needed</legend>
        {lines.fields.map((field, i) => (
          <div
            key={field.id}
            className="grid grid-cols-[1fr_5.5rem_auto] items-end gap-2 sm:grid-cols-[1fr_6rem_8rem_auto]"
          >
            <FormField
              control={form.control}
              name={`lines.${i}.skillId`}
              label="Skill"
              required
              render={(f, a) => (
                <Select {...a} value={f.value} onChange={f.onChange}>
                  <option value="" disabled>
                    Choose
                  </option>
                  {(skills.data ?? []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              )}
            />
            <FormField
              control={form.control}
              name={`lines.${i}.headcount`}
              label="People"
              required
              render={(f, a) => (
                <Input
                  {...a}
                  type="number"
                  min={1}
                  value={f.value ?? ''}
                  onChange={(e) => f.onChange(e.target.valueAsNumber)}
                />
              )}
            />
            <FormField
              control={form.control}
              name={`lines.${i}.minExperienceYears`}
              label="Min. experience (yrs)"
              className="hidden sm:flex"
              render={(f, a) => (
                <Input
                  {...a}
                  type="number"
                  min={0}
                  value={f.value ?? ''}
                  onChange={(e) =>
                    f.onChange(Number.isNaN(e.target.valueAsNumber) ? undefined : e.target.valueAsNumber)
                  }
                />
              )}
            />
            {detailed && (
              <FormField
                control={form.control}
                name={`lines.${i}.specialisation`}
                label="Specialisation"
                className="col-span-2 sm:col-span-3"
                render={(f, a) => (
                  <Input
                    {...a}
                    value={f.value ?? ''}
                    onChange={(e) => f.onChange(e.target.value || undefined)}
                    placeholder="e.g. HT panel wiring"
                  />
                )}
              />
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Remove skill"
              disabled={lines.fields.length === 1}
              onClick={() => lines.remove(i)}
            >
              <Trash2 aria-hidden />
            </Button>
          </div>
        ))}
        {form.formState.errors.lines?.root?.message && (
          <p role="alert" className="text-xs font-medium text-destructive">
            {form.formState.errors.lines.root.message}
          </p>
        )}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => lines.append({ skillId: '', headcount: 1 })}
          disabled={lines.fields.length >= 20}
        >
          <Plus aria-hidden /> Add another skill
        </Button>
      </fieldset>

      <FormField
        control={form.control}
        name="schedule.startDate"
        label="Start date"
        required
        render={(f, a) => <Input {...a} type="date" {...f} value={f.value ?? ''} />}
      />
      <FormField
        control={form.control}
        name="schedule.endDate"
        label="End date"
        hint="Leave empty if ongoing"
        render={(f, a) => (
          <Input
            {...a}
            type="date"
            value={f.value ?? ''}
            onChange={(e) => f.onChange(e.target.value || undefined)}
          />
        )}
      />
      <FormField
        control={form.control}
        name="schedule.weekdays"
        label="Working days"
        required
        className="sm:col-span-2"
        render={(f, a) => <WeekdayPicker id={a.id} value={f.value ?? []} onChange={f.onChange} />}
      />
      <div className="grid grid-cols-2 gap-3 sm:col-span-2 sm:max-w-sm">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="shift-start">Shift starts</Label>
          <TimeInput
            id="shift-start"
            value={form.watch('schedule.shift.startMin')}
            onChange={(v) => form.setValue('schedule.shift.startMin', v, { shouldValidate: true })}
          />
        </div>
        <FormField
          control={form.control}
          name="schedule.shift.endMin"
          label="Shift ends"
          render={(f, a) => <TimeInput {...a} value={f.value} onChange={f.onChange} />}
        />
      </div>
      <FormField
        control={form.control}
        name="description"
        label="Describe the work"
        required
        className="sm:col-span-2"
        render={(f, a) => (
          <Textarea
            {...a}
            {...f}
            rows={4}
            placeholder="Location details, duties, uniform, special requirements…"
          />
        )}
      />
      <FormField
        control={form.control}
        name="budgetPaise"
        label="Budget (optional)"
        render={(f, a) => (
          <MoneyInput
            {...a}
            value={f.value ?? null}
            onChange={(v) => f.onChange(v ?? undefined)}
            onBlur={f.onBlur}
          />
        )}
      />
      <label className="flex items-center gap-2 text-sm font-medium sm:col-span-2">
        <Checkbox checked={detailed} onChange={(e) => toggleDetailed(e.target.checked)} />
        Add project, manpower and commercial details (helps us quote faster)
      </label>
      {detailed && (
        <>
          <fieldset className="grid gap-4 rounded-xl border p-4 sm:col-span-2 sm:grid-cols-3">
            <legend className="px-1 text-sm font-medium">Project</legend>
            <FormField
              control={form.control}
              name="project.name"
              label="Project name"
              required
              render={(f, a) => <Input {...a} {...f} value={f.value ?? ''} />}
            />
            <FormField
              control={form.control}
              name="project.type"
              label="Project type"
              required
              render={(f, a) => (
                <Select {...a} value={f.value ?? ''} onChange={f.onChange}>
                  {PROJECT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {humanize(t)}
                    </option>
                  ))}
                </Select>
              )}
            />
            <FormField
              control={form.control}
              name="project.expectedCompletion"
              label="Expected completion"
              render={(f, a) => (
                <Input
                  {...a}
                  type="date"
                  value={f.value ?? ''}
                  onChange={(e) => f.onChange(e.target.value || undefined)}
                />
              )}
            />
          </fieldset>

          <fieldset className="grid gap-4 rounded-xl border p-4 sm:col-span-2 sm:grid-cols-3">
            <legend className="px-1 text-sm font-medium">Manpower</legend>
            <FormField
              control={form.control}
              name="manpower.qualification"
              label="Qualification"
              render={(f, a) => (
                <Select
                  {...a}
                  value={f.value ?? ''}
                  onChange={(e) => f.onChange(e.target.value || undefined)}
                >
                  <option value="">Any</option>
                  {QUALIFICATION_LEVELS.filter((q) => q !== 'NONE').map((q) => (
                    <option key={q} value={q}>
                      {q === 'ITI' ? 'ITI' : humanize(q)}
                    </option>
                  ))}
                </Select>
              )}
            />
            <FormField
              control={form.control}
              name="manpower.dutyHoursPerDay"
              label="Duty hours a day"
              render={(f, a) => (
                <Input
                  {...a}
                  type="number"
                  min={1}
                  max={24}
                  value={f.value ?? ''}
                  onChange={(e) => f.onChange(numberOrUndefined(e.target.valueAsNumber))}
                />
              )}
            />
            <FormField
              control={form.control}
              name="manpower.shiftsPerDay"
              label="Shifts a day"
              render={(f, a) => (
                <Input
                  {...a}
                  type="number"
                  min={1}
                  max={3}
                  value={f.value ?? ''}
                  onChange={(e) => f.onChange(numberOrUndefined(e.target.valueAsNumber))}
                />
              )}
            />
            <FormField
              control={form.control}
              name="manpower.expectedJoiningDate"
              label="Expected joining date"
              render={(f, a) => (
                <Input
                  {...a}
                  type="date"
                  value={f.value ?? ''}
                  onChange={(e) => f.onChange(e.target.value || undefined)}
                />
              )}
            />
            <FormField
              control={form.control}
              name="manpower.contractDurationDays"
              label="Contract duration (days)"
              render={(f, a) => (
                <Input
                  {...a}
                  type="number"
                  min={1}
                  value={f.value ?? ''}
                  onChange={(e) => f.onChange(numberOrUndefined(e.target.valueAsNumber))}
                />
              )}
            />
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="req-certs">Certificates needed (comma separated)</Label>
              <Input
                id="req-certs"
                value={certText}
                onChange={(e) => {
                  setCertText(e.target.value);
                  form.setValue(
                    'manpower.certificates',
                    e.target.value
                      .split(',')
                      .map((x) => x.trim())
                      .filter((x) => x.length >= 2),
                  );
                }}
              />
            </div>
            <FormField
              control={form.control}
              name="manpower.weeklyOff"
              label="Weekly off"
              className="sm:col-span-2"
              render={(f, a) => <WeekdayPicker id={a.id} value={f.value ?? []} onChange={f.onChange} />}
            />
            <FormField
              control={form.control}
              name="manpower.nightShift"
              label="Night shift"
              render={(f) => (
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox checked={!!f.value} onChange={(e) => f.onChange(e.target.checked)} />
                  Night shift needed
                </label>
              )}
            />
          </fieldset>

          <fieldset className="grid gap-4 rounded-xl border p-4 sm:col-span-2 sm:grid-cols-2">
            <legend className="px-1 text-sm font-medium">Commercial</legend>
            <FormField
              control={form.control}
              name="commercial.billingPreference"
              label="Billing preference"
              required
              render={(f, a) => (
                <Select {...a} value={f.value ?? 'MONTHLY'} onChange={f.onChange}>
                  {BILLING_PREFERENCES.map((b) => (
                    <option key={b} value={b}>
                      {humanize(b)}
                    </option>
                  ))}
                </Select>
              )}
            />
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium">You will provide</span>
              {(
                [
                  ['commercial.accommodationProvided', 'Accommodation'],
                  ['commercial.foodProvided', 'Food'],
                  ['commercial.transportProvided', 'Transport'],
                  ['commercial.safetyEquipmentProvided', 'Safety equipment'],
                ] as const
              ).map(([name, label]) => (
                <label key={name} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={!!form.watch(name)}
                    onChange={(e) => form.setValue(name, e.target.checked)}
                  />
                  {label}
                </label>
              ))}
            </div>
            <FormField
              control={form.control}
              name="commercial.specialConditions"
              label="Special conditions"
              className="sm:col-span-2"
              render={(f, a) => (
                <Textarea
                  {...a}
                  rows={2}
                  value={f.value ?? ''}
                  onChange={(e) => f.onChange(e.target.value || undefined)}
                />
              )}
            />
          </fieldset>

          {mode === 'company' && companyId && (
            <fieldset className="flex flex-col gap-3 rounded-xl border p-4 sm:col-span-2">
              <legend className="px-1 text-sm font-medium">Documents</legend>
              <p className="text-sm text-muted-foreground">
                Requirement document, BOQ, site details or other attachments (up to 10).
              </p>
              {attachments.length > 0 && (
                <ul className="flex flex-col gap-1 text-sm">
                  {attachments.map((d) => (
                    <li key={d.id} className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2">
                        <FileText className="size-4" aria-hidden /> {d.name}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove ${d.name}`}
                        onClick={() => {
                          const next = attachments.filter((x) => x.id !== d.id);
                          setAttachments(next);
                          form.setValue(
                            'attachmentDocIds',
                            next.map((x) => x.id),
                          );
                        }}
                      >
                        <Trash2 aria-hidden />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              {attachments.length < 10 && (
                <FileUpload
                  accept={['application/pdf', 'image/jpeg', 'image/png']}
                  maxSizeBytes={10 * 1024 * 1024}
                  label="Attach a document"
                  api={documentUploadApi({
                    typeCode: 'REQUIREMENT_DOC',
                    owner: { type: 'COMPANY', id: companyId },
                  })}
                  onUploaded={(id, file) => {
                    const next = [...attachments, { id, name: file.name }];
                    setAttachments(next);
                    form.setValue(
                      'attachmentDocIds',
                      next.map((x) => x.id),
                    );
                  }}
                />
              )}
            </fieldset>
          )}
        </>
      )}
      {apiError && !(apiError.status === 400 && apiError.details.length > 0) && (
        <Alert className="sm:col-span-2">{apiError.message}</Alert>
      )}
      <div className="sm:col-span-2">
        <Button type="submit" loading={pending} className="w-full sm:w-auto">
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

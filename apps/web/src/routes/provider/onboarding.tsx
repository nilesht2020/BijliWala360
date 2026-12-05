import { zodResolver } from '@hookform/resolvers/zod';
import { CheckCircle2, Circle, FileText, LocateFixed, Plus, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { type z } from 'zod';
import {
  addressSchema,
  EMPLOYMENT_STATUSES,
  EMPLOYMENT_TYPES,
  emergencyContactSchema,
  ENTITY_TYPES,
  ID_TYPES,
  missingDeclarations,
  OFFLINE_METHODS,
  PROFICIENCIES,
  professionalProfileSchema,
  QUALIFICATION_LEVELS,
  qualificationSchema,
  SHIFT_PREFERENCES,
  vendorCreateSchema,
  workExperienceSchema,
  workPreferencesSchema,
  type PolicyCode,
  type DocumentTypeView,
  type ProfessionalUpdateInput,
  type ProfessionalView,
  type ProviderStatus,
  type ReadinessView,
  type RegistrationView,
  type VendorCreateInput,
  type VendorView,
} from '@bijliwala/contracts';
import { useAuth } from '@/app/auth';
import { FileUpload } from '@/components/forms/file-upload';
import { applyServerErrors, FormField } from '@/components/forms/form-field';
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
  Checkbox,
  Select,
  Skeleton,
  Textarea,
} from '@/components/ui/primitives';
import {
  documentUploadApi,
  openDocument,
  useCategories,
  useDocumentImageUrl,
  useDocuments,
  useDocumentTypes,
  useInvalidateProvider,
  useMyPayments,
  useMyProfessional,
  useMyVendor,
  usePlans,
  usePolicies,
  useProfessionalMutations,
  useReadiness,
  useRegistration,
  useRegistrationMutations,
  useSkills,
  useVendorMutations,
} from '@/features/providers/api';
import type { ApiError } from '@/lib/api-client';
import { formatMoney, humanize } from '@/lib/format';
import { cn } from '@/lib/utils';

/* =============================================================== shared pieces */

function Section({
  step,
  title,
  description,
  done,
  children,
}: {
  step: number;
  title: string;
  description?: ReactNode;
  done?: boolean;
  children: ReactNode;
}) {
  return (
    <Card>
      <CardHeader className="flex-row items-start gap-3">
        <span
          className={cn(
            'mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-bold',
            done ? 'bg-success text-success-foreground' : 'bg-accent text-primary',
          )}
        >
          {done ? <CheckCircle2 className="size-4" /> : step}
        </span>
        <div>
          <CardTitle>{title}</CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </div>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

const STATUS_COPY: Partial<
  Record<ProviderStatus, { tone: 'info' | 'success' | 'warning' | 'danger'; text: string }>
> = {
  DRAFT: { tone: 'info', text: 'Complete the steps below, then submit your registration for verification.' },
  PENDING_PAYMENT: {
    tone: 'warning',
    text: 'Your registration is submitted. It goes to verification as soon as the fee is received.',
  },
  PENDING_VERIFICATION: {
    tone: 'info',
    text: 'Our verification team is reviewing your profile and documents. We will notify you of the outcome.',
  },
  CHANGES_REQUESTED: {
    tone: 'warning',
    text: 'The verification team asked for changes. Update your details and submit again.',
  },
  APPROVED: {
    tone: 'success',
    text: 'You are verified. You will receive job invitations that match your skills and location.',
  },
  REJECTED: {
    tone: 'danger',
    text: 'Your registration was not approved. Any refund due is processed automatically.',
  },
  SUSPENDED: { tone: 'danger', text: 'Your account is suspended. Contact support for help.' },
};

function StatusBanner({
  status,
  registration,
}: {
  status: ProviderStatus;
  registration?: RegistrationView | null;
}) {
  const copy = STATUS_COPY[status];
  const lastDecision = registration?.verification.decisions.at(-1);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <span className="text-sm text-muted-foreground">Registration status</span>
        <StatusBadge status={status} />
      </div>
      {copy && <Alert tone={copy.tone}>{copy.text}</Alert>}
      {status === 'CHANGES_REQUESTED' && registration?.verification.changesRequested && (
        <Alert tone="warning">Reviewer note: {registration.verification.changesRequested.comment}</Alert>
      )}
      {status === 'REJECTED' && lastDecision?.reason && <Alert>Reason: {lastDecision.reason}</Alert>}
    </div>
  );
}

const EDITABLE: ProviderStatus[] = ['DRAFT', 'PENDING_PAYMENT', 'CHANGES_REQUESTED'];

/** Completion gaps that belong to wizard step 1 (see `professionalGaps` in the API). */
const BASIC_GAPS = [
  'Date of birth',
  'Address',
  'Work location and travel radius',
  'Government ID',
  'Languages',
];

/* =============================================================== profile photo (after approval) */

function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase())
      .join('') || '?'
  );
}

/**
 * Shown once a professional is approved: their profile photo with name and verified badge, and a
 * control to add or change the photo (uploaded as the PHOTO document; the old one is superseded).
 */
function ProfilePhotoCard({ pro }: { pro: ProfessionalView }) {
  const invalidate = useInvalidateProvider();
  const types = useDocumentTypes();
  const docs = useDocuments('PROFESSIONAL', pro.id);
  const photoType = types.data?.find((t) => t.code === 'PHOTO');
  const photo = docs.data?.find((d) => d.typeCode === 'PHOTO' && d.status !== 'REJECTED');
  const photoUrl = useDocumentImageUrl(photo?.id);
  const [broken, setBroken] = useState(false);
  const showImage = !!photoUrl.data && !broken;

  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-4 pt-6 sm:flex-row sm:items-center">
        <button
          type="button"
          className="relative size-24 shrink-0 overflow-hidden rounded-full border-2 border-success bg-accent text-2xl font-bold text-primary disabled:cursor-default"
          onClick={() => photo && openDocument(photo.id, 'Profile photo')}
          disabled={!photo}
          aria-label={photo ? 'View profile photo' : undefined}
        >
          {showImage ? (
            <img
              src={photoUrl.data}
              alt={`${pro.fullName} profile photo`}
              className="size-full object-cover"
              onError={() => setBroken(true)}
            />
          ) : photoUrl.isLoading ? (
            <Skeleton className="size-full rounded-full" />
          ) : (
            <span aria-hidden className="flex size-full items-center justify-center">
              {initials(pro.fullName)}
            </span>
          )}
        </button>
        <div className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center sm:items-start sm:text-left">
          <p className="flex items-center gap-2 text-lg font-semibold">
            {pro.fullName}
            <Badge tone="success">
              <CheckCircle2 className="mr-1 size-3" aria-hidden /> Verified
            </Badge>
          </p>
          <p className="text-sm text-muted-foreground">
            {photo
              ? 'This photo is shown to companies when you are assigned to a job.'
              : 'Add a clear photo of your face. Companies see it when you are assigned to a job.'}
          </p>
        </div>
        {photoType && (
          <div className="w-full sm:w-auto">
            <FileUpload
              accept={photoType.allowedMime}
              maxSizeBytes={photoType.maxSizeBytes}
              label={photo ? 'Change photo' : 'Add profile photo'}
              api={documentUploadApi({ typeCode: 'PHOTO', owner: { type: 'PROFESSIONAL', id: pro.id } })}
              onUploaded={() => {
                setBroken(false);
                void invalidate();
              }}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/* =============================================================== documents */

function DocumentRow({
  type,
  ownerType,
  ownerId,
  current,
  disabled,
}: {
  type: DocumentTypeView;
  ownerType: string;
  ownerId: string;
  current?: { id: string; status: string; fileName: string; review?: { comment?: string } };
  disabled: boolean;
}) {
  const invalidate = useInvalidateProvider();
  const [number, setNumber] = useState('');
  const [expiresOn, setExpiresOn] = useState('');
  const needsNumber = type.captureNumber && !current;
  const needsExpiry = type.hasExpiry && !current;
  return (
    <li className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 md:flex-row md:items-start md:justify-between">
      <div className="min-w-0 md:w-1/2">
        <p className="flex items-center gap-2 font-medium">
          {current && current.status !== 'REJECTED' ? (
            <CheckCircle2 className="size-4 text-success" />
          ) : (
            <Circle className="size-4 text-muted-foreground" />
          )}
          {type.name}
        </p>
        {type.description && <p className="text-xs text-muted-foreground">{type.description}</p>}
        {current && (
          <p className="mt-1 flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              className="inline-flex items-center gap-1 text-primary hover:underline"
              onClick={() => openDocument(current.id, current.fileName)}
            >
              <FileText className="size-3" /> {current.fileName}
            </button>
            <StatusBadge status={current.status} />
          </p>
        )}
        {current?.status === 'REJECTED' && current.review?.comment && (
          <p className="mt-1 text-xs text-destructive">Reviewer: {current.review.comment}</p>
        )}
      </div>
      {!disabled && (
        <div className="flex flex-col gap-2 md:w-1/2">
          {(type.captureNumber || type.hasExpiry) && (
            <div className="grid grid-cols-2 gap-2">
              {type.captureNumber && (
                <Input
                  placeholder="Document number"
                  aria-label={`${type.name} number`}
                  value={number}
                  onChange={(e) => setNumber(e.target.value.toUpperCase())}
                />
              )}
              {type.hasExpiry && (
                <Input
                  type="date"
                  aria-label={`${type.name} expiry date`}
                  value={expiresOn}
                  onChange={(e) => setExpiresOn(e.target.value)}
                />
              )}
            </div>
          )}
          <FileUpload
            accept={type.allowedMime}
            maxSizeBytes={type.maxSizeBytes}
            label={current ? 'Replace file' : 'Upload'}
            disabled={
              (needsNumber && !number) ||
              (needsExpiry && !expiresOn) ||
              (type.captureNumber && !number) ||
              (type.hasExpiry && !expiresOn)
            }
            api={documentUploadApi({
              typeCode: type.code,
              owner: { type: ownerType, id: ownerId },
              number: number || undefined,
              expiresOn: expiresOn || undefined,
            })}
            onUploaded={() => void invalidate()}
          />
        </div>
      )}
    </li>
  );
}

function DocumentChecklist({
  ownerType,
  ownerId,
  readiness,
  disabled,
}: {
  ownerType: 'PROFESSIONAL' | 'VENDOR';
  ownerId: string;
  readiness?: ReadinessView | null;
  disabled: boolean;
}) {
  const types = useDocumentTypes();
  const docs = useDocuments(ownerType, ownerId);
  const required = new Set((readiness?.requiredDocuments ?? []).map((d) => d.code));
  const relevant = (types.data ?? []).filter(
    (t) => t.ownerTypes.includes(ownerType) && t.code !== 'PAYMENT_PROOF',
  );
  const ordered = [
    ...relevant.filter((t) => required.has(t.code)),
    ...relevant.filter((t) => !required.has(t.code)),
  ];
  if (types.isLoading || docs.isLoading) return <Skeleton className="h-40" />;
  return (
    <>
      {!readiness?.planSelected && (
        <Alert tone="info" className="mb-3">
          Choose a plan to see which documents are mandatory.
        </Alert>
      )}
      <ul className="divide-y">
        {ordered.map((t) => (
          <div key={t.code}>
            {required.has(t.code) && (
              <Badge tone="primary" className="mt-3">
                Required
              </Badge>
            )}
            <DocumentRow
              type={t}
              ownerType={ownerType}
              ownerId={ownerId}
              current={docs.data?.find((d) => d.typeCode === t.code)}
              disabled={disabled}
            />
          </div>
        ))}
      </ul>
    </>
  );
}

/* =============================================================== plan, payment, submit */

function PlanAndPayment({
  providerType,
  registration,
  ownerId,
  editable,
}: {
  providerType: 'PROFESSIONAL' | 'VENDOR';
  registration?: RegistrationView | null;
  ownerId: string;
  editable: boolean;
}) {
  const plans = usePlans(providerType);
  const payments = useMyPayments();
  const m = useRegistrationMutations();
  const [offline, setOffline] = useState(false);
  const [method, setMethod] = useState('NEFT');
  const [reference, setReference] = useState('');
  const [bank, setBank] = useState('');
  const [paidOn, setPaidOn] = useState('');
  const [proofId, setProofId] = useState<string | null>(null);
  const free = registration?.plan?.totalPaise === 0;
  const paid = free || registration?.payment.status === 'PAID' || registration?.payment.status === 'WAIVED';
  const pendingOffline = payments.data?.find((p) => p.status === 'PENDING_VERIFICATION');
  const error = (m.selectPlan.error ?? m.payOnline.error ?? m.offline.error) as ApiError | null;

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-4 md:grid-cols-2">
        {plans.data?.map((p) => {
          const selected = registration?.plan?.code === p.code;
          return (
            <button
              key={p.code}
              type="button"
              disabled={!editable || paid || m.selectPlan.isPending}
              onClick={() => m.selectPlan.mutate(p.code)}
              className={cn(
                'flex flex-col gap-2 rounded-2xl border p-4 text-left transition-colors disabled:cursor-default',
                selected ? 'border-primary bg-accent' : 'hover:bg-muted',
              )}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="font-semibold">{p.name}</span>
                {selected && <Badge tone="primary">Selected</Badge>}
              </span>
              <span className="text-2xl font-bold tabular">{formatMoney(p.totalPaise)}</span>
              <span className="text-xs text-muted-foreground">
                {formatMoney(p.feePaise)} + {p.gstRateBp / 100}% GST · one-time
                {p.maxWorkers
                  ? ` · up to ${p.maxWorkers} workers`
                  : providerType === 'VENDOR'
                    ? ' · unlimited workers'
                    : ''}
              </span>
              <ul className="mt-1 space-y-1 text-sm">
                {p.features.map((f) => (
                  <li key={f} className="flex gap-2">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" /> {f}
                  </li>
                ))}
              </ul>
            </button>
          );
        })}
      </div>

      {registration?.plan && !paid && (
        <div className="flex flex-col gap-3 rounded-2xl border p-4">
          <p className="font-semibold">Pay {formatMoney(registration.plan.totalPaise)}</p>
          {pendingOffline ? (
            <Alert tone="info">
              Your {humanize(pendingOffline.method ?? 'offline')} payment (ref{' '}
              {pendingOffline.offline?.reference}) is being verified by our finance team.
            </Alert>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                <Button loading={m.payOnline.isPending} onClick={() => m.payOnline.mutate()}>
                  Pay online
                </Button>
                {registration.plan.offlinePaymentAllowed && (
                  <Button variant="outline" onClick={() => setOffline((o) => !o)}>
                    I paid by bank transfer or cheque
                  </Button>
                )}
              </div>
              {offline && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="off-method">Method</Label>
                    <Select id="off-method" value={method} onChange={(e) => setMethod(e.target.value)}>
                      {OFFLINE_METHODS.filter((x) => x !== 'CASH').map((x) => (
                        <option key={x} value={x}>
                          {humanize(x)}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="off-ref">UTR / cheque / transaction number</Label>
                    <Input id="off-ref" value={reference} onChange={(e) => setReference(e.target.value)} />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="off-bank">Bank</Label>
                    <Input id="off-bank" value={bank} onChange={(e) => setBank(e.target.value)} />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="off-date">Paid on</Label>
                    <Input
                      id="off-date"
                      type="date"
                      value={paidOn}
                      onChange={(e) => setPaidOn(e.target.value)}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <FileUpload
                      accept={['application/pdf', 'image/jpeg', 'image/png']}
                      maxSizeBytes={5 * 1024 * 1024}
                      label="Upload payment proof"
                      api={documentUploadApi({
                        typeCode: 'PAYMENT_PROOF',
                        owner: { type: providerType, id: ownerId },
                      })}
                      onUploaded={(id) => setProofId(id)}
                    />
                  </div>
                  <Button
                    className="sm:col-span-2"
                    disabled={!proofId || reference.length < 4 || !paidOn}
                    loading={m.offline.isPending}
                    onClick={() =>
                      proofId &&
                      m.offline.mutate({
                        method: method as (typeof OFFLINE_METHODS)[number],
                        reference,
                        ...(bank ? { bank } : {}),
                        paidOn,
                        proofDocId: proofId,
                      })
                    }
                  >
                    Submit payment details
                  </Button>
                </div>
              )}
            </>
          )}
          {m.payOnline.data === 'paid' && (
            <Alert tone="success">Payment received. Confirmation may take a few seconds.</Alert>
          )}
        </div>
      )}
      {paid && free && <Alert tone="success">This plan has no registration fee. No payment is needed.</Alert>}
      {paid && !free && (
        <Alert tone="success">
          Registration fee{' '}
          {registration?.payment.status === 'WAIVED'
            ? 'waived'
            : `paid (${formatMoney(registration?.payment.paidPaise)})`}
          .
        </Alert>
      )}
      {error && <Alert>{error.message}</Alert>}
    </div>
  );
}

function SubmitPanel({
  readiness,
  status,
  employeeNo,
}: {
  readiness?: ReadinessView | null;
  status: ProviderStatus;
  employeeNo?: string;
}) {
  const m = useRegistrationMutations();
  const err = m.submit.error as ApiError | null;
  if (!['DRAFT', 'CHANGES_REQUESTED'].includes(status))
    return (
      <Alert tone="success">
        Submitted.
        {employeeNo && (
          <>
            {' '}
            Your Employee ID is <strong className="tabular">{employeeNo}</strong>. Quote it when you contact
            us.
          </>
        )}
      </Alert>
    );
  return (
    <div className="flex flex-col gap-3">
      {readiness && !readiness.canSubmit && (
        <ul className="space-y-1 text-sm">
          {!readiness.planSelected && (
            <li className="flex gap-2">
              <Circle className="mt-0.5 size-4" /> Choose a plan
            </li>
          )}
          {readiness.missingProfile.map((m2) => (
            <li key={m2} className="flex gap-2">
              <Circle className="mt-0.5 size-4" /> {m2}
            </li>
          ))}
          {readiness.missingDocuments.map((d) => (
            <li key={d.code} className="flex gap-2">
              <Circle className="mt-0.5 size-4" /> Upload: {d.name}
            </li>
          ))}
        </ul>
      )}
      <Button
        size="lg"
        disabled={!readiness?.canSubmit}
        loading={m.submit.isPending}
        onClick={() => m.submit.mutate()}
      >
        Submit for verification
      </Button>
      {err && (
        <Alert>
          {err.message}
          {err.details.length ? `: ${err.details.map((d) => d.message ?? d.field).join(', ')}` : ''}
        </Alert>
      )}
    </div>
  );
}

/* =============================================================== professional */

/** Step 1 (basic information) fields only; later steps save their own sections. */
const proFormSchema = professionalProfileSchema
  .pick({
    fullName: true,
    dob: true,
    gender: true,
    address: true,
    serviceLocation: true,
    radiusKm: true,
    languages: true,
    experienceYears: true,
    categoryIds: true,
    identity: true,
  })
  .extend({ currentAddress: addressSchema.optional() });
type ProForm = z.input<typeof proFormSchema>;

function ProfessionalProfileForm({ pro, disabled }: { pro: ProfessionalView; disabled: boolean }) {
  const { update } = useProfessionalMutations();
  const categories = useCategories();
  const form = useForm<ProForm>({
    resolver: zodResolver(proFormSchema),
    defaultValues: {
      fullName: pro.fullName,
      dob: pro.dob ?? '',
      gender: (pro.gender as ProForm['gender']) ?? 'UNDISCLOSED',
      address: pro.address ?? { line1: '', city: '', state: '', pincode: '', country: 'IN' },
      serviceLocation: pro.serviceLocation ?? { lat: 0, lng: 0 },
      radiusKm: pro.radiusKm ?? 15,
      languages: pro.languages.length ? pro.languages : ['Hindi'],
      experienceYears: pro.experienceYears ?? 0,
      categoryIds: pro.categoryIds,
      identity: { idType: pro.identity?.idType ?? 'PAN', idNumber: '' },
      ...(pro.currentAddress ? { currentAddress: pro.currentAddress } : {}),
    },
  });
  const [langText, setLangText] = useState(pro.languages.join(', ') || 'Hindi');
  const [sameAddress, setSameAddress] = useState(!pro.currentAddress);
  const locked = !!pro.identity && pro.status !== 'DRAFT';

  const submit = form.handleSubmit((values) => {
    const { currentAddress, ...rest } = values;
    const body = {
      ...rest,
      ...(locked ? { identity: undefined } : {}),
      ...(!sameAddress && currentAddress ? { currentAddress } : {}),
    };
    update.mutate(body as ProfessionalUpdateInput, {
      onError: (e) => applyServerErrors(e, form.setError),
    });
  });

  const locate = () =>
    navigator.geolocation?.getCurrentPosition((pos) => {
      form.setValue('serviceLocation', {
        lat: Number(pos.coords.latitude.toFixed(5)),
        lng: Number(pos.coords.longitude.toFixed(5)),
      });
    });

  return (
    <form className="grid gap-4 sm:grid-cols-2" onSubmit={submit} noValidate>
      <FormField
        control={form.control}
        name="fullName"
        label="Full name"
        required
        render={(f, a) => <Input {...a} {...f} disabled={disabled} />}
      />
      <FormField
        control={form.control}
        name="dob"
        label="Date of birth"
        required
        render={(f, a) => <Input {...a} {...f} type="date" disabled={disabled} />}
      />
      <FormField
        control={form.control}
        name="address.line1"
        label="Address"
        required
        className="sm:col-span-2"
        render={(f, a) => <Input {...a} {...f} disabled={disabled} />}
      />
      <FormField
        control={form.control}
        name="address.city"
        label="City"
        required
        render={(f, a) => <Input {...a} {...f} disabled={disabled} />}
      />
      <FormField
        control={form.control}
        name="address.state"
        label="State"
        required
        render={(f, a) => <Input {...a} {...f} disabled={disabled} />}
      />
      <FormField
        control={form.control}
        name="address.pincode"
        label="Pincode"
        required
        render={(f, a) => <Input {...a} {...f} inputMode="numeric" disabled={disabled} />}
      />
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <Checkbox
          checked={sameAddress}
          disabled={disabled}
          onChange={(e) => {
            setSameAddress(e.target.checked);
            if (!e.target.checked && !form.getValues('currentAddress'))
              form.setValue('currentAddress', { line1: '', city: '', state: '', pincode: '', country: 'IN' });
          }}
        />
        My current address is the same as my permanent address
      </label>
      {!sameAddress && (
        <>
          <FormField
            control={form.control}
            name="currentAddress.line1"
            label="Current address"
            required
            className="sm:col-span-2"
            render={(f, a) => <Input {...a} {...f} value={f.value ?? ''} disabled={disabled} />}
          />
          <FormField
            control={form.control}
            name="currentAddress.city"
            label="Current city"
            required
            render={(f, a) => <Input {...a} {...f} value={f.value ?? ''} disabled={disabled} />}
          />
          <FormField
            control={form.control}
            name="currentAddress.state"
            label="Current state"
            required
            render={(f, a) => <Input {...a} {...f} value={f.value ?? ''} disabled={disabled} />}
          />
          <FormField
            control={form.control}
            name="currentAddress.pincode"
            label="Current pincode"
            required
            render={(f, a) => (
              <Input {...a} {...f} value={f.value ?? ''} inputMode="numeric" disabled={disabled} />
            )}
          />
        </>
      )}
      <FormField
        control={form.control}
        name="experienceYears"
        label="Total years of experience"
        required
        render={(f, a) => (
          <Input
            {...a}
            type="number"
            min={0}
            value={f.value}
            onChange={(e) => f.onChange(Number(e.target.value))}
            disabled={disabled}
          />
        )}
      />
      <div className="flex flex-col gap-1.5 sm:col-span-2">
        <Label>Work location</Label>
        <div className="grid grid-cols-[1fr_1fr_auto] gap-2">
          <Input
            type="number"
            step="0.00001"
            aria-label="Latitude"
            value={form.watch('serviceLocation.lat')}
            onChange={(e) => form.setValue('serviceLocation.lat', Number(e.target.value))}
            disabled={disabled}
          />
          <Input
            type="number"
            step="0.00001"
            aria-label="Longitude"
            value={form.watch('serviceLocation.lng')}
            onChange={(e) => form.setValue('serviceLocation.lng', Number(e.target.value))}
            disabled={disabled}
          />
          <Button
            type="button"
            variant="outline"
            onClick={locate}
            disabled={disabled}
            aria-label="Use my current location"
          >
            <LocateFixed />
          </Button>
        </div>
      </div>
      <FormField
        control={form.control}
        name="radiusKm"
        label="How far will you travel? (km)"
        required
        render={(f, a) => (
          <Input
            {...a}
            type="number"
            min={1}
            max={200}
            value={f.value}
            onChange={(e) => f.onChange(Number(e.target.value))}
            disabled={disabled}
          />
        )}
      />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="langs">Languages (comma separated)</Label>
        <Input
          id="langs"
          value={langText}
          disabled={disabled}
          onChange={(e) => {
            setLangText(e.target.value);
            form.setValue(
              'languages',
              e.target.value
                .split(',')
                .map((s) => s.trim())
                .filter((s) => s.length >= 2),
            );
          }}
        />
      </div>
      <FormField
        control={form.control}
        name="categoryIds"
        label="Service categories"
        className="sm:col-span-2"
        render={(f) => (
          <div className="flex flex-wrap gap-2">
            {(categories.data ?? [])
              .filter((c) => c.level === 1)
              .map((c) => {
                const on = f.value?.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    disabled={disabled}
                    onClick={() =>
                      f.onChange(on ? f.value?.filter((x) => x !== c.id) : [...(f.value ?? []), c.id])
                    }
                    className={cn(
                      'rounded-full border px-3 py-1 text-sm',
                      on ? 'border-primary bg-accent text-accent-foreground' : 'hover:bg-muted',
                    )}
                  >
                    {c.name}
                  </button>
                );
              })}
          </div>
        )}
      />
      <FormField
        control={form.control}
        name="identity.idType"
        label="Government ID"
        required
        hint={
          pro.identity
            ? `On file: ${humanize(pro.identity.idType)} ending ${pro.identity.idLast4}`
            : 'Your ID number is encrypted. Aadhaar numbers are never stored, only a fingerprint.'
        }
        render={(f, a) => (
          <Select {...a} value={f.value} onChange={f.onChange} disabled={disabled || locked}>
            {ID_TYPES.map((t) => (
              <option key={t} value={t}>
                {humanize(t)}
              </option>
            ))}
          </Select>
        )}
      />
      <FormField
        control={form.control}
        name="identity.idNumber"
        label="ID number"
        required={!locked}
        render={(f, a) => (
          <Input
            {...a}
            {...f}
            disabled={disabled || locked}
            placeholder={pro.identity ? `•••• ${pro.identity.idLast4}` : ''}
          />
        )}
      />
      {!disabled && (
        <Button type="submit" className="sm:col-span-2" loading={update.isPending}>
          Save profile
        </Button>
      )}
      {update.isSuccess && (
        <Alert tone="success" className="sm:col-span-2">
          Profile saved.
        </Alert>
      )}
    </form>
  );
}

function SkillsEditor({ pro, disabled }: { pro: ProfessionalView; disabled: boolean }) {
  const skills = useSkills();
  const { skills: save } = useProfessionalMutations();
  const [rows, setRows] = useState(
    pro.skills.map((s) => ({ skillId: s.skillId, proficiency: s.proficiency as string, years: s.years })),
  );
  const used = new Set(rows.map((r) => r.skillId));
  return (
    <div className="flex flex-col gap-3">
      {rows.map((r, i) => (
        <div key={i} className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-2">
          <Select
            aria-label="Skill"
            value={r.skillId}
            disabled={disabled}
            onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, skillId: e.target.value } : x)))}
          >
            <option value="">Choose a skill…</option>
            {skills.data
              ?.filter((s) => s.id === r.skillId || !used.has(s.id))
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </Select>
          <Select
            aria-label="Proficiency"
            value={r.proficiency}
            disabled={disabled}
            onChange={(e) =>
              setRows(rows.map((x, j) => (j === i ? { ...x, proficiency: e.target.value } : x)))
            }
          >
            {PROFICIENCIES.map((p) => (
              <option key={p} value={p}>
                {humanize(p)}
              </option>
            ))}
          </Select>
          <Input
            aria-label="Years"
            type="number"
            min={0}
            className="w-20"
            value={r.years}
            disabled={disabled}
            onChange={(e) =>
              setRows(rows.map((x, j) => (j === i ? { ...x, years: Number(e.target.value) } : x)))
            }
          />
          <Button
            variant="ghost"
            size="icon"
            aria-label="Remove skill"
            disabled={disabled}
            onClick={() => setRows(rows.filter((_, j) => j !== i))}
          >
            <Trash2 />
          </Button>
        </div>
      ))}
      {pro.skills.some((s) => s.verification === 'VERIFIED') && (
        <p className="text-xs text-muted-foreground">Changed skills need to be verified again.</p>
      )}
      {!disabled && (
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={() => setRows([...rows, { skillId: '', proficiency: 'INTERMEDIATE', years: 1 }])}
          >
            <Plus /> Add skill
          </Button>
          <Button
            loading={save.isPending}
            disabled={rows.length === 0 || rows.some((r) => !r.skillId)}
            onClick={() => save.mutate(rows)}
          >
            Save skills
          </Button>
        </div>
      )}
      {save.error && <Alert>{(save.error as ApiError).message}</Alert>}
    </div>
  );
}

/* ---------------------------------------------------------------- wizard steps 2, 3 and 5 */

const splitList = (text: string) =>
  text
    .split(',')
    .map((x) => x.trim())
    .filter((x) => x.length >= 2);

/** Indian 10-digit numbers are accepted and stored in E.164. */
const toE164 = (mobile: string) => {
  const digits = mobile.replace(/\D/g, '');
  if (/^\d{10}$/.test(digits)) return `+91${digits}`;
  if (/^91\d{10}$/.test(digits)) return `+${digits}`;
  return mobile.trim();
};

const rupeesToPaise = (v: string) => (v.trim() === '' ? undefined : Math.round(Number(v) * 100));
const paiseToRupees = (v?: number) => (v === undefined ? '' : String(v / 100));

function IssueList({ issues }: { issues: string[] }) {
  if (issues.length === 0) return null;
  return (
    <Alert>
      <ul className="list-disc pl-4">
        {issues.map((i) => (
          <li key={i}>{i}</li>
        ))}
      </ul>
    </Alert>
  );
}

function zodIssues(error: z.ZodError, labels: Record<string, string> = {}): string[] {
  return error.issues.map((i) => {
    const path = i.path.join('.');
    const label = labels[path] ?? labels[String(i.path[0])] ?? humanize(String(i.path.at(-1) ?? 'value'));
    return `${label}: ${i.message}`;
  });
}

/** Step 2 (FR-TEC-02): qualifications and previous experience. Skills are edited alongside. */
function ProfessionalInfoForm({ pro, disabled }: { pro: ProfessionalView; disabled: boolean }) {
  const { update } = useProfessionalMutations();
  const [rows, setRows] = useState(
    pro.qualifications.length
      ? pro.qualifications.map((q) => ({
          level: q.level as string,
          field: q.field ?? '',
          institute: q.institute ?? '',
          passingYear: q.passingYear ? String(q.passingYear) : '',
        }))
      : [{ level: 'ITI', field: '', institute: '', passingYear: '' }],
  );
  const [exp, setExp] = useState({
    specialisation: pro.experience?.specialisation ?? '',
    previousCompany: pro.experience?.previousCompany ?? '',
    previousProjects: pro.experience?.previousProjects ?? '',
    certifications: (pro.experience?.certifications ?? []).join(', '),
    portfolioUrl: pro.experience?.portfolioUrl ?? '',
  });
  const [issues, setIssues] = useState<string[]>([]);

  const save = () => {
    const qualifications = rows.map((r) => ({
      level: r.level,
      ...(r.field.trim() ? { field: r.field.trim() } : {}),
      ...(r.institute.trim() ? { institute: r.institute.trim() } : {}),
      ...(r.passingYear ? { passingYear: Number(r.passingYear) } : {}),
    }));
    const experience = {
      ...(exp.specialisation.trim() ? { specialisation: exp.specialisation.trim() } : {}),
      ...(exp.previousCompany.trim() ? { previousCompany: exp.previousCompany.trim() } : {}),
      ...(exp.previousProjects.trim() ? { previousProjects: exp.previousProjects.trim() } : {}),
      certifications: splitList(exp.certifications),
      ...(exp.portfolioUrl.trim() ? { portfolioUrl: exp.portfolioUrl.trim() } : {}),
    };
    const q = qualificationSchema.array().min(1).safeParse(qualifications);
    const e = workExperienceSchema.safeParse(experience);
    const found = [
      ...(q.success ? [] : zodIssues(q.error, { passingYear: 'Passing year' })),
      ...(e.success ? [] : zodIssues(e.error, { portfolioUrl: 'Portfolio link' })),
    ];
    setIssues(found);
    if (q.success && e.success) update.mutate({ qualifications: q.data, experience: e.data });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3">
        <Label>Qualifications</Label>
        {rows.map((r, i) => (
          <div key={i} className="grid gap-2 rounded-xl border p-3 sm:grid-cols-[10rem_1fr_1fr_6rem_auto]">
            <Select
              aria-label="Qualification"
              value={r.level}
              disabled={disabled}
              onChange={(ev) => setRows(rows.map((x, j) => (j === i ? { ...x, level: ev.target.value } : x)))}
            >
              {QUALIFICATION_LEVELS.map((l) => (
                <option key={l} value={l}>
                  {l === 'ITI' ? 'ITI' : humanize(l)}
                </option>
              ))}
            </Select>
            <Input
              aria-label="Trade or stream"
              placeholder="Trade or stream, e.g. Electrician"
              value={r.field}
              disabled={disabled}
              onChange={(ev) => setRows(rows.map((x, j) => (j === i ? { ...x, field: ev.target.value } : x)))}
            />
            <Input
              aria-label="Institute"
              placeholder="Institute"
              value={r.institute}
              disabled={disabled}
              onChange={(ev) =>
                setRows(rows.map((x, j) => (j === i ? { ...x, institute: ev.target.value } : x)))
              }
            />
            <Input
              aria-label="Passing year"
              placeholder="Year"
              inputMode="numeric"
              value={r.passingYear}
              disabled={disabled}
              onChange={(ev) =>
                setRows(rows.map((x, j) => (j === i ? { ...x, passingYear: ev.target.value } : x)))
              }
            />
            <Button
              variant="ghost"
              size="icon"
              aria-label="Remove qualification"
              disabled={disabled || rows.length === 1}
              onClick={() => setRows(rows.filter((_, j) => j !== i))}
            >
              <Trash2 />
            </Button>
          </div>
        ))}
        {!disabled && rows.length < 10 && (
          <Button
            variant="outline"
            className="self-start"
            onClick={() =>
              setRows([...rows, { level: 'DIPLOMA', field: '', institute: '', passingYear: '' }])
            }
          >
            <Plus /> Add qualification
          </Button>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="exp-spec">Specialisation</Label>
          <Input
            id="exp-spec"
            value={exp.specialisation}
            disabled={disabled}
            onChange={(e) => setExp({ ...exp, specialisation: e.target.value })}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="exp-company">Previous company</Label>
          <Input
            id="exp-company"
            value={exp.previousCompany}
            disabled={disabled}
            onChange={(e) => setExp({ ...exp, previousCompany: e.target.value })}
          />
        </div>
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <Label htmlFor="exp-projects">Previous project experience</Label>
          <Textarea
            id="exp-projects"
            rows={3}
            value={exp.previousProjects}
            disabled={disabled}
            onChange={(e) => setExp({ ...exp, previousProjects: e.target.value })}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="exp-certs">Technical certificates (comma separated)</Label>
          <Input
            id="exp-certs"
            value={exp.certifications}
            disabled={disabled}
            onChange={(e) => setExp({ ...exp, certifications: e.target.value })}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="exp-portfolio">Work portfolio link</Label>
          <Input
            id="exp-portfolio"
            type="url"
            value={exp.portfolioUrl}
            disabled={disabled}
            onChange={(e) => setExp({ ...exp, portfolioUrl: e.target.value })}
          />
        </div>
      </div>
      <IssueList issues={issues} />
      {update.error && <Alert>{(update.error as ApiError).message}</Alert>}
      {!disabled && (
        <Button className="self-start" loading={update.isPending} onClick={save}>
          Save professional information
        </Button>
      )}
    </div>
  );
}

/** Step 3 (FR-TEC-03): availability, preferences, expected pay and an emergency contact. */
function WorkAvailabilityForm({ pro, disabled }: { pro: ProfessionalView; disabled: boolean }) {
  const { update } = useProfessionalMutations();
  const w = pro.workPreferences;
  const [v, setV] = useState({
    employmentStatus: (w?.employmentStatus ?? 'UNEMPLOYED') as string,
    availableForWork: w?.availableForWork ?? true,
    availableFrom: w?.availableFrom ?? '',
    preferredStates: (w?.preferredStates ?? []).join(', '),
    preferredCities: (w?.preferredCities ?? []).join(', '),
    willingToRelocate: w?.willingToRelocate ?? false,
    willingToTravel: w?.willingToTravel ?? true,
    employmentType: (w?.employmentType ?? 'ANY') as string,
    dailyWage: paiseToRupees(w?.expectedDailyWagePaise),
    monthlySalary: paiseToRupees(w?.expectedMonthlySalaryPaise),
    shiftPreference: (w?.shiftPreference ?? 'ANY') as string,
    ecName: pro.emergencyContact?.name ?? '',
    ecRelation: pro.emergencyContact?.relation ?? '',
    ecMobile: pro.emergencyContact?.mobile ?? '',
  });
  const [issues, setIssues] = useState<string[]>([]);
  const set = <K extends keyof typeof v>(k: K, value: (typeof v)[K]) => setV({ ...v, [k]: value });

  const save = () => {
    const daily = rupeesToPaise(v.dailyWage);
    const monthly = rupeesToPaise(v.monthlySalary);
    const prefs = workPreferencesSchema.safeParse({
      employmentStatus: v.employmentStatus,
      availableForWork: v.availableForWork,
      ...(v.availableFrom ? { availableFrom: v.availableFrom } : {}),
      preferredStates: splitList(v.preferredStates),
      preferredCities: splitList(v.preferredCities),
      willingToRelocate: v.willingToRelocate,
      willingToTravel: v.willingToTravel,
      employmentType: v.employmentType,
      ...(daily !== undefined ? { expectedDailyWagePaise: daily } : {}),
      ...(monthly !== undefined ? { expectedMonthlySalaryPaise: monthly } : {}),
      shiftPreference: v.shiftPreference,
    });
    const contact = emergencyContactSchema.safeParse({
      name: v.ecName,
      relation: v.ecRelation,
      mobile: toE164(v.ecMobile),
    });
    setIssues([
      ...(prefs.success
        ? []
        : zodIssues(prefs.error, {
            expectedDailyWagePaise: 'Expected daily wage',
            expectedMonthlySalaryPaise: 'Expected monthly salary',
          })),
      ...(contact.success
        ? []
        : zodIssues(contact.error, {
            name: 'Emergency contact name',
            relation: 'Relation',
            mobile: 'Emergency contact mobile',
          })),
    ]);
    if (prefs.success && contact.success)
      update.mutate({ workPreferences: prefs.data, emergencyContact: contact.data });
  };

  const select = (
    id: string,
    label: string,
    key: 'employmentStatus' | 'employmentType' | 'shiftPreference',
    options: readonly string[],
  ) => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select id={id} value={v[key]} disabled={disabled} onChange={(e) => set(key, e.target.value)}>
        {options.map((o) => (
          <option key={o} value={o}>
            {humanize(o)}
          </option>
        ))}
      </Select>
    </div>
  );
  const text = (id: string, label: string, key: keyof typeof v, props: Record<string, unknown> = {}) => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        value={String(v[key])}
        disabled={disabled}
        onChange={(e) => set(key, e.target.value as never)}
        {...props}
      />
    </div>
  );
  const check = (key: 'availableForWork' | 'willingToRelocate' | 'willingToTravel', label: string) => (
    <label className="flex items-center gap-2 text-sm">
      <Checkbox checked={v[key]} disabled={disabled} onChange={(e) => set(key, e.target.checked)} />
      {label}
    </label>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {select('wp-status', 'Current employment status', 'employmentStatus', EMPLOYMENT_STATUSES)}
        {select('wp-type', 'Preferred employment type', 'employmentType', EMPLOYMENT_TYPES)}
        <div className="flex flex-col gap-2 sm:col-span-2">
          {check('availableForWork', 'I am available for work')}
          {check('willingToRelocate', 'I am willing to relocate')}
          {check('willingToTravel', 'I am willing to travel for work')}
        </div>
        {text('wp-from', 'Available from', 'availableFrom', { type: 'date' })}
        {select('wp-shift', 'Shift preference', 'shiftPreference', SHIFT_PREFERENCES)}
        {text('wp-states', 'Preferred states (comma separated)', 'preferredStates')}
        {text('wp-cities', 'Preferred cities (comma separated)', 'preferredCities')}
        {text('wp-daily', 'Expected daily wage (₹)', 'dailyWage', { inputMode: 'decimal' })}
        {text('wp-monthly', 'Expected monthly salary (₹)', 'monthlySalary', { inputMode: 'decimal' })}
      </div>
      <div className="flex flex-col gap-2">
        <Label>Emergency contact</Label>
        <div className="grid gap-3 sm:grid-cols-3">
          {text('ec-name', 'Name', 'ecName')}
          {text('ec-relation', 'Relation', 'ecRelation')}
          {text('ec-mobile', 'Mobile number', 'ecMobile', { inputMode: 'tel' })}
        </div>
      </div>
      <IssueList issues={issues} />
      {update.error && <Alert>{(update.error as ApiError).message}</Alert>}
      {!disabled && (
        <Button className="self-start" loading={update.isPending} onClick={save}>
          Save work availability
        </Button>
      )}
    </div>
  );
}

/** Step 5 (FR-TEC-05): each acceptance is recorded with the policy version, time, IP and browser. */
function DeclarationPanel({ pro, disabled }: { pro: ProfessionalView; disabled: boolean }) {
  const policies = usePolicies();
  const { declaration } = useProfessionalMutations();
  const current = Object.fromEntries((policies.data ?? []).map((p) => [p.code, p.version])) as Record<
    PolicyCode,
    string
  >;
  const missing = policies.data ? missingDeclarations(pro.declarations, current) : [];
  const [ticked, setTicked] = useState<Set<PolicyCode>>(new Set());
  if (policies.isLoading) return <Skeleton className="h-32" />;
  if (!policies.data) return <Alert>Could not load the policies. Reload the page.</Alert>;
  if (missing.length === 0)
    return (
      <Alert tone="success">
        You accepted all policies on{' '}
        {new Date(pro.declarations.at(-1)?.acceptedAt ?? Date.now()).toLocaleDateString('en-IN')}.
      </Alert>
    );
  const pending = policies.data.filter((p) => missing.includes(p.code));
  return (
    <div className="flex flex-col gap-3">
      {pending.map((p) => (
        <label key={p.code} className="flex items-start gap-2 text-sm">
          <Checkbox
            className="mt-0.5"
            checked={ticked.has(p.code)}
            disabled={disabled}
            onChange={(e) => {
              const next = new Set(ticked);
              if (e.target.checked) next.add(p.code);
              else next.delete(p.code);
              setTicked(next);
            }}
          />
          <span>
            {p.title}
            {p.url && (
              <>
                {' '}
                (
                <a className="text-primary underline" href={p.url} target="_blank" rel="noreferrer">
                  read, version {p.version}
                </a>
                )
              </>
            )}
          </span>
        </label>
      ))}
      {declaration.error && <Alert>{(declaration.error as ApiError).message}</Alert>}
      {!disabled && (
        <Button
          className="self-start"
          disabled={pending.some((p) => !ticked.has(p.code))}
          loading={declaration.isPending}
          onClick={() => declaration.mutate(pending.map((p) => ({ code: p.code, version: p.version })))}
        >
          I agree
        </Button>
      )}
    </div>
  );
}

function ProfessionalOnboarding() {
  const pro = useMyProfessional();
  const registration = useRegistration(!!pro.data);
  const readiness = useReadiness(!!pro.data);
  const { create } = useProfessionalMutations();
  if (pro.isLoading) return <Skeleton className="h-64" />;
  if (!pro.data) {
    return (
      <EmptyState
        title="Start your professional profile"
        description="It takes about 10 minutes. Keep your ID, a photo and your certificates handy."
        action={
          <Button loading={create.isPending} onClick={() => create.mutate()}>
            Start
          </Button>
        }
      />
    );
  }
  const p = pro.data;
  const editable = EDITABLE.includes(p.status);
  const canEdit = editable || p.status === 'APPROVED';
  return (
    <div className="flex flex-col gap-6">
      {p.status === 'APPROVED' && <ProfilePhotoCard pro={p} />}
      <StatusBanner status={p.status} registration={registration.data} />
      {p.employeeNo && (
        <p className="text-sm text-muted-foreground">
          Employee ID <strong className="tabular text-foreground">{p.employeeNo}</strong>
        </p>
      )}
      <Section
        step={1}
        title="Basic information"
        description="Saved separately for each step, so you can finish later."
        done={!p.completion.missing.some((m) => BASIC_GAPS.includes(m))}
      >
        <ProfessionalProfileForm key={p.id + p.status} pro={p} disabled={!canEdit} />
      </Section>
      <Section
        step={2}
        title="Professional information"
        description="Qualifications, experience and the skills you want to be invited for."
        done={p.qualifications.length > 0 && p.skills.length > 0}
      >
        <div className="flex flex-col gap-6">
          <ProfessionalInfoForm key={`${p.id}-info-${p.status}`} pro={p} disabled={!canEdit} />
          <div className="flex flex-col gap-2">
            <Label>Skills</Label>
            <SkillsEditor pro={p} disabled={!canEdit} />
          </div>
        </div>
      </Section>
      <Section step={3} title="Work availability" done={!!p.workPreferences && !!p.emergencyContact}>
        <WorkAvailabilityForm key={`${p.id}-work-${p.status}`} pro={p} disabled={!canEdit} />
      </Section>
      <Section
        step={4}
        title="Documents and verification"
        description="Choose a plan first: it decides which documents are required."
        done={
          !!readiness.data?.planSelected &&
          readiness.data.missingDocuments.length === 0 &&
          (!readiness.data.paymentRequired ||
            registration.data?.payment.status === 'PAID' ||
            registration.data?.payment.status === 'WAIVED')
        }
      >
        <div className="flex flex-col gap-6">
          <PlanAndPayment
            providerType="PROFESSIONAL"
            registration={registration.data}
            ownerId={p.id}
            editable={editable}
          />
          <DocumentChecklist
            ownerType="PROFESSIONAL"
            ownerId={p.id}
            readiness={readiness.data}
            disabled={!canEdit}
          />
        </div>
      </Section>
      <Section step={5} title="Declaration" done={!readiness.data?.missingProfile.includes('Declaration')}>
        <DeclarationPanel pro={p} disabled={!editable} />
      </Section>
      <Section
        step={6}
        title="Submit for verification"
        done={!EDITABLE.includes(p.status) || p.status === 'PENDING_PAYMENT'}
      >
        <SubmitPanel readiness={readiness.data} status={p.status} employeeNo={p.employeeNo} />
      </Section>
    </div>
  );
}

/* =============================================================== vendor */

function VendorCreateForm() {
  const { refreshUser } = useAuth();
  const { create } = useVendorMutations(refreshUser);
  const form = useForm<VendorCreateInput>({
    resolver: zodResolver(vendorCreateSchema),
    defaultValues: {
      legalName: '',
      entityType: 'PVT_LTD',
      pan: '',
      registeredAddress: { line1: '', city: '', state: '', pincode: '', country: 'IN' },
    },
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Register your business</CardTitle>
        <CardDescription>One registration covers onboarding all your workers.</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={form.handleSubmit((v) =>
            create.mutate(v, { onError: (e) => applyServerErrors(e, form.setError) }),
          )}
          noValidate
        >
          <FormField
            control={form.control}
            name="legalName"
            label="Legal name"
            required
            className="sm:col-span-2"
            render={(f, a) => <Input {...a} {...f} />}
          />
          <FormField
            control={form.control}
            name="tradeName"
            label="Trade name"
            render={(f, a) => <Input {...a} {...f} value={f.value ?? ''} />}
          />
          <FormField
            control={form.control}
            name="entityType"
            label="Entity type"
            required
            render={(f, a) => (
              <Select {...a} value={f.value} onChange={f.onChange}>
                {ENTITY_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {humanize(t)}
                  </option>
                ))}
              </Select>
            )}
          />
          <FormField
            control={form.control}
            name="pan"
            label="Business PAN"
            required
            render={(f, a) => (
              <Input {...a} {...f} onChange={(e) => f.onChange(e.target.value.toUpperCase())} />
            )}
          />
          <FormField
            control={form.control}
            name="gstin"
            label="GSTIN"
            render={(f, a) => (
              <Input
                {...a}
                {...f}
                value={f.value ?? ''}
                onChange={(e) => f.onChange(e.target.value.toUpperCase() || undefined)}
              />
            )}
          />
          <FormField
            control={form.control}
            name="registeredAddress.line1"
            label="Registered address"
            required
            className="sm:col-span-2"
            render={(f, a) => <Input {...a} {...f} />}
          />
          <FormField
            control={form.control}
            name="registeredAddress.city"
            label="City"
            required
            render={(f, a) => <Input {...a} {...f} />}
          />
          <FormField
            control={form.control}
            name="registeredAddress.state"
            label="State"
            required
            render={(f, a) => <Input {...a} {...f} />}
          />
          <FormField
            control={form.control}
            name="registeredAddress.pincode"
            label="Pincode"
            required
            render={(f, a) => <Input {...a} {...f} />}
          />
          <Button type="submit" className="sm:col-span-2" loading={create.isPending}>
            Create vendor profile
          </Button>
          {create.error && !(create.error as ApiError).details.length && (
            <Alert className="sm:col-span-2">{(create.error as ApiError).message}</Alert>
          )}
        </form>
      </CardContent>
    </Card>
  );
}

function VendorDetailsForm({ vendor, disabled }: { vendor: VendorView; disabled: boolean }) {
  const { update } = useVendorMutations();
  const categories = useCategories();
  const [cats, setCats] = useState<string[]>(vendor.categoryIds);
  const [loc, setLoc] = useState(
    vendor.operatingLocations[0] ?? { label: 'Head office', lat: 0, lng: 0, radiusKm: 50 },
  );
  const [contact, setContact] = useState(vendor.contacts[0] ?? { name: '', mobile: '', designation: '' });
  const [gstin, setGstin] = useState(vendor.gstin ?? '');
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="flex flex-col gap-1.5 sm:col-span-2">
        <Label>Service categories</Label>
        <div className="flex flex-wrap gap-2">
          {(categories.data ?? [])
            .filter((c) => c.level === 1)
            .map((c) => {
              const on = cats.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => setCats(on ? cats.filter((x) => x !== c.id) : [...cats, c.id])}
                  className={cn(
                    'rounded-full border px-3 py-1 text-sm',
                    on ? 'border-primary bg-accent text-accent-foreground' : 'hover:bg-muted',
                  )}
                >
                  {c.name}
                </button>
              );
            })}
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="loc-label">Operating location</Label>
        <Input
          id="loc-label"
          value={loc.label}
          disabled={disabled}
          onChange={(e) => setLoc({ ...loc, label: e.target.value })}
        />
      </div>
      <div className="grid grid-cols-3 gap-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="loc-lat">Latitude</Label>
          <Input
            id="loc-lat"
            type="number"
            step="0.00001"
            value={loc.lat}
            disabled={disabled}
            onChange={(e) => setLoc({ ...loc, lat: Number(e.target.value) })}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="loc-lng">Longitude</Label>
          <Input
            id="loc-lng"
            type="number"
            step="0.00001"
            value={loc.lng}
            disabled={disabled}
            onChange={(e) => setLoc({ ...loc, lng: Number(e.target.value) })}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="loc-r">Radius km</Label>
          <Input
            id="loc-r"
            type="number"
            value={loc.radiusKm}
            disabled={disabled}
            onChange={(e) => setLoc({ ...loc, radiusKm: Number(e.target.value) })}
          />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="c-name">Contact person</Label>
        <Input
          id="c-name"
          value={contact.name}
          disabled={disabled}
          onChange={(e) => setContact({ ...contact, name: e.target.value })}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="c-mobile">Contact mobile (+91…)</Label>
        <Input
          id="c-mobile"
          value={contact.mobile}
          disabled={disabled}
          onChange={(e) => setContact({ ...contact, mobile: e.target.value })}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="gstin">GSTIN</Label>
        <Input
          id="gstin"
          value={gstin}
          disabled={disabled}
          onChange={(e) => setGstin(e.target.value.toUpperCase())}
        />
      </div>
      {!disabled && (
        <Button
          className="sm:col-span-2"
          loading={update.isPending}
          onClick={() =>
            update.mutate({
              categoryIds: cats,
              operatingLocations: [loc],
              contacts: [{ name: contact.name, mobile: contact.mobile }],
              ...(gstin ? { gstin } : {}),
            })
          }
        >
          Save details
        </Button>
      )}
      {update.error && (
        <Alert className="sm:col-span-2">
          {(update.error as ApiError).message}
          {(update.error as ApiError).details.length
            ? ` (${(update.error as ApiError).details.map((d) => d.path).join(', ')})`
            : ''}
        </Alert>
      )}
      {update.isSuccess && (
        <Alert tone="success" className="sm:col-span-2">
          Details saved.
        </Alert>
      )}
    </div>
  );
}

function VendorOnboarding() {
  const vendor = useMyVendor();
  const registration = useRegistration(!!vendor.data);
  const readiness = useReadiness(!!vendor.data);
  if (vendor.isLoading) return <Skeleton className="h-64" />;
  if (!vendor.data) return <VendorCreateForm />;
  const v = vendor.data;
  const editable = EDITABLE.includes(v.status);
  return (
    <div className="flex flex-col gap-6">
      <StatusBanner status={v.status} registration={registration.data} />
      <Section
        step={1}
        title={v.legalName}
        description={`PAN ending ${v.panLast4}`}
        done={v.completion.missing.length === 0}
      >
        <VendorDetailsForm key={v.id + v.status} vendor={v} disabled={!editable && v.status !== 'APPROVED'} />
      </Section>
      <Section
        step={2}
        title="Plan and registration fee"
        done={registration.data?.payment.status === 'PAID' || registration.data?.payment.status === 'WAIVED'}
      >
        <PlanAndPayment
          providerType="VENDOR"
          registration={registration.data}
          ownerId={v.id}
          editable={editable}
        />
      </Section>
      <Section
        step={3}
        title="Business documents"
        done={!!readiness.data?.planSelected && readiness.data.missingDocuments.length === 0}
      >
        <DocumentChecklist
          ownerType="VENDOR"
          ownerId={v.id}
          readiness={readiness.data}
          disabled={!editable && v.status !== 'APPROVED'}
        />
      </Section>
      <Section
        step={4}
        title="Submit for verification"
        done={!EDITABLE.includes(v.status) || v.status === 'PENDING_PAYMENT'}
      >
        <SubmitPanel readiness={readiness.data} status={v.status} />
      </Section>
    </div>
  );
}

export function OnboardingPage() {
  const { user } = useAuth();
  return (
    <>
      <PageHeader
        title="Registration"
        description="Get verified to start receiving work through BijliWala360."
      />
      {user?.userType === 'VENDOR' ? <VendorOnboarding /> : <ProfessionalOnboarding />}
    </>
  );
}

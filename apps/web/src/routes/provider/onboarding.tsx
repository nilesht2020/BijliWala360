import { zodResolver } from '@hookform/resolvers/zod';
import { CheckCircle2, Circle, FileText, Loader2, LocateFixed, Trash2 } from 'lucide-react';
import {
  forwardRef,
  useEffect,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type FormEvent,
  type ReactNode,
} from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { type z } from 'zod';
import {
  addressSchema,
  BANK_ACCOUNT_TYPES,
  bankDetailsSchema,
  EMPLOYMENT_STATUSES,
  emergencyContactSchema,
  ENGAGEMENT_MODES,
  ENTITY_TYPES,
  latestDobForAge,
  MIN_PROFESSIONAL_AGE,
  type ID_TYPES,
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
  type EngagementMode,
  type ProfessionalUpdateInput,
  type ProfessionalView,
  type ProviderStatus,
  type ReadinessView,
  type RegistrationView,
  type VendorCreateInput,
  type VendorView,
} from '@bijliwala/contracts';
import { useAuth } from '@/app/auth';
import { usePageMeta } from '@/components/cms/blocks';
import { ALL_STATES_UTS } from '@/content/home';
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
  type PaymentPrefill,
} from '@/features/providers/api';
import type { ApiError } from '@/lib/api-client';
import { formatMobile, formatMoney, humanize } from '@/lib/format';
import { cn } from '@/lib/utils';

/* =============================================================== shared pieces */

/** A numbered registration card (approved BijliWala360 design). `of` shows "Step n of N". */
function Section({
  id,
  step,
  of,
  title,
  description,
  done,
  aside,
  children,
}: {
  id?: string;
  step: number;
  of?: number;
  title: string;
  description?: ReactNode;
  done?: boolean;
  /** Replaces the step pill, e.g. the fee on the payment card. */
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={id ? `${id}-title` : undefined}
      className="scroll-mt-36 rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm sm:p-8"
    >
      <div className="mb-6 flex items-start justify-between gap-4 border-b border-slate-100 pb-5">
        <div className="flex items-center gap-3.5">
          <span
            className={cn(
              'flex size-11 shrink-0 items-center justify-center rounded-2xl text-sm font-extrabold ring-1',
              done
                ? 'bg-emerald-100 text-emerald-800 ring-emerald-200'
                : 'bg-amber-100/90 text-amber-950 ring-amber-200',
            )}
          >
            {done ? <CheckCircle2 className="size-5" aria-label="Done" /> : String(step).padStart(2, '0')}
          </span>
          <div>
            <h2 id={id ? `${id}-title` : undefined} className="text-lg font-extrabold text-slate-900">
              {title}
            </h2>
            {description && <p className="text-xs text-slate-500">{description}</p>}
          </div>
        </div>
        {aside ??
          (of && (
            <span
              className={cn(
                'hidden shrink-0 rounded-full px-3 py-1 text-[11px] font-bold sm:inline-flex',
                done ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-700',
              )}
            >
              {done ? 'Completed' : `Step ${step} of ${of}`}
            </span>
          ))}
      </div>
      {children}
    </section>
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
          Choose a plan in the Payment section to see which documents are mandatory.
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
        <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 p-4">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-200/80 bg-amber-50/60 px-4 py-3">
            <div>
              <p className="text-sm font-bold text-slate-900">
                Provider Registration &amp; KYC Verification Fee
              </p>
              <p className="text-xs text-slate-500">
                Inclusive of {registration.plan.gstRateBp / 100}% GST · GST receipt on completion
              </p>
            </div>
            <p className="text-xl font-extrabold tabular text-slate-900">
              {formatMoney(registration.plan.totalPaise)}
            </p>
          </div>
          {pendingOffline ? (
            <Alert tone="info">
              Your {humanize(pendingOffline.method ?? 'offline')} payment (ref{' '}
              {pendingOffline.offline?.reference}) is being verified by our finance team.
            </Alert>
          ) : (
            <>
              <p className="text-sm font-semibold">Ways to pay</p>
              <ul className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4" aria-label="Ways to pay online">
                {[
                  ['UPI / QR', 'GPay, PhonePe, Paytm'],
                  ['Credit / Debit Card', 'Visa, Mastercard, RuPay'],
                  ['Net Banking', 'SBI, HDFC, ICICI & more'],
                  ['Other Options', 'Wallets / Pay Later'],
                ].map(([t, s]) => (
                  <li key={t} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
                    <span className="block font-bold text-slate-900">{t}</span>
                    <span className="block text-slate-500">{s}</span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-slate-500">
                You choose the method and enter its details on the secure payment page. We never see your card
                or UPI PIN.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button loading={m.payOnline.isPending} onClick={() => m.payOnline.mutate({})}>
                  Pay {formatMoney(registration.plan.totalPaise)} online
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
  label = 'Submit for verification',
  compact = false,
}: {
  readiness?: ReadinessView | null;
  status: ProviderStatus;
  employeeNo?: string;
  label?: string;
  /** Folds the to-do list into a disclosure (used in the narrow sidebar). */
  compact?: boolean;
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
      {readiness &&
        !readiness.canSubmit &&
        (() => {
          const todo = (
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
          );
          const count =
            (readiness.planSelected ? 0 : 1) +
            readiness.missingProfile.length +
            readiness.missingDocuments.length;
          return compact ? (
            <details className="rounded-xl border border-slate-200 px-3 py-2 text-sm">
              <summary className="cursor-pointer font-semibold text-slate-700">
                {count} {count === 1 ? 'item' : 'items'} left to complete
              </summary>
              <div className="mt-2">{todo}</div>
            </details>
          ) : (
            todo
          );
        })()}
      <Button
        size="lg"
        disabled={!readiness?.canSubmit}
        loading={m.submit.isPending}
        onClick={() => m.submit.mutate()}
      >
        {label}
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

/** Field look of the approved BijliWala360 registration design. */
const ui = {
  input:
    'h-auto rounded-xl border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:border-slate-900 focus-visible:ring-0',
  label: 'text-xs font-bold text-slate-800',
  /** Step 3 uses the portal field look in the design. */
  wpLabel: 'text-sm font-medium leading-none text-slate-900',
  wpInput:
    'w-full rounded-lg border-slate-300 bg-white text-sm text-slate-900 focus-visible:ring-2 focus-visible:ring-amber-500',
  navyButton:
    'inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F172A] px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60',
  amberButton:
    'inline-flex items-center justify-center gap-2 rounded-xl bg-[#F59E0B] px-6 py-3 text-sm font-extrabold text-slate-950 shadow-sm transition hover:bg-[#D97706] disabled:cursor-not-allowed disabled:opacity-60',
  choice:
    'inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-800',
};

/** Plain label + control pair in the registration design. */
function Field({
  id,
  label,
  required,
  className,
  wp,
  children,
}: {
  id?: string;
  label: string;
  required?: boolean;
  className?: string;
  /** Step 3 label style. */
  wp?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <Label htmlFor={id} className={wp ? ui.wpLabel : ui.label}>
        {label}
        {required && ' *'}
      </Label>
      {children}
    </div>
  );
}

function SaveButton({
  pending,
  children,
  className,
}: {
  pending?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <button type="submit" className={cn(ui.navyButton, className)} disabled={pending}>
      {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

/** Small visible label above a control in a repeating row (qualifications, skills). */
function RowField({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-[11px] font-semibold text-slate-600">
        {label}
      </label>
      {children}
    </div>
  );
}

/** State / UT picker; keeps a saved value that is not in the list. */
const StateSelect = forwardRef<
  HTMLSelectElement,
  ComponentPropsWithoutRef<typeof Select> & { value?: string }
>(({ value, ...rest }, ref) => (
  <Select ref={ref} value={value ?? ''} {...rest}>
    <option value="">Select State</option>
    {value && !ALL_STATES_UTS.includes(value) && <option value={value}>{value}</option>}
    {ALL_STATES_UTS.map((st) => (
      <option key={st} value={st}>
        {st}
      </option>
    ))}
  </Select>
));
StateSelect.displayName = 'StateSelect';

const ID_TYPE_LABELS: Record<(typeof ID_TYPES)[number], string> = {
  AADHAAR: 'Aadhaar Card',
  PAN: 'PAN Card',
  VOTER_ID: 'Voter ID',
  DRIVING_LICENCE: 'Driving Licence',
  PASSPORT: 'Passport',
};
/** Order of the design's Government ID list. */
const ID_TYPE_ORDER = ['AADHAAR', 'PAN', 'VOTER_ID', 'DRIVING_LICENCE', 'PASSPORT'] as const;

const PREFERRED_LANGUAGES = [
  'English',
  'Hindi',
  'Marathi',
  'Tamil',
  'Kannada',
  'Telugu',
  'Bengali',
  'Gujarati',
  'Malayalam',
  'Odia',
  'Punjabi',
];

const EMPTY_ADDRESS = { line1: '', city: '', state: '', pincode: '', country: 'IN' };

/**
 * Step 1 fields. `main` is where the professional lives now; `permanent` is filled only when it is
 * different. Saved as `address` (permanent) and `currentAddress` (current, when different).
 */
const proFormSchema = professionalProfileSchema
  .pick({
    fullName: true,
    dob: true,
    gender: true,
    serviceLocation: true,
    radiusKm: true,
    languages: true,
    preferredLanguage: true,
    bankAccountType: true,
    experienceYears: true,
    identity: true,
  })
  .extend({ main: addressSchema, permanent: addressSchema.optional() });
type ProForm = z.input<typeof proFormSchema>;

function ProfessionalProfileForm({ pro, disabled }: { pro: ProfessionalView; disabled: boolean }) {
  const { update } = useProfessionalMutations();
  const different = !!pro.currentAddress;
  const form = useForm<ProForm>({
    resolver: zodResolver(proFormSchema),
    defaultValues: {
      fullName: pro.fullName,
      dob: pro.dob ?? '',
      gender: (pro.gender as ProForm['gender']) ?? 'UNDISCLOSED',
      main: pro.currentAddress ?? pro.address ?? EMPTY_ADDRESS,
      ...(different && pro.address ? { permanent: pro.address } : {}),
      serviceLocation: pro.serviceLocation ?? { lat: 0, lng: 0 },
      radiusKm: pro.radiusKm ?? 15,
      languages: pro.languages.length ? pro.languages : ['Hindi'],
      preferredLanguage: pro.preferredLanguage ?? 'English',
      bankAccountType: pro.bankAccountType ?? 'SAVINGS',
      experienceYears: pro.experienceYears ?? 0,
      identity: { idType: pro.identity?.idType ?? 'AADHAAR', idNumber: '' },
    },
  });
  const [langText, setLangText] = useState(pro.languages.join(', ') || 'Hindi');
  const [permanentDiffers, setPermanentDiffers] = useState(different);
  const locked = !!pro.identity && pro.status !== 'DRAFT';

  const submit = form.handleSubmit((values) => {
    const { main, permanent, ...rest } = values;
    const body = {
      ...rest,
      ...(locked ? { identity: undefined } : {}),
      ...(permanentDiffers && permanent ? { address: permanent, currentAddress: main } : { address: main }),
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

  const L = { labelClassName: ui.label };
  return (
    <form className="grid grid-cols-1 gap-4 sm:grid-cols-2" onSubmit={submit} noValidate>
      <FormField
        control={form.control}
        name="fullName"
        label="Full Name"
        required
        {...L}
        render={(f, a) => (
          <Input {...a} {...f} placeholder="Enter full name" className={ui.input} disabled={disabled} />
        )}
      />
      <FormField
        control={form.control}
        name="dob"
        label="Date of Birth"
        required
        {...L}
        hint={`You must be at least ${MIN_PROFESSIONAL_AGE} years old.`}
        render={(f, a) => (
          <Input
            {...a}
            {...f}
            type="date"
            max={latestDobForAge(MIN_PROFESSIONAL_AGE)}
            className={ui.input}
            disabled={disabled}
          />
        )}
      />
      <FormField
        control={form.control}
        name="identity.idType"
        label="Government ID"
        required
        {...L}
        hint={
          pro.identity
            ? `On file: ${ID_TYPE_LABELS[pro.identity.idType]} ending ${pro.identity.idLast4}`
            : 'Your ID number is encrypted. Aadhaar numbers are never stored, only a fingerprint.'
        }
        render={(f, a) => (
          <Select
            {...a}
            value={f.value}
            onChange={f.onChange}
            className={ui.input}
            disabled={disabled || locked}
          >
            {ID_TYPE_ORDER.map((t) => (
              <option key={t} value={t}>
                {ID_TYPE_LABELS[t]}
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
        {...L}
        render={(f, a) => (
          <Input
            {...a}
            {...f}
            className={cn(ui.input, 'uppercase')}
            disabled={disabled || locked}
            placeholder={pro.identity ? `•••• ${pro.identity.idLast4}` : 'Enter ID number'}
          />
        )}
      />
      <FormField
        control={form.control}
        name="main.line1"
        label="Street Address"
        required
        className="sm:col-span-2"
        {...L}
        render={(f, a) => (
          <Input
            {...a}
            {...f}
            placeholder="House / Flat No., Street, Landmark"
            className={ui.input}
            disabled={disabled}
          />
        )}
      />
      <FormField
        control={form.control}
        name="main.city"
        label="City"
        required
        {...L}
        render={(f, a) => (
          <Input {...a} {...f} placeholder="e.g. Mumbai" className={ui.input} disabled={disabled} />
        )}
      />
      <FormField
        control={form.control}
        name="main.state"
        label="State"
        required
        {...L}
        render={(f, a) => <StateSelect {...a} {...f} className={ui.input} disabled={disabled} />}
      />
      <FormField
        control={form.control}
        name="main.pincode"
        label="PIN Code"
        required
        {...L}
        render={(f, a) => (
          <Input
            {...a}
            {...f}
            inputMode="numeric"
            maxLength={6}
            placeholder="400001"
            className={ui.input}
            disabled={disabled}
          />
        )}
      />
      <FormField
        control={form.control}
        name="experienceYears"
        label="Years of Experience"
        required
        {...L}
        render={(f, a) => (
          <Input
            {...a}
            type="number"
            min={0}
            max={50}
            placeholder="e.g. 6"
            value={f.value}
            onChange={(e) => f.onChange(Number(e.target.value))}
            className={ui.input}
            disabled={disabled}
          />
        )}
      />
      <div className="sm:col-span-2">
        <label className="inline-flex w-full cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-xs font-semibold text-slate-800">
          <Checkbox
            className="accent-amber-600"
            checked={permanentDiffers}
            disabled={disabled}
            onChange={(e) => {
              setPermanentDiffers(e.target.checked);
              if (e.target.checked && !form.getValues('permanent')) form.setValue('permanent', EMPTY_ADDRESS);
              if (!e.target.checked) form.setValue('permanent', undefined);
            }}
          />
          <span>Permanent address is different from current address</span>
        </label>
      </div>
      {permanentDiffers && (
        <fieldset className="grid grid-cols-1 gap-4 sm:col-span-2 sm:grid-cols-2">
          <legend className={cn(ui.label, 'mb-1.5')}>Permanent Address</legend>
          <FormField
            control={form.control}
            name="permanent.line1"
            label="Permanent street address"
            required
            className="sm:col-span-2"
            {...L}
            render={(f, a) => (
              <Input
                {...a}
                {...f}
                value={f.value ?? ''}
                placeholder="House / Flat No., Street, Landmark"
                className={ui.input}
                disabled={disabled}
              />
            )}
          />
          <FormField
            control={form.control}
            name="permanent.city"
            label="Permanent city"
            required
            {...L}
            render={(f, a) => (
              <Input {...a} {...f} value={f.value ?? ''} className={ui.input} disabled={disabled} />
            )}
          />
          <FormField
            control={form.control}
            name="permanent.state"
            label="Permanent state"
            required
            {...L}
            render={(f, a) => (
              <StateSelect {...a} {...f} value={f.value ?? ''} className={ui.input} disabled={disabled} />
            )}
          />
          <FormField
            control={form.control}
            name="permanent.pincode"
            label="Permanent PIN Code"
            required
            {...L}
            render={(f, a) => (
              <Input
                {...a}
                {...f}
                value={f.value ?? ''}
                inputMode="numeric"
                maxLength={6}
                className={ui.input}
                disabled={disabled}
              />
            )}
          />
        </fieldset>
      )}
      <FormField
        control={form.control}
        name="preferredLanguage"
        label="Preferred Language"
        {...L}
        render={(f, a) => (
          <Select {...a} value={f.value ?? ''} onChange={f.onChange} className={ui.input} disabled={disabled}>
            {f.value && !PREFERRED_LANGUAGES.includes(f.value) && <option value={f.value}>{f.value}</option>}
            {PREFERRED_LANGUAGES.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </Select>
        )}
      />
      <Field id="langs" label="Languages Known">
        <Input
          id="langs"
          placeholder="e.g. Hindi, English, Marathi"
          value={langText}
          className={ui.input}
          disabled={disabled}
          onChange={(e) => {
            setLangText(e.target.value);
            form.setValue('languages', splitList(e.target.value));
          }}
        />
      </Field>
      <Field label="Work location (where you want jobs from)" required className="sm:col-span-2">
        <div className="grid grid-cols-[1fr_1fr_auto] gap-2">
          <Input
            type="number"
            step="0.00001"
            aria-label="Latitude"
            placeholder="Latitude"
            value={form.watch('serviceLocation.lat')}
            onChange={(e) => form.setValue('serviceLocation.lat', Number(e.target.value))}
            className={ui.input}
            disabled={disabled}
          />
          <Input
            type="number"
            step="0.00001"
            aria-label="Longitude"
            placeholder="Longitude"
            value={form.watch('serviceLocation.lng')}
            onChange={(e) => form.setValue('serviceLocation.lng', Number(e.target.value))}
            className={ui.input}
            disabled={disabled}
          />
          <button
            type="button"
            onClick={locate}
            disabled={disabled}
            aria-label="Use my current location"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-800 transition hover:bg-slate-100 disabled:opacity-60"
          >
            <LocateFixed className="size-4" aria-hidden />
            <span className="hidden sm:inline">Use my location</span>
          </button>
        </div>
      </Field>
      <FormField
        control={form.control}
        name="radiusKm"
        label="How far will you travel? (km)"
        required
        {...L}
        render={(f, a) => (
          <Input
            {...a}
            type="number"
            min={1}
            max={200}
            value={f.value}
            onChange={(e) => f.onChange(Number(e.target.value))}
            className={ui.input}
            disabled={disabled}
          />
        )}
      />
      <fieldset className="sm:col-span-2">
        <legend className={cn(ui.label, 'mb-2')}>Bank Account Type *</legend>
        <div className="flex flex-wrap gap-3">
          {BANK_ACCOUNT_TYPES.map((t) => (
            <label key={t} className={ui.choice}>
              <input
                type="radio"
                name="bankAccountType"
                value={t}
                className="accent-amber-600"
                checked={form.watch('bankAccountType') === t}
                disabled={disabled}
                onChange={() => form.setValue('bankAccountType', t)}
              />
              <span>{humanize(t)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {update.isSuccess && (
        <Alert tone="success" className="sm:col-span-2">
          Profile saved.
        </Alert>
      )}
      {!disabled && (
        <div className="pt-2 sm:col-span-2">
          <SaveButton pending={update.isPending} className="w-full sm:w-auto">
            Save Profile
          </SaveButton>
        </div>
      )}
    </form>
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

/** Today as YYYY-MM-DD in the visitor's own time zone (not UTC, which is a day behind before 05:30 IST). */
const todayLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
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

/** Step 2 (FR-TEC-02): qualifications, trade categories, skills, past work and engagement mode. */
function ProfessionalInfoForm({ pro, disabled }: { pro: ProfessionalView; disabled: boolean }) {
  const { update, skills: saveSkills } = useProfessionalMutations();
  const categories = useCategories();
  const skillCatalog = useSkills();
  const [categoryIds, setCategoryIds] = useState<string[]>(pro.categoryIds);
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
  const [skillRows, setSkillRows] = useState(
    pro.skills.length
      ? pro.skills.map((s) => ({ skillId: s.skillId, proficiency: s.proficiency as string, years: s.years }))
      : [{ skillId: '', proficiency: 'INTERMEDIATE', years: pro.experienceYears ?? 1 }],
  );
  const [exp, setExp] = useState({
    previousCompany: pro.experience?.previousCompany ?? '',
    lastDesignation: pro.experience?.lastDesignation ?? '',
    previousProjects: pro.experience?.previousProjects ?? '',
    tradeLicenceNo: pro.experience?.tradeLicenceNo ?? '',
    toolKit: pro.experience?.toolKit ?? '',
    certifications: (pro.experience?.certifications ?? []).join(', '),
  });
  const [engagementMode, setEngagementMode] = useState<EngagementMode>(pro.engagementMode ?? 'INDIVIDUAL');
  const [issues, setIssues] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const usedSkills = new Set(skillRows.map((r) => r.skillId));
  const pending = update.isPending || saveSkills.isPending;

  const save = (e: FormEvent) => {
    e.preventDefault();
    setSaved(false);
    const qualifications = rows.map((r) => ({
      level: r.level,
      ...(r.field.trim() ? { field: r.field.trim() } : {}),
      ...(r.institute.trim() ? { institute: r.institute.trim() } : {}),
      ...(r.passingYear ? { passingYear: Number(r.passingYear) } : {}),
    }));
    const text = (v: string) => (v.trim() ? v.trim() : undefined);
    const experience = Object.fromEntries(
      Object.entries({
        // Kept from earlier saves; not edited on this page.
        specialisation: pro.experience?.specialisation,
        portfolioUrl: pro.experience?.portfolioUrl,
        previousCompany: text(exp.previousCompany),
        lastDesignation: text(exp.lastDesignation),
        previousProjects: text(exp.previousProjects),
        tradeLicenceNo: text(exp.tradeLicenceNo),
        toolKit: text(exp.toolKit),
        certifications: splitList(exp.certifications),
      }).filter(([, v]) => v !== undefined),
    );
    const q = qualificationSchema.array().min(1).safeParse(qualifications);
    const ex = workExperienceSchema.safeParse(experience);
    const found = [
      ...(categoryIds.length === 0 ? ['Trade / Skill Categories: choose at least one'] : []),
      ...(q.success ? [] : zodIssues(q.error, { passingYear: 'Passing year' })),
      ...(ex.success ? [] : zodIssues(ex.error)),
      ...(skillRows.length === 0 || skillRows.some((r) => !r.skillId)
        ? ['Skills: choose a skill on every row']
        : []),
    ];
    setIssues(found);
    if (found.length || !q.success || !ex.success) return;
    void Promise.all([
      update.mutateAsync({ categoryIds, qualifications: q.data, experience: ex.data, engagementMode }),
      saveSkills.mutateAsync(skillRows as Parameters<typeof saveSkills.mutateAsync>[0]),
    ])
      .then(() => setSaved(true))
      .catch(() => undefined);
  };

  const box = 'rounded-xl border border-slate-200 bg-slate-50/70 p-3';
  return (
    <form className="space-y-5" onSubmit={save} noValidate>
      <div className="flex flex-col gap-2">
        <span className={ui.label}>Qualifications &amp; Certifications *</span>
        {rows.map((r, i) => (
          <div key={i} className={cn(box, 'grid items-end gap-2 sm:grid-cols-[9rem_1fr_1fr_6rem_auto]')}>
            <RowField id={`q-level-${i}`} label="Qualification">
              <Select
                id={`q-level-${i}`}
                value={r.level}
                disabled={disabled}
                className={ui.input}
                onChange={(ev) =>
                  setRows(rows.map((x, j) => (j === i ? { ...x, level: ev.target.value } : x)))
                }
              >
                {QUALIFICATION_LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {l === 'ITI' ? 'ITI' : humanize(l)}
                  </option>
                ))}
              </Select>
            </RowField>
            <RowField id={`q-field-${i}`} label="Trade / Stream">
              <Input
                id={`q-field-${i}`}
                placeholder="e.g. Electrician, Wireman"
                value={r.field}
                disabled={disabled}
                className={ui.input}
                onChange={(ev) =>
                  setRows(rows.map((x, j) => (j === i ? { ...x, field: ev.target.value } : x)))
                }
              />
            </RowField>
            <RowField id={`q-institute-${i}`} label="Institute">
              <Input
                id={`q-institute-${i}`}
                placeholder="Institute"
                value={r.institute}
                disabled={disabled}
                className={ui.input}
                onChange={(ev) =>
                  setRows(rows.map((x, j) => (j === i ? { ...x, institute: ev.target.value } : x)))
                }
              />
            </RowField>
            <RowField id={`q-year-${i}`} label="Passing Year">
              <Input
                id={`q-year-${i}`}
                placeholder="Year"
                inputMode="numeric"
                value={r.passingYear}
                disabled={disabled}
                className={ui.input}
                onChange={(ev) =>
                  setRows(rows.map((x, j) => (j === i ? { ...x, passingYear: ev.target.value } : x)))
                }
              />
            </RowField>
            <Button
              type="button"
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
          <button
            type="button"
            className="self-start text-xs font-bold text-amber-800 hover:underline"
            onClick={() =>
              setRows([...rows, { level: 'DIPLOMA', field: '', institute: '', passingYear: '' }])
            }
          >
            + Add qualification
          </button>
        )}
        <RowField id="q-certificates" label="Certificates & Permits (comma separated)">
          <Input
            id="q-certificates"
            placeholder="e.g. Wireman Permit, Electrical Supervisor Licence"
            value={exp.certifications}
            disabled={disabled}
            className={ui.input}
            onChange={(e) => setExp({ ...exp, certifications: e.target.value })}
          />
        </RowField>
      </div>

      <fieldset>
        <legend className={cn(ui.label, 'mb-2')}>Trade / Skill Categories *</legend>
        <div className="grid grid-cols-2 gap-2.5 text-xs font-semibold text-slate-800 sm:grid-cols-3">
          {(categories.data ?? [])
            .filter((c) => c.level === 1)
            .map((c) => {
              const on = categoryIds.includes(c.id);
              return (
                <label
                  key={c.id}
                  className={cn(
                    'flex cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-2.5 transition hover:border-amber-400',
                    on ? 'border-amber-400 bg-amber-50/70' : 'border-slate-200 bg-slate-50/70',
                  )}
                >
                  <Checkbox
                    className="accent-amber-600"
                    checked={on}
                    disabled={disabled}
                    onChange={() =>
                      setCategoryIds(on ? categoryIds.filter((x) => x !== c.id) : [...categoryIds, c.id])
                    }
                  />
                  <span>{c.name}</span>
                </label>
              );
            })}
        </div>
      </fieldset>

      <div className="flex flex-col gap-2">
        <span className={ui.label}>Skills you want job invitations for *</span>
        {skillRows.map((r, i) => (
          <div key={i} className={cn(box, 'grid grid-cols-[1fr_auto_auto_auto] items-end gap-2')}>
            <RowField id={`skill-${i}`} label="Skill">
              <Select
                id={`skill-${i}`}
                value={r.skillId}
                disabled={disabled}
                className={ui.input}
                onChange={(e) =>
                  setSkillRows(skillRows.map((x, j) => (j === i ? { ...x, skillId: e.target.value } : x)))
                }
              >
                <option value="">Choose a skill…</option>
                {skillCatalog.data
                  ?.filter((s) => s.id === r.skillId || !usedSkills.has(s.id))
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
              </Select>
            </RowField>
            <RowField id={`skill-level-${i}`} label="Proficiency">
              <Select
                id={`skill-level-${i}`}
                value={r.proficiency}
                disabled={disabled}
                className={ui.input}
                onChange={(e) =>
                  setSkillRows(skillRows.map((x, j) => (j === i ? { ...x, proficiency: e.target.value } : x)))
                }
              >
                {PROFICIENCIES.map((p) => (
                  <option key={p} value={p}>
                    {humanize(p)}
                  </option>
                ))}
              </Select>
            </RowField>
            <RowField id={`skill-years-${i}`} label="Years of experience">
              <Input
                id={`skill-years-${i}`}
                type="number"
                min={0}
                className={cn(ui.input, 'w-28')}
                value={r.years}
                disabled={disabled}
                onChange={(e) =>
                  setSkillRows(
                    skillRows.map((x, j) => (j === i ? { ...x, years: Number(e.target.value) } : x)),
                  )
                }
              />
            </RowField>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Remove skill"
              disabled={disabled || skillRows.length === 1}
              onClick={() => setSkillRows(skillRows.filter((_, j) => j !== i))}
            >
              <Trash2 />
            </Button>
          </div>
        ))}
        {!disabled && skillRows.length < 15 && (
          <button
            type="button"
            className="self-start text-xs font-bold text-amber-800 hover:underline"
            onClick={() =>
              setSkillRows([...skillRows, { skillId: '', proficiency: 'INTERMEDIATE', years: 1 }])
            }
          >
            + Add skill
          </button>
        )}
        {pro.skills.some((s) => s.verification === 'VERIFIED') && (
          <p className="text-xs text-slate-500">Changed skills need to be verified again.</p>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field id="exp-company" label="Last Employer / Firm Name">
          <Input
            id="exp-company"
            placeholder="Company or firm name"
            value={exp.previousCompany}
            disabled={disabled}
            className={ui.input}
            onChange={(e) => setExp({ ...exp, previousCompany: e.target.value })}
          />
        </Field>
        <Field id="exp-designation" label="Last Designation / Role">
          <Input
            id="exp-designation"
            placeholder="e.g. Senior Technician / Supervisor"
            value={exp.lastDesignation}
            disabled={disabled}
            className={ui.input}
            onChange={(e) => setExp({ ...exp, lastDesignation: e.target.value })}
          />
        </Field>
        <Field id="exp-projects" label="Previous Experience Summary" className="sm:col-span-2">
          <Textarea
            id="exp-projects"
            rows={3}
            placeholder="Briefly describe key sites, equipment handled, or maintenance projects..."
            value={exp.previousProjects}
            disabled={disabled}
            className={cn(ui.input, 'min-h-0')}
            onChange={(e) => setExp({ ...exp, previousProjects: e.target.value })}
          />
        </Field>
        <Field id="exp-licence" label="Trade License / Permit Number">
          <Input
            id="exp-licence"
            placeholder="Optional license or registration ID"
            value={exp.tradeLicenceNo}
            disabled={disabled}
            className={ui.input}
            onChange={(e) => setExp({ ...exp, tradeLicenceNo: e.target.value })}
          />
        </Field>
        <Field id="exp-toolkit" label="Tool Kit / Own Vehicle">
          <Input
            id="exp-toolkit"
            placeholder="e.g. Full tool kit, two-wheeler"
            value={exp.toolKit}
            disabled={disabled}
            className={ui.input}
            onChange={(e) => setExp({ ...exp, toolKit: e.target.value })}
          />
        </Field>
      </div>

      <fieldset>
        <legend className={cn(ui.label, 'mb-2')}>Engagement Mode *</legend>
        <div className="flex flex-wrap gap-3">
          {ENGAGEMENT_MODES.map((m) => (
            <label key={m} className={ui.choice}>
              <input
                type="radio"
                name="engagementMode"
                value={m}
                className="accent-amber-600"
                checked={engagementMode === m}
                disabled={disabled}
                onChange={() => setEngagementMode(m)}
              />
              <span>{humanize(m)}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <IssueList issues={issues} />
      {(update.error ?? saveSkills.error) && (
        <Alert>{((update.error ?? saveSkills.error) as ApiError).message}</Alert>
      )}
      {saved && <Alert tone="success">Professional information saved.</Alert>}
      {!disabled && <SaveButton pending={pending}>Save professional information</SaveButton>}
    </form>
  );
}

const EMPLOYMENT_STATUS_LABELS: Record<string, string> = {
  EMPLOYED: 'Employed',
  UNEMPLOYED: 'Unemployed',
  SELF_EMPLOYED: 'Self employed',
  STUDENT: 'Student',
};
const EMPLOYMENT_TYPE_LABELS: Record<string, string> = {
  ANY: 'Any',
  DAILY_WAGE: 'Daily',
  WEEKLY: 'Weekly',
  MONTHLY: 'Monthly',
  CONTRACT: 'Contract / Project',
  FULL_TIME: 'Full time',
};
const SHIFT_LABELS: Record<string, string> = {
  ANY: 'Any',
  DAY: 'Day shift',
  NIGHT: 'Night shift',
  ROTATIONAL: 'Rotational / 24x7',
};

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

  const today = todayLocal();
  const save = (e: FormEvent) => {
    e.preventDefault();
    const daily = rupeesToPaise(v.dailyWage);
    const monthly = rupeesToPaise(v.monthlySalary);
    const pastStart = !!v.availableFrom && v.availableFrom < today;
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
      ...(pastStart ? ['Available from: choose today or a later date'] : []),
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
    if (prefs.success && contact.success && !pastStart)
      update.mutate({ workPreferences: prefs.data, emergencyContact: contact.data });
  };

  const select = (
    id: string,
    label: string,
    key: 'employmentStatus' | 'employmentType' | 'shiftPreference',
    options: readonly string[],
    labels: Record<string, string>,
  ) => (
    <Field id={id} label={label} wp>
      <Select
        id={id}
        value={v[key]}
        disabled={disabled}
        className={ui.wpInput}
        onChange={(e) => set(key, e.target.value)}
      >
        {options.map((o) => (
          <option key={o} value={o}>
            {labels[o] ?? humanize(o)}
          </option>
        ))}
      </Select>
    </Field>
  );
  const text = (
    id: string,
    label: string,
    key: keyof typeof v,
    props: Record<string, unknown> = {},
    small = false,
  ) => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} className={small ? 'text-xs font-medium text-slate-700' : ui.wpLabel}>
        {label}
      </Label>
      <Input
        id={id}
        value={String(v[key])}
        disabled={disabled}
        className={cn(ui.wpInput, 'h-auto px-3.5 py-2.5')}
        onChange={(e) => set(key, e.target.value as never)}
        {...props}
      />
    </div>
  );
  const check = (key: 'availableForWork' | 'willingToRelocate' | 'willingToTravel', label: string) => (
    <label className="flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-slate-800">
      <Checkbox
        className="accent-slate-900"
        checked={v[key]}
        disabled={disabled}
        onChange={(e) => set(key, e.target.checked)}
      />
      <span>{label}</span>
    </label>
  );

  return (
    <form className="space-y-5" onSubmit={save} noValidate>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {select(
          'wp-status',
          'Current employment status',
          'employmentStatus',
          // "Student" is no longer offered; a profile that already saved it still shows it.
          EMPLOYMENT_STATUSES.filter((x) => x !== 'STUDENT' || w?.employmentStatus === 'STUDENT'),
          EMPLOYMENT_STATUS_LABELS,
        )}
        {select(
          'wp-type',
          'Preferred employment type',
          'employmentType',
          // "Full time" is no longer offered; a profile that already saved it still shows it.
          [
            'ANY',
            'DAILY_WAGE',
            'WEEKLY',
            'MONTHLY',
            'CONTRACT',
            ...(w?.employmentType === 'FULL_TIME' ? ['FULL_TIME'] : []),
          ],
          EMPLOYMENT_TYPE_LABELS,
        )}
      </div>
      <div className="space-y-2.5 pt-1">
        {check('availableForWork', 'I am available for work')}
        {check('willingToRelocate', 'I am willing to relocate')}
        {check('willingToTravel', 'I am willing to travel for work')}
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {text('wp-from', 'Available from', 'availableFrom', { type: 'date', min: today })}
        {select('wp-shift', 'Shift preference', 'shiftPreference', SHIFT_PREFERENCES, SHIFT_LABELS)}
        {text('wp-states', 'Preferred states (comma separated)', 'preferredStates', {
          placeholder: 'e.g. Maharashtra, Tamil Nadu, Karnataka',
        })}
        {text('wp-cities', 'Preferred cities (comma separated)', 'preferredCities', {
          placeholder: 'e.g. Mumbai, Pune, Chennai',
        })}
        {text('wp-daily', 'Expected daily wage (₹)', 'dailyWage', {
          inputMode: 'decimal',
          placeholder: 'e.g. 900',
        })}
        {text('wp-monthly', 'Expected monthly salary (₹)', 'monthlySalary', {
          inputMode: 'decimal',
          placeholder: 'e.g. 26000',
        })}
      </div>
      <div className="pt-1">
        <div className="mb-2 text-xs font-bold text-slate-800">Emergency contact</div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {text('ec-name', 'Name', 'ecName', { placeholder: 'Full name' }, true)}
          {text('ec-relation', 'Relation', 'ecRelation', { placeholder: 'e.g. Spouse / Parent' }, true)}
          {text(
            'ec-mobile',
            'Mobile number',
            'ecMobile',
            { inputMode: 'tel', placeholder: '+91 98XXXXXXXX' },
            true,
          )}
        </div>
      </div>
      <IssueList issues={issues} />
      {update.error && <Alert>{(update.error as ApiError).message}</Alert>}
      {update.isSuccess && <Alert tone="success">Work availability saved.</Alert>}
      {!disabled && (
        <div className="pt-2">
          <SaveButton pending={update.isPending} className="px-5 py-2.5">
            Save work availability
          </SaveButton>
        </div>
      )}
    </form>
  );
}

/** A document box in the Documents & KYC card: upload control, file status and review notes. */
function DocumentBox({
  type,
  ownerId,
  required,
  current,
  disabled,
}: {
  type: DocumentTypeView;
  ownerId: string;
  required: boolean;
  current?: { id: string; status: string; fileName: string; review?: { comment?: string } };
  disabled: boolean;
}) {
  const invalidate = useInvalidateProvider();
  const [number, setNumber] = useState('');
  const [expiresOn, setExpiresOn] = useState('');
  const kinds = [
    type.allowedMime.includes('application/pdf') && 'PDF',
    type.allowedMime.some((m) => m === 'image/jpeg') && 'JPG',
    type.allowedMime.includes('image/png') && 'PNG',
  ].filter(Boolean) as string[];
  const formats = kinds.length > 1 ? `${kinds.slice(0, -1).join(', ')} or ${kinds.at(-1)}` : kinds[0];
  const mb = Math.round(type.maxSizeBytes / (1024 * 1024));
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/60 p-4">
      <div className="mb-1 flex items-start justify-between gap-2">
        <span className="text-xs font-bold text-slate-800">{type.name}</span>
        {required && (
          <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
            Required
          </span>
        )}
      </div>
      <p className="mb-2.5 text-[11px] text-slate-500">
        {[formats, `Max ${mb} MB`].filter(Boolean).join(' · ')}
      </p>
      {!disabled && (type.captureNumber || type.hasExpiry) && (
        <div className="mb-2.5 grid grid-cols-2 gap-2">
          {type.captureNumber && (
            <Input
              placeholder="Document number"
              aria-label={`${type.name} number`}
              value={number}
              className={cn(ui.input, 'py-1.5 text-xs')}
              onChange={(e) => setNumber(e.target.value.toUpperCase())}
            />
          )}
          {type.hasExpiry && (
            <Input
              type="date"
              aria-label={`${type.name} expiry date`}
              value={expiresOn}
              className={cn(ui.input, 'py-1.5 text-xs')}
              onChange={(e) => setExpiresOn(e.target.value)}
            />
          )}
        </div>
      )}
      {!disabled && (
        <FileUpload
          compact
          accept={type.allowedMime}
          maxSizeBytes={type.maxSizeBytes}
          label={current ? 'Replace file' : 'Choose file'}
          disabled={(type.captureNumber && !number) || (type.hasExpiry && !expiresOn)}
          api={documentUploadApi({
            typeCode: type.code,
            owner: { type: 'PROFESSIONAL', id: ownerId },
            number: number || undefined,
            expiresOn: expiresOn || undefined,
          })}
          onUploaded={() => void invalidate()}
        />
      )}
      <div className="mt-1.5 text-[11px] font-semibold text-teal-800">
        {current ? (
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              className="inline-flex items-center gap-1 hover:underline"
              onClick={() => openDocument(current.id, current.fileName)}
            >
              <FileText className="size-3" aria-hidden /> {current.fileName}
            </button>
            <StatusBadge status={current.status} />
          </span>
        ) : (
          'Pending upload'
        )}
      </div>
      {current?.status === 'REJECTED' && current.review?.comment && (
        <p className="mt-1 text-[11px] text-destructive">Reviewer: {current.review.comment}</p>
      )}
    </div>
  );
}

/** Step 4: identity and trade documents, then the payout bank account (stored encrypted). */
function DocumentsKycForm({
  pro,
  readiness,
  disabled,
}: {
  pro: ProfessionalView;
  readiness?: ReadinessView | null;
  disabled: boolean;
}) {
  const types = useDocumentTypes();
  const docs = useDocuments('PROFESSIONAL', pro.id);
  const { bank } = useProfessionalMutations();
  const [v, setV] = useState({
    accountNumber: '',
    ifsc: pro.bank?.ifsc ?? '',
    holderName: pro.bank?.holderName ?? pro.fullName,
  });
  const [issues, setIssues] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const required = new Set((readiness?.requiredDocuments ?? []).map((d) => d.code));
  const relevant = (types.data ?? []).filter(
    (t) => t.ownerTypes.includes('PROFESSIONAL') && t.code !== 'PAYMENT_PROOF',
  );
  const ordered = [
    ...relevant.filter((t) => required.has(t.code)),
    ...relevant.filter((t) => !required.has(t.code)),
  ];

  const save = (e: FormEvent) => {
    e.preventDefault();
    setNote('');
    const number = v.accountNumber.replace(/\s/g, '');
    if (!number && pro.bank) {
      setIssues([]);
      setNote('Documents are saved as soon as each file is uploaded. Your bank details are on file.');
      return;
    }
    const parsed = bankDetailsSchema.safeParse({ ...v, accountNumber: number });
    setIssues(
      parsed.success
        ? []
        : zodIssues(parsed.error, {
            accountNumber: 'Bank Account Number',
            ifsc: 'IFSC Code',
            holderName: 'Account Holder Name',
          }),
    );
    if (parsed.success)
      bank.mutate(parsed.data, {
        onSuccess: () => {
          setV((x) => ({ ...x, accountNumber: '' }));
          setNote('Documents & KYC details saved.');
        },
      });
  };

  return (
    <form className="grid grid-cols-1 gap-4 sm:grid-cols-2" onSubmit={save} noValidate>
      {!readiness?.planSelected && (
        <Alert tone="info" className="sm:col-span-2">
          The payment section sets your plan; it decides which documents are mandatory.
        </Alert>
      )}
      {types.isLoading || docs.isLoading ? (
        <Skeleton className="h-32 sm:col-span-2" />
      ) : (
        ordered.map((t) => (
          <DocumentBox
            key={t.code}
            type={t}
            ownerId={pro.id}
            required={required.has(t.code)}
            current={docs.data?.find((d) => d.typeCode === t.code)}
            disabled={disabled}
          />
        ))
      )}
      <Field id="bank-number" label="Bank Account Number">
        <Input
          id="bank-number"
          inputMode="numeric"
          autoComplete="off"
          placeholder={pro.bank ? `•••• ${pro.bank.accountLast4}` : 'Enter account number'}
          value={v.accountNumber}
          disabled={disabled}
          className={ui.input}
          onChange={(e) => setV({ ...v, accountNumber: e.target.value })}
        />
      </Field>
      <Field id="bank-ifsc" label="IFSC Code">
        <Input
          id="bank-ifsc"
          maxLength={11}
          placeholder="e.g. HDFC0000123"
          value={v.ifsc}
          disabled={disabled}
          className={cn(ui.input, 'uppercase')}
          onChange={(e) => setV({ ...v, ifsc: e.target.value.toUpperCase() })}
        />
      </Field>
      <Field id="bank-holder" label="Account Holder Name" className="sm:col-span-2">
        <Input
          id="bank-holder"
          placeholder="Name as printed on your passbook"
          value={v.holderName}
          disabled={disabled}
          className={ui.input}
          onChange={(e) => setV({ ...v, holderName: e.target.value })}
        />
      </Field>
      {pro.bank && (
        <p className="text-[11px] text-slate-500 sm:col-span-2">
          On file: account ending {pro.bank.accountLast4} · {pro.bank.ifsc}. Enter the details again to change
          them. The number is stored encrypted.
        </p>
      )}
      <div className="sm:col-span-2">
        <IssueList issues={issues} />
      </div>
      {bank.error && <Alert className="sm:col-span-2">{(bank.error as ApiError).message}</Alert>}
      {note && (
        <Alert tone="success" className="sm:col-span-2">
          {note}
        </Alert>
      )}
      {!disabled && (
        <div className="pt-1 sm:col-span-2">
          <SaveButton pending={bank.isPending}>Save Documents</SaveButton>
        </div>
      )}
    </form>
  );
}

/** Links for policies that have a page on the site. */
const POLICY_PAGES: Partial<Record<PolicyCode, string>> = {
  TERMS: '/terms-and-conditions',
  PRIVACY: '/privacy-policy',
};

/**
 * Step 5 (FR-TEC-05): one tick card per current policy. Once every card is ticked the acceptance is
 * recorded, with the policy version, time, IP and browser.
 */
function DeclarationPanel({ pro, disabled }: { pro: ProfessionalView; disabled: boolean }) {
  const policies = usePolicies();
  const { declaration } = useProfessionalMutations();
  const [ticked, setTicked] = useState<Set<PolicyCode>>(new Set());
  if (policies.isLoading) return <Skeleton className="h-32" />;
  if (!policies.data) return <Alert>Could not load the policies. Reload the page.</Alert>;
  const current = Object.fromEntries(policies.data.map((p) => [p.code, p.version])) as Record<
    PolicyCode,
    string
  >;
  const missing = missingDeclarations(pro.declarations, current);
  const accepted = missing.length === 0;

  const toggle = (code: PolicyCode, on: boolean) => {
    const next = new Set(ticked);
    if (on) next.add(code);
    else next.delete(code);
    setTicked(next);
    const pending = policies.data!.filter((p) => missing.includes(p.code));
    if (pending.every((p) => next.has(p.code)))
      declaration.mutate(pending.map((p) => ({ code: p.code, version: p.version })));
  };

  return (
    <div className="space-y-3 text-xs text-slate-700">
      {policies.data.map((p) => {
        const done = !missing.includes(p.code);
        const href = p.url ?? POLICY_PAGES[p.code];
        return (
          <label
            key={p.code}
            className="flex cursor-pointer items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4"
          >
            <Checkbox
              className="mt-0.5 accent-amber-600"
              checked={done || ticked.has(p.code)}
              disabled={disabled || done || declaration.isPending}
              onChange={(e) => toggle(p.code, e.target.checked)}
            />
            <span>
              {p.title}
              {href && (
                <>
                  {' '}
                  (
                  <a
                    className="font-bold text-slate-900 underline"
                    href={href}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(e) => e.stopPropagation()}
                  >
                    read, version {p.version}
                  </a>
                  )
                </>
              )}
              .
            </span>
          </label>
        );
      })}
      {declaration.error && <Alert>{(declaration.error as ApiError).message}</Alert>}
      {accepted && (
        <p className="text-[11px] font-semibold text-emerald-800">
          Accepted on{' '}
          {new Date(pro.declarations.at(-1)?.acceptedAt ?? Date.now()).toLocaleDateString('en-IN')}.
        </p>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- step 6: payment */

type PayMethod = 'UPI' | 'CARD' | 'NETBANKING' | 'OTHER';

const PAY_METHODS: Array<{ id: PayMethod; title: string; sub: string; icon: ReactNode; tone: string }> = [
  {
    id: 'UPI',
    title: 'UPI / QR',
    sub: 'GPay, PhonePe, Paytm',
    icon: 'UPI',
    tone: 'bg-emerald-100 text-emerald-900',
  },
  {
    id: 'CARD',
    title: 'Credit / Debit Card',
    sub: 'Visa, Mastercard, RuPay',
    tone: 'bg-amber-100 text-amber-950',
    icon: (
      <svg
        className="size-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        viewBox="0 0 24 24"
        aria-hidden
      >
        <rect x="2" y="5" width="20" height="14" rx="2" />
        <line x1="2" y1="10" x2="22" y2="10" />
      </svg>
    ),
  },
  {
    id: 'NETBANKING',
    title: 'Net Banking',
    sub: 'SBI, HDFC, ICICI & more',
    tone: 'bg-sky-100 text-sky-900',
    icon: (
      <svg
        className="size-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        viewBox="0 0 24 24"
        aria-hidden
      >
        <path strokeLinecap="round" strokeLinejoin="round" d="M3 10l9-6 9 6M4 10h16v9H4z" />
      </svg>
    ),
  },
  {
    id: 'OTHER',
    title: 'Other Options',
    sub: 'Wallets / Pay Later',
    icon: '•••',
    tone: 'bg-purple-100 text-purple-900',
  },
];

/** Net-banking banks, by the gateway's bank code. */
const NETBANKING_BANKS: Array<[string, string]> = [
  ['SBIN', 'State Bank of India (SBI)'],
  ['HDFC', 'HDFC Bank'],
  ['ICIC', 'ICICI Bank'],
  ['UTIB', 'Axis Bank'],
  ['KKBK', 'Kotak Mahindra Bank'],
  ['PUNB_R', 'Punjab National Bank (PNB)'],
  ['BARB_R', 'Bank of Baroda'],
];
/** Wallets by the gateway's wallet code; OFFLINE is a bank transfer reported with its reference. */
const OTHER_MODES: Array<[string, string]> = [
  ['paytm', 'Paytm Wallet'],
  ['phonepe', 'PhonePe Wallet'],
  ['amazonpay', 'Amazon Pay'],
  ['mobikwik', 'MobiKwik / Freecharge'],
  ['OFFLINE', 'IMPS / NEFT Reference'],
];

const UPI_ID = /^[\w.-]{2,256}@[a-zA-Z][a-zA-Z0-9.-]{1,63}$/;

interface PaymentChoice {
  method: PayMethod;
  vpa: string;
  bank: string;
  other: string;
}

function choiceLabel(c: PaymentChoice): string {
  if (c.method === 'OTHER') return OTHER_MODES.find(([k]) => k === c.other)?.[1] ?? 'Other Options';
  return PAY_METHODS.find((m) => m.id === c.method)?.title ?? '';
}

function prefillOf(c: PaymentChoice): PaymentPrefill {
  switch (c.method) {
    case 'UPI':
      return { method: 'upi', ...(UPI_ID.test(c.vpa.trim()) ? { vpa: c.vpa.trim() } : {}) };
    case 'CARD':
      return { method: 'card' };
    case 'NETBANKING':
      return { method: 'netbanking', bank: c.bank };
    default:
      return { method: 'wallet', wallet: c.other };
  }
}

/** Whether the professional can still submit (or resubmit) the registration. */
const SUBMITTABLE: ProviderStatus[] = ['DRAFT', 'CHANGES_REQUESTED'];

/**
 * "Pay & Submit Application": submits the registration when it is ready, then opens the payment
 * window on the chosen method. Either half is skipped when it is already done.
 */
function usePayAndSubmit({
  pro,
  registration,
  readiness,
  choice,
}: {
  pro: ProfessionalView;
  registration?: RegistrationView | null;
  readiness?: ReadinessView | null;
  choice: PaymentChoice;
}) {
  const m = useRegistrationMutations();
  const plan = registration?.plan;
  const paid =
    plan?.totalPaise === 0 ||
    registration?.payment.status === 'PAID' ||
    registration?.payment.status === 'WAIVED';
  const needsSubmit = SUBMITTABLE.includes(pro.status);
  const offline = choice.method === 'OTHER' && choice.other === 'OFFLINE';
  const canSubmit = !!readiness?.canSubmit;
  const canPay = !!plan && !paid && !offline;
  const enabled = (needsSubmit && canSubmit) || (!needsSubmit && canPay);
  const run = async () => {
    if (needsSubmit) await m.submit.mutateAsync();
    if (canPay) await m.payOnline.mutateAsync(prefillOf(choice));
  };
  return {
    run: () => void run().catch(() => undefined),
    enabled,
    pending: m.submit.isPending || m.payOnline.isPending,
    error: (m.submit.error ?? m.payOnline.error) as ApiError | null,
    paidNow: m.payOnline.data === 'paid',
    needsSubmit,
    paid,
    canPay,
  };
}

function ProfessionalPayment({
  pro,
  registration,
  editable,
  choice,
  setChoice,
  action,
}: {
  pro: ProfessionalView;
  registration?: RegistrationView | null;
  editable: boolean;
  choice: PaymentChoice;
  setChoice: (c: PaymentChoice) => void;
  action: ReturnType<typeof usePayAndSubmit>;
}) {
  const plans = usePlans('PROFESSIONAL');
  const payments = useMyPayments();
  const m = useRegistrationMutations();
  const plan = registration?.plan;
  const pendingOffline = payments.data?.find((p) => p.status === 'PENDING_VERIFICATION');
  const [upiChecked, setUpiChecked] = useState<'' | 'ok' | 'bad'>('');
  const [offlineForm, setOfflineForm] = useState({ method: 'NEFT', reference: '', bank: '', paidOn: '' });
  const [proofId, setProofId] = useState<string | null>(null);
  const offline = choice.method === 'OTHER' && choice.other === 'OFFLINE';
  const total = plan ? formatMoney(plan.totalPaise) : '—';

  // A single plan is chosen for the professional; with several, they pick one here.
  const only = plans.data?.length === 1 ? plans.data[0] : undefined;
  useEffect(() => {
    if (editable && only && !plan && !m.selectPlan.isPending && !m.selectPlan.isError)
      m.selectPlan.mutate(only.code);
  }, [editable, only, plan, m.selectPlan]);

  const panel = 'mt-5 rounded-2xl border border-slate-200 bg-slate-50/70 p-4';
  return (
    <div>
      {(plans.data?.length ?? 0) > 1 && (
        <div className="mb-5 grid gap-3 sm:grid-cols-2">
          {plans.data!.map((p) => {
            const selected = plan?.code === p.code;
            return (
              <button
                key={p.code}
                type="button"
                disabled={!editable || action.paid || m.selectPlan.isPending}
                onClick={() => m.selectPlan.mutate(p.code)}
                className={cn(
                  'flex flex-col gap-1 rounded-2xl border p-3.5 text-left transition disabled:cursor-default',
                  selected
                    ? 'border-2 border-slate-900 bg-slate-50/70'
                    : 'border-slate-200 bg-white hover:border-amber-400',
                )}
              >
                <span className="flex items-center justify-between gap-2 text-xs font-extrabold text-slate-900">
                  {p.name}
                  {selected && <span className="text-[10px] font-bold text-emerald-700">Selected</span>}
                </span>
                <span className="text-lg font-black tabular text-slate-900">{formatMoney(p.totalPaise)}</span>
                <span className="text-[11px] text-slate-500">
                  {formatMoney(p.feePaise)} + {p.gstRateBp / 100}% GST · one-time
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div className="flex flex-col gap-3 rounded-2xl border border-amber-200/90 bg-amber-50/60 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="text-xs font-bold text-slate-900">
            Provider Registration &amp; KYC Verification Fee
          </div>
          <div className="text-[11px] text-slate-600">
            Inclusive of applicable taxes · Instant GST receipt on completion
          </div>
        </div>
        <div className="text-2xl font-black tabular text-slate-900">{total}</div>
      </div>

      {action.paid ? (
        <Alert tone="success" className="mt-5">
          {plan?.totalPaise === 0
            ? 'This plan has no registration fee. No payment is needed.'
            : `Registration fee ${
                registration?.payment.status === 'WAIVED'
                  ? 'waived'
                  : `paid (${formatMoney(registration?.payment.paidPaise)})`
              }.`}
        </Alert>
      ) : pendingOffline ? (
        <Alert tone="info" className="mt-5">
          Your {humanize(pendingOffline.method ?? 'offline')} payment (ref {pendingOffline.offline?.reference}
          ) is being verified by our finance team.
        </Alert>
      ) : (
        <>
          <fieldset className="mt-5">
            <legend className={cn(ui.label, 'mb-2.5')}>Choose Payment Method *</legend>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {PAY_METHODS.map((pm) => {
                const on = choice.method === pm.id;
                return (
                  <label
                    key={pm.id}
                    className={cn(
                      'relative flex cursor-pointer flex-col items-start gap-1.5 rounded-2xl p-3.5 transition',
                      on
                        ? 'border-2 border-slate-900 bg-slate-50/70'
                        : 'border border-slate-200 bg-white hover:border-amber-400',
                    )}
                  >
                    <input
                      type="radio"
                      name="paymentMethod"
                      value={pm.id}
                      checked={on}
                      onChange={() => setChoice({ ...choice, method: pm.id })}
                      className="sr-only"
                    />
                    <span
                      className={cn(
                        'inline-flex size-8 items-center justify-center rounded-xl text-xs font-extrabold',
                        pm.tone,
                      )}
                      aria-hidden
                    >
                      {pm.icon}
                    </span>
                    <span className="text-xs font-extrabold text-slate-900">{pm.title}</span>
                    <span className="text-[11px] text-slate-500">{pm.sub}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          {choice.method === 'UPI' && (
            <div className={cn(panel, 'space-y-3')}>
              <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-3">
                <Field id="pay-upi-id" label="Enter UPI ID" className="sm:col-span-2">
                  <Input
                    id="pay-upi-id"
                    placeholder="yourname@okaxis / mobile@upi"
                    value={choice.vpa}
                    className={ui.input}
                    onChange={(e) => {
                      setUpiChecked('');
                      setChoice({ ...choice, vpa: e.target.value });
                    }}
                  />
                </Field>
                <button
                  type="button"
                  onClick={() => setUpiChecked(UPI_ID.test(choice.vpa.trim()) ? 'ok' : 'bad')}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-800 transition hover:bg-slate-100"
                >
                  Verify UPI ID
                </button>
              </div>
              {upiChecked === 'ok' && (
                <p className="text-[11px] font-semibold text-emerald-700">UPI ID format looks right.</p>
              )}
              {upiChecked === 'bad' && (
                <p className="text-[11px] font-semibold text-destructive">
                  Enter a UPI ID like name@okaxis or 98XXXXXXXX@upi.
                </p>
              )}
              <p className="text-[11px] text-slate-500">
                Or scan QR on the next gateway step to pay <strong>{total}</strong> via any UPI app.
              </p>
            </div>
          )}
          {choice.method === 'CARD' && (
            <div className={panel}>
              <p className="text-xs text-slate-700">
                You enter your card number, expiry and CVV in the secure payment window that opens next. We
                never see or store your card details.
              </p>
            </div>
          )}
          {choice.method === 'NETBANKING' && (
            <div className={panel}>
              <Field id="pay-bank-select" label="Select Bank">
                <Select
                  id="pay-bank-select"
                  value={choice.bank}
                  className={ui.input}
                  onChange={(e) => setChoice({ ...choice, bank: e.target.value })}
                >
                  {NETBANKING_BANKS.map(([code, name]) => (
                    <option key={code} value={code}>
                      {name}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          )}
          {choice.method === 'OTHER' && (
            <div className={cn(panel, 'space-y-3')}>
              <Field id="pay-other-select" label="Select Wallet / Other Mode">
                <Select
                  id="pay-other-select"
                  value={choice.other}
                  className={ui.input}
                  onChange={(e) => setChoice({ ...choice, other: e.target.value })}
                >
                  {OTHER_MODES.filter(([k]) => k !== 'OFFLINE' || plan?.offlinePaymentAllowed).map(
                    ([k, name]) => (
                      <option key={k} value={k}>
                        {name}
                      </option>
                    ),
                  )}
                </Select>
              </Field>
              {offline ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field id="off-method" label="Method">
                    <Select
                      id="off-method"
                      value={offlineForm.method}
                      className={ui.input}
                      onChange={(e) => setOfflineForm({ ...offlineForm, method: e.target.value })}
                    >
                      {OFFLINE_METHODS.filter((x) => x !== 'CASH').map((x) => (
                        <option key={x} value={x}>
                          {humanize(x)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field id="off-ref" label="UTR / cheque / transaction number">
                    <Input
                      id="off-ref"
                      value={offlineForm.reference}
                      className={ui.input}
                      onChange={(e) => setOfflineForm({ ...offlineForm, reference: e.target.value })}
                    />
                  </Field>
                  <Field id="off-bank" label="Bank">
                    <Input
                      id="off-bank"
                      value={offlineForm.bank}
                      className={ui.input}
                      onChange={(e) => setOfflineForm({ ...offlineForm, bank: e.target.value })}
                    />
                  </Field>
                  <Field id="off-date" label="Paid on">
                    <Input
                      id="off-date"
                      type="date"
                      value={offlineForm.paidOn}
                      className={ui.input}
                      onChange={(e) => setOfflineForm({ ...offlineForm, paidOn: e.target.value })}
                    />
                  </Field>
                  <div className="sm:col-span-2">
                    <FileUpload
                      compact
                      accept={['application/pdf', 'image/jpeg', 'image/png']}
                      maxSizeBytes={5 * 1024 * 1024}
                      label="Upload payment proof"
                      api={documentUploadApi({
                        typeCode: 'PAYMENT_PROOF',
                        owner: { type: 'PROFESSIONAL', id: pro.id },
                      })}
                      onUploaded={(id) => setProofId(id)}
                    />
                  </div>
                  <button
                    type="button"
                    className={cn(ui.navyButton, 'sm:col-span-2')}
                    disabled={
                      !proofId ||
                      offlineForm.reference.length < 4 ||
                      !offlineForm.paidOn ||
                      m.offline.isPending
                    }
                    onClick={() =>
                      proofId &&
                      m.offline.mutate({
                        method: offlineForm.method as (typeof OFFLINE_METHODS)[number],
                        reference: offlineForm.reference,
                        ...(offlineForm.bank ? { bank: offlineForm.bank } : {}),
                        paidOn: offlineForm.paidOn,
                        proofDocId: proofId,
                      })
                    }
                  >
                    Submit payment details
                  </button>
                </div>
              ) : (
                <p className="text-[11px] text-slate-500">
                  You will be redirected to the secure payment gateway to authorize <strong>{total}</strong>.
                </p>
              )}
            </div>
          )}
        </>
      )}

      {(m.selectPlan.error ?? m.offline.error) && (
        <Alert className="mt-4">{((m.selectPlan.error ?? m.offline.error) as ApiError).message}</Alert>
      )}
      {action.error && <Alert className="mt-4">{action.error.message}</Alert>}
      {action.paidNow && (
        <Alert tone="success" className="mt-4">
          Payment received. Confirmation may take a few seconds.
        </Alert>
      )}

      {(action.needsSubmit || action.canPay) && (
        <div className="mt-6 flex flex-col gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-xs text-slate-600">
            Selected Mode:{' '}
            <strong className="text-slate-900">{action.paid ? 'Paid' : choiceLabel(choice)}</strong> ·
            Payable: <strong className="text-slate-900">{action.paid ? formatMoney(0) : total}</strong>
          </div>
          <button
            type="button"
            className={cn(ui.amberButton, 'w-full sm:w-auto')}
            disabled={!action.enabled || action.pending}
            onClick={action.run}
          >
            {action.pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {action.canPay
              ? `Pay ${total}${action.needsSubmit ? ' & Submit Application' : ''}`
              : 'Submit Application'}
          </button>
        </div>
      )}
    </div>
  );
}

const PRO_SECTIONS = [
  { id: 'sec-profile', label: 'Profile' },
  { id: 'sec-professional', label: 'Professional' },
  { id: 'sec-work-prefs', label: 'Work Preferences' },
  { id: 'sec-documents', label: 'Documents' },
  { id: 'sec-consents', label: 'Consents' },
  { id: 'sec-payment', label: 'Payment' },
] as const;

/** Sticky jump links to the six registration cards; the card in view is highlighted. */
function SectionTabs() {
  const [active, setActive] = useState<string>(PRO_SECTIONS[0].id);
  // A clicked tab stays highlighted while the page scrolls to it (the last cards cannot reach the top).
  const clickedAt = useRef(0);
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting);
        if (visible[0] && Date.now() - clickedAt.current > 1500) setActive(visible[0].target.id);
      },
      { rootMargin: '-30% 0px -60% 0px' },
    );
    PRO_SECTIONS.forEach((s) => {
      const el = document.getElementById(s.id);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, []);
  return (
    <div className="sticky top-[68px] z-30 border-b border-slate-200/95 bg-white/95 shadow-sm backdrop-blur-md">
      <nav aria-label="Registration sections" className={cn(PAGE, 'overflow-x-auto')}>
        <ul className="flex min-w-max items-center gap-2 py-2.5">
          {PRO_SECTIONS.map((s) => {
            const on = active === s.id;
            return (
              <li key={s.id}>
                <a
                  href={`#${s.id}`}
                  aria-current={on ? 'true' : undefined}
                  onClick={(e) => {
                    e.preventDefault();
                    clickedAt.current = Date.now();
                    setActive(s.id);
                    document.getElementById(s.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  className={cn(
                    'inline-flex shrink-0 rounded-xl px-3.5 py-2 text-xs transition',
                    on
                      ? 'bg-slate-900 font-bold text-white'
                      : 'border border-slate-200 bg-slate-50 font-semibold text-slate-700 hover:border-amber-400 hover:bg-amber-50/60',
                  )}
                >
                  {s.label}
                </a>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}

/** Right-hand summary: the plan's fee split, payment mode, the submit button and what is left. */
function OnboardingSummary({
  pro,
  registration,
  readiness,
  choice,
  action,
}: {
  pro: ProfessionalView;
  registration?: RegistrationView | null;
  readiness?: ReadinessView | null;
  choice: PaymentChoice;
  action: ReturnType<typeof usePayAndSubmit>;
}) {
  const plan = registration?.plan;
  const money = (p?: number) => (plan ? formatMoney(p) : '—');
  const mode = !plan
    ? '—'
    : plan.totalPaise === 0
      ? 'No fee'
      : registration?.payment.status === 'PAID'
        ? 'Paid'
        : registration?.payment.status === 'WAIVED'
          ? 'Waived'
          : choiceLabel(choice);
  const count = readiness
    ? (readiness.planSelected ? 0 : 1) + readiness.missingProfile.length + readiness.missingDocuments.length
    : 0;
  return (
    <aside className="space-y-5 lg:sticky lg:top-36 lg:col-span-4">
      <div className="rounded-[28px] border border-slate-200/90 bg-white p-6 shadow-[0_8px_30px_rgb(15,23,42,0.04)]">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-700">
              Onboarding Summary
            </div>
            <h3 className="mt-1 text-xl font-extrabold tracking-tight text-slate-900">Registration Fee</h3>
          </div>
          <span className="shrink-0 rounded-full border border-emerald-200/90 bg-emerald-50/80 px-3 py-1 text-[11px] font-bold text-emerald-700">
            GST Ready
          </span>
        </div>
        <div className="mt-5 border-t border-slate-100 pt-5">
          <div className="text-3xl font-black tabular tracking-tight text-[#0F172A]">
            {money(plan?.totalPaise)}
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
            One-time verification &amp; onboarding fee with GST invoice.
          </p>
        </div>
        <dl className="mt-5 space-y-2.5 border-t border-slate-100 pt-4 text-xs">
          <div className="flex items-center justify-between">
            <dt className="text-slate-500">Base Onboarding Fee</dt>
            <dd className="font-bold tabular text-slate-800">{money(plan?.feePaise)}</dd>
          </div>
          <div className="flex items-center justify-between">
            <dt className="text-slate-500">GST{plan ? ` (${plan.gstRateBp / 100}%)` : ''}</dt>
            <dd className="font-bold tabular text-slate-800">{money(plan?.taxPaise)}</dd>
          </div>
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <dt className="text-slate-500">Payment Mode</dt>
            <dd className="font-bold text-slate-800">{mode}</dd>
          </div>
          <div className="flex items-center justify-between pt-1 text-sm">
            <dt className="font-extrabold text-slate-900">Total Payable</dt>
            <dd className="font-black tabular text-[#0F172A]">{money(plan?.totalPaise)}</dd>
          </div>
        </dl>
        <div className="mt-6 space-y-3">
          {action.needsSubmit || action.canPay ? (
            <button
              type="button"
              className={cn(ui.amberButton, 'w-full px-5')}
              disabled={!action.enabled || action.pending}
              onClick={action.run}
            >
              {action.pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
              Submit Application
            </button>
          ) : (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-950">
              <div className="font-bold">Application submitted</div>
              {pro.employeeNo && (
                <p className="mt-1 text-emerald-800">
                  Your Employee ID is <strong className="tabular">{pro.employeeNo}</strong>. Quote it when you
                  contact us.
                </p>
              )}
            </div>
          )}
          {action.needsSubmit && readiness && !readiness.canSubmit && (
            <details className="rounded-xl border border-slate-200 px-3 py-2 text-xs">
              <summary className="cursor-pointer font-semibold text-slate-700">
                {count} {count === 1 ? 'item' : 'items'} left to complete
              </summary>
              <ul className="mt-2 space-y-1">
                {!readiness.planSelected && (
                  <li className="flex gap-2">
                    <Circle className="mt-0.5 size-3.5" aria-hidden /> Choose a plan
                  </li>
                )}
                {readiness.missingProfile.map((x) => (
                  <li key={x} className="flex gap-2">
                    <Circle className="mt-0.5 size-3.5" aria-hidden /> {x}
                  </li>
                ))}
                {readiness.missingDocuments.map((d) => (
                  <li key={d.code} className="flex gap-2">
                    <Circle className="mt-0.5 size-3.5" aria-hidden /> Upload: {d.name}
                  </li>
                ))}
              </ul>
            </details>
          )}
          <Link
            to="/provider"
            className="block w-full rounded-xl border border-slate-200 bg-slate-50/70 px-5 py-2.5 text-center text-xs font-bold text-slate-700 transition hover:bg-slate-100"
          >
            Back to Dashboard
          </Link>
        </div>
      </div>

      <div className="rounded-3xl border border-amber-300/80 bg-[#FFFBEB]/80 p-5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <span className="rounded-md bg-[#0F172A] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white">
            Ad
          </span>
          <Link to="/advertise" className="text-xs font-bold text-amber-800 hover:underline">
            Advertise →
          </Link>
        </div>
        <h4 className="mt-3 text-sm font-extrabold text-slate-900">
          Supplying tools, cables, or safety gear?
        </h4>
        <p className="mt-1 text-xs leading-relaxed text-slate-600">
          Promote directly to verified field crews and businesses.
        </p>
      </div>
    </aside>
  );
}

/** Page container of the public site. */
const PAGE = 'mx-auto max-w-7xl px-4 sm:px-6 lg:px-8';

function ProfessionalOnboarding() {
  const pro = useMyProfessional();
  const registration = useRegistration(!!pro.data);
  const readiness = useReadiness(!!pro.data);
  const { create } = useProfessionalMutations();
  const [choice, setChoice] = useState<PaymentChoice>({
    method: 'UPI',
    vpa: '',
    bank: 'SBIN',
    other: 'paytm',
  });
  if (pro.isLoading)
    return (
      <div className={cn(PAGE, 'py-10')}>
        <Skeleton className="h-64" />
      </div>
    );
  if (!pro.data) {
    return (
      <div className={cn(PAGE, 'py-10')}>
        <EmptyState
          title="Start your professional profile"
          description="It takes about 10 minutes. Keep your ID, a photo and your certificates handy."
          action={
            <Button loading={create.isPending} onClick={() => create.mutate()}>
              Start
            </Button>
          }
        />
      </div>
    );
  }
  return (
    <ProfessionalWorkspace
      pro={pro.data}
      registration={registration.data}
      readiness={readiness.data}
      choice={choice}
      setChoice={setChoice}
    />
  );
}

function ProfessionalWorkspace({
  pro: p,
  registration,
  readiness,
  choice,
  setChoice,
}: {
  pro: ProfessionalView;
  registration?: RegistrationView | null;
  readiness?: ReadinessView | null;
  choice: PaymentChoice;
  setChoice: (c: PaymentChoice) => void;
}) {
  const editable = EDITABLE.includes(p.status);
  const canEdit = editable || p.status === 'APPROVED';
  const action = usePayAndSubmit({ pro: p, registration, readiness, choice });
  const plan = registration?.plan;
  return (
    <>
      <SectionTabs />
      <div className="bg-slate-50/70 py-10 lg:py-12">
        <div className={PAGE}>
          <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
            <div className="min-w-0 space-y-8 lg:col-span-8">
              {p.status === 'APPROVED' && <ProfilePhotoCard pro={p} />}
              {p.status !== 'DRAFT' && <StatusBanner status={p.status} registration={registration} />}
              <Section
                id="sec-profile"
                step={1}
                of={6}
                title="Profile Information"
                description="Basic personal details, residential address, government ID & preferred language."
                done={!p.completion.missing.some((m) => BASIC_GAPS.includes(m))}
              >
                <ProfessionalProfileForm key={p.id + p.status} pro={p} disabled={!canEdit} />
              </Section>
              <Section
                id="sec-professional"
                step={2}
                of={6}
                title="Professional Information"
                description="Qualifications, trade skills, past work history, license numbers & role type."
                done={p.qualifications.length > 0 && p.skills.length > 0}
              >
                <ProfessionalInfoForm key={`${p.id}-info-${p.status}`} pro={p} disabled={!canEdit} />
              </Section>
              <Section
                id="sec-work-prefs"
                step={3}
                of={6}
                title="Work availability"
                description="Current employment status, shift preference, preferred locations, expected pay & emergency contact."
                done={!!p.workPreferences && !!p.emergencyContact}
              >
                <WorkAvailabilityForm key={`${p.id}-work-${p.status}`} pro={p} disabled={!canEdit} />
              </Section>
              <Section
                id="sec-documents"
                step={4}
                of={6}
                title="Documents & KYC"
                description="Upload ID proof, trade certificate/license, and bank/tax details for verification."
                done={!!readiness?.planSelected && readiness.missingDocuments.length === 0}
              >
                <DocumentsKycForm key={`${p.id}-bank`} pro={p} readiness={readiness} disabled={!canEdit} />
              </Section>
              <Section
                id="sec-consents"
                step={5}
                of={6}
                title="Consents & Declaration"
                description="Confirm verification consent, site safety rules, and platform terms before payment."
                done={!readiness?.missingProfile.includes('Declaration')}
              >
                <DeclarationPanel pro={p} disabled={!editable} />
              </Section>
              <Section
                id="sec-payment"
                step={6}
                title="Registration Fee Payment"
                description={`Select a payment method to pay the one-time ${
                  plan ? formatMoney(plan.totalPaise) : ''
                } registration & verification charge.`.replace('  ', ' ')}
                done={action.paid}
                aside={
                  <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-extrabold tabular text-emerald-800">
                    {plan ? formatMoney(plan.totalPaise) : '—'}
                  </span>
                }
              >
                <ProfessionalPayment
                  pro={p}
                  registration={registration}
                  editable={editable}
                  choice={choice}
                  setChoice={setChoice}
                  action={action}
                />
              </Section>
            </div>
            <OnboardingSummary
              pro={p}
              registration={registration}
              readiness={readiness}
              choice={choice}
              action={action}
            />
          </div>
        </div>
      </div>
    </>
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

/** Page header for professionals (approved BijliWala360 "Registration" design). */
function RegistrationHeader({ name, mobile }: { name?: string; mobile?: string }) {
  return (
    <section className="border-b border-slate-200/80 bg-white py-8 lg:py-10">
      <div className={PAGE}>
        <div className="inline-flex items-center gap-2 rounded-full border border-amber-300/80 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900">
          <span>Service Provider Onboarding</span>
        </div>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
          Registration
        </h1>
        <p className="mt-1.5 text-sm text-slate-600 sm:text-base">
          Complete your profile, trade credentials, work availability &amp; preferences, KYC documents,
          consents, and registration payment in one place.
        </p>
        {name && (
          <div className="mt-3 inline-flex flex-wrap items-center gap-2 rounded-xl border border-amber-200/80 bg-amber-50/50 px-3.5 py-2 text-xs text-slate-700">
            <span className="font-semibold text-slate-900">Registered as:</span>
            <span className="font-bold text-slate-900">{name}</span>
            {mobile && (
              <>
                <span className="text-slate-400" aria-hidden>
                  ·
                </span>
                <span className="font-medium tabular text-slate-600">{formatMobile(mobile)}</span>
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-900">
                  OTP Verified
                </span>
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

export function OnboardingPage() {
  const { user } = useAuth();
  usePageMeta('Registration', 'Complete your BijliWala360 service provider registration.');
  if (user?.userType === 'VENDOR')
    return (
      <div className={cn(PAGE, 'py-10')}>
        <PageHeader
          title="Registration"
          description="Get verified to start receiving work through BijliWala360."
        />
        <VendorOnboarding />
      </div>
    );
  return (
    <div className="bg-white text-slate-900">
      <RegistrationHeader
        {...(user?.name ? { name: user.name } : {})}
        {...(user?.mobile ? { mobile: user.mobile } : {})}
      />
      <ProfessionalOnboarding />
    </div>
  );
}

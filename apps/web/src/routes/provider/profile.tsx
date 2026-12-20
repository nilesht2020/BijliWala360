import { Check, HelpCircle, Mail, Phone, Printer } from 'lucide-react';
import { type ReactNode } from 'react';
import { Link, Navigate } from 'react-router-dom';
import {
  missingDeclarations,
  POLICY_TITLES,
  type DocumentView,
  type PolicyCode,
  type ProfessionalView,
  type RegistrationView,
  type ReadinessView,
} from '@bijliwala/contracts';
import { useAuth } from '@/app/auth';
import { usePageMeta } from '@/components/cms/blocks';
import { Skeleton } from '@/components/ui/primitives';
import {
  openDocument,
  useCategories,
  useDocuments,
  useMyProfessional,
  usePolicies,
  useReadiness,
  useRegistration,
} from '@/features/providers/api';
import { formatDate, formatMobile, formatMoney, humanize } from '@/lib/format';
import { cn } from '@/lib/utils';

/** Page container of the public site. */
const PAGE = 'mx-auto max-w-7xl px-4 sm:px-6 lg:px-8';
const CARD = 'rounded-[28px] border border-slate-200/90 bg-white shadow-[0_8px_30px_rgb(15,23,42,0.04)]';

const QUALIFICATION_LABELS: Record<string, string> = {
  NONE: 'No formal qualification',
  SCHOOL: 'School',
  ITI: 'ITI',
  DIPLOMA: 'Diploma',
  DEGREE: 'Degree',
  POSTGRADUATE: 'Postgraduate',
  OTHER: 'Other',
};

const EMPLOYMENT_TYPE_LABELS: Record<string, string> = {
  FULL_TIME: 'Full time',
  CONTRACT: 'Contract',
  DAILY_WAGE: 'Daily',
  WEEKLY: 'Weekly',
  MONTHLY: 'Monthly',
  ANY: 'Daily · Weekly · Monthly',
};

type Tone = 'good' | 'wait' | 'bad' | 'plain';

const TONES: Record<Tone, string> = {
  good: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  wait: 'border-amber-200 bg-amber-50 text-amber-800',
  bad: 'border-red-200 bg-red-50 text-red-700',
  plain: 'border-slate-200 bg-slate-50 text-slate-600',
};

function Pill({ tone, children, dot }: { tone: Tone; children: ReactNode; dot?: boolean }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold',
        TONES[tone],
      )}
    >
      {dot && <span aria-hidden className="size-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

const rupees = (paise?: number) => (paise === undefined ? undefined : formatMoney(paise));
const joinParts = (...parts: Array<string | undefined | false | null>) => parts.filter(Boolean).join(' · ');

/* ------------------------------------------------------------------ page */

/**
 * Technician profile view (approved BijliWala360 "technician profile view" design): a read-only
 * summary of everything entered in Registration, with links back to edit it.
 */
export function ProviderProfilePage() {
  const { user } = useAuth();
  usePageMeta('My profile', 'Your BijliWala360 technician profile.');
  const isProfessional = user?.userType === 'PROFESSIONAL';
  const pro = useMyProfessional(isProfessional);
  const registration = useRegistration(!!pro.data);
  const readiness = useReadiness(!!pro.data);

  // Vendors and workers have no technician profile; an unstarted profile is filled in on Registration.
  if (user && !isProfessional) return <Navigate to="/provider/onboarding" replace />;
  if (pro.isLoading)
    return (
      <div className={cn(PAGE, 'space-y-4 py-10')} aria-busy="true" aria-label="Loading profile">
        <Skeleton className="h-28" />
        <Skeleton className="h-80" />
      </div>
    );
  if (!pro.data || pro.data.status === 'DRAFT') return <Navigate to="/provider/onboarding" replace />;
  return (
    <ProfileView
      pro={pro.data}
      registration={registration.data ?? null}
      readiness={readiness.data ?? null}
      mobile={user?.mobile}
      email={user?.email}
    />
  );
}

function ProfileView({
  pro,
  registration,
  readiness,
  mobile,
  email,
}: {
  pro: ProfessionalView;
  registration: RegistrationView | null;
  readiness: ReadinessView | null;
  mobile?: string | undefined;
  email?: string | undefined;
}) {
  const categories = useCategories();
  const docs = useDocuments('PROFESSIONAL', pro.id);
  const trades = pro.categoryIds
    .map((id) => categories.data?.find((c) => c.id === id)?.name)
    .filter((n): n is string => !!n);
  const address = pro.currentAddress ?? pro.address;
  const required = readiness?.requiredDocuments ?? [];
  const activeDocs = currentDocs(docs.data ?? []);
  const verifiedCount = required.filter((r) =>
    activeDocs.some((d) => d.typeCode === r.code && d.status === 'VERIFIED'),
  ).length;

  return (
    <div className="text-slate-900">
      <h1 className="sr-only">{pro.fullName}</h1>
      <div className="mb-6 flex flex-col gap-4 rounded-[28px] border border-slate-200/90 bg-white px-6 py-4 shadow-[0_8px_30px_rgb(15,23,42,0.04)] sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
          {mobile && (
            <span className="inline-flex items-center gap-1.5">
              <Phone className="size-3.5 text-rose-500" aria-hidden />
              <span className="tabular">{formatMobile(mobile)}</span>
            </span>
          )}
          {email && (
            <span className="inline-flex items-center gap-1.5">
              <Mail className="size-3.5 text-slate-400" aria-hidden />
              {email}
            </span>
          )}
          {address && <span>{`${address.city}, ${address.state}`}</span>}
          <span>
            Profile Completion:{' '}
            <strong className={pro.completion.percent === 100 ? 'text-emerald-700' : 'text-amber-700'}>
              {pro.completion.percent}%
            </strong>
          </span>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2.5 print:hidden">
          <Link
            to="/provider/onboarding"
            className="inline-flex items-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-800 transition hover:bg-slate-50"
          >
            Edit Registration
          </Link>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-800 transition hover:bg-slate-50"
          >
            <Printer className="size-3.5" aria-hidden /> Print / Save PDF
          </button>
        </div>
      </div>
      <div>
        <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
          <div className="min-w-0 space-y-6">
            <ProfileSection
              id="profile-info"
              step={1}
              title="Profile Information"
              description="Personal details, address & emergency contact"
              badge={pro.status === 'APPROVED' ? <Pill tone="good">Verified</Pill> : undefined}
              edit="/provider/onboarding#sec-profile"
            >
              <Facts>
                <Fact label="Full name" value={pro.fullName} />
                <Fact label="Mobile number" value={mobile && formatMobile(mobile)} />
                <Fact
                  label="Date of birth / gender"
                  value={joinParts(pro.dob && formatDate(pro.dob), pro.gender && humanize(pro.gender))}
                />
                <Fact
                  label="Current address"
                  wide
                  value={
                    address &&
                    `${[address.line1, address.line2, address.city].filter(Boolean).join(', ')}, ${address.state} – ${address.pincode}`
                  }
                />
                <Fact
                  label="Emergency contact"
                  value={
                    pro.emergencyContact &&
                    joinParts(
                      pro.emergencyContact.name,
                      pro.emergencyContact.relation,
                      formatMobile(pro.emergencyContact.mobile),
                    )
                  }
                />
                <Fact
                  label="Languages"
                  value={
                    pro.languages.length > 0
                      ? pro.languages.join(', ')
                      : pro.preferredLanguage && humanize(pro.preferredLanguage)
                  }
                />
                <Fact
                  label="Profile type"
                  value={
                    pro.engagementMode === 'CONTRACTOR'
                      ? 'Contractor'
                      : pro.engagementMode === 'INDIVIDUAL'
                        ? 'Individual Technician'
                        : undefined
                  }
                />
                <Fact
                  label="Government ID"
                  value={pro.identity && `${humanize(pro.identity.idType)} ending ${pro.identity.idLast4}`}
                />
              </Facts>
            </ProfileSection>

            <ProfileSection
              id="professional-info"
              step={2}
              title="Professional Information"
              description="Primary trade, skills, certifications & experience"
              badge={
                pro.skills.length > 0 && pro.skills.every((s) => s.verification === 'VERIFIED') ? (
                  <Pill tone="good">Verified</Pill>
                ) : undefined
              }
              edit="/provider/onboarding#sec-professional"
            >
              <Facts>
                <Fact label="Primary trade" value={trades[0]} />
                <Fact label="Last role" value={pro.experience?.lastDesignation} />
                <Fact
                  label="Total experience"
                  value={
                    pro.experienceYears !== undefined
                      ? `${pro.experienceYears} ${pro.experienceYears === 1 ? 'Year' : 'Years'}`
                      : undefined
                  }
                />
                {trades.length > 1 && <Fact label="Other trades" wide value={trades.slice(1).join(', ')} />}
              </Facts>
              {pro.skills.length > 0 && (
                <div className="mt-5">
                  <FactLabel>Core skills</FactLabel>
                  <ul className="mt-2 flex flex-wrap gap-2">
                    {pro.skills.map((s) => (
                      <li
                        key={s.skillId}
                        className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700"
                        title={`${humanize(s.proficiency)} · ${s.years} yrs`}
                      >
                        {s.skillName ?? 'Skill'}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <Facts className="mt-5">
                <Fact
                  label="Education / cert."
                  value={
                    pro.qualifications.length > 0
                      ? pro.qualifications
                          .map(
                            (q) =>
                              `${QUALIFICATION_LABELS[q.level] ?? humanize(q.level)}${q.field ? ` ${q.field}` : ''}`,
                          )
                          .join(', ')
                      : undefined
                  }
                />
                <Fact label="Trade licence" value={pro.experience?.tradeLicenceNo} />
                <Fact
                  label="Own toolkit / PPE"
                  value={pro.experience?.toolKit}
                  className={pro.experience?.toolKit ? 'text-emerald-700' : undefined}
                />
                <Fact label="Previous company" value={pro.experience?.previousCompany} />
                <Fact label="Specialisation" value={pro.experience?.specialisation} />
                <Fact label="Certifications" value={pro.experience?.certifications.join(', ') || undefined} />
              </Facts>
            </ProfileSection>

            <ProfileSection
              id="work-availability"
              step={3}
              title="Work & Availability"
              description="Preferred shifts, work locations & expected rates"
              badge={
                pro.workPreferences ? (
                  pro.workPreferences.availableForWork ? (
                    <Pill tone="good">Available Now</Pill>
                  ) : (
                    <Pill tone="plain">Not available</Pill>
                  )
                ) : undefined
              }
              edit="/provider/onboarding#sec-work-prefs"
            >
              {pro.workPreferences ? (
                <Facts>
                  <Fact
                    label="Engagement type"
                    value={EMPLOYMENT_TYPE_LABELS[pro.workPreferences.employmentType]}
                  />
                  <Fact label="Preferred shift" value={humanize(pro.workPreferences.shiftPreference)} />
                  <Fact
                    label="Available from"
                    value={
                      pro.workPreferences.availableFrom
                        ? formatDate(pro.workPreferences.availableFrom)
                        : pro.workPreferences.availableForWork
                          ? 'Immediately'
                          : undefined
                    }
                  />
                  <Fact
                    label="Preferred cities"
                    value={
                      [...pro.workPreferences.preferredCities, ...pro.workPreferences.preferredStates].join(
                        ', ',
                      ) || undefined
                    }
                  />
                  <Fact
                    label="Expected daily rate"
                    value={
                      pro.workPreferences.expectedDailyWagePaise !== undefined
                        ? `${rupees(pro.workPreferences.expectedDailyWagePaise)} / shift`
                        : undefined
                    }
                  />
                  <Fact
                    label="Expected monthly"
                    value={rupees(pro.workPreferences.expectedMonthlySalaryPaise)}
                  />
                  <Fact
                    label="Travel"
                    value={
                      joinParts(
                        pro.workPreferences.willingToTravel && 'Willing to travel',
                        pro.workPreferences.willingToRelocate && 'Open to relocation',
                      ) || 'Local work only'
                    }
                  />
                  <Fact label="Current status" value={humanize(pro.workPreferences.employmentStatus)} />
                  {pro.radiusKm !== undefined && <Fact label="Travel radius" value={`${pro.radiusKm} km`} />}
                </Facts>
              ) : (
                <Empty>Work preferences are not filled in yet.</Empty>
              )}
            </ProfileSection>

            <ProfileSection
              id="documents-kyc"
              step={4}
              title="Documents & KYC"
              description="Uploaded identity, trade & bank verification files"
              badge={
                required.length > 0 && verifiedCount === required.length ? (
                  <Pill tone="good">All verified</Pill>
                ) : undefined
              }
              edit="/provider/onboarding#sec-documents"
            >
              <Documents required={required} docs={activeDocs} loading={docs.isLoading} pro={pro} />
            </ProfileSection>

            <Declarations pro={pro} />
          </div>

          <aside className="space-y-6 xl:sticky xl:top-20">
            <FeeCard registration={registration} />
            <div className={cn(CARD, 'p-6')}>
              <h2 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                Account Overview
              </h2>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 text-center">
                  <div className="text-2xl font-black tabular">{pro.completion.percent}%</div>
                  <div className="mt-0.5 text-xs text-slate-500">Profile Done</div>
                </div>
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3 text-center">
                  <div className="text-2xl font-black tabular text-emerald-700">
                    {verifiedCount}/{required.length}
                  </div>
                  <div className="mt-0.5 text-xs text-emerald-800">Docs Verified</div>
                </div>
              </div>
            </div>
            <div className="rounded-[28px] border border-amber-300/80 bg-[#FFFBEB]/80 p-6 print:hidden">
              <div className="flex items-start gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-amber-400">
                  <HelpCircle className="size-4" aria-hidden />
                </span>
                <div>
                  <h2 className="text-sm font-extrabold text-slate-900">Need help with your profile?</h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    Contact our onboarding desk to update KYC documents or bank details.
                  </p>
                  <Link
                    to="/contact"
                    className="mt-3 inline-block text-xs font-bold text-amber-800 hover:underline"
                  >
                    Contact Support →
                  </Link>
                </div>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ sections */

function ProfileSection({
  id,
  step,
  title,
  description,
  badge,
  edit,
  children,
}: {
  id: string;
  step: number;
  title: string;
  description: string;
  badge?: ReactNode;
  edit?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={cn(CARD, 'scroll-mt-24 p-6 sm:p-7')}>
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-sm font-extrabold text-slate-800">
            {String(step).padStart(2, '0')}
          </span>
          <div>
            <h2 id={`${id}-title`} className="text-lg font-extrabold tracking-tight text-slate-900">
              {title}
            </h2>
            <p className="text-xs text-slate-500">{description}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {badge}
          {edit && (
            <Link
              to={edit}
              className="text-xs font-bold text-amber-700 hover:underline print:hidden"
              aria-label={`Edit ${title}`}
            >
              Edit
            </Link>
          )}
        </div>
      </div>
      <div className="pt-5">{children}</div>
    </section>
  );
}

function Facts({ children, className }: { children: ReactNode; className?: string }) {
  return <dl className={cn('grid gap-x-6 gap-y-5 sm:grid-cols-2 xl:grid-cols-3', className)}>{children}</dl>;
}

function FactLabel({ children }: { children: ReactNode }) {
  return <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{children}</div>;
}

/** One labelled value; an unanswered field shows "Not added" rather than an empty gap. */
function Fact({
  label,
  value,
  wide,
  className,
}: {
  label: string;
  value?: string | undefined | false;
  wide?: boolean;
  className?: string | undefined;
}) {
  return (
    <div className={cn(wide && 'sm:col-span-2')}>
      <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{label}</dt>
      <dd
        className={cn(
          'mt-1 text-sm font-semibold text-slate-900',
          !value && 'font-normal text-slate-400',
          className,
        )}
      >
        {value || 'Not added'}
      </dd>
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-slate-500">{children}</p>;
}

const DOC_TONE: Record<string, { label: string; tone: Tone }> = {
  VERIFIED: { label: 'Verified', tone: 'good' },
  UPLOADED: { label: 'Under review', tone: 'wait' },
  SCANNING: { label: 'Checking', tone: 'wait' },
  REJECTED: { label: 'Rejected', tone: 'bad' },
  REJECTED_MALWARE: { label: 'Rejected', tone: 'bad' },
  REJECTED_TYPE: { label: 'Rejected', tone: 'bad' },
  EXPIRED: { label: 'Expired', tone: 'bad' },
};

const DOC_RANK: Record<string, number> = { VERIFIED: 0, UPLOADED: 1, SCANNING: 2, EXPIRED: 3 };

/**
 * One document per type: verified first, then under review, then the newest. The profile photo is
 * kept: it is a required document, so leaving it out showed it as missing.
 */
function currentDocs(all: DocumentView[]): DocumentView[] {
  const byType = new Map<string, DocumentView>();
  for (const d of all) {
    if (d.status === 'SUPERSEDED' || d.status === 'PENDING_UPLOAD') continue;
    const held = byType.get(d.typeCode);
    const rank = (x: DocumentView) => DOC_RANK[x.status] ?? 9;
    if (!held || rank(d) < rank(held) || (rank(d) === rank(held) && d.createdAt > held.createdAt))
      byType.set(d.typeCode, d);
  }
  return [...byType.values()];
}

function Documents({
  required,
  docs,
  loading,
  pro,
}: {
  required: Array<{ code: string; name: string }>;
  docs: DocumentView[];
  loading: boolean;
  pro: ProfessionalView;
}) {
  if (loading) return <Skeleton className="h-32" />;
  // Required documents first (missing ones included), then anything else uploaded.
  const rows: Array<{ key: string; name: string; doc?: DocumentView }> = [
    ...required.map((r) => {
      const doc = docs.find((d) => d.typeCode === r.code);
      return { key: r.code, name: r.name, ...(doc ? { doc } : {}) };
    }),
    ...docs
      .filter((d) => !required.some((r) => r.code === d.typeCode))
      .map((d) => ({ key: d.id, name: d.typeName ?? humanize(d.typeCode), doc: d })),
  ];
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {rows.map((r) => {
        const tone = r.doc
          ? (DOC_TONE[r.doc.status] ?? { label: humanize(r.doc.status), tone: 'plain' as Tone })
          : null;
        return (
          <li
            key={r.key}
            className="flex min-w-0 items-center justify-between gap-3 rounded-2xl border border-slate-200 p-4"
          >
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900">{r.name}</div>
              {r.doc ? (
                <button
                  type="button"
                  onClick={() => openDocument(r.doc!.id, r.name)}
                  title={r.doc.fileName}
                  className="block max-w-full truncate text-left text-xs text-slate-500 hover:text-slate-800 hover:underline"
                >
                  {r.doc.numberLast4 ? `Ending ${r.doc.numberLast4}` : r.doc.fileName}
                </button>
              ) : (
                <div className="text-xs text-slate-400">Not uploaded</div>
              )}
            </div>
            {tone ? <Pill tone={tone.tone}>{tone.label}</Pill> : <Pill tone="wait">Missing</Pill>}
          </li>
        );
      })}
      {pro.bank && (
        <li className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 p-4">
          <div className="min-w-0">
            <div className="text-sm font-bold text-slate-900">Bank account</div>
            <div className="text-xs text-slate-500">
              {joinParts(pro.bank.holderName, `XXXX ${pro.bank.accountLast4}`, pro.bank.ifsc)}
            </div>
          </div>
          <Pill tone="plain">Saved</Pill>
        </li>
      )}
      {rows.length === 0 && !pro.bank && (
        <li>
          <Empty>No documents uploaded yet.</Empty>
        </li>
      )}
    </ul>
  );
}

function Declarations({ pro }: { pro: ProfessionalView }) {
  const policies = usePolicies();
  const current = policies.data
    ? (Object.fromEntries(policies.data.map((p) => [p.code, p.version])) as Record<PolicyCode, string>)
    : null;
  const missing = current ? missingDeclarations(pro.declarations, current) : [];
  return (
    <ProfileSection
      id="declarations"
      step={5}
      title="Declarations & Compliance"
      description="Verification consent, site safety and platform terms"
      badge={
        current && missing.length === 0 ? (
          <Pill tone="good">Accepted</Pill>
        ) : current ? (
          <Pill tone="wait">Pending</Pill>
        ) : undefined
      }
    >
      {pro.declarations.length === 0 ? (
        <Empty>Declarations are accepted when you submit your registration.</Empty>
      ) : (
        <ul className="space-y-2.5">
          {pro.declarations.map((d) => (
            <li key={d.code} className="flex gap-2.5 text-sm text-slate-700">
              <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden />
              <span>
                {POLICY_TITLES[d.code]}
                <span className="text-slate-400"> · {formatDate(d.acceptedAt)}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </ProfileSection>
  );
}

const FEE_STATUS: Record<string, { label: string; tone: Tone }> = {
  PAID: { label: 'Paid', tone: 'good' },
  WAIVED: { label: 'Waived', tone: 'good' },
  UNPAID: { label: 'Unpaid', tone: 'wait' },
  PENDING: { label: 'Pending', tone: 'wait' },
  REFUNDED: { label: 'Refunded', tone: 'plain' },
  PARTIALLY_REFUNDED: { label: 'Part refunded', tone: 'plain' },
};

function FeeCard({ registration }: { registration: RegistrationView | null }) {
  const plan = registration?.plan;
  const payment = registration?.payment;
  const status = payment
    ? (FEE_STATUS[payment.status] ?? { label: humanize(payment.status), tone: 'plain' as Tone })
    : null;
  const free = plan?.totalPaise === 0;
  return (
    <div id="payment-status" className={cn(CARD, 'scroll-mt-24 p-6')}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
          Registration Fee
        </h2>
        {status && <Pill tone={status.tone}>{free ? 'No fee' : status.label}</Pill>}
      </div>
      {plan && payment ? (
        <>
          <div className="mt-3 text-3xl font-black tabular tracking-tight">
            {formatMoney(payment.paidPaise)}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {payment.waiver
              ? `Fee waived: ${payment.waiver.reason}`
              : free
                ? 'Zero-fee onboarding plan.'
                : `${plan.name} plan, one-time verification fee.`}
          </p>
          <dl className="mt-5 space-y-2.5 border-t border-slate-100 pt-4 text-xs">
            <div className="flex justify-between">
              <dt className="text-slate-500">Base Fee</dt>
              <dd className="font-bold tabular">{formatMoney(plan.feePaise)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">GST ({plan.gstRateBp / 100}%)</dt>
              <dd className="font-bold tabular">{formatMoney(plan.taxPaise)}</dd>
            </div>
            {payment.refundedPaise > 0 && (
              <div className="flex justify-between">
                <dt className="text-slate-500">Refunded</dt>
                <dd className="font-bold tabular text-emerald-700">-{formatMoney(payment.refundedPaise)}</dd>
              </div>
            )}
            <div className="flex justify-between border-t border-slate-100 pt-3 text-sm">
              <dt className="font-extrabold">Total Paid</dt>
              <dd className="font-black tabular">{formatMoney(payment.paidPaise - payment.refundedPaise)}</dd>
            </div>
          </dl>
        </>
      ) : (
        <p className="mt-3 text-sm text-slate-500">No registration plan chosen yet.</p>
      )}
      <div className="mt-5 space-y-2.5 print:hidden">
        <Link
          to="/provider/invitations"
          className="block rounded-xl bg-[#F59E0B] px-5 py-2.5 text-center text-sm font-extrabold text-slate-950 transition hover:bg-[#D97706]"
        >
          Browse Job Offers →
        </Link>
        <Link
          to="/provider"
          className="block rounded-xl border border-slate-200 bg-slate-50/70 px-5 py-2.5 text-center text-xs font-bold text-slate-700 transition hover:bg-slate-100"
        >
          Back to Dashboard
        </Link>
      </div>
    </div>
  );
}

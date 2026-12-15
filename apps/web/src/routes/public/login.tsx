import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import {
  emailSchema,
  mobileSchema,
  SELF_SIGNUP_USER_TYPES,
  type AuthStepResponse,
  type OtpChallengeResponse,
  type SelfSignupUserType,
  type SessionUser,
} from '@bijliwala/contracts';
import { useAuth } from '@/app/auth';
import { applyServerErrors, FormField } from '@/components/forms/form-field';
import { OtpInput, PhoneInput } from '@/components/forms/inputs';
import { Alert, Checkbox, Input } from '@/components/ui/primitives';
import { api, ApiError } from '@/lib/api-client';
import { formatMobile } from '@/lib/format';
import { cn } from '@/lib/utils';
import { homePathFor } from '@/routes/portals';

const signupFormSchema = z.object({
  name: z.string().trim().min(2, 'Enter your full name').max(100),
  userType: z.enum(SELF_SIGNUP_USER_TYPES),
  email: z.union([z.literal(''), emailSchema]),
  acceptTerms: z.boolean().refine((v) => v, 'You must accept the terms to continue'),
});
type SignupForm = z.infer<typeof signupFormSchema>;

/** Step 1. In Register mode the name and consent are asked up front, as in the approved design. */
const mobileFormSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('signin'), mobile: mobileSchema }),
  z.object({
    mode: z.literal('register'),
    mobile: mobileSchema,
    name: z.string().trim().min(2, 'Enter your full name').max(100),
    acceptTerms: z.boolean().refine((v) => v, 'You must accept the terms to continue'),
  }),
]);
type MobileForm = z.infer<typeof mobileFormSchema>;
type Mode = MobileForm['mode'];

const USER_TYPE_OPTIONS: Record<SelfSignupUserType, { title: string; text: string }> = {
  COMPANY: { title: 'A business', text: 'I want to hire skilled people for my company or sites.' },
  PROFESSIONAL: { title: 'A professional', text: 'I work in my own name and want job invitations.' },
  VENDOR: { title: 'A vendor or contractor', text: 'I manage a team of workers.' },
  ADVERTISER: { title: 'An advertiser', text: 'I want to advertise my products or services.' },
};

/** Login entry points (FR-WEB-02). All use the same OTP sign-in; after it, `homePathFor` sends each
 * user to their own portal whatever entry they used. A portal preselects the account type for new users. */
export const LOGIN_PORTALS = {
  client: {
    label: 'Business',
    type: 'COMPANY',
  },
  employee: {
    label: 'Professional',
    type: 'PROFESSIONAL',
  },
  advertiser: {
    label: 'Advertiser',
    type: 'ADVERTISER',
  },
} as const satisfies Record<string, { label: string; type: SelfSignupUserType }>;
export type LoginPortal = keyof typeof LOGIN_PORTALS;

/**
 * Account types a new user can pick on this page. Vendor sign-up is no longer offered on the website;
 * existing vendor accounts still sign in here and are sent to their own portal.
 */
const WEB_SIGNUP_TYPES = SELF_SIGNUP_USER_TYPES.filter((t) => t !== 'VENDOR');

const PORTAL_BY_TYPE: Partial<Record<SelfSignupUserType, LoginPortal>> = {
  COMPANY: 'client',
  PROFESSIONAL: 'employee',
  ADVERTISER: 'advertiser',
};

const inputClass =
  'h-11 rounded-xl border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus-visible:border-slate-900';
const primaryButton =
  'w-full rounded-xl bg-[#0F172A] px-5 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-400/90';
const textButton = 'font-bold text-slate-900 hover:underline disabled:opacity-60';

/** Role pills (Admin is not offered here: administrators use /admin/login). */
function RolePills({ current }: { current: LoginPortal }) {
  const location = useLocation();
  return (
    <nav aria-label="Sign-in portals" className="mb-5 flex flex-wrap items-center justify-center gap-2">
      {(Object.keys(LOGIN_PORTALS) as LoginPortal[]).map((key) => {
        const on = current === key;
        return (
          <Link
            key={key}
            to={`/login/${key}${location.search}`}
            state={location.state}
            aria-current={on ? 'page' : undefined}
            className={cn(
              'rounded-full border bg-white px-4 py-1.5 text-xs transition',
              on
                ? 'border-slate-900 font-bold text-slate-900 shadow-sm'
                : 'border-slate-200 font-semibold text-slate-600 hover:border-slate-300 hover:text-slate-900',
            )}
          >
            {LOGIN_PORTALS[key].label}
          </Link>
        );
      })}
    </nav>
  );
}

function AuthCard({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm sm:p-8">{children}</div>
  );
}

type Step =
  | { kind: 'mobile' }
  | { kind: 'otp'; challenge: OtpChallengeResponse; mobile: string; mode: Mode; name?: string }
  | { kind: 'signup'; signupToken: string };

/**
 * Mobile + OTP sign-in and registration for businesses, professionals and advertisers (FR-AUTH-01),
 * in the approved BijliWala360 design. Admins sign in at /admin/login, which is not linked here.
 */
export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { signIn } = useAuth();
  const [step, setStep] = useState<Step>({ kind: 'mobile' });
  const [code, setCode] = useState('');
  // `/login?as=ADVERTISER` (from "Advertise with us") preselects the account type; `?mode=register`
  // opens the Register tab.
  const [search] = useSearchParams();
  const params = useParams<{ portal?: string }>();
  const portal = params.portal && params.portal in LOGIN_PORTALS ? (params.portal as LoginPortal) : undefined;
  const asParam = search.get('as')?.toUpperCase();
  const presetType: SelfSignupUserType = portal
    ? LOGIN_PORTALS[portal].type
    : (WEB_SIGNUP_TYPES.find((t) => t === asParam) ?? 'COMPANY');
  const role = portal ?? PORTAL_BY_TYPE[presetType] ?? 'client';
  const roleLabel = LOGIN_PORTALS[role].label;
  const signupTypes = portal ? [LOGIN_PORTALS[portal].type] : WEB_SIGNUP_TYPES;
  const [mode, setModeState] = useState<Mode>(search.get('mode') === 'register' ? 'register' : 'signin');

  const finish = async (accessToken: string, user: SessionUser) => {
    await signIn(accessToken, user);
    const from = (location.state as { from?: string } | null)?.from;
    navigate(from && from !== '/login' ? from : homePathFor(user.userType), { replace: true });
  };

  const mobileForm = useForm<MobileForm>({
    resolver: zodResolver(mobileFormSchema),
    defaultValues: { mode, mobile: '', name: '', acceptTerms: false } as MobileForm,
  });
  const setMode = (next: Mode) => {
    setModeState(next);
    mobileForm.setValue('mode', next);
    mobileForm.clearErrors();
    requestOtp.reset();
  };

  const requestOtp = useMutation({
    mutationFn: (values: MobileForm) =>
      api.post<OtpChallengeResponse>('/auth/otp/request', { mobile: values.mobile }),
    onSuccess: (challenge, values) => {
      setCode('');
      setStep({
        kind: 'otp',
        challenge,
        mobile: values.mobile,
        mode: values.mode,
        ...(values.mode === 'register' ? { name: values.name } : {}),
      });
    },
    onError: (err) => applyServerErrors(err, mobileForm.setError),
  });

  const signup = useMutation({
    mutationFn: (values: {
      signupToken: string;
      name: string;
      userType: SelfSignupUserType;
      email?: string;
    }) => api.post<AuthStepResponse>('/auth/signup', { ...values, acceptTerms: true }),
    onSuccess: async (res) => {
      if (res.status === 'AUTHENTICATED') await finish(res.accessToken, res.user);
    },
    onError: (err) => applyServerErrors(err, signupForm.setError),
  });

  const verifyOtp = useMutation({
    mutationFn: (otp: string) =>
      api.post<AuthStepResponse>('/auth/otp/verify', {
        challengeId: step.kind === 'otp' ? step.challenge.challengeId : '',
        code: otp,
      }),
    onSuccess: async (res) => {
      if (res.status === 'AUTHENTICATED') {
        // A number that already has an account just signs in, from either tab.
        await finish(res.accessToken, res.user);
      } else if (res.status === 'SIGNUP_REQUIRED') {
        if (step.kind === 'otp' && step.mode === 'register' && step.name) {
          // Name and consent were given on the Register tab: create the account straight away.
          signup.mutate({ signupToken: res.signupToken, name: step.name, userType: presetType });
        } else {
          setStep({ kind: 'signup', signupToken: res.signupToken });
        }
      }
    },
    onError: () => setCode(''),
  });

  const signupForm = useForm<SignupForm>({
    resolver: zodResolver(signupFormSchema),
    defaultValues: { name: '', userType: presetType, email: '', acceptTerms: false },
  });

  const error = (
    step.kind === 'mobile'
      ? requestOtp.error
      : step.kind === 'otp'
        ? (verifyOtp.error ?? signup.error)
        : signup.error
  ) as ApiError | null;
  // Field-level validation errors are shown next to the fields; everything else as an alert.
  const showError =
    !!error &&
    !(
      error instanceof ApiError &&
      error.isValidation &&
      error.details.some((d) => d.path || d.field) &&
      step.kind === 'mobile'
    );

  const registering = mode === 'register';

  return (
    <div className="bg-white">
      <section className="bg-gradient-to-b from-slate-50/90 via-white to-slate-50/50 py-12 lg:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-md">
            {step.kind === 'mobile' && <RolePills current={role} />}

            {step.kind === 'mobile' && (
              <AuthCard>
                <div className="mb-5 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200/80 bg-amber-50 px-3 py-1 text-[11px] font-bold text-amber-900">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden />
                    {roleLabel} Account
                  </span>
                  <div
                    role="group"
                    aria-label="Sign in or register"
                    className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold"
                  >
                    {(['signin', 'register'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        aria-pressed={mode === m}
                        onClick={() => setMode(m)}
                        className={cn(
                          'rounded-lg px-3 py-1 transition',
                          mode === m
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900',
                        )}
                      >
                        {m === 'signin' ? 'Sign in' : 'Register'}
                      </button>
                    ))}
                  </div>
                </div>
                <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-[26px]">
                  {registering ? `Create ${roleLabel} account` : 'Sign in'}
                </h1>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-500">
                  {registering
                    ? `Register as a ${roleLabel.toLowerCase()} with your mobile number. We will send you a one-time code.`
                    : 'Use your mobile number. We will send you a one-time code.'}
                </p>

                <form
                  className="mt-6 flex flex-col gap-4"
                  onSubmit={mobileForm.handleSubmit((v) => requestOtp.mutate(v))}
                  noValidate
                >
                  {registering && (
                    <FormField
                      control={mobileForm.control}
                      name="name"
                      label="Your Full Name"
                      required
                      render={(field, a11y) => (
                        <Input
                          {...a11y}
                          {...field}
                          value={(field.value as string | undefined) ?? ''}
                          autoComplete="name"
                          placeholder="e.g. Suresh Nair"
                          className={inputClass}
                        />
                      )}
                    />
                  )}
                  <FormField
                    control={mobileForm.control}
                    name="mobile"
                    label="Mobile number"
                    required
                    render={(field, a11y) => (
                      <PhoneInput
                        {...a11y}
                        value={field.value}
                        onChange={field.onChange}
                        onBlur={field.onBlur}
                        className="[&>input]:h-11 [&>input]:rounded-r-xl [&>span]:rounded-l-xl [&>span]:font-semibold"
                      />
                    )}
                  />
                  {registering && (
                    <FormField
                      control={mobileForm.control}
                      name="acceptTerms"
                      label="Terms"
                      render={(field, a11y) => (
                        <label className="flex items-start gap-2 text-xs text-slate-600">
                          <Checkbox
                            {...a11y}
                            checked={!!field.value}
                            onChange={(e) => field.onChange(e.target.checked)}
                          />
                          <span>
                            I agree to the{' '}
                            <Link to="/terms-and-conditions" className="font-semibold underline">
                              terms of service
                            </Link>{' '}
                            and consent to the processing of my data as described in the{' '}
                            <Link to="/privacy-policy" className="font-semibold underline">
                              privacy policy
                            </Link>
                            .
                          </span>
                        </label>
                      )}
                    />
                  )}
                  <button type="submit" className={primaryButton} disabled={requestOtp.isPending}>
                    {requestOtp.isPending ? 'Sending…' : 'Send code'}
                  </button>
                </form>

                {showError && <Alert className="mt-4">{error.message}</Alert>}

                <div className="mt-5 flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/80 px-4 py-3 text-xs">
                  <span className="text-slate-600">
                    {registering ? 'Already have an account?' : "Don't have an account?"}
                  </span>
                  <button
                    type="button"
                    onClick={() => setMode(registering ? 'signin' : 'register')}
                    className="shrink-0 font-bold text-amber-800 hover:underline"
                  >
                    {registering ? 'Sign in →' : 'Register now →'}
                  </button>
                </div>
              </AuthCard>
            )}

            {step.kind === 'otp' && (
              <AuthCard>
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-[26px]">
                    {step.mode === 'register' ? 'Register' : 'Sign in'}
                  </h1>
                  <span className="rounded-full border border-amber-200/80 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                    {roleLabel}
                  </span>
                </div>
                <p className="text-sm leading-relaxed text-slate-500">
                  Enter the 6-digit code sent to {formatMobile(step.mobile)}.
                </p>
                {step.challenge.devCode && (
                  <div
                    role="status"
                    className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-dashed border-amber-300 bg-amber-50/55 px-4 py-2.5 text-xs"
                  >
                    <span className="font-medium text-slate-700">
                      Development code:{' '}
                      <strong className="tabular font-extrabold tracking-wide text-slate-950">
                        {step.challenge.devCode}
                      </strong>
                    </span>
                    <button
                      type="button"
                      className="shrink-0 font-bold text-slate-900 transition hover:text-amber-800 hover:underline"
                      onClick={() => verifyOtp.mutate(step.challenge.devCode as string)}
                    >
                      Use it
                    </button>
                  </div>
                )}
                <div className="mt-5 [&_input]:h-12 [&_input]:flex-1 [&_input]:rounded-xl [&_input]:text-lg [&_input]:font-bold">
                  <OtpInput
                    value={code}
                    onChange={setCode}
                    autoFocus
                    aria-invalid={!!verifyOtp.error}
                    onComplete={(otp) => verifyOtp.mutate(otp)}
                  />
                </div>
                <button
                  type="button"
                  className={cn(primaryButton, 'mt-5')}
                  disabled={code.length !== 6 || verifyOtp.isPending || signup.isPending}
                  onClick={() => verifyOtp.mutate(code)}
                >
                  {verifyOtp.isPending || signup.isPending ? 'Verifying…' : 'Verify and continue'}
                </button>
                <div className="mt-5 flex items-center justify-between gap-2 text-xs">
                  <button type="button" className={textButton} onClick={() => setStep({ kind: 'mobile' })}>
                    Use a different number
                  </button>
                  <button
                    type="button"
                    className={textButton}
                    disabled={requestOtp.isPending}
                    onClick={() =>
                      requestOtp.mutate({
                        mobile: step.mobile,
                        ...(step.mode === 'register'
                          ? { mode: 'register', name: step.name ?? '', acceptTerms: true }
                          : { mode: 'signin' }),
                      } as MobileForm)
                    }
                  >
                    Resend code
                  </button>
                </div>
                {showError && <Alert className="mt-4">{error.message}</Alert>}
              </AuthCard>
            )}

            {step.kind === 'signup' && (
              <AuthCard>
                <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-[26px]">
                  Create your account
                </h1>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-500">
                  Your number is verified. Tell us a little about yourself.
                </p>
                <form
                  className="mt-6 flex flex-col gap-4"
                  onSubmit={signupForm.handleSubmit((v) =>
                    signup.mutate({
                      signupToken: step.signupToken,
                      name: v.name,
                      userType: v.userType,
                      ...(v.email ? { email: v.email } : {}),
                    }),
                  )}
                  noValidate
                >
                  <fieldset className="flex flex-col gap-2">
                    <legend className="mb-1 text-xs font-bold text-slate-800">I am</legend>
                    {signupTypes.map((type) => {
                      const selected = signupForm.watch('userType') === type;
                      return (
                        <label
                          key={type}
                          className={cn(
                            'flex cursor-pointer gap-3 rounded-xl border p-3 transition-colors',
                            selected
                              ? 'border-slate-900 bg-amber-50/60'
                              : 'border-slate-200 hover:bg-slate-50',
                          )}
                        >
                          <input
                            type="radio"
                            value={type}
                            className="mt-1 accent-slate-900"
                            {...signupForm.register('userType')}
                          />
                          <span>
                            <span className="block text-sm font-semibold text-slate-900">
                              {USER_TYPE_OPTIONS[type].title}
                            </span>
                            <span className="block text-xs text-slate-500">
                              {USER_TYPE_OPTIONS[type].text}
                            </span>
                          </span>
                        </label>
                      );
                    })}
                  </fieldset>
                  <FormField
                    control={signupForm.control}
                    name="name"
                    label="Full name"
                    required
                    render={(field, a11y) => (
                      <Input {...a11y} {...field} autoComplete="name" className={inputClass} />
                    )}
                  />
                  <FormField
                    control={signupForm.control}
                    name="email"
                    label="Email (optional)"
                    hint="Used for invoices and account notices."
                    render={(field, a11y) => (
                      <Input {...a11y} {...field} type="email" autoComplete="email" className={inputClass} />
                    )}
                  />
                  <FormField
                    control={signupForm.control}
                    name="acceptTerms"
                    label="Terms"
                    render={(field, a11y) => (
                      <label className="flex items-start gap-2 text-sm">
                        <Checkbox
                          {...a11y}
                          checked={field.value}
                          onChange={(e) => field.onChange(e.target.checked)}
                        />
                        <span>
                          I agree to the terms of service and consent to the processing of my data as
                          described in the privacy policy.
                        </span>
                      </label>
                    )}
                  />
                  <button type="submit" className={primaryButton} disabled={signup.isPending}>
                    {signup.isPending ? 'Creating…' : 'Create account'}
                  </button>
                </form>
                {showError && <Alert className="mt-4">{error.message}</Alert>}
              </AuthCard>
            )}

            {/* House promotion below the card (sign-in pages carry no paid ads) */}
            <div className="mt-6 flex items-center justify-between gap-3 rounded-2xl border border-amber-200/90 bg-amber-50/50 px-4 py-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="shrink-0 rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-400">
                  Ad
                </span>
                <p className="truncate text-xs font-medium text-slate-800">
                  <strong>Advertise on BijliWala360</strong> — Reach businesses &amp; facility teams.
                </p>
              </div>
              <Link to="/advertise" className="shrink-0 text-xs font-bold text-amber-800 hover:underline">
                Explore →
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section aria-label="Sponsored placement" className="border-t border-slate-200 bg-white py-5">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-slate-50 px-5 py-3.5 sm:flex-row">
            <div className="flex items-center gap-3">
              <span className="shrink-0 rounded bg-slate-200 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-700">
                Sponsored
              </span>
              <p className="text-xs font-medium text-slate-800 sm:text-sm">
                <strong>Need Technical Manpower or Site Quotations?</strong> Submit your requirement in under
                a minute.
              </p>
            </div>
            <Link
              to="/technical-manpower"
              className="shrink-0 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-400"
            >
              Hire Manpower →
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}

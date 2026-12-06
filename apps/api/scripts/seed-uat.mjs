/**
 * Seeds the UAT cast on a STAGING or local stack through the public API, the same way the browser
 * does (Phase 11 release, docs/handover/UAT_SCRIPTS.md). Re-running is safe: existing numbers
 * sign in instead of signing up, and existing companies are left alone.
 *
 * The stack must accept a fixed sign-in code (DEV_FIXED_OTP, plus ALLOW_DEV_AUTH_IN_PRODUCTION on a
 * production-mode staging server). Never point this at the live site.
 *
 * Usage:
 *   node scripts/seed-uat.mjs --base https://staging.example.in --otp 123456
 *   node scripts/seed-uat.mjs --base http://localhost:5173 --otp 123456
 * The host must be localhost or contain "staging" or "uat"; anything else is refused.
 *
 * Staff accounts are not created here: the Super Admin invites them from Admin > Users so that each
 * tester enrols their own authenticator (see the UAT scripts).
 */
const args = process.argv.slice(2);
const arg = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const base = (arg('--base') ?? '').replace(/\/$/, '');
const otp = arg('--otp');
if (!base || !otp) {
  console.error('Usage: node scripts/seed-uat.mjs --base <site url> --otp <fixed code>');
  process.exit(1);
}
const host = new URL(base).hostname;
if (!/^(localhost|127\.0\.0\.1)$/.test(host) && !/staging|uat/i.test(host)) {
  console.error(`Refusing to seed ${host}: only localhost or a staging/UAT host is allowed.`);
  process.exit(1);
}
const API = `${base}/api/v1`;

async function call(method, path, body, token) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

async function signIn(userType, mobile, name, email) {
  const req = await call('POST', '/auth/otp/request', { mobile });
  const challengeId = req.json?.data?.challengeId;
  if (!challengeId)
    throw new Error(`OTP request failed for ${mobile}: ${req.status} ${JSON.stringify(req.json)}`);
  const ver = await call('POST', '/auth/otp/verify', { challengeId, code: otp });
  let data = ver.json?.data ?? {};
  if (data.signupToken) {
    const up = await call('POST', '/auth/signup', {
      signupToken: data.signupToken,
      name,
      userType,
      ...(email ? { email } : {}),
      acceptTerms: true,
    });
    data = up.json?.data ?? {};
  }
  if (!data.accessToken) throw new Error(`Sign-in failed for ${mobile}: ${JSON.stringify(ver.json)}`);
  return data.accessToken;
}

async function ensureCompany(token, name, pan) {
  const me = await call('GET', '/companies/me', undefined, token);
  if (me.status === 200) return `${me.json.data.legalName} (exists, ${me.json.data.status})`;
  const res = await call(
    'POST',
    '/companies',
    {
      legalName: `${name} Pvt Ltd`,
      pan,
      gstin: `27${pan}1Z5`,
      billingAddress: {
        line1: '1 Industrial Estate',
        city: 'Pune',
        state: 'Maharashtra',
        stateCode: '27',
        pincode: '411001',
      },
    },
    token,
  );
  if (res.status !== 201) return `company not created: ${res.status} ${res.json?.error?.message ?? ''}`;
  return `${res.json.data.legalName} (created, pending verification by Operations)`;
}

const cast = [
  { type: 'PROFESSIONAL', mobile: '+919800000101', name: 'Ravi Kumar (UAT electrician)' },
  { type: 'PROFESSIONAL', mobile: '+919800000102', name: 'Imran Shaikh (UAT plumber)' },
  { type: 'PROFESSIONAL', mobile: '+919800000103', name: 'Sunita Patil (UAT HVAC technician)' },
  { type: 'VENDOR', mobile: '+919800000301', name: 'Kumar Contractors (UAT vendor)' },
  { type: 'COMPANY', mobile: '+919800000201', name: 'Asha Facilities', pan: 'UATCO1001F' },
  { type: 'COMPANY', mobile: '+919800000202', name: 'Deccan Plants', pan: 'UATCO1002F' },
  { type: 'ADVERTISER', mobile: '+919800000401', name: 'Spark Cables (UAT advertiser)' },
];

let failed = 0;
for (const p of cast) {
  try {
    const token = await signIn(p.type, p.mobile, p.name);
    const extra = p.type === 'COMPANY' ? ` - ${await ensureCompany(token, p.name, p.pan)}` : '';
    console.log(`${p.type.padEnd(13)} ${p.mobile}  ${p.name}${extra}`);
  } catch (err) {
    failed += 1;
    console.error(`${p.type.padEnd(13)} ${p.mobile}  FAILED: ${err.message}`);
  }
}
console.log(`\nSign in at ${base}/login with any number above and the code ${otp}.`);
console.log(
  'Next: follow docs/handover/UAT_SCRIPTS.md (verify the companies and providers, then run each role).',
);
process.exit(failed ? 1 : 0);

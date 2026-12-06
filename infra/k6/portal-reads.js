import http from 'k6/http';
import { check, sleep } from 'k6';
import { API, auth, stages, thresholds } from './lib.js';

/**
 * Signed-in company users browsing their portal.
 * COMPANY_TOKEN is an access token of a staging company user (sign in once and copy it from the
 * browser's network tab, or use the dev OTP on staging). Tokens last 15 minutes: keep runs short
 * or pass a fresh one.
 *   k6 run -e BASE_URL=... -e COMPANY_TOKEN=... infra/k6/portal-reads.js
 */
export const options = { stages, thresholds };

const token = __ENV.COMPANY_TOKEN;
if (!token) throw new Error('Set COMPANY_TOKEN');
const opts = { ...auth(token), tags: { kind: 'read' } };

export default function () {
  check(http.get(`${API}/auth/me`, opts), { 'me 200': (r) => r.status === 200 });
  check(http.get(`${API}/notifications/unread-count`, opts), { 'unread 200': (r) => r.status === 200 });
  check(http.get(`${API}/jobs?page=1&pageSize=20`, opts), { 'jobs 200': (r) => r.status === 200 });
  check(http.get(`${API}/enquiries?page=1&pageSize=20`, opts), { 'enquiries 200': (r) => r.status === 200 });
  check(http.get(`${API}/invoices?page=1&pageSize=20`, opts), { 'invoices 200': (r) => r.status === 200 });
  sleep(1 + Math.random() * 2);
}

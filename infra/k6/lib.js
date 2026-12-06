/**
 * Shared settings for the k6 load tests (Phase 11, SRS NFR-PERF-01).
 * BASE_URL is the site root, e.g. https://staging.example.in (no trailing slash).
 */
export const BASE_URL = (__ENV.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
export const API = `${BASE_URL}/api/v1`;

/** NFR-PERF-01: p95 under 300 ms for reads and under 600 ms for writes at 100 concurrent users. */
export const thresholds = {
  'http_req_duration{kind:read}': ['p(95)<300'],
  'http_req_duration{kind:write}': ['p(95)<600'],
  http_req_failed: ['rate<0.01'],
  checks: ['rate>0.99'],
};

/** Ramp to 100 virtual users, hold, ramp down. Override with STEADY (e.g. STEADY=30s for a smoke run). */
export const stages = [
  { duration: __ENV.RAMP || '1m', target: Number(__ENV.VUS || 100) },
  { duration: __ENV.STEADY || '5m', target: Number(__ENV.VUS || 100) },
  { duration: '30s', target: 0 },
];

export const auth = (token) => ({ headers: { Authorization: `Bearer ${token}` } });

export function uuid() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

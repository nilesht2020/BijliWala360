import http from 'k6/http';
import { check, sleep } from 'k6';
import { API, auth, thresholds } from './lib.js';

/**
 * Write path: companies raising enquiries (creates real records, so run it on staging only).
 * Needs COMPANY_TOKEN, SITE_ID, CATEGORY_ID and SKILL_ID from that company and catalogue.
 *   k6 run -e BASE_URL=... -e COMPANY_TOKEN=... -e SITE_ID=... -e CATEGORY_ID=... -e SKILL_ID=... infra/k6/portal-writes.js
 */
export const options = {
  thresholds,
  stages: [
    { duration: '30s', target: Number(__ENV.VUS || 20) },
    { duration: __ENV.STEADY || '2m', target: Number(__ENV.VUS || 20) },
    { duration: '15s', target: 0 },
  ],
};

for (const name of ['COMPANY_TOKEN', 'SITE_ID', 'CATEGORY_ID', 'SKILL_ID'])
  if (!__ENV[name]) throw new Error(`Set ${name}`);

const headers = { ...auth(__ENV.COMPANY_TOKEN).headers, 'Content-Type': 'application/json' };

function isoDate(daysAhead) {
  const d = new Date(Date.now() + daysAhead * 86_400_000);
  return d.toISOString().slice(0, 10);
}

export default function () {
  const body = JSON.stringify({
    categoryId: __ENV.CATEGORY_ID,
    siteId: __ENV.SITE_ID,
    lines: [{ skillId: __ENV.SKILL_ID, headcount: 1 + Math.floor(Math.random() * 5) }],
    schedule: {
      startDate: isoDate(10),
      endDate: isoDate(20),
      weekdays: [1, 2, 3, 4, 5],
      shift: { startMin: 540, endMin: 1020 },
    },
    description: 'k6 load test enquiry',
  });
  const res = http.post(`${API}/enquiries`, body, { headers, tags: { kind: 'write' } });
  check(res, { 'enquiry 201': (r) => r.status === 201 });
  sleep(2 + Math.random() * 3);
}

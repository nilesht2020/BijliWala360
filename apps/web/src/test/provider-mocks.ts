import { http as mswHttp, HttpResponse } from 'msw';

const base = '/api/v1';
const ok = (data: unknown) => HttpResponse.json({ success: true, data });
const page = (data: unknown[]) =>
  HttpResponse.json({ success: true, data, meta: { page: 1, pageSize: 50, total: data.length } });

/** An approved technician, so the provider portal opens instead of sending the user to Registration. */
export const approvedProfessional = {
  id: 'p-approved',
  userId: 'u1',
  fullName: 'Asha Kumar',
  languages: [],
  categoryIds: [],
  skills: [],
  qualifications: [],
  declarations: [],
  availability: { weekly: [], blockedDates: [] },
  status: 'APPROVED',
  employeeStatus: 'ACTIVE',
  completion: { percent: 100, missing: [] },
  isMatchable: true,
  createdAt: '2026-11-01T00:00:00.000Z',
};

export const approvedVendor = {
  id: 'v-approved',
  legalName: 'Sharma Electricals',
  entityType: 'PROPRIETORSHIP',
  panLast4: '234F',
  status: 'APPROVED',
  activeWorkerCount: 1,
  workerCap: null,
};

/**
 * Requests every provider portal page makes (registration gate, page band and menu badges).
 * Put them after a test file's own handlers so its specific answers win.
 */
export const providerPortalHandlers = [
  mswHttp.get(`${base}/professionals/me`, () => ok(approvedProfessional)),
  mswHttp.get(`${base}/vendors/me`, () => ok(approvedVendor)),
  mswHttp.get(`${base}/public/categories`, () => ok([])),
  mswHttp.get(`${base}/documents`, () => ok([])),
  mswHttp.get(`${base}/invitations`, () => page([])),
  mswHttp.get(`${base}/assignments`, () => page([])),
];

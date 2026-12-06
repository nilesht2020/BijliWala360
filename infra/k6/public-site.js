import http from 'k6/http';
import { check, sleep } from 'k6';
import { API, BASE_URL, stages, thresholds } from './lib.js';

/**
 * Anonymous visitors on the public site: CMS pages, catalogue, geography and ad serving.
 *   k6 run -e BASE_URL=https://staging.example.in infra/k6/public-site.js
 */
export const options = { stages, thresholds };

const PATHS = ['/', '/about', '/services', '/hire-manpower', '/contact'];
const read = { tags: { kind: 'read' } };

export default function () {
  const path = PATHS[Math.floor(Math.random() * PATHS.length)];
  const page = http.get(`${API}/public/cms/page?path=${encodeURIComponent(path)}`, read);
  check(page, { 'cms page 200/404': (r) => r.status === 200 || r.status === 404 });

  check(http.get(`${API}/public/categories`, read), { 'categories 200': (r) => r.status === 200 });
  check(http.get(`${API}/public/geo/states`, read), { 'states 200': (r) => r.status === 200 });
  check(http.get(`${API}/public/cms/menus/header`, read), {
    'menu 200/404': (r) => r.status === 200 || r.status === 404,
  });
  // The HTML shell with server-side SEO tags (server.js).
  check(http.get(`${BASE_URL}${path}`, read), { 'html 200': (r) => r.status === 200 });
  sleep(1 + Math.random() * 2);
}

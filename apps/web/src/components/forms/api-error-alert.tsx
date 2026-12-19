import type { ApiErrorDetail } from '@bijliwala/contracts';
import { Alert } from '@/components/ui/primitives';
import { toApiError } from '@/lib/api-client';

/** "passingYear" / "bank_account" -> "Passing year" / "Bank account". */
function words(key: string): string {
  const s = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .toLowerCase()
    .trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * Readable name for a server field path. An exact entry in `labels` wins; otherwise each segment is
 * named by its labelled path prefix, then its own label, then its words, and list indexes become
 * "(row n)": "qualifications.1.passingYear" -> "Qualifications (row 2) › Passing year".
 */
export function fieldLabel(path: string, labels: Record<string, string> = {}): string {
  if (labels[path]) return labels[path];
  const parts = path.split('.').filter(Boolean);
  const out: string[] = [];
  parts.forEach((p, i) => {
    if (/^\d+$/.test(p) && out.length) {
      out[out.length - 1] += ` (row ${Number(p) + 1})`;
      return;
    }
    out.push(labels[parts.slice(0, i + 1).join('.')] ?? labels[p] ?? words(p));
  });
  return out.join(' › ');
}

function detailLine(d: ApiErrorDetail, labels: Record<string, string>): string | null {
  const path = typeof d.path === 'string' && d.path ? d.path : typeof d.field === 'string' ? d.field : '';
  const message = typeof d.message === 'string' && d.message ? d.message : '';
  if (path) return `${fieldLabel(path, labels)}: ${message || 'is not valid'}`;
  if (message) return message;
  // Domain details without a message (e.g. { lineId: 'L1' }): show their values.
  const rest = Object.entries(d)
    .filter(([, v]) => ['string', 'number', 'boolean'].includes(typeof v))
    .map(([k, v]) => `${words(k)}: ${String(v)}`);
  return rest.length ? rest.join(', ') : null;
}

export interface ApiErrorSummary {
  message: string;
  items: string[];
  /** Error code, HTTP status and request reference, for support. */
  meta: string;
}

/** Everything the server said about a failed call, ready to display. */
export function summarizeApiError(error: unknown, labels: Record<string, string> = {}): ApiErrorSummary {
  const e = toApiError(error);
  const items = e.details.map((d) => detailLine(d, labels)).filter((l): l is string => !!l);
  const meta = [
    `Error code: ${e.code}${e.status ? ` (HTTP ${e.status})` : ''}`,
    ...(e.requestId ? [`Reference: ${e.requestId}`] : []),
  ].join(' · ');
  return { message: e.message, items: [...new Set(items)], meta };
}

/** One-line form of {@link summarizeApiError}, for places with room for a single sentence. */
export function apiErrorText(error: unknown, labels?: Record<string, string>): string {
  const s = summarizeApiError(error, labels);
  return s.items.length ? `${s.message} ${s.items.join('; ')}` : s.message;
}

/**
 * Error box that shows the server's message, every field it rejected and why, and the error code and
 * request reference to quote to support.
 */
export function ApiErrorAlert({
  error,
  labels,
  className,
}: {
  error: unknown;
  labels?: Record<string, string>;
  className?: string;
}) {
  if (!error) return null;
  const s = summarizeApiError(error, labels);
  return (
    <Alert className={className}>
      <p>{s.message}</p>
      {s.items.length > 0 && (
        <ul className="mt-1 list-disc pl-5 font-normal">
          {s.items.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
      )}
      <p className="mt-1 text-xs font-normal opacity-80">{s.meta}</p>
    </Alert>
  );
}

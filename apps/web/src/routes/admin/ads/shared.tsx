import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AD_PLACEMENT_REGISTRY } from '@bijliwala/contracts';
import { ApiError } from '@/lib/api-client';
import { humanize } from '@/lib/format';

/** Shared bits of the Advertisement Management screens. */
export const AD_BASE = '/admin/advertising';

export const placementName = (id: string) =>
  AD_PLACEMENT_REGISTRY.find((p) => p.placementId === id)?.name ?? id;

export const typeLabel = (t: string) =>
  t === 'IMAGE_BANNER' ? 'Banner' : t === 'NATIVE' ? 'Native' : humanize(t);

export const ROTATION_LABELS: Record<string, string> = {
  PRIORITY: 'Highest priority first',
  ROUND_ROBIN: 'Take turns (round robin)',
  RANDOM: 'Random, weighted',
};

export function errorMessage(e: unknown, fallback: string): string {
  return e instanceof ApiError ? e.message : fallback;
}

export function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </>
  );
}

export function BackLink({ to, label }: { to: string; label: string }) {
  return (
    <Link
      to={to}
      className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
    >
      <ArrowLeft className="size-4" aria-hidden /> {label}
    </Link>
  );
}

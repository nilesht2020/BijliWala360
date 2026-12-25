import { useState, type ReactNode } from 'react';
import type { LineValidation, ScoreBreakdown, WorkOrderView, WorkSchedule } from '@bijliwala/contracts';
import { ConfirmDialog } from '@/components/layout/confirm-dialog';
import { Button } from '@/components/ui/button';
import {
  Alert,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Label,
  Table,
  Textarea,
} from '@/components/ui/primitives';
import { Detail, formatSchedule, formatShift, UNIT_LABELS } from '@/features/demand/components';
import { toApiError } from '@/lib/api-client';
import { formatDateTime, formatMoney, humanize } from '@/lib/format';

/** Error banner; a 409 conflict offers a reload (ARCHITECTURE §8.2, Phase 5 conflict UX). */
export function ActionError({ error, onReload }: { error: unknown; onReload?: () => void }) {
  if (!error) return null;
  const e = toApiError(error);
  const conflict = e.status === 409;
  return (
    <Alert className="mb-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>
          {e.message}
          {conflict && ' Someone else changed this at the same time.'}
        </span>
        {conflict && onReload && (
          <Button size="sm" variant="outline" onClick={onReload}>
            Reload
          </Button>
        )}
      </div>
      {e.details && e.details.length > 0 && (
        <ul className="mt-2 list-disc pl-5 text-xs">
          {e.details.slice(0, 8).map((d, i) => (
            <li key={i}>
              {typeof d.lineId === 'string' ? `${d.lineId}: ` : ''}
              {String(d.message ?? d.conflictWith ?? d.field ?? '')}
            </li>
          ))}
        </ul>
      )}
    </Alert>
  );
}

/** Confirmation that needs a written reason (reject, cancel, withdraw). */
export function ReasonDialog({
  open,
  onOpenChange,
  title,
  confirmLabel,
  label = 'Reason',
  minLength = 3,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  confirmLabel: string;
  label?: string;
  minLength?: number;
  onConfirm: (reason: string) => Promise<unknown>;
}) {
  const [reason, setReason] = useState('');
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      confirmLabel={confirmLabel}
      destructive
      onConfirm={async () => {
        if (reason.trim().length < minLength) return;
        await onConfirm(reason.trim());
        setReason('');
        onOpenChange(false);
      }}
    >
      <Label htmlFor="reason-text">{label}</Label>
      <Textarea id="reason-text" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
      {reason.trim().length > 0 && reason.trim().length < minLength && (
        <p className="mt-1 text-xs text-destructive">Write at least {minLength} characters.</p>
      )}
    </ConfirmDialog>
  );
}

export function scheduleText(s: Pick<WorkSchedule, 'startDate' | 'endDate' | 'weekdays' | 'shift'>): string {
  return `${formatSchedule(s)} · ${formatShift(s.shift)}`;
}

const FACTOR_LABELS: Record<keyof ScoreBreakdown, string> = {
  skill: 'Skill',
  distance: 'Distance',
  experience: 'Experience',
  rating: 'Rating',
  reliability: 'Reliability',
  companyHistory: 'Worked with company',
  workload: 'Workload',
};

/** Score with its per-factor breakdown (FR-MAT-05), as an expandable detail. */
export function ScoreBreakdownDetail({ score, breakdown }: { score: number; breakdown: ScoreBreakdown }) {
  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold tabular-nums">{score.toFixed(1)}</summary>
      <dl className="mt-1 grid grid-cols-[auto_auto] gap-x-3 text-xs text-muted-foreground">
        {(Object.keys(FACTOR_LABELS) as Array<keyof ScoreBreakdown>).map((k) => (
          <div key={k} className="contents">
            <dt>{FACTOR_LABELS[k]}</dt>
            <dd className="tabular-nums">{Math.round((breakdown[k] ?? 0) * 100)}%</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

/** Blocking errors and warnings for one proposal line (FR-ALC-05). */
export function ValidationList({
  validation,
  onAck,
  canAck,
}: {
  validation: LineValidation;
  onAck?: (code: string) => void;
  canAck?: boolean;
}) {
  if (validation.blocking.length === 0 && validation.warnings.length === 0)
    return <span className="text-xs text-success">No issues</span>;
  return (
    <ul className="space-y-1 text-xs">
      {validation.blocking.map((b, i) => (
        <li key={`b${i}`} className="text-destructive" data-testid="blocking">
          <strong>{humanize(b.code)}:</strong> {b.message}
        </li>
      ))}
      {validation.warnings.map((w) => (
        <li key={w.code} className="flex flex-wrap items-center gap-2 text-warning" data-testid="warning">
          <span>
            <strong>{humanize(w.code)}:</strong> {w.message}
          </span>
          {w.acknowledged ? (
            <span className="text-muted-foreground">(acknowledged)</span>
          ) : (
            canAck &&
            onAck && (
              <Button size="sm" variant="outline" className="h-6 px-2 text-xs" onClick={() => onAck(w.code)}>
                Acknowledge
              </Button>
            )
          )}
        </li>
      ))}
    </ul>
  );
}

/** Read-only rendering of a work order's terms (company and admin views). */
export function WorkOrderTerms({ wo, actions }: { wo: WorkOrderView; actions?: ReactNode }) {
  const t = wo.terms;
  const sections: Array<[string, string]> = [
    ['Payment terms', t.paymentTerms],
    ['Overtime', t.overtimeTerms],
    ['Replacement', t.replacementTerms],
    ['Responsibilities', t.responsibilities],
    ['Taxes', t.taxes],
  ];
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle>
          {wo.workOrderNo} · version {wo.version}
        </CardTitle>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </CardHeader>
      <CardContent className="space-y-4">
        <dl className="grid gap-4 sm:grid-cols-3">
          <Detail label="Client">{wo.companyName}</Detail>
          <Detail label="Job">{wo.jobNo}</Detail>
          <Detail label="Contract period">{`${t.contractStart} to ${t.contractEnd}`}</Detail>
          {wo.issuedAt && <Detail label="Issued">{formatDateTime(wo.issuedAt)}</Detail>}
          {wo.clientSignature && (
            <Detail label="Signed by client">
              {`${wo.clientSignature.name}, ${wo.clientSignature.designation} · ${formatDateTime(wo.clientSignature.at)}`}
            </Detail>
          )}
          {wo.cancellation && <Detail label="Cancelled">{wo.cancellation.reason}</Detail>}
        </dl>
        <div className="overflow-x-auto">
          <Table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                <th className="py-2 pr-3">Role</th>
                <th className="py-2 pr-3 text-right">Headcount</th>
                <th className="py-2 pr-3 text-right">Duty hours</th>
                <th className="py-2 text-right">Billing rate</th>
              </tr>
            </thead>
            <tbody>
              {t.lines.map((l, i) => (
                <tr key={i} className="border-b last:border-0">
                  <td className="py-2 pr-3">
                    {l.description}
                    {l.skillName ? <span className="text-muted-foreground"> ({l.skillName})</span> : null}
                  </td>
                  <td className="py-2 pr-3 text-right tabular-nums">{l.headcount}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{l.dutyHours} h</td>
                  <td className="py-2 text-right tabular-nums">
                    {formatMoney(l.billRatePaise)} / {UNIT_LABELS[l.unit].toLowerCase()}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
        {sections
          .filter(([, body]) => body.trim())
          .map(([title, body]) => (
            <div key={title}>
              <h3 className="text-sm font-semibold">{title}</h3>
              <p className="whitespace-pre-line text-sm text-muted-foreground">{body}</p>
            </div>
          ))}
      </CardContent>
    </Card>
  );
}

import type { ColumnDef } from '@tanstack/react-table';
import { ArrowLeft, FileText, Send, UserCheck } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ASSIGNMENT_STATUSES,
  PROPOSAL_STATUSES,
  WORK_ORDER_STATUSES,
  type AllocationCandidateView,
  type AssignmentView,
  type ChangeRequestView,
  type InvitationView,
  type JobView,
  type MatchCandidateView,
  type ProposalView,
  type WorkOrderUpdateInput,
  type WorkOrderView,
} from '@bijliwala/contracts';
import { useCan } from '@/app/auth';
import { DataTable, useListParams } from '@/components/data-table/data-table';
import { EmptyState, PageHeader, StatusBadge } from '@/components/layout/page-parts';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  Alert,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Checkbox,
  Input,
  Label,
  Select,
  Skeleton,
  Table,
  Textarea,
} from '@/components/ui/primitives';
import {
  openWorkOrderPdf,
  useAdminAssignments,
  useAdminWorkOrder,
  useAdminWorkOrderActions,
  useAdminWorkOrders,
  useAllocationCandidates,
  useAssignmentActions,
  useChangeRequestActions,
  useChangeRequests,
  useJobInvitations,
  useJobWorkOrder,
  useMatchingActions,
  useMatchRun,
  useMatchRuns,
  useProposal,
  useProposalActions,
  useProposals,
  useWithdrawInvitation,
} from '@/features/allocation/api';
import {
  ActionError,
  ReasonDialog,
  scheduleText,
  ScoreBreakdownDetail,
  ValidationList,
  WorkOrderTerms,
} from '@/features/allocation/components';
import { formatDate, formatDateTime, formatMoney, humanize } from '@/lib/format';

function BackLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link
      to={to}
      className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
    >
      <ArrowLeft className="size-4" aria-hidden /> {children}
    </Link>
  );
}

function PositionPicker({
  job,
  value,
  onChange,
}: {
  job: JobView;
  value: string;
  onChange: (v: string) => void;
}) {
  if (job.positions.length <= 1) return null;
  return (
    <div className="flex items-center gap-2">
      <Label htmlFor="position">Position</Label>
      <Select id="position" value={value} onChange={(e) => onChange(e.target.value)} className="w-auto">
        {job.positions.map((p) => (
          <option key={p.id} value={p.id}>
            {p.title} ({p.confirmed}/{p.required})
          </option>
        ))}
      </Select>
    </div>
  );
}

/* =============================================================== work order (5.0) */

const TERM_FIELDS: Array<
  [keyof Omit<WorkOrderUpdateInput, 'lines' | 'signatories' | 'contractStart' | 'contractEnd'>, string]
> = [
  ['paymentTerms', 'Payment terms'],
  ['overtimeTerms', 'Overtime terms'],
  ['replacementTerms', 'Replacement terms'],
  ['responsibilities', 'Responsibilities'],
  ['taxes', 'Taxes'],
];

function WorkOrderEditDialog({
  wo,
  open,
  onOpenChange,
}: {
  wo: WorkOrderView;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const { update } = useAdminWorkOrderActions();
  const [form, setForm] = useState(() => ({
    contractStart: wo.terms.contractStart,
    contractEnd: wo.terms.contractEnd,
    paymentTerms: wo.terms.paymentTerms,
    overtimeTerms: wo.terms.overtimeTerms,
    replacementTerms: wo.terms.replacementTerms,
    responsibilities: wo.terms.responsibilities,
    taxes: wo.terms.taxes,
    supplierSignatory: wo.terms.signatories.find((s) => s.side === 'SUPPLIER')?.name ?? '',
    supplierDesignation: wo.terms.signatories.find((s) => s.side === 'SUPPLIER')?.designation ?? '',
  }));
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Edit work order terms</DialogTitle>
        </DialogHeader>
        <ActionError error={update.error} />
        <div className="grid max-h-[60vh] gap-3 overflow-y-auto pr-1">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="wo-start">Contract start</Label>
              <Input id="wo-start" type="date" value={form.contractStart} onChange={set('contractStart')} />
            </div>
            <div>
              <Label htmlFor="wo-end">Contract end</Label>
              <Input id="wo-end" type="date" value={form.contractEnd} onChange={set('contractEnd')} />
            </div>
          </div>
          {TERM_FIELDS.map(([k, label]) => (
            <div key={k}>
              <Label htmlFor={`wo-${k}`}>{label}</Label>
              <Textarea id={`wo-${k}`} rows={2} value={form[k]} onChange={set(k)} />
            </div>
          ))}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="wo-sig">Authorised signatory (ours)</Label>
              <Input id="wo-sig" value={form.supplierSignatory} onChange={set('supplierSignatory')} />
            </div>
            <div>
              <Label htmlFor="wo-sigd">Designation</Label>
              <Input id="wo-sigd" value={form.supplierDesignation} onChange={set('supplierDesignation')} />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button
            loading={update.isPending}
            onClick={async () => {
              const { supplierSignatory, supplierDesignation, ...terms } = form;
              const signatories = [
                ...wo.terms.signatories.filter((s) => s.side !== 'SUPPLIER'),
                ...(supplierSignatory.trim().length >= 2 && supplierDesignation.trim().length >= 2
                  ? [
                      {
                        name: supplierSignatory.trim(),
                        designation: supplierDesignation.trim(),
                        side: 'SUPPLIER' as const,
                      },
                    ]
                  : []),
              ];
              try {
                await update.mutateAsync({ id: wo.id, rev: wo.rev, input: { ...terms, signatories } });
                onOpenChange(false);
              } catch {
                // shown by <ActionError>
              }
            }}
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function WorkOrderActions({ wo }: { wo: WorkOrderView }) {
  const canManage = useCan('work_order.manage');
  const actions = useAdminWorkOrderActions();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const err = actions.issue.error ?? actions.amend.error ?? actions.cancel.error;
  return (
    <>
      <StatusBadge status={wo.status} />
      <Button
        size="sm"
        variant="outline"
        onClick={() => openWorkOrderPdf(`/admin/work-orders/${wo.id}/pdf-url`)}
      >
        <FileText className="size-4" aria-hidden /> PDF
      </Button>
      {canManage && wo.status === 'DRAFT' && (
        <>
          <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
            Edit terms
          </Button>
          <Button size="sm" loading={actions.issue.isPending} onClick={() => actions.issue.mutate(wo.id)}>
            <Send className="size-4" aria-hidden /> Issue to client
          </Button>
        </>
      )}
      {canManage && wo.isLatest && ['ISSUED', 'CLIENT_SIGNED', 'ACTIVE'].includes(wo.status) && (
        <Button
          size="sm"
          variant="outline"
          loading={actions.amend.isPending}
          onClick={() =>
            actions.amend
              .mutateAsync(wo.id)
              .then((next) => navigate(`/admin/work-orders/${next.id}`))
              .catch(() => undefined)
          }
        >
          Amend
        </Button>
      )}
      {canManage && ['DRAFT', 'ISSUED', 'CLIENT_SIGNED', 'ACTIVE'].includes(wo.status) && (
        <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setCancelling(true)}>
          Cancel
        </Button>
      )}
      {err ? (
        <div className="w-full">
          <ActionError error={err} />
        </div>
      ) : null}
      {editing && <WorkOrderEditDialog wo={wo} open={editing} onOpenChange={setEditing} />}
      <ReasonDialog
        open={cancelling}
        onOpenChange={setCancelling}
        title={`Cancel ${wo.workOrderNo}?`}
        confirmLabel="Cancel work order"
        onConfirm={(reason) => actions.cancel.mutateAsync({ id: wo.id, reason })}
      />
    </>
  );
}

export function WorkOrderPanel({ job }: { job: JobView }) {
  const wo = useJobWorkOrder(job.id);
  const { createForJob } = useAdminWorkOrderActions();
  const canManage = useCan('work_order.manage');
  if (wo.isLoading) return <Skeleton className="h-48 w-full" />;
  if (!wo.data)
    return (
      <EmptyState
        icon={FileText}
        title="No work order yet"
        description="Staff can be deployed only after the client signs a work order (BR-WO-01)."
        action={
          canManage && (
            <Button loading={createForJob.isPending} onClick={() => createForJob.mutate(job.id)}>
              Create from job
            </Button>
          )
        }
      />
    );
  const w = wo.data;
  return (
    <>
      {!['CLIENT_SIGNED', 'ACTIVE', 'COMPLETED'].includes(w.status) && (
        <Alert tone="warning" className="mb-4">
          Allocations cannot be approved until the client signs this work order.
        </Alert>
      )}
      <WorkOrderTerms wo={w} actions={<WorkOrderActions wo={w} />} />
    </>
  );
}

const workOrderColumns: ColumnDef<WorkOrderView, unknown>[] = [
  {
    header: 'Work order',
    id: 'no',
    cell: ({ row }) => (
      <Link className="font-medium underline" to={`/admin/work-orders/${row.original.id}`}>
        {row.original.workOrderNo} v{row.original.version}
      </Link>
    ),
  },
  { header: 'Client', id: 'company', cell: ({ row }) => row.original.companyName },
  {
    header: 'Job',
    id: 'job',
    cell: ({ row }) => (
      <Link className="underline" to={`/admin/jobs/${row.original.jobId}`}>
        {row.original.jobNo}
      </Link>
    ),
  },
  { header: 'Headcount', id: 'hc', cell: ({ row }) => row.original.totalHeadcount },
  {
    header: 'Period',
    id: 'p',
    cell: ({ row }) => `${row.original.terms.contractStart} – ${row.original.terms.contractEnd}`,
  },
  { header: 'Status', id: 'st', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
];

export function WorkOrdersPage() {
  const { page, pageSize, filters, setPage, setFilter } = useListParams(['status'] as const);
  const list = useAdminWorkOrders({ page, pageSize, ...filters });
  return (
    <>
      <PageHeader
        title="Work orders"
        description="Commercial records that allow deployment once the client signs them."
      />
      <DataTable
        columns={workOrderColumns}
        data={list.data?.items}
        meta={list.data?.meta}
        isLoading={list.isLoading}
        onPageChange={setPage}
        emptyTitle="No work orders"
        toolbar={
          <Select
            value={filters.status ?? ''}
            onChange={(e) => setFilter('status', e.target.value || undefined)}
            className="sm:w-56"
            aria-label="Status"
          >
            <option value="">All statuses</option>
            {WORK_ORDER_STATUSES.map((s) => (
              <option key={s} value={s}>
                {humanize(s)}
              </option>
            ))}
          </Select>
        }
      />
    </>
  );
}

export function WorkOrderPage() {
  const { id = '' } = useParams();
  const wo = useAdminWorkOrder(id);
  if (wo.isLoading) return <Skeleton className="h-96 w-full" />;
  if (!wo.data) return <EmptyState title="Work order not found" />;
  return (
    <>
      <BackLink to="/admin/work-orders">Work orders</BackLink>
      <PageHeader title={`${wo.data.workOrderNo} v${wo.data.version}`} description={wo.data.companyName} />
      {!wo.data.isLatest && (
        <Alert tone="info" className="mb-4">
          This version was superseded by an amendment.
        </Alert>
      )}
      <WorkOrderTerms wo={wo.data} actions={<WorkOrderActions wo={wo.data} />} />
    </>
  );
}

/* =============================================================== matching (5.2) */

function OverrideDialog({
  name,
  open,
  onOpenChange,
  onConfirm,
}: {
  name: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onConfirm: (justification: string) => Promise<unknown>;
}) {
  return (
    <ReasonDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Add ${name} despite the rule?`}
      label="Justification (recorded in the audit log)"
      minLength={10}
      confirmLabel="Override and add"
      onConfirm={onConfirm}
    />
  );
}

export function MatchingPanel({ job }: { job: JobView }) {
  const [positionId, setPositionId] = useState(job.positions[0]?.id ?? '');
  const runs = useMatchRuns(job.id);
  const latest = runs.data?.find((r) => r.positionId === positionId);
  const run = useMatchRun(latest?.id);
  const actions = useMatchingActions(job.id);
  const canRun = useCan('matching.run');
  const canInvite = useCan('invitation.send');
  const canOverride = useCan('matching.override');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [deadline, setDeadline] = useState('');
  const [overriding, setOverriding] = useState<{
    kind: 'PROFESSIONAL' | 'VENDOR';
    providerId: string;
    name: string;
  } | null>(null);
  const [result, setResult] = useState<string | null>(null);
  useEffect(() => setSelected(new Set()), [latest?.id]);

  const keyOf = (c: Pick<MatchCandidateView, 'kind' | 'providerId'>) => `${c.kind}:${c.providerId}`;
  const toggle = (c: MatchCandidateView) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(keyOf(c))) n.delete(keyOf(c));
      else n.add(keyOf(c));
      return n;
    });
  const r = run.data;
  const err = actions.run.error ?? actions.invite.error ?? actions.override.error;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <PositionPicker job={job} value={positionId} onChange={setPositionId} />
        {canRun && (
          <Button loading={actions.run.isPending} onClick={() => actions.run.mutate(positionId)}>
            {latest ? 'Run matching again' : 'Run matching'}
          </Button>
        )}
        {latest && (
          <span className="text-sm text-muted-foreground">
            Last run {formatDateTime(latest.runAt)} · {latest.candidateCount} candidates ·{' '}
            {latest.excludedCount} excluded
          </span>
        )}
      </div>
      <ActionError error={err} />
      {result && <Alert tone="success">{result}</Alert>}
      {!latest ? (
        <EmptyState
          title="No match run for this position"
          description="Run matching to rank verified providers near the site."
        />
      ) : !r ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <>
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <CardTitle>Ranked candidates</CardTitle>
              {canInvite && (
                <div className="flex flex-wrap items-center gap-2">
                  <Label htmlFor="deadline" className="text-xs">
                    Reply within (hours)
                  </Label>
                  <Input
                    id="deadline"
                    type="number"
                    min={1}
                    max={168}
                    placeholder="default"
                    value={deadline}
                    onChange={(e) => setDeadline(e.target.value)}
                    className="w-24"
                  />
                  <Button
                    size="sm"
                    disabled={selected.size === 0}
                    loading={actions.invite.isPending}
                    onClick={async () => {
                      try {
                        const res = await actions.invite.mutateAsync({
                          runId: r.id,
                          candidates: [...selected].map((k) => {
                            const [kind, providerId] = k.split(':') as ['PROFESSIONAL' | 'VENDOR', string];
                            return { kind, providerId };
                          }),
                          ...(deadline ? { deadlineHours: Number(deadline) } : {}),
                        });
                        setSelected(new Set());
                        setResult(
                          `${res.created.length} invitation(s) sent${res.skipped.length ? `, ${res.skipped.length} skipped (${res.skipped.map((s) => s.reason).join(' ')})` : ''}.`,
                        );
                      } catch {
                        // shown by <ActionError>
                      }
                    }}
                  >
                    <Send className="size-4" aria-hidden /> Invite selected ({selected.size})
                  </Button>
                </div>
              )}
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {r.candidates.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No eligible providers. Check the exclusions below.
                </p>
              ) : (
                <Table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                      <th className="w-8 py-2" />
                      <th className="py-2 pr-3">#</th>
                      <th className="py-2 pr-3">Provider</th>
                      <th className="py-2 pr-3">Distance</th>
                      <th className="py-2 pr-3">Experience / workers</th>
                      <th className="py-2 pr-3">Score</th>
                      <th className="py-2">Invitation</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.candidates.map((c) => (
                      <tr key={keyOf(c)} className="border-b align-top last:border-0">
                        <td className="py-2">
                          {canInvite && !c.invitation && (
                            <Checkbox
                              aria-label={`Select ${c.name}`}
                              checked={selected.has(keyOf(c))}
                              onChange={() => toggle(c)}
                            />
                          )}
                        </td>
                        <td className="py-2 pr-3 tabular-nums">{c.rank}</td>
                        <td className="py-2 pr-3">
                          <div className="font-medium">{c.name}</div>
                          <div className="text-xs text-muted-foreground">
                            {c.kind === 'VENDOR' ? 'Vendor' : 'Professional'}
                            {c.overridden && ` · override: ${c.overridden.justification}`}
                          </div>
                        </td>
                        <td className="py-2 pr-3 tabular-nums">{c.distanceKm} km</td>
                        <td className="py-2 pr-3">
                          {c.kind === 'VENDOR'
                            ? `${c.eligibleWorkerCount ?? 0} eligible worker(s)`
                            : `${c.experienceYears ?? 0} yrs`}
                        </td>
                        <td className="py-2 pr-3">
                          <ScoreBreakdownDetail score={c.score} breakdown={c.breakdown} />
                        </td>
                        <td className="py-2">
                          {c.invitation ? <StatusBadge status={c.invitation.status} /> : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              )}
            </CardContent>
          </Card>
          {r.excluded.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Excluded ({r.excludedCount})</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="divide-y text-sm">
                  {r.excluded.map((e) => (
                    <li
                      key={`${e.kind}:${e.providerId}`}
                      className="flex flex-wrap items-center justify-between gap-2 py-2"
                    >
                      <span>
                        <span className="font-medium">{e.name}</span>{' '}
                        <span className="text-muted-foreground">
                          {e.distanceKm !== undefined ? `${e.distanceKm} km · ` : ''}
                          {e.reasons.map(humanize).join(', ')}
                        </span>
                      </span>
                      {canOverride && e.overridable && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setOverriding({ kind: e.kind, providerId: e.providerId, name: e.name })
                          }
                        >
                          Override
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
        </>
      )}
      {overriding && r && (
        <OverrideDialog
          name={overriding.name}
          open
          onOpenChange={(o) => !o && setOverriding(null)}
          onConfirm={(justification) =>
            actions.override.mutateAsync({
              runId: r.id,
              input: { kind: overriding.kind, providerId: overriding.providerId, justification },
            })
          }
        />
      )}
    </div>
  );
}

/* =============================================================== invitations (5.3) */

function responseSummary(i: InvitationView): string {
  const r = i.latestResponse;
  if (!r) return '—';
  if (r.decision === 'DECLINED') return `Declined${r.declineReason ? `: ${r.declineReason}` : ''}`;
  const parts = [`Interested (v${r.responseVersion})`];
  if (r.offeredHeadcount) parts.push(`${r.offeredHeadcount} worker(s) offered`);
  if (!r.fullPeriod) parts.push(`${r.availableDates?.length ?? 0} day(s) only`);
  if (r.availabilitySnapshot.conflicts.length)
    parts.push(`${r.availabilitySnapshot.conflicts.length} conflict(s)`);
  return parts.join(' · ');
}

export function InvitationsPanel({ job }: { job: JobView }) {
  const list = useJobInvitations(job.id);
  const withdraw = useWithdrawInvitation();
  const canWithdraw = useCan('invitation.send');
  const [target, setTarget] = useState<InvitationView | null>(null);
  if (list.isLoading) return <Skeleton className="h-48 w-full" />;
  const items = list.data?.items ?? [];
  if (items.length === 0)
    return (
      <EmptyState
        icon={Send}
        title="No invitations yet"
        description="Invite candidates from the Matching tab."
      />
    );
  return (
    <Card>
      <CardContent className="overflow-x-auto pt-6">
        <ActionError error={withdraw.error} />
        <Table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs uppercase text-muted-foreground">
              <th className="py-2 pr-3">Provider</th>
              <th className="py-2 pr-3">Position</th>
              <th className="py-2 pr-3">Status</th>
              <th className="py-2 pr-3">Response</th>
              <th className="py-2 pr-3">Deadline</th>
              <th className="py-2" />
            </tr>
          </thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.id} className="border-b align-top last:border-0">
                <td className="py-2 pr-3">
                  <div className="font-medium">{i.recipient.name}</div>
                  <div className="text-xs text-muted-foreground">{humanize(i.recipient.kind)}</div>
                </td>
                <td className="py-2 pr-3">{i.positionTitle}</td>
                <td className="py-2 pr-3">
                  <StatusBadge status={i.status} />
                  {i.lockedByProposal && (
                    <div className="text-xs text-muted-foreground">Locked by approval</div>
                  )}
                </td>
                <td className="py-2 pr-3">
                  {responseSummary(i)}
                  {i.responses && i.responses.length > 1 && (
                    <details className="text-xs text-muted-foreground">
                      <summary className="cursor-pointer">History ({i.responses.length})</summary>
                      <ol>
                        {i.responses.map((r) => (
                          <li key={r.responseVersion}>
                            v{r.responseVersion} {formatDateTime(r.at)}: {humanize(r.decision)}
                          </li>
                        ))}
                      </ol>
                    </details>
                  )}
                </td>
                <td className="py-2 pr-3">{formatDateTime(i.deadlineAt)}</td>
                <td className="py-2 text-right">
                  {canWithdraw &&
                    !i.lockedByProposal &&
                    ['SENT', 'VIEWED', 'RESPONDED_INTERESTED', 'RESPONDED_DECLINED'].includes(i.status) && (
                      <Button size="sm" variant="ghost" onClick={() => setTarget(i)}>
                        Withdraw
                      </Button>
                    )}
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      </CardContent>
      <ReasonDialog
        open={!!target}
        onOpenChange={(o) => !o && setTarget(null)}
        title={`Withdraw the invitation to ${target?.recipient.name ?? ''}?`}
        confirmLabel="Withdraw"
        onConfirm={(reason) => withdraw.mutateAsync({ id: target?.id ?? '', reason })}
      />
    </Card>
  );
}

/* =============================================================== proposals (5.4) */

/** Choosing lines from interested responses (stage 6/7). Vendors: pick named workers. */
function ProposalBuilder({ job, positionId }: { job: JobView; positionId: string }) {
  const cands = useAllocationCandidates(job.id, positionId);
  const { create } = useProposalActions();
  const navigate = useNavigate();
  const [picked, setPicked] = useState<Map<string, { invitationId: string; workerId?: string }>>(new Map());
  const position = job.positions.find((p) => p.id === positionId);
  const toggle = (key: string, line: { invitationId: string; workerId?: string }) =>
    setPicked((m) => {
      const n = new Map(m);
      if (n.has(key)) n.delete(key);
      else n.set(key, line);
      return n;
    });
  if (cands.isLoading) return <Skeleton className="h-32 w-full" />;
  const list = cands.data ?? [];
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle>Interested candidates{position ? ` · ${position.available} open place(s)` : ''}</CardTitle>
        <Button
          size="sm"
          disabled={picked.size === 0}
          loading={create.isPending}
          onClick={() =>
            create
              .mutateAsync({ jobId: job.id, lines: [...picked.values()].map((l) => ({ positionId, ...l })) })
              .then((p) => navigate(`/admin/allocation-proposals/${p.id}`))
              .catch(() => undefined)
          }
        >
          Create draft proposal ({picked.size})
        </Button>
      </CardHeader>
      <CardContent>
        <ActionError error={create.error} />
        {list.length === 0 ? (
          <p className="text-sm text-muted-foreground">No interested responses yet for this position.</p>
        ) : (
          <ul className="divide-y">
            {list.map((c: AllocationCandidateView) => (
              <li key={c.invitationId} className="py-3">
                {c.kind === 'PROFESSIONAL' ? (
                  <label className="flex items-start gap-3">
                    <Checkbox
                      checked={picked.has(c.invitationId)}
                      onChange={() => toggle(c.invitationId, { invitationId: c.invitationId })}
                      aria-label={`Propose ${c.name}`}
                    />
                    <span>
                      <span className="font-medium">{c.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {c.latestResponse.fullPeriod
                          ? 'Whole period'
                          : `${c.latestResponse.availableDates?.length ?? 0} day(s)`}
                        {c.latestResponse.availabilitySnapshot.conflicts.length > 0 &&
                          ' · had conflicts when answering'}
                      </span>
                    </span>
                  </label>
                ) : (
                  <div>
                    <div className="font-medium">
                      {c.name}{' '}
                      <span className="text-xs text-muted-foreground">
                        vendor · {c.remainingHeadcount} place(s) left
                      </span>
                    </div>
                    <ul className="mt-2 grid gap-1 sm:grid-cols-2">
                      {c.workers?.map((w) => (
                        <li key={w.workerId}>
                          <label className="flex items-center gap-2 text-sm">
                            <Checkbox
                              disabled={!w.available}
                              checked={picked.has(`${c.invitationId}:${w.workerId}`)}
                              onChange={() =>
                                toggle(`${c.invitationId}:${w.workerId}`, {
                                  invitationId: c.invitationId,
                                  workerId: w.workerId,
                                })
                              }
                              aria-label={`Propose ${w.name}`}
                            />
                            {w.name}
                            {w.proposed && <span className="text-xs text-success">(named by vendor)</span>}
                            {!w.available && (
                              <span className="text-xs text-muted-foreground">({w.reason})</span>
                            )}
                          </label>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

const proposalColumns: ColumnDef<ProposalView, unknown>[] = [
  {
    header: 'Proposal',
    id: 'no',
    cell: ({ row }) => (
      <Link className="font-medium underline" to={`/admin/allocation-proposals/${row.original.id}`}>
        {row.original.proposalNo}
      </Link>
    ),
  },
  {
    header: 'Job',
    id: 'job',
    cell: ({ row }) =>
      `${row.original.jobNo ?? ''} ${row.original.jobTitle ? `· ${row.original.jobTitle}` : ''}`,
  },
  { header: 'Type', id: 'type', cell: ({ row }) => humanize(row.original.type) },
  {
    header: 'Lines',
    id: 'lines',
    cell: ({ row }) =>
      `${row.original.summary.lines}${row.original.summary.blocking ? ` · ${row.original.summary.blocking} blocked` : ''}`,
  },
  { header: 'By', id: 'by', cell: ({ row }) => row.original.createdByName },
  {
    header: 'Submitted',
    id: 'sub',
    cell: ({ row }) => (row.original.submittedAt ? formatDateTime(row.original.submittedAt) : '—'),
  },
  { header: 'Status', id: 'st', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
];

export function ProposalsPanel({ job }: { job: JobView }) {
  const [positionId, setPositionId] = useState(job.positions[0]?.id ?? '');
  const canPropose = useCan('allocation.propose');
  const list = useProposals({ jobId: job.id, pageSize: 50 });
  return (
    <div className="space-y-4">
      <PositionPicker job={job} value={positionId} onChange={setPositionId} />
      {canPropose && <ProposalBuilder job={job} positionId={positionId} />}
      <DataTable
        columns={proposalColumns}
        data={list.data?.items}
        meta={list.data?.meta}
        isLoading={list.isLoading}
        onPageChange={() => undefined}
        emptyTitle="No proposals for this job"
      />
    </div>
  );
}

export function ProposalsQueuePage() {
  const { page, pageSize, filters, setPage, setFilter } = useListParams(['status'] as const);
  const status = filters.status ?? 'PENDING_APPROVAL';
  const list = useProposals({ page, pageSize, status: status === 'ALL' ? undefined : status });
  return (
    <>
      <PageHeader
        title="Allocation proposals"
        description="Approve or reject proposed staff. Approval creates confirmed assignments."
      />
      <DataTable
        columns={proposalColumns}
        data={list.data?.items}
        meta={list.data?.meta}
        isLoading={list.isLoading}
        onPageChange={setPage}
        emptyTitle={status === 'PENDING_APPROVAL' ? 'Nothing waiting for approval' : 'No proposals'}
        toolbar={
          <Select
            value={status}
            onChange={(e) => setFilter('status', e.target.value)}
            className="sm:w-56"
            aria-label="Status"
          >
            {PROPOSAL_STATUSES.map((s) => (
              <option key={s} value={s}>
                {humanize(s)}
              </option>
            ))}
            <option value="ALL">All</option>
          </Select>
        }
      />
    </>
  );
}

export function ProposalPage() {
  const { id = '' } = useParams();
  const proposal = useProposal(id);
  const actions = useProposalActions();
  const navigate = useNavigate();
  const canPropose = useCan('allocation.propose');
  const canApprove = useCan('allocation.approve');
  const [rejecting, setRejecting] = useState(false);
  const [approved, setApproved] = useState<string | null>(null);
  if (proposal.isLoading) return <Skeleton className="h-96 w-full" />;
  const p = proposal.data;
  if (!p) return <EmptyState title="Proposal not found" />;
  const err =
    actions.submit.error ??
    actions.approve.error ??
    actions.reject.error ??
    actions.cancel.error ??
    actions.clone.error ??
    actions.ack.error ??
    actions.validate.error;
  return (
    <>
      <BackLink to="/admin/allocation-proposals">Allocation proposals</BackLink>
      <PageHeader
        title={p.proposalNo}
        description={
          <>
            <Link className="underline" to={`/admin/jobs/${p.jobId}`}>
              {p.jobNo}
            </Link>{' '}
            · {humanize(p.type)} · by {p.createdByName}
          </>
        }
        actions={
          <>
            <StatusBadge status={p.status} />
            {(p.status === 'DRAFT' || p.status === 'PENDING_APPROVAL') && (
              <Button
                size="sm"
                variant="outline"
                loading={actions.validate.isPending}
                onClick={() => actions.validate.mutate(p.id)}
              >
                Re-check
              </Button>
            )}
            {canPropose && p.status === 'DRAFT' && (
              <Button
                size="sm"
                disabled={p.summary.blocking > 0 || p.summary.unacknowledgedWarnings > 0}
                loading={actions.submit.isPending}
                onClick={() => actions.submit.mutate(p.id)}
              >
                Submit for approval
              </Button>
            )}
            {canApprove && p.status === 'PENDING_APPROVAL' && (
              <>
                <Button
                  size="sm"
                  loading={actions.approve.isPending}
                  onClick={() =>
                    actions.approve
                      .mutateAsync(p.id)
                      .then((res) =>
                        setApproved(
                          `${res.assignmentIds.length} assignment(s) confirmed. Job is now ${humanize(res.job.status).toLowerCase()}.`,
                        ),
                      )
                      .catch(() => undefined)
                  }
                >
                  <UserCheck className="size-4" aria-hidden /> Approve
                </Button>
                <Button size="sm" variant="outline" onClick={() => setRejecting(true)}>
                  Reject
                </Button>
              </>
            )}
            {canPropose && (p.status === 'DRAFT' || p.status === 'PENDING_APPROVAL') && (
              <Button
                size="sm"
                variant="ghost"
                loading={actions.cancel.isPending}
                onClick={() => actions.cancel.mutate(p.id)}
              >
                Cancel
              </Button>
            )}
            {canPropose && p.type === 'STANDARD' && (p.status === 'REJECTED' || p.status === 'CANCELLED') && (
              <Button
                size="sm"
                variant="outline"
                loading={actions.clone.isPending}
                onClick={() =>
                  actions.clone
                    .mutateAsync(p.id)
                    .then((c) => navigate(`/admin/allocation-proposals/${c.id}`))
                    .catch(() => undefined)
                }
              >
                Clone into new draft
              </Button>
            )}
          </>
        }
      />
      <ActionError error={err} onReload={() => void proposal.refetch()} />
      {approved && (
        <Alert tone="success" className="mb-4">
          {approved}
        </Alert>
      )}
      {p.rejectionReason && (
        <Alert tone="warning" className="mb-4">
          Rejected: {p.rejectionReason}
        </Alert>
      )}
      {p.status === 'DRAFT' && p.summary.unacknowledgedWarnings > 0 && (
        <Alert tone="info" className="mb-4">
          Acknowledge each warning before submitting.
        </Alert>
      )}
      <Card>
        <CardContent className="overflow-x-auto pt-6">
          <Table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                <th className="py-2 pr-3">Line</th>
                <th className="py-2 pr-3">Person</th>
                <th className="py-2 pr-3">Position</th>
                <th className="py-2 pr-3">Schedule</th>
                <th className="py-2 pr-3">Pay</th>
                <th className="py-2">Checks</th>
              </tr>
            </thead>
            <tbody>
              {p.lines.map((l) => (
                <tr key={l.lineId} className="border-b align-top last:border-0">
                  <td className="py-2 pr-3">{l.lineId}</td>
                  <td className="py-2 pr-3">
                    <div className="font-medium">{l.name}</div>
                    <div className="text-xs text-muted-foreground">{humanize(l.assigneeKind)}</div>
                  </td>
                  <td className="py-2 pr-3">{l.positionTitle}</td>
                  <td className="py-2 pr-3 text-xs">{scheduleText(l.schedule)}</td>
                  <td className="py-2 pr-3 tabular-nums">
                    {l.payRatePaise !== undefined ? formatMoney(l.payRatePaise) : '—'}
                  </td>
                  <td className="py-2">
                    <ValidationList
                      validation={l.validation}
                      canAck={canPropose && p.status === 'DRAFT'}
                      onAck={(code) => actions.ack.mutate({ id: p.id, lineId: l.lineId, codes: [code] })}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </CardContent>
      </Card>
      {p.assignmentIds.length > 0 && (
        <p className="mt-4 text-sm text-muted-foreground">
          Created {p.assignmentIds.length} assignment(s)
          {p.approvedAt ? ` on ${formatDateTime(p.approvedAt)}` : ''}.
        </p>
      )}
      <ReasonDialog
        open={rejecting}
        onOpenChange={setRejecting}
        title={`Reject ${p.proposalNo}?`}
        confirmLabel="Reject"
        onConfirm={(reason) => actions.reject.mutateAsync({ id: p.id, reason })}
      />
    </>
  );
}

/* =============================================================== assignments (5.1) */

function ReplaceDialog({
  a,
  open,
  onOpenChange,
}: {
  a: AssignmentView;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const cands = useAllocationCandidates(a.jobId, a.positionId);
  const { replacement } = useProposalActions();
  const navigate = useNavigate();
  const [choice, setChoice] = useState('');
  const options = useMemo(
    () =>
      (cands.data ?? []).flatMap((c) =>
        c.kind === 'PROFESSIONAL'
          ? c.providerId === a.professionalId
            ? []
            : [{ value: c.invitationId, label: c.name }]
          : (c.workers ?? [])
              .filter((w) => w.available && w.workerId !== a.workerId)
              .map((w) => ({ value: `${c.invitationId}:${w.workerId}`, label: `${w.name} (${c.name})` })),
      ),
    [cands.data, a.professionalId, a.workerId],
  );
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Replace {a.assignee.name}</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          The replacement goes through proposal approval. When it is approved, this assignment becomes
          replaced and the person&apos;s time is released.
        </p>
        <ActionError error={replacement.error} />
        {options.length === 0 ? (
          <Alert tone="info">
            No other interested candidate for this position. Invite more from the Matching tab.
          </Alert>
        ) : (
          <Select value={choice} onChange={(e) => setChoice(e.target.value)} aria-label="Replacement">
            <option value="">Choose a person</option>
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button
            disabled={!choice}
            loading={replacement.isPending}
            onClick={() => {
              const [invitationId = '', workerId] = choice.split(':');
              replacement
                .mutateAsync({ assignmentId: a.id, invitationId, ...(workerId ? { workerId } : {}) })
                .then((p) => navigate(`/admin/allocation-proposals/${p.id}`))
                .catch(() => undefined);
            }}
          >
            Create replacement proposal
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AssignmentRowActions({ a }: { a: AssignmentView }) {
  const canManage = useCan('assignment.manage');
  const canPropose = useCan('allocation.propose');
  const actions = useAssignmentActions();
  const [cancelling, setCancelling] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const live = a.status === 'CONFIRMED' || a.status === 'ACTIVE';
  if (!live) return null;
  return (
    <div className="flex flex-wrap justify-end gap-1">
      {canPropose && (
        <Button size="sm" variant="outline" onClick={() => setReplacing(true)}>
          Replace
        </Button>
      )}
      {canManage && (
        <>
          <Button
            size="sm"
            variant="ghost"
            loading={actions.complete.isPending}
            onClick={() => actions.complete.mutate(a.id)}
          >
            Complete
          </Button>
          {a.status === 'CONFIRMED' && (
            <Button
              size="sm"
              variant="ghost"
              loading={actions.noShow.isPending}
              onClick={() => actions.noShow.mutate(a.id)}
            >
              No-show
            </Button>
          )}
          <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setCancelling(true)}>
            Cancel
          </Button>
        </>
      )}
      {(actions.complete.error ?? actions.noShow.error) ? (
        <ActionError error={actions.complete.error ?? actions.noShow.error} />
      ) : null}
      <ReasonDialog
        open={cancelling}
        onOpenChange={setCancelling}
        title={`Cancel ${a.assignmentNo}?`}
        confirmLabel="Cancel assignment"
        onConfirm={(reason) => actions.cancel.mutateAsync({ id: a.id, reason })}
      />
      {replacing && <ReplaceDialog a={a} open={replacing} onOpenChange={setReplacing} />}
    </div>
  );
}

const assignmentColumns = (withJob: boolean): ColumnDef<AssignmentView, unknown>[] => [
  {
    header: 'Assignment',
    id: 'no',
    cell: ({ row }) => (
      <div>
        <div className="font-medium">{row.original.assignmentNo}</div>
        {row.original.openChangeRequest && <div className="text-xs text-warning">Cancellation requested</div>}
      </div>
    ),
  },
  {
    header: 'Person',
    id: 'person',
    cell: ({ row }) => (
      <div>
        <div>{row.original.assignee.name}</div>
        <div className="text-xs text-muted-foreground">
          {row.original.vendorName ? `via ${row.original.vendorName}` : humanize(row.original.assigneeKind)}
        </div>
      </div>
    ),
  },
  ...(withJob
    ? [
        {
          header: 'Job',
          id: 'job',
          cell: ({ row }: { row: { original: AssignmentView } }) => (
            <Link className="underline" to={`/admin/jobs/${row.original.jobId}`}>
              {row.original.jobNo}
            </Link>
          ),
        } as ColumnDef<AssignmentView, unknown>,
      ]
    : []),
  { header: 'Position', id: 'pos', cell: ({ row }) => row.original.positionTitle },
  {
    header: 'Dates',
    id: 'dates',
    cell: ({ row }) =>
      `${formatDate(row.original.schedule.startDate)} – ${formatDate(row.original.schedule.endDate)}`,
  },
  { header: 'Status', id: 'st', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
  { header: '', id: 'actions', cell: ({ row }) => <AssignmentRowActions a={row.original} /> },
];

export function AssignmentsPanel({ job }: { job: JobView }) {
  const list = useAdminAssignments({ jobId: job.id, pageSize: 100 });
  return (
    <DataTable
      columns={assignmentColumns(false)}
      data={list.data?.items}
      meta={list.data?.meta}
      isLoading={list.isLoading}
      onPageChange={() => undefined}
      emptyTitle="No assignments yet"
      emptyDescription="Assignments are created only when an allocation proposal is approved."
    />
  );
}

function ChangeRequestsList() {
  const { page, pageSize, setPage } = useListParams([] as const);
  const list = useChangeRequests({ page, pageSize, status: 'OPEN' });
  const actions = useChangeRequestActions();
  const columns: ColumnDef<ChangeRequestView, unknown>[] = [
    {
      header: 'Assignment',
      id: 'a',
      cell: ({ row }) => `${row.original.assignmentNo ?? ''} · ${row.original.jobNo ?? ''}`,
    },
    { header: 'Person', id: 'p', cell: ({ row }) => row.original.assigneeName },
    { header: 'Reason', id: 'r', cell: ({ row }) => row.original.reason },
    { header: 'Requested', id: 'at', cell: ({ row }) => formatDateTime(row.original.createdAt) },
    {
      header: '',
      id: 'act',
      cell: ({ row }) => (
        <div className="flex justify-end gap-1">
          <Button
            size="sm"
            loading={actions.approve.isPending}
            onClick={() => actions.approve.mutate({ id: row.original.id })}
          >
            Approve cancellation
          </Button>
          <Button
            size="sm"
            variant="outline"
            loading={actions.reject.isPending}
            onClick={() => actions.reject.mutate({ id: row.original.id })}
          >
            Decline
          </Button>
        </div>
      ),
    },
  ];
  return (
    <>
      <ActionError error={actions.approve.error ?? actions.reject.error} />
      <DataTable
        columns={columns}
        data={list.data?.items}
        meta={list.data?.meta}
        isLoading={list.isLoading}
        onPageChange={setPage}
        emptyTitle="No open cancellation requests"
      />
    </>
  );
}

export function AssignmentsAdminPage() {
  const { page, pageSize, filters, setPage, setFilter } = useListParams(['status', 'view'] as const);
  const canManage = useCan('assignment.manage');
  const view = filters.view === 'requests' && canManage ? 'requests' : 'all';
  const list = useAdminAssignments(
    { page, pageSize, ...(filters.status ? { status: filters.status } : {}) },
    view === 'all',
  );
  return (
    <>
      <PageHeader
        title="Assignments"
        description="Confirmed deployments. Providers ask to cancel through a request that an admin decides."
        actions={
          canManage && (
            <div className="flex gap-1" role="tablist">
              <Button
                size="sm"
                variant={view === 'all' ? 'default' : 'outline'}
                onClick={() => setFilter('view', undefined)}
              >
                Assignments
              </Button>
              <Button
                size="sm"
                variant={view === 'requests' ? 'default' : 'outline'}
                onClick={() => setFilter('view', 'requests')}
              >
                Cancellation requests
              </Button>
            </div>
          )
        }
      />
      {view === 'requests' ? (
        <ChangeRequestsList />
      ) : (
        <DataTable
          columns={assignmentColumns(true)}
          data={list.data?.items}
          meta={list.data?.meta}
          isLoading={list.isLoading}
          onPageChange={setPage}
          emptyTitle="No assignments"
          toolbar={
            <Select
              value={filters.status ?? ''}
              onChange={(e) => setFilter('status', e.target.value || undefined)}
              className="sm:w-56"
              aria-label="Status"
            >
              <option value="">All statuses</option>
              {ASSIGNMENT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {humanize(s)}
                </option>
              ))}
            </Select>
          }
        />
      )}
    </>
  );
}

/** Job workspace tabs delivered in Phase 5 (rendered by AdminJobPage). */
export function JobAllocationTab({ tab, job }: { tab: string; job: JobView }) {
  switch (tab) {
    case 'workOrder':
      return <WorkOrderPanel job={job} />;
    case 'matching':
      return <MatchingPanel job={job} />;
    case 'invitations':
      return <InvitationsPanel job={job} />;
    case 'proposals':
      return <ProposalsPanel job={job} />;
    case 'assignments':
      return <AssignmentsPanel job={job} />;
    default:
      return null;
  }
}

import type { ColumnDef } from '@tanstack/react-table';
import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  COMPLAINT_OUTCOMES,
  COMPLAINT_SEVERITIES,
  COMPLAINT_STATUSES,
  LEAVE_STATUSES,
  type AttendanceView,
  type ComplaintOutcome,
  type ComplaintView,
  type JobView,
  type LeaveView,
} from '@bijliwala/contracts';
import { useCan } from '@/app/auth';
import { DataTable, useListParams } from '@/components/data-table/data-table';
import { ConfirmDialog } from '@/components/layout/confirm-dialog';
import { EmptyState, PageHeader, StatusBadge } from '@/components/layout/page-parts';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Select,
  Skeleton,
  Table,
  Textarea,
} from '@/components/ui/primitives';
import { ActionError } from '@/features/allocation/components';
import {
  useAdminAttendance,
  useAdminLeave,
  useAttendanceSummary,
  useComplaint,
  useComplaintActions,
  useComplaints,
  useCorrectAttendance,
  useLeaveDecision,
} from '@/features/execution/api';
import {
  ComplaintThread,
  DailyOpsBoard,
  minutesLabel,
  SlaBadge,
  timeOf,
  todayIst,
} from '@/features/execution/components';
import { formatDate, formatDateTime, humanize } from '@/lib/format';

/* =============================================================== complaints (FR-CMPL-02/03) */

const columns: ColumnDef<ComplaintView, unknown>[] = [
  {
    header: 'Complaint',
    id: 'no',
    cell: ({ row }) => (
      <Link className="font-medium underline" to={`/admin/complaints/${row.original.id}`}>
        {row.original.complaintNo}
      </Link>
    ),
  },
  {
    header: 'Subject',
    id: 's',
    cell: ({ row }) => (
      <div>
        <div>{row.original.subject}</div>
        <div className="text-xs text-muted-foreground">
          {humanize(row.original.category)} · {row.original.ref.label}
          {row.original.againstParty?.name ? ` · against ${row.original.againstParty.name}` : ''}
        </div>
      </div>
    ),
  },
  {
    header: 'Raised by',
    id: 'by',
    cell: ({ row }) => `${row.original.raisedBy.name ?? ''} (${humanize(row.original.raisedBy.userType)})`,
  },
  { header: 'Severity', id: 'sev', cell: ({ row }) => <StatusBadge status={row.original.severity} /> },
  { header: 'SLA', id: 'sla', cell: ({ row }) => <SlaBadge c={row.original} /> },
  { header: 'Owner', id: 'own', cell: ({ row }) => row.original.assignedTo?.name ?? '—' },
  { header: 'Status', id: 'st', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
];

export function ComplaintsQueuePage() {
  const { page, pageSize, filters, setPage, setFilter } = useListParams([
    'status',
    'severity',
    'slaBreached',
    'assignedToMe',
  ] as const);
  const list = useComplaints({ page, pageSize, ...filters }, true);
  return (
    <>
      <PageHeader
        title="Complaints"
        description="Ordered by SLA due time. Breached complaints escalate automatically."
      />
      <DataTable
        columns={columns}
        data={list.data?.items}
        meta={list.data?.meta}
        isLoading={list.isLoading}
        onPageChange={setPage}
        emptyTitle="No complaints"
        toolbar={
          <>
            <Select
              value={filters.status ?? ''}
              onChange={(e) => setFilter('status', e.target.value || undefined)}
              className="sm:w-44"
              aria-label="Status"
            >
              <option value="">All statuses</option>
              {COMPLAINT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {humanize(s)}
                </option>
              ))}
            </Select>
            <Select
              value={filters.severity ?? ''}
              onChange={(e) => setFilter('severity', e.target.value || undefined)}
              className="sm:w-40"
              aria-label="Severity"
            >
              <option value="">Any severity</option>
              {COMPLAINT_SEVERITIES.map((s) => (
                <option key={s} value={s}>
                  {humanize(s)}
                </option>
              ))}
            </Select>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={filters.slaBreached === 'true'}
                onChange={(e) => setFilter('slaBreached', e.target.checked ? 'true' : undefined)}
              />
              SLA breached
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={filters.assignedToMe === 'true'}
                onChange={(e) => setFilter('assignedToMe', e.target.checked ? 'true' : undefined)}
              />
              Mine
            </label>
          </>
        }
      />
    </>
  );
}

export function AdminComplaintPage() {
  const { id = '' } = useParams();
  const complaint = useComplaint(id, true);
  const actions = useComplaintActions(true);
  const [resolving, setResolving] = useState(false);
  const [outcome, setOutcome] = useState<ComplaintOutcome>('VALID');
  const [note, setNote] = useState('');
  if (complaint.isLoading) return <Skeleton className="h-64 w-full" />;
  const c = complaint.data;
  if (!c) return <EmptyState title="Complaint not found" />;
  const err = actions.start.error ?? actions.resolve.error ?? actions.close.error;
  return (
    <>
      <Link
        to="/admin/complaints"
        className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden /> Complaints
      </Link>
      <PageHeader
        title={c.subject}
        description={
          <>
            {c.complaintNo} · {humanize(c.category)} · about {c.ref.label}
            {c.jobId && (
              <>
                {' · '}
                <Link className="underline" to={`/admin/jobs/${c.jobId}`}>
                  {c.jobNo}
                </Link>
              </>
            )}
          </>
        }
        actions={
          <>
            <StatusBadge status={c.severity} />
            <StatusBadge status={c.status} />
            {(c.status === 'OPEN' || c.status === 'REOPENED') && (
              <Button
                size="sm"
                variant="outline"
                loading={actions.start.isPending}
                onClick={() => actions.start.mutate(c.id)}
              >
                Start work
              </Button>
            )}
            {['OPEN', 'IN_PROGRESS', 'REOPENED'].includes(c.status) && (
              <Button size="sm" onClick={() => setResolving(true)}>
                Resolve
              </Button>
            )}
            {c.status === 'RESOLVED' && (
              <Button
                size="sm"
                variant="outline"
                loading={actions.close.isPending}
                onClick={() => actions.close.mutate(c.id)}
              >
                Close
              </Button>
            )}
          </>
        }
      />
      <ActionError error={err} onReload={() => void complaint.refetch()} />
      <Card className="mb-4">
        <CardContent className="grid gap-3 pt-6 text-sm sm:grid-cols-4">
          <div>
            <div className="text-xs text-muted-foreground">Raised by</div>
            {c.raisedBy.name} ({humanize(c.raisedBy.userType)})
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Against</div>
            {c.againstParty ? `${c.againstParty.name ?? ''} (${humanize(c.againstParty.type)})` : '—'}
          </div>
          <div>
            <div className="text-xs text-muted-foreground">SLA due</div>
            {formatDateTime(c.slaDueAt)} <SlaBadge c={c} />
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Owner</div>
            {c.assignedTo?.name ?? 'Unassigned'}
          </div>
        </CardContent>
      </Card>
      <ComplaintThread c={c} admin />
      <ConfirmDialog
        open={resolving}
        onOpenChange={setResolving}
        title={`Resolve ${c.complaintNo}`}
        description="A valid complaint against a provider lowers their performance score."
        confirmLabel="Resolve"
        onConfirm={async () => {
          if (note.trim().length < 5) return;
          await actions.resolve.mutateAsync({ id: c.id, outcome, note: note.trim() });
          setResolving(false);
        }}
      >
        <Label htmlFor="outcome">Outcome</Label>
        <Select id="outcome" value={outcome} onChange={(e) => setOutcome(e.target.value as ComplaintOutcome)}>
          {COMPLAINT_OUTCOMES.map((o) => (
            <option key={o} value={o}>
              {humanize(o)}
            </option>
          ))}
        </Select>
        <Label htmlFor="resolution-note" className="mt-2">
          Resolution note
        </Label>
        <Textarea id="resolution-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
      </ConfirmDialog>
    </>
  );
}

/* =============================================================== attendance (FR-ATT-05) */

function toLocalInput(iso: string | undefined): string {
  if (!iso) return '';
  const d = new Date(new Date(iso).getTime() + 330 * 60_000);
  return d.toISOString().slice(0, 16);
}
const fromLocalInput = (v: string) => new Date(`${v}:00+05:30`).toISOString();

function CorrectDialog({ r, onClose }: { r: AttendanceView; onClose: () => void }) {
  const correct = useCorrectAttendance();
  const [inAt, setInAt] = useState(toLocalInput(r.correctionRequest?.checkInAt ?? r.checkIn?.at));
  const [outAt, setOutAt] = useState(toLocalInput(r.correctionRequest?.checkOutAt ?? r.checkOut?.at));
  const [reason, setReason] = useState('');
  return (
    <ConfirmDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`Correct ${r.personName ?? ''} on ${formatDate(r.date)}`}
      description={r.correctionRequest ? `Requested: ${r.correctionRequest.reason}` : undefined}
      confirmLabel="Save correction"
      onConfirm={async () => {
        if (reason.trim().length < 5) return;
        await correct.mutateAsync({
          id: r.id,
          input: {
            checkInAt: inAt ? fromLocalInput(inAt) : null,
            checkOutAt: outAt ? fromLocalInput(outAt) : null,
            reason: reason.trim(),
          },
        });
        onClose();
      }}
    >
      <ActionError error={correct.error} />
      <Label htmlFor="c-in">Check-in (IST)</Label>
      <Input id="c-in" type="datetime-local" value={inAt} onChange={(e) => setInAt(e.target.value)} />
      <Label htmlFor="c-out" className="mt-2">
        Check-out (IST)
      </Label>
      <Input id="c-out" type="datetime-local" value={outAt} onChange={(e) => setOutAt(e.target.value)} />
      <Label htmlFor="c-reason" className="mt-2">
        Reason (audited)
      </Label>
      <Textarea id="c-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
    </ConfirmDialog>
  );
}

export function AttendanceAdminPage() {
  const { page, pageSize, filters, setPage, setFilter } = useListParams([
    'from',
    'to',
    'correctionRequested',
    'noShow',
  ] as const);
  const list = useAdminAttendance({ page, pageSize, ...filters });
  const canCorrect = useCan('attendance.correct');
  const [editing, setEditing] = useState<AttendanceView | null>(null);
  const cols: ColumnDef<AttendanceView, unknown>[] = [
    { header: 'Date', id: 'd', cell: ({ row }) => formatDate(row.original.date) },
    {
      header: 'Person',
      id: 'p',
      cell: ({ row }) => (
        <div>
          <div>{row.original.personName}</div>
          <div className="text-xs text-muted-foreground">
            {row.original.assignmentNo} · {row.original.jobNo}
          </div>
        </div>
      ),
    },
    {
      header: 'In',
      id: 'in',
      cell: ({ row }) => (
        <div>
          {row.original.noShow && !row.original.checkIn ? 'Absent' : timeOf(row.original.checkIn?.at)}
          <div className="text-xs text-muted-foreground">
            {row.original.checkIn ? humanize(row.original.checkIn.method) : ''}
            {row.original.late ? ' · late' : ''}
            {row.original.checkIn?.outsideGeofence
              ? ` · ${row.original.checkIn.distanceM ?? '?'} m away`
              : ''}
          </div>
        </div>
      ),
    },
    { header: 'Out', id: 'out', cell: ({ row }) => timeOf(row.original.checkOut?.at) },
    { header: 'Worked', id: 'w', cell: ({ row }) => minutesLabel(row.original.workedMinutes) },
    {
      header: 'Company',
      id: 'rev',
      cell: ({ row }) =>
        row.original.companyReview ? <StatusBadge status={row.original.companyReview.status} /> : '—',
    },
    {
      header: '',
      id: 'act',
      cell: ({ row }) =>
        canCorrect && (
          <Button
            size="sm"
            variant={row.original.correctionRequest?.status === 'OPEN' ? 'default' : 'ghost'}
            onClick={() => setEditing(row.original)}
          >
            {row.original.correctionRequest?.status === 'OPEN' ? 'Review request' : 'Correct'}
          </Button>
        ),
    },
  ];
  return (
    <>
      <PageHeader
        title="Attendance"
        description="All check-ins. Corrections need a reason and are kept on the record."
      />
      <DataTable
        columns={cols}
        data={list.data?.items}
        meta={list.data?.meta}
        isLoading={list.isLoading}
        onPageChange={setPage}
        emptyTitle="No attendance records"
        toolbar={
          <>
            <Input
              type="date"
              aria-label="From"
              value={filters.from ?? ''}
              onChange={(e) => setFilter('from', e.target.value || undefined)}
              className="sm:w-40"
            />
            <Input
              type="date"
              aria-label="To"
              value={filters.to ?? ''}
              onChange={(e) => setFilter('to', e.target.value || undefined)}
              className="sm:w-40"
            />
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={filters.correctionRequested === 'true'}
                onChange={(e) => setFilter('correctionRequested', e.target.checked ? 'true' : undefined)}
              />
              Correction requests
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={filters.noShow === 'true'}
                onChange={(e) => setFilter('noShow', e.target.checked ? 'true' : undefined)}
              />
              No-shows
            </label>
          </>
        }
      />
      {editing && <CorrectDialog r={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

/* =============================================================== leave */

export function LeaveQueuePage() {
  const { page, pageSize, filters, setPage, setFilter } = useListParams(['status'] as const);
  const status = filters.status ?? 'PENDING';
  const list = useAdminLeave({ page, pageSize, status });
  const decide = useLeaveDecision();
  const cols: ColumnDef<LeaveView, unknown>[] = [
    { header: 'Person', id: 'p', cell: ({ row }) => row.original.personName },
    {
      header: 'Dates',
      id: 'd',
      cell: ({ row }) => `${formatDate(row.original.from)} – ${formatDate(row.original.to)}`,
    },
    { header: 'Type', id: 't', cell: ({ row }) => humanize(row.original.type) },
    { header: 'Reason', id: 'r', cell: ({ row }) => row.original.reason },
    {
      header: 'Clashes',
      id: 'c',
      cell: ({ row }) =>
        row.original.conflicts?.length ? (
          <span className="text-warning">
            {row.original.conflicts.map((x) => `${x.assignmentNo} (${x.jobNo})`).join(', ')}
          </span>
        ) : (
          '—'
        ),
    },
    { header: 'Status', id: 's', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      header: '',
      id: 'a',
      cell: ({ row }) =>
        row.original.status === 'PENDING' && (
          <div className="flex justify-end gap-1">
            <Button
              size="sm"
              loading={decide.isPending}
              onClick={() => decide.mutate({ id: row.original.id, decision: 'approve' })}
            >
              Approve
            </Button>
            <Button
              size="sm"
              variant="outline"
              loading={decide.isPending}
              onClick={() => decide.mutate({ id: row.original.id, decision: 'reject' })}
            >
              Reject
            </Button>
          </div>
        ),
    },
  ];
  return (
    <>
      <PageHeader
        title="Leave requests"
        description="Approving leave blocks the person from new work on those days. Replace them on any clashing assignment."
      />
      <ActionError error={decide.error} />
      <DataTable
        columns={cols}
        data={list.data?.items}
        meta={list.data?.meta}
        isLoading={list.isLoading}
        onPageChange={setPage}
        emptyTitle="No leave requests"
        toolbar={
          <Select
            value={status}
            onChange={(e) => setFilter('status', e.target.value)}
            className="sm:w-48"
            aria-label="Status"
          >
            {LEAVE_STATUSES.map((s) => (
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

/* =============================================================== job attendance tab */

function addDaysIso(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function JobAttendanceTab({ job }: { job: JobView }) {
  const today = todayIst();
  const [from, setFrom] = useState(
    job.schedule.startDate < today ? addDaysIso(today, -6) : job.schedule.startDate,
  );
  const [to, setTo] = useState(today < job.schedule.endDate ? today : job.schedule.endDate);
  const summary = useAttendanceSummary(job.id, from, to);
  return (
    <div className="space-y-6">
      <DailyOpsBoard jobId={job.id} admin />
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-end justify-between gap-2">
          <CardTitle>Summary</CardTitle>
          <div className="flex gap-2">
            <Input
              type="date"
              aria-label="Summary from"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
            <Input type="date" aria-label="Summary to" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {summary.isLoading || !summary.data ? (
            <Skeleton className="h-24 w-full" />
          ) : (
            <Table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                  <th className="py-2 pr-3">Person</th>
                  <th className="py-2 pr-3 text-right">Scheduled</th>
                  <th className="py-2 pr-3 text-right">Present</th>
                  <th className="py-2 pr-3 text-right">Confirmed</th>
                  <th className="py-2 pr-3 text-right">Disputed</th>
                  <th className="py-2 pr-3 text-right">No-show</th>
                  <th className="py-2 pr-3 text-right">Hours</th>
                  <th className="py-2 text-right">Overtime</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ...summary.data.rows,
                  { ...summary.data.totals, assignmentId: 'total', assignmentNo: '', personName: 'Total' },
                ].map((r) => (
                  <tr
                    key={r.assignmentId}
                    className={r.assignmentId === 'total' ? 'font-semibold' : 'border-b'}
                  >
                    <td className="py-2 pr-3">{r.personName}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{r.scheduledDays}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{r.presentDays}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{r.confirmedDays}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{r.disputedDays}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{r.noShowDays}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{minutesLabel(r.workedMinutes)}</td>
                    <td className="py-2 text-right tabular-nums">{minutesLabel(r.overtimeMinutes)}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

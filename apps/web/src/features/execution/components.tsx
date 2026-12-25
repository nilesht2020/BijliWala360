import type { ColumnDef } from '@tanstack/react-table';
import { AlertTriangle, ArrowLeft, Clock, MessageSquare, QrCode } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  COMPLAINT_CATEGORIES,
  COMPLAINT_SEVERITIES,
  COMPLAINT_STATUSES,
  type ComplaintCategory,
  type ComplaintRefType,
  type ComplaintSeverity,
  type ComplaintView,
  type DailyOpsRow,
} from '@bijliwala/contracts';
import { DataTable, useListParams } from '@/components/data-table/data-table';
import { EmptyState, PageHeader, StatusBadge } from '@/components/layout/page-parts';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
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
import { ActionError, ReasonDialog } from '@/features/allocation/components';
import { formatShift } from '@/features/demand/components';
import { formatDateTime, humanize } from '@/lib/format';
import {
  useAttendanceReview,
  useComplaint,
  useComplaintActions,
  useComplaints,
  useDailyOps,
  useSiteCode,
} from './api';

export function minutesLabel(m: number | undefined): string {
  if (m === undefined) return '—';
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}

export function timeOf(iso: string | undefined): string {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}

export function todayIst(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

/** Time left until an SLA deadline, or how long ago it passed. */
export function SlaBadge({
  c,
}: {
  c: Pick<ComplaintView, 'slaDueAt' | 'slaBreached' | 'status' | 'escalationLevel'>;
}) {
  if (!['OPEN', 'IN_PROGRESS', 'REOPENED'].includes(c.status)) return null;
  const ms = new Date(c.slaDueAt).getTime() - Date.now();
  const hours = Math.round(Math.abs(ms) / 3_600_000);
  return (
    <span
      className={
        c.slaBreached
          ? 'inline-flex items-center gap-1 text-xs text-destructive'
          : 'inline-flex items-center gap-1 text-xs text-muted-foreground'
      }
    >
      {c.slaBreached ? (
        <AlertTriangle className="size-3" aria-hidden />
      ) : (
        <Clock className="size-3" aria-hidden />
      )}
      {ms >= 0 ? `${hours}h left` : `overdue ${hours}h`}
      {c.escalationLevel > 0 && ` · escalated ×${c.escalationLevel}`}
    </span>
  );
}

/* ================================================================ complaints */

const complaintColumns = (base: string, admin: boolean): ColumnDef<ComplaintView, unknown>[] => [
  {
    header: 'Complaint',
    id: 'no',
    cell: ({ row }) => (
      <Link className="font-medium underline" to={`${base}/${row.original.id}`}>
        {row.original.complaintNo}
      </Link>
    ),
  },
  { header: 'Subject', id: 'subject', cell: ({ row }) => row.original.subject },
  {
    header: 'About',
    id: 'ref',
    cell: ({ row }) => row.original.ref.label ?? humanize(row.original.ref.type),
  },
  { header: 'Severity', id: 'sev', cell: ({ row }) => <StatusBadge status={row.original.severity} /> },
  ...(admin
    ? [
        {
          header: 'SLA',
          id: 'sla',
          cell: ({ row }: { row: { original: ComplaintView } }) => <SlaBadge c={row.original} />,
        } as ColumnDef<ComplaintView, unknown>,
      ]
    : []),
  { header: 'Raised', id: 'at', cell: ({ row }) => formatDateTime(row.original.createdAt) },
  { header: 'Status', id: 'st', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
];

/** "My complaints" for the company and provider portals. */
export function ComplaintsListPage({ base }: { base: string }) {
  const { page, pageSize, filters, setPage, setFilter } = useListParams(['status'] as const);
  const list = useComplaints({ page, pageSize, ...filters });
  return (
    <>
      <PageHeader
        title="Complaints"
        description="Raise an issue about a job, an assignment or a day's attendance."
      />
      <DataTable
        columns={complaintColumns(base, false)}
        data={list.data?.items}
        meta={list.data?.meta}
        isLoading={list.isLoading}
        onPageChange={setPage}
        emptyTitle="No complaints"
        emptyDescription="Open an assignment to raise one about it."
        renderMobileCard={(c) => (
          <Link to={`${base}/${c.id}`} className="block">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">{c.subject}</span>
              <StatusBadge status={c.status} />
            </div>
            <div className="text-xs text-muted-foreground">
              {c.complaintNo} · {c.ref.label}
            </div>
          </Link>
        )}
        toolbar={
          <Select
            value={filters.status ?? ''}
            onChange={(e) => setFilter('status', e.target.value || undefined)}
            className="sm:w-48"
            aria-label="Status"
          >
            <option value="">All statuses</option>
            {COMPLAINT_STATUSES.map((s) => (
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

/** Raise a complaint about `?type=ASSIGNMENT|JOB|ATTENDANCE&id=…&label=…`. */
export function NewComplaintPage({ base, admin = false }: { base: string; admin?: boolean }) {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { raise } = useComplaintActions(admin);
  const type = (params.get('type') ?? 'ASSIGNMENT') as ComplaintRefType;
  const id = params.get('id') ?? '';
  const [category, setCategory] = useState<ComplaintCategory>('OTHER');
  const [severity, setSeverity] = useState<ComplaintSeverity>('MEDIUM');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  if (!id)
    return (
      <EmptyState
        title="Choose what the complaint is about"
        description="Open an assignment or job and use “Raise a complaint”."
      />
    );
  const valid = subject.trim().length >= 5 && description.trim().length >= 10;
  return (
    <>
      <Link
        to={base}
        className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden /> Complaints
      </Link>
      <PageHeader
        title="Raise a complaint"
        description={`About ${humanize(type).toLowerCase()} ${params.get('label') ?? ''}`}
      />
      <Card>
        <CardContent className="space-y-3 pt-6">
          <ActionError error={raise.error} />
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="category">Category</Label>
              <Select
                id="category"
                value={category}
                onChange={(e) => setCategory(e.target.value as ComplaintCategory)}
              >
                {COMPLAINT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {humanize(c)}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="severity">Severity</Label>
              <Select
                id="severity"
                value={severity}
                onChange={(e) => setSeverity(e.target.value as ComplaintSeverity)}
              >
                {COMPLAINT_SEVERITIES.map((s) => (
                  <option key={s} value={s}>
                    {humanize(s)}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div>
            <Label htmlFor="subject">Subject</Label>
            <Input
              id="subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              maxLength={150}
            />
          </div>
          <div>
            <Label htmlFor="description">What happened?</Label>
            <Textarea
              id="description"
              rows={5}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <Button
            disabled={!valid}
            loading={raise.isPending}
            onClick={() =>
              raise
                .mutateAsync({
                  ref: { type, id },
                  category,
                  severity,
                  subject: subject.trim(),
                  description: description.trim(),
                })
                .then((c) => navigate(`${base}/${c.id}`))
                .catch(() => undefined)
            }
          >
            Submit complaint
          </Button>
        </CardContent>
      </Card>
    </>
  );
}

export function ComplaintThread({ c, admin }: { c: ComplaintView; admin: boolean }) {
  const actions = useComplaintActions(admin);
  const [text, setText] = useState('');
  const [internal, setInternal] = useState(false);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <MessageSquare className="size-5" aria-hidden /> Conversation
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <ol className="space-y-2">
          <li className="rounded-lg bg-muted/50 p-3 text-sm">
            <div className="text-xs text-muted-foreground">
              {c.raisedBy.name} · {formatDateTime(c.createdAt)}
            </div>
            <p className="whitespace-pre-line">{c.description}</p>
          </li>
          {c.comments.map((m, i) => (
            <li
              key={i}
              className={
                m.internal
                  ? 'rounded-lg border border-dashed border-warning/50 bg-warning/5 p-3 text-sm'
                  : m.side === 'ADMIN'
                    ? 'rounded-lg bg-primary/5 p-3 text-sm'
                    : 'rounded-lg bg-muted/50 p-3 text-sm'
              }
            >
              <div className="text-xs text-muted-foreground">
                {m.byName ?? (m.side === 'ADMIN' ? 'Support' : 'You')} · {formatDateTime(m.at)}
                {m.internal && ' · internal note'}
              </div>
              <p className="whitespace-pre-line">{m.text}</p>
            </li>
          ))}
        </ol>
        {c.resolution && (
          <Alert tone="success">
            Resolved ({humanize(c.resolution.outcome).toLowerCase()}): {c.resolution.note}
          </Alert>
        )}
        {c.status !== 'CLOSED' && (
          <div className="space-y-2">
            <ActionError error={actions.comment.error} />
            <Label htmlFor="reply">{admin ? 'Reply or note' : 'Add a message'}</Label>
            <Textarea id="reply" rows={3} value={text} onChange={(e) => setText(e.target.value)} />
            <div className="flex flex-wrap items-center justify-between gap-2">
              {admin ? (
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={internal}
                    onChange={(e) => setInternal(e.target.checked)}
                    aria-label="Internal note"
                  />
                  Internal note (not shown to the person who raised it)
                </label>
              ) : (
                <span />
              )}
              <Button
                size="sm"
                disabled={!text.trim()}
                loading={actions.comment.isPending}
                onClick={() =>
                  actions.comment
                    .mutateAsync({ id: c.id, text: text.trim(), internal })
                    .then(() => {
                      setText('');
                      setInternal(false);
                    })
                    .catch(() => undefined)
                }
              >
                Send
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/** Company and provider complaint detail. */
export function ComplaintDetailPage({ base }: { base: string }) {
  const { id = '' } = useParams();
  const complaint = useComplaint(id);
  const actions = useComplaintActions(false);
  const [reopening, setReopening] = useState(false);
  if (complaint.isLoading) return <Skeleton className="h-64 w-full" />;
  const c = complaint.data;
  if (!c) return <EmptyState title="Complaint not found" />;
  return (
    <>
      <Link
        to={base}
        className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden /> Complaints
      </Link>
      <PageHeader
        title={c.subject}
        description={`${c.complaintNo} · ${humanize(c.category)} · about ${c.ref.label ?? humanize(c.ref.type)}`}
        actions={
          <>
            <StatusBadge status={c.severity} />
            <StatusBadge status={c.status} />
            {c.status === 'RESOLVED' && (
              <Button size="sm" variant="outline" onClick={() => setReopening(true)}>
                Reopen
              </Button>
            )}
          </>
        }
      />
      <ComplaintThread c={c} admin={false} />
      <ReasonDialog
        open={reopening}
        onOpenChange={setReopening}
        title="Reopen this complaint?"
        label="What is still wrong?"
        minLength={5}
        confirmLabel="Reopen"
        onConfirm={(reason) => actions.reopen.mutateAsync({ id: c.id, reason })}
      />
    </>
  );
}

/* ================================================================ site QR code */

export function SiteQrDialog({
  siteId,
  siteName,
  open,
  onOpenChange,
  admin = false,
}: {
  siteId: string;
  siteName: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  admin?: boolean;
}) {
  const code = useSiteCode(open ? siteId : undefined, admin);
  const [img, setImg] = useState<string | null>(null);
  useEffect(() => {
    if (!code.data) return;
    void QRCode.toDataURL(code.data.url, { margin: 1, width: 320 }).then(setImg);
  }, [code.data]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <QrCode className="size-5" aria-hidden /> Attendance QR · {siteName}
          </DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          Staff scan this with their phone camera to check in. The code changes every few minutes, so show it
          on a screen at the site rather than printing it.
        </p>
        {code.isLoading || !img ? (
          <Skeleton className="mx-auto size-64" />
        ) : (
          <div className="flex flex-col items-center gap-2">
            <img src={img} alt="Attendance QR code" className="size-64" />
            <div className="text-3xl font-bold tracking-[0.3em]" data-testid="site-code">
              {code.data?.code}
            </div>
            <div className="text-xs text-muted-foreground">
              Valid until {code.data ? timeOf(code.data.validUntil) : ''}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/* ================================================================ daily operations (FR-PRJ-04) */

const STATE_LABEL: Record<DailyOpsRow['state'], string> = {
  PRESENT: 'Present',
  LATE: 'Late',
  CHECKED_OUT: 'Checked out',
  ABSENT: 'Absent',
  NOT_YET_DUE: 'Not yet due',
  ON_LEAVE: 'On leave',
  NOT_SCHEDULED: 'Day off',
};
const STATE_TONE: Record<DailyOpsRow['state'], string> = {
  PRESENT: 'APPROVED',
  LATE: 'PENDING',
  CHECKED_OUT: 'COMPLETED',
  ABSENT: 'REJECTED',
  NOT_YET_DUE: 'OPEN',
  ON_LEAVE: 'ON_HOLD',
  NOT_SCHEDULED: 'DRAFT',
};

export function DailyOpsBoard({
  jobId,
  admin = false,
  canReview = false,
}: {
  jobId?: string;
  admin?: boolean;
  canReview?: boolean;
}) {
  const [date, setDate] = useState(todayIst());
  const ops = useDailyOps({ ...(jobId ? { jobId } : {}), date }, admin);
  const review = useAttendanceReview();
  const [disputing, setDisputing] = useState<DailyOpsRow | null>(null);
  const d = ops.data;
  const pending = d?.rows.filter((r) => r.attendanceId && r.checkInAt && !r.review) ?? [];
  const tiles: Array<[string, number | undefined]> = [
    ['Assigned', d?.totals.assigned],
    ['Present', d?.totals.present],
    ['Late', d?.totals.late],
    ['Absent', d?.totals.absent],
    ['On leave', d?.totals.onLeave],
    ['Awaiting approval', d?.totals.pendingApproval],
    ['Disputed', d?.totals.disputed],
    ['Replacement requests', d?.totals.replacementRequests],
  ];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <Label htmlFor="ops-date">Date</Label>
          <Input
            id="ops-date"
            type="date"
            value={date}
            max={todayIst()}
            onChange={(e) => setDate(e.target.value || todayIst())}
          />
        </div>
        {canReview && pending.length > 0 && (
          <Button
            loading={review.confirmMany.isPending}
            onClick={() => review.confirmMany.mutate(pending.map((r) => r.attendanceId as string))}
          >
            Confirm all present ({pending.length})
          </Button>
        )}
      </div>
      <ActionError error={review.review.error ?? review.confirmMany.error} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {tiles.map(([label, n]) => (
          <Card key={label}>
            <CardContent className="pt-4">
              <div className="text-2xl font-bold tabular-nums" data-testid={`tile-${label}`}>
                {n ?? '—'}
              </div>
              <div className="text-xs text-muted-foreground">{label}</div>
            </CardContent>
          </Card>
        ))}
      </div>
      {ops.isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : !d || d.rows.length === 0 ? (
        <EmptyState title="Nobody deployed on this date" />
      ) : (
        <Card>
          <CardContent className="overflow-x-auto pt-6">
            <Table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                  <th className="py-2 pr-3">Person</th>
                  {!jobId && <th className="py-2 pr-3">Job</th>}
                  <th className="py-2 pr-3">Shift</th>
                  <th className="py-2 pr-3">State</th>
                  <th className="py-2 pr-3">In</th>
                  <th className="py-2 pr-3">Out</th>
                  <th className="py-2">Approval</th>
                </tr>
              </thead>
              <tbody>
                {d.rows.map((r) => (
                  <tr key={r.assignmentId} className="border-b align-top last:border-0">
                    <td className="py-2 pr-3">
                      <div className="font-medium">{r.personName}</div>
                      <div className="text-xs text-muted-foreground">{r.positionTitle}</div>
                    </td>
                    {!jobId && <td className="py-2 pr-3">{r.jobNo}</td>}
                    <td className="py-2 pr-3 text-xs">{formatShift(r.shift)}</td>
                    <td className="py-2 pr-3">
                      <StatusBadge status={STATE_TONE[r.state]} label={STATE_LABEL[r.state]} />
                      {r.outsideGeofence && <div className="text-xs text-warning">Outside geofence</div>}
                    </td>
                    <td className="py-2 pr-3 tabular-nums">{timeOf(r.checkInAt)}</td>
                    <td className="py-2 pr-3 tabular-nums">{timeOf(r.checkOutAt)}</td>
                    <td className="py-2">
                      {r.review ? (
                        <StatusBadge status={r.review} />
                      ) : canReview && r.attendanceId && r.checkInAt ? (
                        <div className="flex gap-1">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              review.review.mutate({
                                id: r.attendanceId as string,
                                input: { status: 'CONFIRMED' },
                              })
                            }
                          >
                            Confirm
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setDisputing(r)}>
                            Dispute
                          </Button>
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </CardContent>
        </Card>
      )}
      <ReasonDialog
        open={!!disputing}
        onOpenChange={(o) => !o && setDisputing(null)}
        title={`Dispute ${disputing?.personName ?? ''}'s attendance?`}
        label="What is wrong? A complaint is opened automatically."
        minLength={5}
        confirmLabel="Dispute"
        onConfirm={(note) =>
          review.review.mutateAsync({
            id: disputing?.attendanceId ?? '',
            input: { status: 'DISPUTED', note },
          })
        }
      />
    </div>
  );
}

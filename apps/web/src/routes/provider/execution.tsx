import { Gauge, LogIn, LogOut, MapPin, QrCode, Star } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { LEAVE_TYPES, type AssignmentView, type AttendanceView, type LeaveType } from '@bijliwala/contracts';
import { useAuth } from '@/app/auth';
import { FileUpload } from '@/components/forms/file-upload';
import { EmptyState, PageHeader, StatusBadge } from '@/components/layout/page-parts';
import { Button } from '@/components/ui/button';
import {
  Alert,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Select,
  Skeleton,
  Textarea,
} from '@/components/ui/primitives';
import { useMyAssignments } from '@/features/allocation/api';
import { ActionError } from '@/features/allocation/components';
import {
  useAttendance,
  useCheckInOut,
  useCorrectionRequest,
  useLeaveActions,
  useMyLeave,
  useMyPerformance,
  useProxyAttendance,
} from '@/features/execution/api';
import { minutesLabel, timeOf, todayIst } from '@/features/execution/components';
import { documentUploadApi, useWorkers } from '@/features/providers/api';
import { formatDate, humanize } from '@/lib/format';

/* ================================================================ location */

type Position = { lat: number; lng: number; accuracyM: number };

function getPosition(): Promise<Position> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('This device cannot share its location. Use the site QR code instead.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) =>
        resolve({
          lat: p.coords.latitude,
          lng: p.coords.longitude,
          accuracyM: Math.round(p.coords.accuracy),
        }),
      () => reject(new Error('Location permission was refused. Allow it, or scan the site QR code instead.')),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 30_000 },
    );
  });
}

/* ================================================================ attendance on an assignment (FR-ATT-01, FR-EMP-04) */

function AttendanceRow({ r }: { r: AttendanceView }) {
  const request = useCorrectionRequest();
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState('');
  return (
    <li className="py-2 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">{formatDate(r.date)}</span>
        <span className="tabular-nums text-muted-foreground">
          {r.noShow && !r.checkIn
            ? 'Absent'
            : `${timeOf(r.checkIn?.at)} – ${timeOf(r.checkOut?.at)} · ${minutesLabel(r.workedMinutes)}`}
        </span>
      </div>
      <div className="flex flex-wrap gap-2 text-xs">
        {r.late && <span className="text-warning">Late</span>}
        {r.checkIn?.outsideGeofence && <span className="text-warning">Outside the site area</span>}
        {r.checkIn?.proxy && <span className="text-muted-foreground">Marked by vendor</span>}
        {r.companyReview && <StatusBadge status={r.companyReview.status} />}
        {r.correctionRequest?.status === 'OPEN' && <span className="text-info">Correction requested</span>}
        {!r.correctionRequest && !asking && (
          <button className="underline" onClick={() => setAsking(true)}>
            Ask for a correction
          </button>
        )}
      </div>
      {asking && (
        <div className="mt-2 space-y-2">
          <Textarea
            aria-label="Correction reason"
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="What is wrong with this day?"
          />
          <ActionError error={request.error} />
          <Button
            size="sm"
            variant="outline"
            disabled={reason.trim().length < 5}
            loading={request.isPending}
            onClick={() =>
              request
                .mutateAsync({ id: r.id, input: { reason: reason.trim() } })
                .then(() => setAsking(false))
                .catch(() => undefined)
            }
          >
            Send
          </Button>
        </div>
      )}
    </li>
  );
}

function ProfessionalCheckIn({ a, today }: { a: AssignmentView; today?: AttendanceView }) {
  const { checkIn, checkOut } = useCheckInOut(a.id);
  const [locError, setLocError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [code, setCode] = useState('');
  const [selfieId, setSelfieId] = useState<string | null>(null);
  const checkedIn = !!today?.checkIn;
  const checkedOut = !!today?.checkOut;

  const withLocation = async (fn: (p: Partial<Position>) => Promise<unknown>) => {
    setLocError(null);
    setLocating(true);
    try {
      const pos = await getPosition().catch((e: Error) => {
        setLocError(e.message);
        return null;
      });
      if (pos) await fn(pos).catch(() => undefined);
    } finally {
      setLocating(false);
    }
  };

  if (checkedOut)
    return (
      <Alert tone="success">
        Done for today: {timeOf(today?.checkIn?.at)} – {timeOf(today?.checkOut?.at)} (
        {minutesLabel(today?.workedMinutes)}).
      </Alert>
    );
  return (
    <div className="space-y-3">
      {checkedIn && (
        <Alert tone="info">
          Checked in at {timeOf(today?.checkIn?.at)}
          {today?.late ? ' (late)' : ''}
          {today?.checkIn?.outsideGeofence ? ' — outside the site area' : ''}.
        </Alert>
      )}
      <ActionError error={checkIn.error ?? checkOut.error} />
      {locError && <Alert tone="warning">{locError}</Alert>}
      {!checkedIn ? (
        <>
          {a.professionalId && (
            <FileUpload
              accept={['image/jpeg', 'image/png', 'image/webp']}
              maxSizeBytes={3 * 1024 * 1024}
              label={selfieId ? 'Selfie added' : 'Add a selfie (optional)'}
              hint="A quick photo at the site"
              api={documentUploadApi({
                typeCode: 'ATTENDANCE_SELFIE',
                owner: { type: 'PROFESSIONAL', id: a.professionalId },
              })}
              onUploaded={(id) => setSelfieId(id)}
            />
          )}
          <Button
            className="w-full"
            size="lg"
            loading={locating || checkIn.isPending}
            onClick={() =>
              withLocation((p) =>
                checkIn.mutateAsync({ ...p, ...(selfieId ? { selfieDocId: selfieId } : {}) }),
              )
            }
          >
            <LogIn className="size-5" aria-hidden /> Check in here
          </Button>
          <div className="flex gap-2">
            <Input
              aria-label="Site code"
              inputMode="numeric"
              placeholder="or 6-digit site code"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            />
            <Button
              variant="outline"
              disabled={code.length !== 6}
              loading={checkIn.isPending}
              onClick={() =>
                checkIn
                  .mutateAsync({ siteCode: code, ...(selfieId ? { selfieDocId: selfieId } : {}) })
                  .catch(() => undefined)
              }
            >
              <QrCode className="size-4" aria-hidden /> Use code
            </Button>
          </div>
        </>
      ) : (
        <Button
          className="w-full"
          size="lg"
          variant="outline"
          loading={locating || checkOut.isPending}
          onClick={() => withLocation((p) => checkOut.mutateAsync(p))}
        >
          <LogOut className="size-5" aria-hidden /> Check out
        </Button>
      )}
    </div>
  );
}

function VendorProxy({ a }: { a: AssignmentView }) {
  const proxy = useProxyAttendance();
  const [date, setDate] = useState(todayIst());
  const [inTime, setInTime] = useState('');
  const [outTime, setOutTime] = useState('');
  const [note, setNote] = useState('');
  const toIso = (t: string) => new Date(`${date}T${t}:00+05:30`).toISOString();
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted-foreground">
        Mark attendance for {a.assignee.name} (recorded as marked by you).
      </p>
      <ActionError error={proxy.error} />
      {proxy.isSuccess && <Alert tone="success">Attendance saved.</Alert>}
      <div className="grid gap-2 sm:grid-cols-3">
        <div>
          <Label htmlFor="px-date">Date</Label>
          <Input
            id="px-date"
            type="date"
            max={todayIst()}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
        <div>
          <Label htmlFor="px-in">Check-in</Label>
          <Input id="px-in" type="time" value={inTime} onChange={(e) => setInTime(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="px-out">Check-out (optional)</Label>
          <Input id="px-out" type="time" value={outTime} onChange={(e) => setOutTime(e.target.value)} />
        </div>
      </div>
      <Input
        aria-label="Note"
        placeholder="Note (optional)"
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <Button
        disabled={!date || !inTime}
        loading={proxy.isPending}
        onClick={() =>
          proxy
            .mutateAsync({
              assignmentId: a.id,
              date,
              checkInAt: toIso(inTime),
              ...(outTime ? { checkOutAt: toIso(outTime) } : {}),
              ...(note.trim() ? { note: note.trim() } : {}),
            })
            .catch(() => undefined)
        }
      >
        Save attendance
      </Button>
    </div>
  );
}

/** Attendance card on the provider's assignment page. */
export function AssignmentAttendance({ a }: { a: AssignmentView }) {
  const { user } = useAuth();
  const list = useAttendance({ assignmentId: a.id, pageSize: 30 });
  const live = a.status === 'CONFIRMED' || a.status === 'ACTIVE';
  const records = list.data?.items ?? [];
  const latestOpen = records.find((r) => r.checkIn && !r.checkOut);
  const today = latestOpen ?? records.find((r) => r.date === todayIst());
  return (
    <Card className="mb-4">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <MapPin className="size-5" aria-hidden /> Attendance
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {live &&
          (user?.userType === 'VENDOR' ? (
            <VendorProxy a={a} />
          ) : (
            <ProfessionalCheckIn a={a} {...(today ? { today } : {})} />
          ))}
        {list.isLoading ? (
          <Skeleton className="h-16 w-full" />
        ) : records.length > 0 ? (
          <ul className="divide-y">
            {records.map((r) => (
              <AttendanceRow key={r.id} r={r} />
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No attendance yet.</p>
        )}
        <Link
          className="inline-block text-sm underline"
          to={`/provider/complaints/new?type=ASSIGNMENT&id=${a.id}&label=${encodeURIComponent(a.assignmentNo)}`}
        >
          Raise a complaint about this work
        </Link>
      </CardContent>
    </Card>
  );
}

/** QR deep link: `/provider/check-in?site=…&code=…` opened by scanning the site QR. */
export function SiteCheckInPage() {
  const [params] = useSearchParams();
  const site = params.get('site') ?? '';
  const code = params.get('code') ?? '';
  const list = useMyAssignments({ pageSize: 50 });
  const here = (list.data?.items ?? []).filter(
    (a) => a.siteId === site && (a.status === 'CONFIRMED' || a.status === 'ACTIVE'),
  );
  return (
    <>
      <PageHeader title="Check in at this site" description={code ? `Site code ${code}` : undefined} />
      {list.isLoading ? (
        <Skeleton className="h-32 w-full" />
      ) : here.length === 0 ? (
        <EmptyState title="No work at this site for you" description="Open your assignments to check in." />
      ) : (
        <div className="space-y-3">
          {here.map((a) => (
            <SiteCodeCheckIn key={a.id} a={a} code={code} />
          ))}
        </div>
      )}
    </>
  );
}

function SiteCodeCheckIn({ a, code }: { a: AssignmentView; code: string }) {
  const { checkIn, checkOut } = useCheckInOut(a.id);
  const [done, setDone] = useState<string | null>(null);
  return (
    <Card>
      <CardContent className="space-y-2 pt-4">
        <div className="font-semibold">{a.positionTitle}</div>
        <div className="text-sm text-muted-foreground">
          {a.assignmentNo} · {a.site?.name}
        </div>
        <ActionError error={checkIn.error ?? checkOut.error} />
        {done && <Alert tone="success">{done}</Alert>}
        <div className="flex gap-2">
          <Button
            className="flex-1"
            loading={checkIn.isPending}
            onClick={() =>
              checkIn
                .mutateAsync({ siteCode: code })
                .then((r) => setDone(`Checked in at ${timeOf(r.checkIn?.at)}.`))
                .catch(() => undefined)
            }
          >
            Check in
          </Button>
          <Button
            className="flex-1"
            variant="outline"
            loading={checkOut.isPending}
            onClick={() =>
              checkOut
                .mutateAsync({ siteCode: code })
                .then((r) => setDone(`Checked out at ${timeOf(r.checkOut?.at)}.`))
                .catch(() => undefined)
            }
          >
            Check out
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/* ================================================================ leave (FR-EMP-03) */

export function LeavePage() {
  const { user } = useAuth();
  const isVendor = user?.userType === 'VENDOR';
  const list = useMyLeave();
  const workers = useWorkers(1, isVendor);
  const { create, cancel } = useLeaveActions();
  const [from, setFrom] = useState(todayIst());
  const [to, setTo] = useState(todayIst());
  const [type, setType] = useState<LeaveType>('CASUAL');
  const [reason, setReason] = useState('');
  const [workerId, setWorkerId] = useState('');
  const valid = from && to && to >= from && reason.trim().length >= 3 && (!isVendor || workerId);
  return (
    <>
      <PageHeader title="Leave" description="Approved leave keeps you off new work on those days." />
      <Card className="mb-4">
        <CardHeader>
          <CardTitle>Ask for leave</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <ActionError error={create.error} />
          {create.isSuccess && <Alert tone="success">Request sent. You will hear back soon.</Alert>}
          {isVendor && (
            <div>
              <Label htmlFor="worker">Worker</Label>
              <Select id="worker" value={workerId} onChange={(e) => setWorkerId(e.target.value)}>
                <option value="">Choose a worker</option>
                {workers.data?.items
                  .filter((w) => w.status === 'ACTIVE')
                  .map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.fullName}
                    </option>
                  ))}
              </Select>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label htmlFor="from">First day</Label>
              <Input
                id="from"
                type="date"
                min={todayIst()}
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="to">Last day</Label>
              <Input id="to" type="date" min={from} value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="type">Type</Label>
              <Select id="type" value={type} onChange={(e) => setType(e.target.value as LeaveType)}>
                {LEAVE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {humanize(t)}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div>
            <Label htmlFor="leave-reason">Reason</Label>
            <Textarea id="leave-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
          <Button
            className="w-full sm:w-auto"
            disabled={!valid}
            loading={create.isPending}
            onClick={() =>
              create
                .mutateAsync({ from, to, type, reason: reason.trim(), ...(isVendor ? { workerId } : {}) })
                .then(() => setReason(''))
                .catch(() => undefined)
            }
          >
            Send request
          </Button>
        </CardContent>
      </Card>
      {list.isLoading ? (
        <Skeleton className="h-24 w-full" />
      ) : (list.data?.items.length ?? 0) === 0 ? (
        <EmptyState title="No leave requests" />
      ) : (
        <div className="space-y-2">
          <ActionError error={cancel.error} />
          {list.data?.items.map((l) => (
            <Card key={l.id}>
              <CardContent className="flex flex-wrap items-center justify-between gap-2 pt-4">
                <div>
                  <div className="font-medium">
                    {formatDate(l.from)} – {formatDate(l.to)} · {humanize(l.type)}
                  </div>
                  <div className="text-sm text-muted-foreground">
                    {isVendor ? `${l.personName} · ` : ''}
                    {l.reason}
                    {l.note ? ` · ${l.note}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={l.status} />
                  {(l.status === 'PENDING' || (l.status === 'APPROVED' && l.to >= todayIst())) && (
                    <Button
                      size="sm"
                      variant="ghost"
                      loading={cancel.isPending}
                      onClick={() => cancel.mutate(l.id)}
                    >
                      Cancel
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

/* ================================================================ performance card (FR-PERF-02) */

export function PerformanceCard() {
  const perf = useMyPerformance();
  if (perf.isLoading) return <Skeleton className="h-28 w-full" />;
  const p = perf.data;
  if (!p || p.history.length === 0)
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Gauge className="size-5" aria-hidden /> Performance
          </CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          Your score appears after your first completed work.
        </CardContent>
      </Card>
    );
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Gauge className="size-5" aria-hidden /> Performance
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex items-end gap-3">
          <span className="text-4xl font-bold tabular-nums" data-testid="performance-score">
            {p.score.toFixed(0)}
          </span>
          <span className="pb-1 text-sm text-muted-foreground">out of 100</span>
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
          <div>
            <dt className="text-xs text-muted-foreground">Rating</dt>
            <dd className="flex items-center gap-1">
              <Star className="size-4 text-warning" aria-hidden />
              {p.inputs.ratingCount
                ? `${p.inputs.ratingAvg.toFixed(1)} (${p.inputs.ratingCount})`
                : 'No ratings yet'}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Attendance</dt>
            <dd>
              {p.inputs.dueDays
                ? `${Math.round(p.inputs.attendanceRate * 100)}% of ${p.inputs.dueDays} days`
                : '—'}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">No-shows</dt>
            <dd>{p.inputs.noShows}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Cancellations</dt>
            <dd>{p.inputs.cancellations}</dd>
          </div>
        </dl>
      </CardContent>
    </Card>
  );
}

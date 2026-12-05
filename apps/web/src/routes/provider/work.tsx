import { ArrowLeft, CalendarCheck, Clock, MapPin, Phone } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { AssignmentView, InvitationView } from '@bijliwala/contracts';
import { useAuth } from '@/app/auth';
import { EmptyState, PageHeader, StatusBadge } from '@/components/layout/page-parts';
import { Button } from '@/components/ui/button';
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
  Textarea,
} from '@/components/ui/primitives';
import {
  useEligibleWorkers,
  useInvitationActions,
  useMyAssignment,
  useMyAssignments,
  useMyInvitation,
  useMyInvitations,
  useRequestCancellation,
} from '@/features/allocation/api';
import { ActionError, scheduleText } from '@/features/allocation/components';
import { AssignmentAttendance } from '@/routes/provider/execution';
import { UNIT_LABELS } from '@/features/demand/components';
import { formatDate, formatDateTime, formatMobile, formatMoney } from '@/lib/format';

function Back({ to, label }: { to: string; label: string }) {
  return (
    <Link
      to={to}
      className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
    >
      <ArrowLeft className="size-4" aria-hidden /> {label}
    </Link>
  );
}

function offerPay(i: InvitationView): string | null {
  if (i.offer.payRatePaise === undefined) return null;
  const unit = i.offer.payUnit as keyof typeof UNIT_LABELS | undefined;
  return `${formatMoney(i.offer.payRatePaise)}${unit ? ` / ${UNIT_LABELS[unit]}` : ''}`;
}

/* =============================================================== invitations (FR-INV, FR-OFR) */

const OPEN = new Set(['SENT', 'VIEWED']);

function InvitationCard({ i }: { i: InvitationView }) {
  return (
    <Link to={`/provider/invitations/${i.id}`} className="block">
      <Card className="transition-colors hover:bg-accent/40">
        <CardContent className="space-y-1 pt-4">
          <div className="flex items-start justify-between gap-2">
            <div className="font-semibold">{i.positionTitle}</div>
            <StatusBadge status={i.status} />
          </div>
          <div className="flex items-center gap-1 text-sm text-muted-foreground">
            <MapPin className="size-4" aria-hidden /> {i.offer.areaLabel}
          </div>
          <div className="text-sm text-muted-foreground">
            {formatDate(i.offer.startDate)} – {formatDate(i.offer.endDate)}
            {offerPay(i) ? ` · ${offerPay(i)}` : ''}
          </div>
          {OPEN.has(i.status) && (
            <div className="flex items-center gap-1 text-xs text-warning">
              <Clock className="size-3" aria-hidden /> Reply by {formatDateTime(i.deadlineAt)}
            </div>
          )}
        </CardContent>
      </Card>
    </Link>
  );
}

export function InvitationsPage() {
  const [status, setStatus] = useState('');
  const list = useMyInvitations({ pageSize: 50, ...(status ? { status } : {}) });
  return (
    <>
      <PageHeader
        title="Work offers"
        description="Say whether you are interested. We confirm the work after approval."
      />
      <Select value={status} onChange={(e) => setStatus(e.target.value)} className="mb-4" aria-label="Filter">
        <option value="">All offers</option>
        <option value="SENT">New</option>
        <option value="RESPONDED_INTERESTED">Interested</option>
        <option value="RESPONDED_DECLINED">Declined</option>
        <option value="EXPIRED">Expired</option>
      </Select>
      {list.isLoading ? (
        <Skeleton className="h-32 w-full" />
      ) : (list.data?.items.length ?? 0) === 0 ? (
        <EmptyState
          title="No work offers yet"
          description="When work near you matches your skills, it appears here."
        />
      ) : (
        <div className="space-y-3">
          {list.data?.items.map((i) => (
            <InvitationCard key={i.id} i={i} />
          ))}
        </div>
      )}
    </>
  );
}

function VendorResponse({
  i,
  onSubmit,
  busy,
}: {
  i: InvitationView;
  onSubmit: (body: object) => void;
  busy: boolean;
}) {
  const workers = useEligibleWorkers(i.id, true);
  const free = useMemo(() => (workers.data ?? []).filter((w) => w.available), [workers.data]);
  const [count, setCount] = useState(String(i.latestResponse?.offeredHeadcount ?? 1));
  const [named, setNamed] = useState<Set<string>>(new Set(i.latestResponse?.proposedWorkerIds ?? []));
  if (workers.isLoading) return <Skeleton className="h-24 w-full" />;
  const n = Number(count);
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {free.length} of your workers are eligible and free on these dates.
      </p>
      <div>
        <Label htmlFor="headcount">How many workers can you supply?</Label>
        <Input
          id="headcount"
          type="number"
          min={1}
          max={free.length}
          value={count}
          onChange={(e) => setCount(e.target.value)}
        />
      </div>
      {free.length > 0 && (
        <fieldset>
          <legend className="mb-1 text-sm font-medium">Name workers (optional)</legend>
          <ul className="space-y-1">
            {workers.data?.map((w) => (
              <li key={w.workerId}>
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox
                    disabled={!w.available}
                    checked={named.has(w.workerId)}
                    onChange={() =>
                      setNamed((s) => {
                        const next = new Set(s);
                        if (next.has(w.workerId)) next.delete(w.workerId);
                        else next.add(w.workerId);
                        return next;
                      })
                    }
                    aria-label={w.name}
                  />
                  {w.name} · {w.experienceYears} yrs
                  {!w.available && <span className="text-xs text-muted-foreground">({w.reason})</span>}
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      )}
      <Button
        className="w-full"
        disabled={!(n >= 1) || named.size > n}
        loading={busy}
        onClick={() =>
          onSubmit({
            decision: 'INTERESTED',
            offeredHeadcount: n,
            ...(named.size ? { proposedWorkerIds: [...named] } : {}),
          })
        }
      >
        I&apos;m interested
      </Button>
    </div>
  );
}

function ProfessionalResponse({
  i,
  onSubmit,
  busy,
}: {
  i: InvitationView;
  onSubmit: (body: object) => void;
  busy: boolean;
}) {
  const [partial, setPartial] = useState(i.latestResponse ? !i.latestResponse.fullPeriod : false);
  const [dates, setDates] = useState((i.latestResponse?.availableDates ?? []).join('\n'));
  return (
    <div className="space-y-3">
      {i.offer.allowPartialAvailability && (
        <label className="flex items-center gap-2 text-sm">
          <Checkbox
            checked={partial}
            onChange={(e) => setPartial(e.target.checked)}
            aria-label="Only some dates"
          />
          I am available on some dates only
        </label>
      )}
      {partial && (
        <div>
          <Label htmlFor="dates">Dates you can work (one per line, YYYY-MM-DD)</Label>
          <Textarea id="dates" rows={4} value={dates} onChange={(e) => setDates(e.target.value)} />
        </div>
      )}
      <Button
        className="w-full"
        loading={busy}
        onClick={() =>
          onSubmit(
            partial
              ? {
                  decision: 'INTERESTED',
                  fullPeriod: false,
                  availableDates: dates.split(/\s+/).filter(Boolean),
                }
              : { decision: 'INTERESTED', fullPeriod: true },
          )
        }
      >
        I&apos;m interested and available
      </Button>
    </div>
  );
}

export function InvitationPage() {
  const { id = '' } = useParams();
  const { user } = useAuth();
  const inv = useMyInvitation(id);
  const actions = useInvitationActions(id);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const viewed = actions.viewed;
  useEffect(() => {
    if (inv.data?.status === 'SENT' && viewed.isIdle) viewed.mutate();
  }, [inv.data?.status, viewed]);
  if (inv.isLoading) return <Skeleton className="h-64 w-full" />;
  const i = inv.data;
  if (!i) return <EmptyState title="Offer not found" />;
  const open =
    !i.lockedByProposal &&
    ['SENT', 'VIEWED', 'RESPONDED_INTERESTED', 'RESPONDED_DECLINED'].includes(i.status) &&
    new Date(i.deadlineAt).getTime() > Date.now();
  const submit = (body: object) =>
    actions.respond.mutate(body as Parameters<typeof actions.respond.mutate>[0]);
  return (
    <>
      <Back to="/provider/invitations" label="Work offers" />
      <PageHeader
        title={i.positionTitle}
        description={i.skillName}
        actions={<StatusBadge status={i.status} />}
      />
      <Card className="mb-4">
        <CardContent className="space-y-2 pt-4 text-sm">
          <div className="flex items-center gap-2">
            <MapPin className="size-4" aria-hidden /> {i.offer.areaLabel}
            <span className="text-xs text-muted-foreground">
              (exact address shared once you are confirmed)
            </span>
          </div>
          <div className="flex items-center gap-2">
            <CalendarCheck className="size-4" aria-hidden /> {scheduleText({ ...i.offer })}
          </div>
          {offerPay(i) && <div>Pay: {offerPay(i)}</div>}
          {i.offer.description && (
            <p className="whitespace-pre-line text-muted-foreground">{i.offer.description}</p>
          )}
          <div className="text-xs text-muted-foreground">Reply by {formatDateTime(i.deadlineAt)}</div>
        </CardContent>
      </Card>
      {i.latestResponse && (
        <Alert tone={i.latestResponse.decision === 'INTERESTED' ? 'success' : 'info'} className="mb-4">
          You answered “{i.latestResponse.decision === 'INTERESTED' ? 'interested' : 'not interested'}” on{' '}
          {formatDateTime(i.latestResponse.at)}.{' '}
          {i.latestResponse.decision === 'INTERESTED' &&
            'This is not a confirmation yet: our team reviews the responses and confirms the people needed.'}
        </Alert>
      )}
      {i.lockedByProposal && (
        <Alert tone="success" className="mb-4">
          You were selected. See the details under Work.
        </Alert>
      )}
      <ActionError error={actions.respond.error} />
      {open && (
        <Card>
          <CardHeader>
            <CardTitle>{i.latestResponse ? 'Change your answer' : 'Your answer'}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {user?.userType === 'VENDOR' ? (
              <VendorResponse i={i} onSubmit={submit} busy={actions.respond.isPending} />
            ) : (
              <ProfessionalResponse i={i} onSubmit={submit} busy={actions.respond.isPending} />
            )}
            {declining ? (
              <div className="space-y-2">
                <Label htmlFor="decline">Reason (optional)</Label>
                <Textarea id="decline" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
                <Button
                  variant="outline"
                  className="w-full"
                  loading={actions.respond.isPending}
                  onClick={() =>
                    submit({
                      decision: 'DECLINED',
                      ...(reason.trim() ? { declineReason: reason.trim() } : {}),
                    })
                  }
                >
                  Confirm: not interested
                </Button>
              </div>
            ) : (
              <Button variant="ghost" className="w-full" onClick={() => setDeclining(true)}>
                Not interested
              </Button>
            )}
          </CardContent>
        </Card>
      )}
    </>
  );
}

/* =============================================================== assignments (FR-EMP-02, FR-ASG-03) */

function AssignmentCard({ a }: { a: AssignmentView }) {
  return (
    <Link to={`/provider/assignments/${a.id}`} className="block">
      <Card className="transition-colors hover:bg-accent/40">
        <CardContent className="space-y-1 pt-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="font-semibold">{a.positionTitle}</div>
              {a.vendorName && <div className="text-sm">{a.assignee.name}</div>}
            </div>
            <StatusBadge status={a.status} />
          </div>
          <div className="flex items-center gap-1 text-sm text-muted-foreground">
            <MapPin className="size-4" aria-hidden /> {a.site?.name}, {a.site?.city}
          </div>
          <div className="text-sm text-muted-foreground">{scheduleText(a.schedule)}</div>
        </CardContent>
      </Card>
    </Link>
  );
}

export function MyAssignmentsPage() {
  const [status, setStatus] = useState('');
  const list = useMyAssignments({ pageSize: 50, ...(status ? { status } : {}) });
  return (
    <>
      <PageHeader title="My work" description="Confirmed assignments with the site address and timings." />
      <Select value={status} onChange={(e) => setStatus(e.target.value)} className="mb-4" aria-label="Filter">
        <option value="">All</option>
        <option value="CONFIRMED">Upcoming</option>
        <option value="ACTIVE">Current</option>
        <option value="COMPLETED">Completed</option>
        <option value="CANCELLED">Cancelled</option>
      </Select>
      {list.isLoading ? (
        <Skeleton className="h-32 w-full" />
      ) : (list.data?.items.length ?? 0) === 0 ? (
        <EmptyState
          title="No assignments yet"
          description="Once our team confirms you for a job, it shows here."
        />
      ) : (
        <div className="space-y-3">
          {list.data?.items.map((a) => (
            <AssignmentCard key={a.id} a={a} />
          ))}
        </div>
      )}
    </>
  );
}

export function MyAssignmentPage() {
  const { id = '' } = useParams();
  const a = useMyAssignment(id);
  const request = useRequestCancellation(id);
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState('');
  if (a.isLoading) return <Skeleton className="h-64 w-full" />;
  const x = a.data;
  if (!x) return <EmptyState title="Assignment not found" />;
  const live = x.status === 'CONFIRMED' || x.status === 'ACTIVE';
  return (
    <>
      <Back to="/provider/assignments" label="My work" />
      <PageHeader
        title={x.positionTitle ?? x.assignmentNo}
        description={`${x.assignmentNo} · ${x.companyName ?? ''}`}
        actions={<StatusBadge status={x.status} />}
      />
      <Card className="mb-4">
        <CardContent className="space-y-2 pt-4 text-sm">
          {x.vendorName && <div>Worker: {x.assignee.name}</div>}
          <div className="flex items-start gap-2">
            <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>
              <strong>{x.site?.name}</strong>
              {x.site?.address && <span className="block text-muted-foreground">{x.site.address}</span>}
            </span>
          </div>
          {x.site?.contact && (
            <div className="flex items-center gap-2">
              <Phone className="size-4" aria-hidden /> Report to {x.site.contact.name}
              {x.site.contact.mobile && (
                <a className="underline" href={`tel:${x.site.contact.mobile}`}>
                  {formatMobile(x.site.contact.mobile)}
                </a>
              )}
            </div>
          )}
          <div className="flex items-center gap-2">
            <CalendarCheck className="size-4" aria-hidden /> {scheduleText(x.schedule)}
          </div>
          {x.payRatePaise !== undefined && <div>Pay: {formatMoney(x.payRatePaise)}</div>}
        </CardContent>
      </Card>
      <AssignmentAttendance a={x} />
      {x.openChangeRequest ? (
        <Alert tone="info">Your cancellation request is with our team: “{x.openChangeRequest.reason}”.</Alert>
      ) : (
        live && (
          <Card>
            <CardContent className="space-y-2 pt-4">
              <ActionError error={request.error} />
              {request.isSuccess && (
                <Alert tone="success">Request sent. Our team will get back to you.</Alert>
              )}
              {asking ? (
                <>
                  <Label htmlFor="cancel-reason">Why can you not do this work?</Label>
                  <Textarea
                    id="cancel-reason"
                    rows={3}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">
                    Cancellations after confirmation affect your reliability score.
                  </p>
                  <Button
                    variant="outline"
                    className="w-full"
                    disabled={reason.trim().length < 10}
                    loading={request.isPending}
                    onClick={() => request.mutate(reason.trim())}
                  >
                    Send cancellation request
                  </Button>
                </>
              ) : (
                <Button variant="ghost" className="w-full" onClick={() => setAsking(true)}>
                  I can&apos;t do this work
                </Button>
              )}
            </CardContent>
          </Card>
        )
      )}
    </>
  );
}

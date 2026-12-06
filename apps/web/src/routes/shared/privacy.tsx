import { Download, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import type { PrivacyRequestView } from '@bijliwala/contracts';
import { ConfirmDialog } from '@/components/layout/confirm-dialog';
import { EmptyState, PageHeader, StatusBadge } from '@/components/layout/page-parts';
import { Button } from '@/components/ui/button';
import {
  Alert,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  Label,
  Skeleton,
  Textarea,
} from '@/components/ui/primitives';
import { ActionError } from '@/features/allocation/components';
import { useCancelErasure, useExportMyData, useMyPrivacy, useRequestErasure } from '@/features/privacy/api';
import { formatDate, formatDateTime, humanize } from '@/lib/format';

/**
 * "Privacy and my data" (DPDP Act 2023, SRS §10.4), shared by every portal: what the person agreed
 * to, a download of everything held about them, and a request to erase their account.
 */
export function MyPrivacyPage() {
  const overview = useMyPrivacy();
  const exportData = useExportMyData();
  const cancel = useCancelErasure();
  const [asking, setAsking] = useState(false);

  if (overview.isLoading) return <Skeleton className="h-64" />;
  if (overview.isError || !overview.data)
    return <Alert>We could not load your privacy settings. Please try again.</Alert>;
  const data = overview.data;
  const open = data.requests.find((r) => r.status === 'PENDING');

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="Privacy and my data"
        description="Your rights under the Digital Personal Data Protection Act, 2023."
      />

      <Card>
        <CardHeader>
          <CardTitle>Download my data</CardTitle>
          <CardDescription>
            One file with your account, profile, documents list, work history, attendance and payments. Secret
            values such as bank and ID numbers are shown only as their last four digits.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ActionError error={exportData.error} />
          <Button onClick={() => exportData.mutate()} loading={exportData.isPending}>
            <Download /> Download my data
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>What I agreed to</CardTitle>
        </CardHeader>
        <CardContent>
          {data.consents.length === 0 ? (
            <p className="text-sm text-muted-foreground">No consents recorded.</p>
          ) : (
            <ul className="divide-y text-sm">
              {data.consents.map((c) => (
                <li
                  key={`${c.source}-${c.code}-${c.version}`}
                  className="flex flex-wrap justify-between gap-2 py-2"
                >
                  <span>
                    <span className="font-medium">{humanize(c.code)}</span>{' '}
                    <span className="text-muted-foreground">version {c.version}</span>
                  </span>
                  <span className="text-muted-foreground">{formatDateTime(c.acceptedAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Delete my account</CardTitle>
          <CardDescription>
            We remove your name, contact details, documents and photos and close your account. Invoices,
            payments and audit records are kept in anonymous form because the law requires it. This cannot be
            undone.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <ActionError error={cancel.error} />
          {open ? (
            <Alert tone="info">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  Request {open.requestNo} is with our team. We will respond by {formatDate(open.dueBy)}.
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  loading={cancel.isPending}
                  onClick={() => cancel.mutate(open.id)}
                >
                  Withdraw request
                </Button>
              </div>
            </Alert>
          ) : (
            <Button variant="destructive" onClick={() => setAsking(true)}>
              Ask to delete my account
            </Button>
          )}
          {data.grievanceEmail && (
            <p className="text-sm text-muted-foreground">
              Questions or complaints: write to our grievance officer at{' '}
              <a className="text-primary underline" href={`mailto:${data.grievanceEmail}`}>
                {data.grievanceEmail}
              </a>
              .
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>My requests</CardTitle>
        </CardHeader>
        <CardContent>
          {data.requests.length === 0 ? (
            <EmptyState icon={ShieldCheck} title="No requests yet" />
          ) : (
            <ul className="divide-y text-sm">
              {data.requests.map((r) => (
                <RequestRow key={r.id} request={r} />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <ErasureDialog open={asking} onOpenChange={setAsking} />
    </div>
  );
}

function RequestRow({ request: r }: { request: PrivacyRequestView }) {
  return (
    <li className="space-y-1 py-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">
          {r.requestNo} · {humanize(r.type)}
        </span>
        <StatusBadge status={r.status} />
      </div>
      <p className="text-muted-foreground">Asked on {formatDateTime(r.requestedAt)}</p>
      {r.decisionNote && <p>Our note: {r.decisionNote}</p>}
    </li>
  );
}

function ErasureDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const request = useRequestErasure();
  const [reason, setReason] = useState('');
  const [confirm, setConfirm] = useState(false);
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) request.reset();
      }}
      title="Delete my account"
      description="Our team checks that nothing is still running (such as live work or unpaid wages) and then deletes your data."
      confirmLabel="Send request"
      destructive
      onConfirm={async () => {
        if (!confirm) throw new Error('not confirmed');
        await request.mutateAsync({ reason: reason.trim() || undefined, confirm: true });
      }}
    >
      <div className="space-y-3">
        <ActionError error={request.error} />
        <div className="space-y-1">
          <Label htmlFor="erasure-reason">Reason (optional)</Label>
          <Textarea
            id="erasure-reason"
            value={reason}
            maxLength={1000}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
        <label className="flex items-start gap-2 text-sm">
          <Checkbox checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />
          <span>I understand my account cannot be restored after it is deleted.</span>
        </label>
        {!confirm && <p className="text-xs text-muted-foreground">Tick the box to send the request.</p>}
      </div>
    </ConfirmDialog>
  );
}

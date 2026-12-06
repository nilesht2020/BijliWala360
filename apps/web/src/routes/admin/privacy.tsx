import type { ColumnDef } from '@tanstack/react-table';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { PRIVACY_REQUEST_STATUSES, type PrivacyRequestView } from '@bijliwala/contracts';
import { DataTable, useListParams } from '@/components/data-table/data-table';
import { ConfirmDialog } from '@/components/layout/confirm-dialog';
import { PageHeader, StatusBadge } from '@/components/layout/page-parts';
import { Button } from '@/components/ui/button';
import { Input, Label, Select, Textarea } from '@/components/ui/primitives';
import { ActionError } from '@/features/allocation/components';
import { useAdminPrivacyRequests, usePrivacyDecision, useRecordErasure } from '@/features/privacy/api';
import { formatDate, formatDateTime, humanize } from '@/lib/format';

type Decision = { request: PrivacyRequestView; decision: 'complete' | 'reject' };

/** Grievance officer queue for DPDP erasure requests (SRS §10.4). */
export function PrivacyRequestsPage() {
  const { page, pageSize, filters, setPage, setFilter } = useListParams(['status', 'q'] as const);
  const status = filters.status ?? 'PENDING';
  const list = useAdminPrivacyRequests({
    page,
    pageSize,
    status: status === 'ALL' ? undefined : status,
    q: filters.q || undefined,
  });
  const [deciding, setDeciding] = useState<Decision | null>(null);
  const [recording, setRecording] = useState(false);
  const today = new Date().toISOString().slice(0, 10);

  const cols: ColumnDef<PrivacyRequestView, unknown>[] = [
    { header: 'Request', id: 'no', cell: ({ row }) => row.original.requestNo },
    {
      header: 'Person',
      id: 'p',
      cell: ({ row }) => (
        <div>
          <div className="font-medium">{row.original.userName}</div>
          <div className="text-xs text-muted-foreground">{humanize(row.original.userType)}</div>
        </div>
      ),
    },
    {
      header: 'Raised',
      id: 'r',
      cell: ({ row }) => (
        <div>
          <div>{formatDateTime(row.original.requestedAt)}</div>
          <div className="text-xs text-muted-foreground">
            {row.original.channel === 'SELF' ? 'By the person' : 'Recorded by staff'}
          </div>
        </div>
      ),
    },
    {
      header: 'Respond by',
      id: 'due',
      cell: ({ row }) => {
        const overdue = row.original.status === 'PENDING' && row.original.dueBy.slice(0, 10) < today;
        return (
          <span className={overdue ? 'font-medium text-destructive' : undefined}>
            {formatDate(row.original.dueBy)}
            {overdue && ' (overdue)'}
          </span>
        );
      },
    },
    {
      header: 'Blocked by',
      id: 'b',
      cell: ({ row }) =>
        row.original.blockers?.length ? (
          <ul className="text-warning">
            {row.original.blockers.map((b) => (
              <li key={b.code}>{b.message}</li>
            ))}
          </ul>
        ) : (
          '—'
        ),
    },
    {
      header: 'Status',
      id: 's',
      cell: ({ row }) => (
        <div>
          <StatusBadge status={row.original.status} />
          {row.original.decisionNote && (
            <div className="mt-1 max-w-xs text-xs text-muted-foreground">{row.original.decisionNote}</div>
          )}
        </div>
      ),
    },
    {
      header: '',
      id: 'a',
      cell: ({ row }) =>
        row.original.status === 'PENDING' && (
          <div className="flex justify-end gap-1">
            <Button
              size="sm"
              variant="destructive"
              disabled={!!row.original.blockers?.length}
              title={row.original.blockers?.length ? 'Clear the blockers first' : undefined}
              onClick={() => setDeciding({ request: row.original, decision: 'complete' })}
            >
              Erase
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setDeciding({ request: row.original, decision: 'reject' })}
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
        title="Privacy requests"
        description="Requests to delete personal data under the DPDP Act. Erasure anonymises the account and keeps financial and audit records."
        actions={
          <Button onClick={() => setRecording(true)}>
            <Plus /> Record a request
          </Button>
        }
      />
      <DataTable
        columns={cols}
        data={list.data?.items}
        meta={list.data?.meta}
        isLoading={list.isLoading}
        onPageChange={setPage}
        emptyTitle="No privacy requests"
        toolbar={
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              placeholder="Search by request number or name"
              aria-label="Search"
              defaultValue={filters.q ?? ''}
              onChange={(e) => setFilter('q', e.target.value)}
              className="sm:w-72"
            />
            <Select
              value={status}
              onChange={(e) => setFilter('status', e.target.value)}
              className="sm:w-48"
              aria-label="Status"
            >
              {PRIVACY_REQUEST_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {humanize(s)}
                </option>
              ))}
              <option value="ALL">All</option>
            </Select>
          </div>
        }
      />
      {deciding && (
        <DecisionDialog key={deciding.request.id} {...deciding} onClose={() => setDeciding(null)} />
      )}
      <RecordDialog open={recording} onOpenChange={setRecording} />
    </>
  );
}

function DecisionDialog({ request, decision, onClose }: Decision & { onClose: () => void }) {
  const decide = usePrivacyDecision();
  const [note, setNote] = useState('');
  const erase = decision === 'complete';
  return (
    <ConfirmDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={erase ? `Erase ${request.userName}'s data?` : `Reject ${request.requestNo}?`}
      description={
        erase
          ? 'The account is closed and its name, contact details, documents and photos are removed. This cannot be undone.'
          : 'The person sees your note. Give the legal reason for keeping the data.'
      }
      confirmLabel={erase ? 'Erase data' : 'Reject request'}
      destructive={erase}
      onConfirm={async () => {
        await decide.mutateAsync({ id: request.id, decision, note: note.trim() });
      }}
    >
      <div className="space-y-1">
        <ActionError error={decide.error} />
        <Label htmlFor="privacy-note">{erase ? 'How the request was verified' : 'Reason'}</Label>
        <Textarea id="privacy-note" value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
      </div>
    </ConfirmDialog>
  );
}

function RecordDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const record = useRecordErasure();
  const [userId, setUserId] = useState('');
  const [reason, setReason] = useState('');
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) {
          record.reset();
          setUserId('');
          setReason('');
        }
      }}
      title="Record an erasure request"
      description="For a request received by email or letter. Find the user ID on the Users page."
      confirmLabel="Record request"
      onConfirm={async () => {
        await record.mutateAsync({ userId: userId.trim(), reason: reason.trim() });
      }}
    >
      <div className="space-y-3">
        <ActionError error={record.error} />
        <div className="space-y-1">
          <Label htmlFor="privacy-user">User ID</Label>
          <Input id="privacy-user" value={userId} onChange={(e) => setUserId(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="privacy-reason">Request details</Label>
          <Textarea
            id="privacy-reason"
            value={reason}
            maxLength={1000}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
      </div>
    </ConfirmDialog>
  );
}

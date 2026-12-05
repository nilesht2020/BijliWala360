import type { ColumnDef } from '@tanstack/react-table';
import { ArrowLeft, FileText, Play } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { PAYROLL_RUN_STATUSES, type PayrollLineView, type PayrollRunView } from '@bijliwala/contracts';
import { useCan } from '@/app/auth';
import { DataTable, useListParams } from '@/components/data-table/data-table';
import { ConfirmDialog } from '@/components/layout/confirm-dialog';
import { PageHeader, StatusBadge } from '@/components/layout/page-parts';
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
} from '@/components/ui/primitives';
import { ActionError } from '@/features/allocation/components';
import {
  openPayslip,
  usePayrollActions,
  usePayrollLines,
  usePayrollRun,
  usePayrollRuns,
} from '@/features/finance/api';
import { todayIst } from '@/features/finance/components';
import { formatDate, formatDateTime, formatMoney, humanize } from '@/lib/format';

const runCols: ColumnDef<PayrollRunView, unknown>[] = [
  {
    header: 'Run',
    id: 'no',
    cell: ({ row }) => (
      <Link className="font-medium underline" to={`/admin/payroll/${row.original.id}`}>
        {row.original.runNo}
      </Link>
    ),
  },
  {
    header: 'Period',
    id: 'p',
    cell: ({ row }) => `${formatDate(row.original.periodFrom)} – ${formatDate(row.original.periodTo)}`,
  },
  { header: 'People', id: 'l', cell: ({ row }) => row.original.totals.lines },
  { header: 'Days', id: 'd', cell: ({ row }) => row.original.totals.attendanceDays },
  {
    header: 'Net pay',
    id: 'n',
    cell: ({ row }) => <span className="tabular">{formatMoney(row.original.totals.netPaise)}</span>,
  },
  { header: 'Created', id: 'c', cell: ({ row }) => formatDateTime(row.original.createdAt) },
  { header: 'Status', id: 's', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
];

export function PayrollRunsPage() {
  const { page, pageSize, filters, setPage, setFilter } = useListParams(['status'] as const);
  const runs = usePayrollRuns({ page, pageSize, ...filters });
  const act = usePayrollActions();
  const canPrepare = useCan('payroll.prepare');
  const navigate = useNavigate();
  const [from, setFrom] = useState(todayIst().slice(0, 8) + '01');
  const [to, setTo] = useState(todayIst());
  return (
    <>
      <PageHeader
        title="Payroll"
        description="Pays approved attendance at each person's wage rate. A day is paid once; someone other than the preparer approves."
      />
      {canPrepare && (
        <Card className="mb-4">
          <CardHeader>
            <CardTitle className="text-base">New payroll run</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap items-end gap-3">
            <div>
              <Label htmlFor="pr-from">From</Label>
              <Input id="pr-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="pr-to">To</Label>
              <Input id="pr-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
            <Button
              loading={act.create.isPending}
              onClick={() =>
                act.create.mutate(
                  { periodFrom: from, periodTo: to },
                  { onSuccess: (r) => navigate(`/admin/payroll/${r.id}`) },
                )
              }
            >
              <Play aria-hidden /> Calculate
            </Button>
            <div className="w-full">
              <ActionError error={act.create.error} />
            </div>
          </CardContent>
        </Card>
      )}
      <DataTable
        columns={runCols}
        data={runs.data?.items}
        meta={runs.data?.meta}
        isLoading={runs.isLoading}
        onPageChange={setPage}
        emptyTitle="No payroll runs yet"
        toolbar={
          <Select
            value={filters.status ?? ''}
            onChange={(e) => setFilter('status', e.target.value || undefined)}
            className="sm:w-44"
            aria-label="Status"
          >
            <option value="">All statuses</option>
            {PAYROLL_RUN_STATUSES.map((s) => (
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

export function PayrollRunPage() {
  const { id } = useParams();
  const run = usePayrollRun(id);
  const lines = usePayrollLines(id);
  const act = usePayrollActions();
  const canApprove = useCan('payroll.approve');
  const canPrepare = useCan('payroll.prepare');
  const canPay = useCan('payroll.pay');
  const [dialog, setDialog] = useState<'approve' | 'cancel' | null>(null);
  const [paying, setPaying] = useState<PayrollLineView | null>(null);
  const [holding, setHolding] = useState<PayrollLineView | null>(null);
  const [paidOn, setPaidOn] = useState(todayIst());
  const [ref, setRef] = useState('');
  const [reason, setReason] = useState('');
  if (run.isLoading) return <Skeleton className="h-96 w-full" />;
  if (!run.data) return <ActionError error={run.error} />;
  const r = run.data;
  const payable = r.status === 'APPROVED' || r.status === 'PARTIALLY_PAID';
  const cols: ColumnDef<PayrollLineView, unknown>[] = [
    {
      header: 'Person',
      id: 'p',
      cell: ({ row }) => (
        <span>
          {row.original.personName}
          {row.original.payeeType === 'VENDOR' && (
            <span className="block text-xs text-muted-foreground">Paid to {row.original.payeeName}</span>
          )}
        </span>
      ),
    },
    { header: 'Days', id: 'd', cell: ({ row }) => row.original.days },
    { header: 'OT hrs', id: 'o', cell: ({ row }) => (row.original.overtimeMinutes / 60).toFixed(1) },
    {
      header: 'Gross',
      id: 'g',
      cell: ({ row }) => <span className="tabular">{formatMoney(row.original.grossPaise)}</span>,
    },
    {
      header: 'Deductions',
      id: 'de',
      cell: ({ row }) => (
        <span className="tabular">{formatMoney(row.original.grossPaise - row.original.netPaise)}</span>
      ),
    },
    {
      header: 'Net',
      id: 'n',
      cell: ({ row }) => <span className="tabular font-medium">{formatMoney(row.original.netPaise)}</span>,
    },
    {
      header: 'Status',
      id: 's',
      cell: ({ row }) => (
        <span>
          <StatusBadge status={row.original.status} />
          {row.original.transactionRef && (
            <span className="block text-xs text-muted-foreground">
              {formatDate(row.original.paidOn)} · {row.original.transactionRef}
            </span>
          )}
          {row.original.holdReason && (
            <span className="block text-xs text-muted-foreground">{row.original.holdReason}</span>
          )}
        </span>
      ),
    },
    {
      header: '',
      id: 'a',
      cell: ({ row }) => {
        const l = row.original;
        return (
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" aria-label="Payslip" onClick={() => openPayslip(l.id, 'admin')}>
              <FileText />
            </Button>
            {canPay && l.status === 'PENDING' && (
              <Button size="sm" variant="outline" onClick={() => setHolding(l)}>
                Hold
              </Button>
            )}
            {canPay && l.status === 'ON_HOLD' && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => act.hold.mutate({ lineId: l.id, reason: null })}
              >
                Release
              </Button>
            )}
            {canPay && payable && l.status === 'PENDING' && (
              <Button size="sm" onClick={() => setPaying(l)}>
                Mark paid
              </Button>
            )}
          </div>
        );
      },
    },
  ];
  return (
    <>
      <Link to="/admin/payroll" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Payroll
      </Link>
      <PageHeader
        title={`Payroll ${r.runNo}`}
        description={`${formatDate(r.periodFrom)} to ${formatDate(r.periodTo)} · ${r.totals.lines} people · net ${formatMoney(r.totals.netPaise)}`}
        actions={
          <>
            <StatusBadge status={r.status} />
            {canPrepare && r.status === 'CALCULATED' && (
              <Button variant="outline" onClick={() => setDialog('cancel')}>
                Cancel run
              </Button>
            )}
            {canApprove && r.status === 'CALCULATED' && (
              <Button onClick={() => setDialog('approve')}>Approve</Button>
            )}
          </>
        }
      />
      <ActionError error={act.approve.error ?? act.cancel.error ?? act.markPaid.error ?? act.hold.error} />
      <DataTable
        columns={cols}
        data={lines.data}
        meta={
          lines.data
            ? { page: 1, pageSize: Math.max(1, lines.data.length), total: lines.data.length }
            : undefined
        }
        isLoading={lines.isLoading}
        onPageChange={() => undefined}
        emptyTitle="No lines"
      />
      <ConfirmDialog
        open={dialog === 'approve'}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Approve this payroll?"
        description={`Posts ${formatMoney(r.totals.grossPaise)} of wages to the payroll ledger. Lines can then be paid.`}
        confirmLabel="Approve"
        onConfirm={async () => {
          await act.approve.mutateAsync(r.id);
        }}
      />
      <ConfirmDialog
        open={dialog === 'cancel'}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Cancel this run?"
        description="Its attendance days become payable again in a new run."
        confirmLabel="Cancel run"
        destructive
        onConfirm={async () => {
          await act.cancel.mutateAsync(r.id);
        }}
      />
      <ConfirmDialog
        open={!!paying}
        onOpenChange={(o) => !o && setPaying(null)}
        title={`Pay ${paying?.payeeName ?? ''}`}
        description={paying ? `${formatMoney(paying.netPaise)} net` : undefined}
        confirmLabel="Mark paid"
        onConfirm={async () => {
          await act.markPaid.mutateAsync({ lineId: paying?.id ?? '', paidOn, transactionRef: ref.trim() });
          setRef('');
        }}
      >
        <Label htmlFor="paid-on">Paid on</Label>
        <Input id="paid-on" type="date" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
        <Label htmlFor="paid-ref">Bank reference</Label>
        <Input id="paid-ref" value={ref} onChange={(e) => setRef(e.target.value)} />
      </ConfirmDialog>
      <ConfirmDialog
        open={!!holding}
        onOpenChange={(o) => !o && setHolding(null)}
        title={`Hold pay for ${holding?.personName ?? ''}?`}
        confirmLabel="Hold"
        onConfirm={async () => {
          await act.hold.mutateAsync({ lineId: holding?.id ?? '', reason: reason.trim() });
          setReason('');
        }}
      >
        <Label htmlFor="hold-reason">Reason</Label>
        <Input id="hold-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
      </ConfirmDialog>
    </>
  );
}

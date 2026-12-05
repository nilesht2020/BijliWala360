import type { ColumnDef } from '@tanstack/react-table';
import { ArrowLeft, Eye, FileText, Play, Plus, Upload } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  INVOICE_STATUSES,
  PAYMENT_STATUSES,
  RECON_RESULTS,
  type BusinessPaymentView,
  type BusinessRefundView,
  type InvoiceView,
  type JobView,
  type ReconItemView,
  type ReconRunView,
} from '@bijliwala/contracts';
import { useAuth, useCan } from '@/app/auth';
import { FileUpload } from '@/components/forms/file-upload';
import { MoneyInput } from '@/components/forms/inputs';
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
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
} from '@/components/ui/primitives';
import { useToast } from '@/components/ui/toast';
import { ActionError } from '@/features/allocation/components';
import {
  openInvoicePdf,
  useAgeing,
  useBusinessRefunds,
  useInvoice,
  useInvoiceActions,
  useInvoices,
  usePayment,
  usePaymentActions,
  usePayments,
  useReconActions,
  useReconItems,
  useReconRuns,
  useUnapplied,
} from '@/features/finance/api';
import { InvoiceSummary, OfflinePaymentDialog, todayIst } from '@/features/finance/components';
import { documentUploadApi, openDocument } from '@/features/providers/api';
import { formatDate, formatDateTime, formatMoney, humanize } from '@/lib/format';

/** Small dialog that asks for one line of text (a reason, reference or note). */
function TextPrompt({
  open,
  onOpenChange,
  title,
  label,
  confirmLabel,
  destructive,
  onConfirm,
  children,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  label: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: (text: string) => Promise<unknown>;
  children?: ReactNode;
}) {
  const [text, setText] = useState('');
  const [error, setError] = useState<unknown>(null);
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          setText('');
          setError(null);
        }
        onOpenChange(o);
      }}
      title={title}
      confirmLabel={confirmLabel}
      destructive={destructive}
      onConfirm={async () => {
        setError(null);
        try {
          if (text.trim().length < 3) throw new Error('Please write at least a few words.');
          await onConfirm(text.trim());
          setText('');
        } catch (e) {
          setError(e);
          throw e;
        }
      }}
    >
      <ActionError error={error} />
      {children}
      <Label htmlFor="prompt-text">{label}</Label>
      <Textarea id="prompt-text" value={text} onChange={(e) => setText(e.target.value)} rows={3} />
    </ConfirmDialog>
  );
}

/* =============================================================== invoices (FR-INVC, FR-BIL) */

const invoiceCols = (base: string): ColumnDef<InvoiceView, unknown>[] => [
  {
    header: 'Invoice',
    id: 'no',
    cell: ({ row }) => (
      <Link className="font-medium underline" to={`${base}/${row.original.id}`}>
        {row.original.invoiceNo ?? 'Draft'}
      </Link>
    ),
  },
  { header: 'Company', id: 'co', cell: ({ row }) => row.original.companyName ?? '—' },
  { header: 'Job', id: 'job', cell: ({ row }) => row.original.jobNo ?? '—' },
  {
    header: 'Basis',
    id: 'b',
    cell: ({ row }) =>
      row.original.basis === 'MILESTONE'
        ? humanize(row.original.milestoneRef ?? 'Milestone')
        : `${formatDate(row.original.period?.from)} – ${formatDate(row.original.period?.to)}`,
  },
  { header: 'Due', id: 'due', cell: ({ row }) => formatDate(row.original.dueDate) },
  {
    header: 'Total',
    id: 't',
    cell: ({ row }) => <span className="tabular">{formatMoney(row.original.totalPaise)}</span>,
  },
  {
    header: 'Balance',
    id: 'bal',
    cell: ({ row }) => <span className="tabular">{formatMoney(row.original.balancePaise)}</span>,
  },
  { header: 'Status', id: 'st', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
];

function BillingRunCard() {
  const act = useInvoiceActions();
  const toast = useToast();
  const [from, setFrom] = useState(todayIst().slice(0, 8) + '01');
  const [to, setTo] = useState(todayIst());
  return (
    <Card className="mb-4">
      <CardHeader>
        <CardTitle className="text-base">Billing run</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Creates a draft invoice per job from attendance the company has confirmed in this period. A day is
          billed only once.
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <Label htmlFor="br-from">From</Label>
            <Input id="br-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="br-to">To</Label>
            <Input id="br-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <Button
            loading={act.billingRun.isPending}
            onClick={() =>
              act.billingRun.mutate(
                { from, to },
                {
                  onSuccess: (r) =>
                    toast({
                      title: `${r.created.length} draft invoice${r.created.length === 1 ? '' : 's'} created`,
                      description: r.skipped.length ? `${r.skipped.length} job(s) skipped.` : undefined,
                      tone: 'success',
                    }),
                },
              )
            }
          >
            <Play aria-hidden /> Run billing
          </Button>
        </div>
        <ActionError error={act.billingRun.error} />
      </CardContent>
    </Card>
  );
}

export function AdminInvoicesPage() {
  const { page, pageSize, filters, setPage, setFilter } = useListParams(['status', 'overdue'] as const);
  const list = useInvoices({ page, pageSize, ...filters }, 'admin');
  const canManage = useCan('invoice.manage');
  return (
    <>
      <PageHeader
        title="Invoices"
        description="Draft, issue and collect. Issued invoices get the next gap-free number and post to the ledger."
        actions={
          <Button asChild variant="outline">
            <Link to="/admin/receivables">Receivables</Link>
          </Button>
        }
      />
      {canManage && <BillingRunCard />}
      <DataTable
        columns={invoiceCols('/admin/invoices')}
        data={list.data?.items}
        meta={list.data?.meta}
        isLoading={list.isLoading}
        onPageChange={setPage}
        emptyTitle="No invoices"
        emptyDescription="Generate one from a job's Invoices tab, or run billing."
        toolbar={
          <>
            <Select
              value={filters.status ?? ''}
              onChange={(e) => setFilter('status', e.target.value || undefined)}
              className="sm:w-44"
              aria-label="Status"
            >
              <option value="">All statuses</option>
              {INVOICE_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {humanize(s)}
                </option>
              ))}
            </Select>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={filters.overdue === 'true'}
                onChange={(e) => setFilter('overdue', e.target.checked ? 'true' : undefined)}
              />
              Overdue
            </label>
          </>
        }
      />
    </>
  );
}

/** The job workspace's Invoices tab: generate milestone or attendance invoices for this job. */
export function JobInvoicesTab({ job }: { job: JobView }) {
  const list = useInvoices({ page: 1, pageSize: 50, jobId: job.id }, 'admin');
  const act = useInvoiceActions();
  const canManage = useCan('invoice.manage');
  const navigate = useNavigate();
  const [basis, setBasis] = useState<'MILESTONE' | 'ATTENDANCE'>('ATTENDANCE');
  const [milestoneRef, setMilestoneRef] = useState('ADVANCE');
  const [from, setFrom] = useState(todayIst().slice(0, 8) + '01');
  const [to, setTo] = useState(todayIst());
  return (
    <div className="space-y-4">
      {canManage && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">New invoice</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap items-end gap-3">
            <div>
              <Label htmlFor="inv-basis">Bill</Label>
              <Select id="inv-basis" value={basis} onChange={(e) => setBasis(e.target.value as typeof basis)}>
                <option value="ATTENDANCE">Confirmed attendance</option>
                <option value="MILESTONE">A quotation milestone</option>
              </Select>
            </div>
            {basis === 'MILESTONE' ? (
              <div>
                <Label htmlFor="inv-ms">Milestone</Label>
                <Input
                  id="inv-ms"
                  value={milestoneRef}
                  onChange={(e) => setMilestoneRef(e.target.value)}
                  placeholder="ADVANCE or the milestone name"
                />
              </div>
            ) : (
              <>
                <div>
                  <Label htmlFor="inv-from">From</Label>
                  <Input id="inv-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
                </div>
                <div>
                  <Label htmlFor="inv-to">To</Label>
                  <Input id="inv-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
                </div>
              </>
            )}
            <Button
              loading={act.generate.isPending}
              onClick={() =>
                act.generate.mutate(
                  { jobId: job.id, basis, ...(basis === 'MILESTONE' ? { milestoneRef } : { from, to }) },
                  { onSuccess: (inv) => navigate(`/admin/invoices/${inv.id}`) },
                )
              }
            >
              <Plus aria-hidden /> Create draft
            </Button>
          </CardContent>
          <CardContent>
            <ActionError error={act.generate.error} />
          </CardContent>
        </Card>
      )}
      <DataTable
        columns={invoiceCols('/admin/invoices')}
        data={list.data?.items}
        meta={list.data?.meta}
        isLoading={list.isLoading}
        onPageChange={() => undefined}
        emptyTitle="No invoices for this job yet"
      />
    </div>
  );
}

export function AdminInvoicePage() {
  const { id } = useParams();
  const inv = useInvoice(id, 'admin');
  const act = useInvoiceActions();
  const canManage = useCan('invoice.manage');
  const canRecord = useCan('payment.record_offline');
  const { user } = useAuth();
  const toast = useToast();
  const [dialog, setDialog] = useState<'cancel' | 'credit' | 'issue' | 'offline' | null>(null);
  const [creditPaise, setCreditPaise] = useState<number | null>(null);
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState<string | null>(null);
  if (inv.isLoading) return <Skeleton className="h-96 w-full" />;
  if (!inv.data) return <ActionError error={inv.error} />;
  const i = inv.data;
  const draft = i.status === 'DRAFT';
  const payable = ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'].includes(i.status);
  const err = act.issue.error ?? act.cancel.error ?? act.creditNote.error ?? act.update.error ?? null;
  return (
    <>
      <Link
        to="/admin/invoices"
        className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden /> Invoices
      </Link>
      <PageHeader
        title={i.invoiceNo ? `Invoice ${i.invoiceNo}` : 'Draft invoice'}
        description={i.companyName}
        actions={
          <>
            <Button variant="outline" onClick={() => openInvoicePdf(i, 'admin')}>
              <FileText aria-hidden /> PDF
            </Button>
            {canManage && draft && <Button onClick={() => setDialog('issue')}>Issue</Button>}
            {canManage && payable && i.balancePaise > 0 && (
              <Button variant="outline" onClick={() => setDialog('credit')}>
                Credit note
              </Button>
            )}
            {canRecord && payable && (
              <Button variant="outline" onClick={() => setDialog('offline')}>
                Record payment
              </Button>
            )}
            {canManage && (draft || (payable && i.paidPaise === 0 && i.creditedPaise === 0)) && (
              <Button variant="outline" onClick={() => setDialog('cancel')}>
                {draft ? 'Discard' : 'Void'}
              </Button>
            )}
          </>
        }
      />
      <ActionError error={err} />
      {canManage && draft && (
        <Card className="mb-4">
          <CardContent className="flex flex-wrap items-end gap-3 pt-6">
            <div>
              <Label htmlFor="due">Due date (optional)</Label>
              <Input
                id="due"
                type="date"
                value={dueDate || i.dueDate || ''}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>
            <div className="min-w-64 flex-1">
              <Label htmlFor="notes">Notes on the invoice</Label>
              <Input id="notes" value={notes ?? i.notes ?? ''} onChange={(e) => setNotes(e.target.value)} />
            </div>
            <Button
              variant="outline"
              loading={act.update.isPending}
              onClick={() =>
                act.update.mutate({
                  id: i.id,
                  ...(dueDate ? { dueDate } : {}),
                  ...(notes !== null ? { notes } : {}),
                })
              }
            >
              Save
            </Button>
          </CardContent>
        </Card>
      )}
      <Card>
        <CardContent className="pt-6">
          <InvoiceSummary inv={i} />
        </CardContent>
      </Card>
      <ConfirmDialog
        open={dialog === 'issue'}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Issue this invoice?"
        description={`It gets the next invoice number, posts ${formatMoney(i.totalPaise)} to receivables and is sent to the company. It cannot be edited afterwards; use a credit note.`}
        confirmLabel="Issue"
        onConfirm={async () => {
          act.issue.reset();
          const r = await act.issue.mutateAsync(i.id);
          toast({ title: `Invoice ${r.invoiceNo} issued`, tone: 'success' });
          setDialog(null);
        }}
      />
      <TextPrompt
        open={dialog === 'cancel'}
        onOpenChange={(o) => !o && setDialog(null)}
        title={draft ? 'Discard this draft?' : 'Void this invoice?'}
        label="Reason"
        confirmLabel={draft ? 'Discard' : 'Void'}
        destructive
        onConfirm={async (reason) => {
          await act.cancel.mutateAsync({ id: i.id, reason });
          setDialog(null);
        }}
      >
        <p className="text-sm text-muted-foreground">Any attendance it billed becomes billable again.</p>
      </TextPrompt>
      <TextPrompt
        open={dialog === 'credit'}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Issue a credit note"
        label="Reason"
        confirmLabel="Issue credit note"
        onConfirm={async (reason) => {
          if (!creditPaise) throw new Error('Enter the taxable amount to credit.');
          await act.creditNote.mutateAsync({ id: i.id, taxablePaise: creditPaise, reason });
          setCreditPaise(null);
          setDialog(null);
        }}
      >
        <Label htmlFor="cn-amt">Taxable amount to credit (GST is added in proportion)</Label>
        <MoneyInput id="cn-amt" value={creditPaise} onChange={setCreditPaise} />
      </TextPrompt>
      {dialog === 'offline' && (
        <OfflinePaymentDialog
          open
          onOpenChange={(o) => !o && setDialog(null)}
          side="admin"
          companyId={i.companyId}
          proofOwner={user ? { type: 'PLATFORM', id: user.id } : undefined}
          invoices={[i]}
        />
      )}
    </>
  );
}

/* =============================================================== receivables (FR-REC-04) */

export function ReceivablesPage() {
  const ageing = useAgeing();
  const unapplied = useUnapplied();
  const buckets = [
    ['current', 'Not yet due'],
    ['d1to30', '1–30 days'],
    ['d31to60', '31–60'],
    ['d61to90', '61–90'],
    ['over90', '90+'],
  ] as const;
  return (
    <>
      <PageHeader
        title="Receivables"
        description="What each company owes, by how late it is, and money not yet applied."
      />
      <Card className="mb-4">
        <CardHeader>
          <CardTitle className="text-base">Ageing</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {ageing.isLoading ? (
            <Skeleton className="h-32 w-full" />
          ) : !ageing.data?.length ? (
            <EmptyState title="Nothing outstanding" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Company</TableHead>
                  {buckets.map(([, l]) => (
                    <TableHead key={l} className="text-right">
                      {l}
                    </TableHead>
                  ))}
                  <TableHead className="text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {ageing.data.map((r) => (
                  <TableRow key={r.companyId}>
                    <TableCell>{r.companyName}</TableCell>
                    {buckets.map(([k]) => (
                      <TableCell key={k} className="tabular text-right">
                        {r[k] ? formatMoney(r[k]) : '—'}
                      </TableCell>
                    ))}
                    <TableCell className="tabular text-right font-semibold">
                      {formatMoney(r.totalPaise)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Unapplied money</CardTitle>
        </CardHeader>
        <CardContent>
          {!unapplied.data?.length ? (
            <p className="text-sm text-muted-foreground">Every received payment is applied to an invoice.</p>
          ) : (
            <ul className="divide-y text-sm">
              {unapplied.data.map((u) => (
                <li key={u.paymentId} className="flex justify-between py-2">
                  <Link className="underline" to={`/admin/business-payments/${u.paymentId}`}>
                    {u.paymentNo} · {u.companyName}
                  </Link>
                  <span className="tabular">{formatMoney(u.unappliedPaise)}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}

/* =============================================================== payments and refunds (FR-BPAY, FR-RFD) */

const paymentCols: ColumnDef<BusinessPaymentView, unknown>[] = [
  {
    header: 'Payment',
    id: 'no',
    cell: ({ row }) => (
      <Link className="font-medium underline" to={`/admin/business-payments/${row.original.id}`}>
        {row.original.paymentNo}
      </Link>
    ),
  },
  { header: 'Company', id: 'co', cell: ({ row }) => row.original.companyName ?? '—' },
  {
    header: 'Method',
    id: 'm',
    cell: ({ row }) =>
      row.original.mode === 'ONLINE'
        ? 'Online'
        : `${humanize(row.original.method ?? '')} · ${row.original.offline?.reference}`,
  },
  {
    header: 'Amount',
    id: 'a',
    cell: ({ row }) => <span className="tabular">{formatMoney(row.original.amountPaise)}</span>,
  },
  {
    header: 'Unapplied',
    id: 'u',
    cell: ({ row }) => <span className="tabular">{formatMoney(row.original.unappliedPaise)}</span>,
  },
  { header: 'Date', id: 'd', cell: ({ row }) => formatDateTime(row.original.createdAt) },
  { header: 'Status', id: 'st', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
];

function RefundsTable() {
  const { page, pageSize, setPage } = useListParams([] as const);
  const list = useBusinessRefunds({ page, pageSize });
  const act = usePaymentActions();
  const canApprove = useCan('refund.approve');
  const canComplete = useCan('payment.verify');
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [completing, setCompleting] = useState<string | null>(null);
  const cols: ColumnDef<BusinessRefundView, unknown>[] = [
    { header: 'Payment', id: 'p', cell: ({ row }) => row.original.paymentNo ?? '—' },
    { header: 'Company', id: 'c', cell: ({ row }) => row.original.companyName ?? '—' },
    {
      header: 'Amount',
      id: 'a',
      cell: ({ row }) => <span className="tabular">{formatMoney(row.original.amountPaise)}</span>,
    },
    { header: 'Reason', id: 'r', cell: ({ row }) => row.original.reason },
    { header: 'Status', id: 's', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      header: '',
      id: 'act',
      cell: ({ row }) => {
        const r = row.original;
        return (
          <div className="flex justify-end gap-2">
            {canApprove && r.status === 'PENDING_APPROVAL' && (
              <>
                <Button size="sm" variant="outline" onClick={() => setRejecting(r.id)}>
                  Reject
                </Button>
                <Button
                  size="sm"
                  loading={act.approveRefund.isPending}
                  onClick={() => act.approveRefund.mutate(r.id)}
                >
                  Approve
                </Button>
              </>
            )}
            {canComplete && r.status === 'APPROVED' && r.mode === 'OFFLINE' && (
              <Button size="sm" onClick={() => setCompleting(r.id)}>
                Mark paid back
              </Button>
            )}
          </div>
        );
      },
    },
  ];
  return (
    <>
      <ActionError error={act.approveRefund.error ?? act.rejectRefund.error ?? act.completeRefund.error} />
      <DataTable
        columns={cols}
        data={list.data?.items}
        meta={list.data?.meta}
        isLoading={list.isLoading}
        onPageChange={setPage}
        emptyTitle="No refunds"
      />
      <TextPrompt
        open={!!rejecting}
        onOpenChange={(o) => !o && setRejecting(null)}
        title="Reject this refund?"
        label="Reason"
        confirmLabel="Reject"
        destructive
        onConfirm={async (reason) => {
          await act.rejectRefund.mutateAsync({ id: rejecting ?? '', reason });
          setRejecting(null);
        }}
      />
      <TextPrompt
        open={!!completing}
        onOpenChange={(o) => !o && setCompleting(null)}
        title="Refund paid by bank transfer"
        label="Bank reference (UTR)"
        confirmLabel="Save"
        onConfirm={async (reference) => {
          await act.completeRefund.mutateAsync({ id: completing ?? '', reference });
          setCompleting(null);
        }}
      />
    </>
  );
}

export function BusinessPaymentsPage() {
  const { page, pageSize, filters, setPage, setFilter } = useListParams(['status', 'mode', 'tab'] as const);
  const tab = filters.tab === 'refunds' ? 'refunds' : 'payments';
  const list = usePayments({ page, pageSize, status: filters.status, mode: filters.mode }, 'admin');
  return (
    <>
      <PageHeader
        title="Client payments"
        description="Verify bank transfers and cheques, apply money to invoices and handle refunds. Whoever recorded a payment cannot verify it."
      />
      <div className="mb-4 flex gap-2" role="tablist">
        {(['payments', 'refunds'] as const).map((t) => (
          <Button
            key={t}
            role="tab"
            aria-selected={tab === t}
            variant={tab === t ? 'default' : 'outline'}
            size="sm"
            onClick={() => setFilter('tab', t === 'payments' ? undefined : t)}
          >
            {humanize(t)}
          </Button>
        ))}
      </div>
      {tab === 'refunds' ? (
        <RefundsTable />
      ) : (
        <DataTable
          columns={paymentCols}
          data={list.data?.items}
          meta={list.data?.meta}
          isLoading={list.isLoading}
          onPageChange={setPage}
          emptyTitle="No payments"
          toolbar={
            <>
              <Select
                value={filters.status ?? ''}
                onChange={(e) => setFilter('status', e.target.value || undefined)}
                className="sm:w-52"
                aria-label="Status"
              >
                <option value="">All statuses</option>
                {PAYMENT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {humanize(s)}
                  </option>
                ))}
              </Select>
              <Select
                value={filters.mode ?? ''}
                onChange={(e) => setFilter('mode', e.target.value || undefined)}
                className="sm:w-36"
                aria-label="Mode"
              >
                <option value="">Online and offline</option>
                <option value="ONLINE">Online</option>
                <option value="OFFLINE">Offline</option>
              </Select>
            </>
          }
        />
      )}
    </>
  );
}

export function BusinessPaymentPage() {
  const { id } = useParams();
  const p = usePayment(id);
  const act = usePaymentActions();
  const canVerify = useCan('payment.verify');
  const canRefund = useCan('refund.request');
  const toast = useToast();
  const [dialog, setDialog] = useState<'reject' | 'refund' | 'bounce' | null>(null);
  const [reversing, setReversing] = useState<string | null>(null);
  const [refundPaise, setRefundPaise] = useState<number | null>(null);
  const [allocInvoice, setAllocInvoice] = useState('');
  const [allocPaise, setAllocPaise] = useState<number | null>(null);
  const openInvoices = useInvoices(
    { page: 1, pageSize: 50, companyId: p.data?.companyId, status: undefined },
    'admin',
  );
  if (p.isLoading) return <Skeleton className="h-96 w-full" />;
  if (!p.data) return <ActionError error={p.error} />;
  const pay = p.data;
  const pendingVerify = pay.status === 'PENDING_VERIFICATION';
  const cheque = pay.method === 'CHEQUE' ? pay.offline?.cheque : undefined;
  const payable = (openInvoices.data?.items ?? []).filter((i) =>
    ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'].includes(i.status),
  );
  const err =
    act.verify.error ??
    act.reject.error ??
    act.cheque.error ??
    act.allocate.error ??
    act.reverse.error ??
    act.refund.error;
  return (
    <>
      <Link
        to="/admin/business-payments"
        className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden /> Client payments
      </Link>
      <PageHeader
        title={`Payment ${pay.paymentNo}`}
        description={`${pay.companyName ?? ''} · ${formatMoney(pay.amountPaise)}`}
        actions={
          <>
            {pay.offline && (
              <Button
                variant="outline"
                onClick={() => openDocument(pay.offline?.proofDocId ?? '', 'Payment proof')}
              >
                <Eye aria-hidden /> Proof
              </Button>
            )}
            {canVerify && pendingVerify && !cheque && (
              <>
                <Button variant="outline" onClick={() => setDialog('reject')}>
                  Reject
                </Button>
                <Button
                  loading={act.verify.isPending}
                  onClick={() =>
                    act.verify.mutate(
                      { id: pay.id },
                      { onSuccess: () => toast({ title: 'Payment verified and applied', tone: 'success' }) },
                    )
                  }
                >
                  Verify
                </Button>
              </>
            )}
            {canVerify && pendingVerify && cheque && cheque.status !== 'BOUNCED' && (
              <>
                {cheque.status === 'RECEIVED' && (
                  <Button
                    variant="outline"
                    onClick={() => act.cheque.mutate({ id: pay.id, status: 'DEPOSITED' })}
                  >
                    Deposited
                  </Button>
                )}
                <Button variant="outline" onClick={() => setDialog('bounce')}>
                  Bounced
                </Button>
                <Button
                  loading={act.cheque.isPending}
                  onClick={() => act.cheque.mutate({ id: pay.id, status: 'CLEARED' })}
                >
                  Cleared
                </Button>
              </>
            )}
            {canRefund && pay.unappliedPaise > 0 && (
              <Button variant="outline" onClick={() => setDialog('refund')}>
                Refund
              </Button>
            )}
          </>
        }
      />
      <ActionError error={err} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Details</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-y-1 text-sm">
              <dt className="text-muted-foreground">Status</dt>
              <dd>
                <StatusBadge status={pay.status} />
              </dd>
              <dt className="text-muted-foreground">Method</dt>
              <dd>
                {pay.mode === 'ONLINE' ? `Online ${pay.gateway?.method ?? ''}` : humanize(pay.method ?? '')}
              </dd>
              {pay.offline && (
                <>
                  <dt className="text-muted-foreground">Reference</dt>
                  <dd>{pay.offline.reference}</dd>
                  <dt className="text-muted-foreground">Paid on</dt>
                  <dd>{formatDate(pay.offline.paidOn)}</dd>
                  {pay.offline.bank && (
                    <>
                      <dt className="text-muted-foreground">Bank</dt>
                      <dd>{pay.offline.bank}</dd>
                    </>
                  )}
                </>
              )}
              {cheque && (
                <>
                  <dt className="text-muted-foreground">Cheque</dt>
                  <dd>
                    {humanize(cheque.status)} · dated {formatDate(cheque.date)}
                  </dd>
                </>
              )}
              {pay.gateway?.paymentId && (
                <>
                  <dt className="text-muted-foreground">Gateway id</dt>
                  <dd className="break-all">{pay.gateway.paymentId}</dd>
                </>
              )}
              <dt className="text-muted-foreground">Received</dt>
              <dd className="tabular">{formatMoney(pay.capturedPaise)}</dd>
              <dt className="text-muted-foreground">Applied</dt>
              <dd className="tabular">{formatMoney(pay.allocatedPaise)}</dd>
              <dt className="text-muted-foreground">Unapplied</dt>
              <dd className="tabular">{formatMoney(pay.unappliedPaise)}</dd>
              <dt className="text-muted-foreground">Refunded</dt>
              <dd className="tabular">{formatMoney(pay.refundedPaise)}</dd>
            </dl>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Applied to invoices</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {pay.allocations.length === 0 ? (
              <p className="text-sm text-muted-foreground">Not applied yet.</p>
            ) : (
              <ul className="divide-y text-sm">
                {pay.allocations.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-2 py-2">
                    <span className={a.reversedAt ? 'text-muted-foreground line-through' : ''}>
                      <Link className="underline" to={`/admin/invoices/${a.invoiceId}`}>
                        {a.invoiceNo}
                      </Link>{' '}
                      · {formatMoney(a.amountPaise)}
                    </span>
                    {canVerify && !a.reversedAt && (
                      <Button size="sm" variant="ghost" onClick={() => setReversing(a.id)}>
                        Reverse
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {canVerify && pay.unappliedPaise > 0 && payable.length > 0 && (
              <div className="flex flex-wrap items-end gap-2 border-t pt-3">
                <div>
                  <Label htmlFor="alloc-inv">Apply to</Label>
                  <Select
                    id="alloc-inv"
                    value={allocInvoice}
                    onChange={(e) => setAllocInvoice(e.target.value)}
                  >
                    <option value="">Choose an invoice</option>
                    {payable.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.invoiceNo} · {formatMoney(i.balancePaise)} due
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="w-36">
                  <Label htmlFor="alloc-amt">Amount</Label>
                  <MoneyInput id="alloc-amt" value={allocPaise} onChange={setAllocPaise} />
                </div>
                <Button
                  loading={act.allocate.isPending}
                  disabled={!allocInvoice || !allocPaise}
                  onClick={() =>
                    act.allocate.mutate(
                      {
                        id: pay.id,
                        allocations: [{ invoiceId: allocInvoice, amountPaise: allocPaise ?? 0 }],
                      },
                      {
                        onSuccess: () => {
                          setAllocInvoice('');
                          setAllocPaise(null);
                        },
                      },
                    )
                  }
                >
                  Apply
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
      <TextPrompt
        open={dialog === 'reject'}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Reject this payment?"
        label="Reason (shown to the company)"
        confirmLabel="Reject"
        destructive
        onConfirm={async (reason) => {
          await act.reject.mutateAsync({ id: pay.id, reason });
          setDialog(null);
        }}
      />
      <TextPrompt
        open={dialog === 'bounce'}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Cheque bounced?"
        label="Bank's note"
        confirmLabel="Mark bounced"
        destructive
        onConfirm={async (note) => {
          await act.cheque.mutateAsync({ id: pay.id, status: 'BOUNCED', note });
          setDialog(null);
        }}
      />
      <TextPrompt
        open={dialog === 'refund'}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Refund unapplied money"
        label="Reason"
        confirmLabel="Request refund"
        onConfirm={async (reason) => {
          if (!refundPaise) throw new Error('Enter the amount to refund.');
          const r = await act.refund.mutateAsync({ id: pay.id, amountPaise: refundPaise, reason });
          toast({
            title: r.status === 'PENDING_APPROVAL' ? 'Refund sent for approval' : 'Refund approved',
            tone: 'success',
          });
          setRefundPaise(null);
          setDialog(null);
        }}
      >
        <Label htmlFor="rf-amt">Amount (up to {formatMoney(pay.unappliedPaise)})</Label>
        <MoneyInput id="rf-amt" value={refundPaise} onChange={setRefundPaise} />
      </TextPrompt>
      <TextPrompt
        open={!!reversing}
        onOpenChange={(o) => !o && setReversing(null)}
        title="Reverse this allocation?"
        label="Reason"
        confirmLabel="Reverse"
        destructive
        onConfirm={async (reason) => {
          await act.reverse.mutateAsync({ allocationId: reversing ?? '', reason });
          setReversing(null);
        }}
      >
        <p className="text-sm text-muted-foreground">
          The invoice balance goes back up and the money becomes unapplied.
        </p>
      </TextPrompt>
    </>
  );
}

/* =============================================================== reconciliation (FR-REC-01..03) */

const runCols: ColumnDef<ReconRunView, unknown>[] = [
  {
    header: 'Run',
    id: 'no',
    cell: ({ row }) => (
      <Link className="font-medium underline" to={`/admin/reconciliation/${row.original.id}`}>
        {row.original.runNo}
      </Link>
    ),
  },
  {
    header: 'Source',
    id: 's',
    cell: ({ row }) => (row.original.source === 'BANK_STATEMENT' ? 'Bank statement' : 'Razorpay'),
  },
  {
    header: 'Period',
    id: 'p',
    cell: ({ row }) => `${formatDate(row.original.period.from)} – ${formatDate(row.original.period.to)}`,
  },
  { header: 'Matched', id: 'm', cell: ({ row }) => row.original.counts.matched },
  { header: 'Unmatched', id: 'u', cell: ({ row }) => row.original.counts.unmatched },
  { header: 'Exceptions', id: 'e', cell: ({ row }) => row.original.counts.exceptions },
  { header: 'Resolved', id: 'r', cell: ({ row }) => row.original.counts.resolved },
  { header: 'Started', id: 'at', cell: ({ row }) => formatDateTime(row.original.startedAt) },
];

function StatementImport() {
  const { user } = useAuth();
  const act = useReconActions();
  const navigate = useNavigate();
  const [docId, setDocId] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [map, setMap] = useState({
    date: 'Date',
    description: 'Narration',
    reference: 'Ref No',
    credit: 'Credit',
    debit: 'Debit',
  });
  const [dateFormat, setDateFormat] = useState<'DD/MM/YYYY' | 'YYYY-MM-DD' | 'MM/DD/YYYY' | 'DD-MM-YYYY'>(
    'DD/MM/YYYY',
  );
  const [from, setFrom] = useState(todayIst().slice(0, 8) + '01');
  const [to, setTo] = useState(todayIst());
  if (!user) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Import a bank statement</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <FileUpload
          accept={['text/csv', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']}
          maxSizeBytes={5 * 1024 * 1024}
          label={docId ? `Added: ${fileName}` : 'Choose CSV or Excel file'}
          hint="CSV or XLSX, up to 5 MB"
          api={documentUploadApi({ typeCode: 'BANK_STATEMENT', owner: { type: 'PLATFORM', id: user.id } })}
          onUploaded={(id, f) => {
            setDocId(id);
            setFileName(f.name);
          }}
        />
        <p className="text-sm text-muted-foreground">Column headers in the file:</p>
        <div className="grid gap-2 sm:grid-cols-5">
          {(Object.keys(map) as Array<keyof typeof map>).map((k) => (
            <div key={k}>
              <Label htmlFor={`col-${k}`}>{humanize(k)}</Label>
              <Input
                id={`col-${k}`}
                value={map[k]}
                onChange={(e) => setMap({ ...map, [k]: e.target.value })}
              />
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <Label htmlFor="st-fmt">Date format</Label>
            <Select
              id="st-fmt"
              value={dateFormat}
              onChange={(e) => setDateFormat(e.target.value as typeof dateFormat)}
            >
              {(['DD/MM/YYYY', 'DD-MM-YYYY', 'YYYY-MM-DD', 'MM/DD/YYYY'] as const).map((f) => (
                <option key={f}>{f}</option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="st-from">From</Label>
            <Input id="st-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="st-to">To</Label>
            <Input id="st-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <Button
            disabled={!docId}
            loading={act.statement.isPending}
            onClick={() =>
              act.statement.mutate(
                {
                  statementDocId: docId ?? '',
                  columnMapping: Object.fromEntries(Object.entries(map).filter(([, v]) => v.trim())),
                  dateFormat,
                  from,
                  to,
                },
                { onSuccess: (r) => navigate(`/admin/reconciliation/${r.id}`) },
              )
            }
          >
            <Upload aria-hidden /> Import and match
          </Button>
        </div>
        <ActionError error={act.statement.error} />
      </CardContent>
    </Card>
  );
}

export function ReconciliationPage() {
  const { page, pageSize, setPage } = useListParams([] as const);
  const runs = useReconRuns({ page, pageSize });
  const act = useReconActions();
  const navigate = useNavigate();
  const yesterday = new Date(Date.now() + 330 * 60_000 - 86_400_000).toISOString().slice(0, 10);
  const [from, setFrom] = useState(yesterday);
  const [to, setTo] = useState(yesterday);
  return (
    <>
      <PageHeader
        title="Reconciliation"
        description="Compare our records with Razorpay (checked daily) and with bank statements. Exceptions need a match or a note."
      />
      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Check Razorpay</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap items-end gap-3">
            <div>
              <Label htmlFor="g-from">From</Label>
              <Input id="g-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="g-to">To</Label>
              <Input id="g-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
            <Button
              loading={act.gateway.isPending}
              onClick={() =>
                act.gateway.mutate(
                  { from, to },
                  { onSuccess: (r) => navigate(`/admin/reconciliation/${r.id}`) },
                )
              }
            >
              <Play aria-hidden /> Run
            </Button>
            <div className="w-full">
              <ActionError error={act.gateway.error} />
            </div>
          </CardContent>
        </Card>
        <StatementImport />
      </div>
      <DataTable
        columns={runCols}
        data={runs.data?.items}
        meta={runs.data?.meta}
        isLoading={runs.isLoading}
        onPageChange={setPage}
        emptyTitle="No reconciliation runs yet"
      />
    </>
  );
}

export function ReconRunPage() {
  const { id } = useParams();
  const { page, pageSize, filters, setPage, setFilter } = useListParams(['result', 'open'] as const);
  const items = useReconItems(id, { page, pageSize, ...filters });
  const act = useReconActions();
  const [resolving, setResolving] = useState<string | null>(null);
  const [matching, setMatching] = useState<ReconItemView | null>(null);
  const [paymentId, setPaymentId] = useState('');
  const [domain, setDomain] = useState<'BUSINESS' | 'REGISTRATION'>('BUSINESS');
  const open = (i: ReconItemView) => i.result !== 'MATCHED' && !i.resolution;
  const cols: ColumnDef<ReconItemView, unknown>[] = [
    { header: 'Date', id: 'd', cell: ({ row }) => formatDate(row.original.externalDate) },
    {
      header: 'External',
      id: 'x',
      cell: ({ row }) => (
        <span className="text-sm">
          {row.original.externalRef ?? '—'}
          {row.original.description && (
            <span className="block max-w-xs truncate text-xs text-muted-foreground">
              {row.original.description}
            </span>
          )}
        </span>
      ),
    },
    {
      header: 'Amount',
      id: 'a',
      cell: ({ row }) =>
        row.original.externalAmountPaise !== undefined ? (
          <span className="tabular">{formatMoney(row.original.externalAmountPaise)}</span>
        ) : (
          '—'
        ),
    },
    {
      header: 'Our record',
      id: 'l',
      cell: ({ row }) =>
        row.original.local
          ? `${row.original.local.paymentNo ?? row.original.local.paymentId} · ${formatMoney(row.original.local.amountPaise)} · ${humanize(row.original.local.status)}`
          : '—',
    },
    {
      header: 'Result',
      id: 'r',
      cell: ({ row }) => (
        <span>
          <StatusBadge status={row.original.result} />
          {row.original.resolution && (
            <span className="block text-xs text-muted-foreground">
              Resolved: {row.original.resolution.note}
            </span>
          )}
        </span>
      ),
    },
    {
      header: '',
      id: 'act',
      cell: ({ row }) =>
        open(row.original) ? (
          <div className="flex justify-end gap-2">
            {row.original.result === 'MISSING_EXTERNAL' && (
              <Button size="sm" variant="outline" onClick={() => setMatching(row.original)}>
                Match
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => setResolving(row.original.id)}>
              Resolve
            </Button>
          </div>
        ) : null,
    },
  ];
  return (
    <>
      <Link
        to="/admin/reconciliation"
        className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden /> Reconciliation
      </Link>
      <PageHeader title="Reconciliation items" />
      <ActionError error={act.resolve.error ?? act.match.error} />
      <DataTable
        columns={cols}
        data={items.data?.items}
        meta={items.data?.meta}
        isLoading={items.isLoading}
        onPageChange={setPage}
        emptyTitle="Nothing here"
        toolbar={
          <>
            <Select
              value={filters.result ?? ''}
              onChange={(e) => setFilter('result', e.target.value || undefined)}
              className="sm:w-52"
              aria-label="Result"
            >
              <option value="">All results</option>
              {RECON_RESULTS.map((r) => (
                <option key={r} value={r}>
                  {humanize(r)}
                </option>
              ))}
            </Select>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={filters.open === 'true'}
                onChange={(e) => setFilter('open', e.target.checked ? 'true' : undefined)}
              />
              Needs attention
            </label>
          </>
        }
      />
      <TextPrompt
        open={!!resolving}
        onOpenChange={(o) => !o && setResolving(null)}
        title="Resolve this exception"
        label="What happened"
        confirmLabel="Resolve"
        onConfirm={async (note) => {
          await act.resolve.mutateAsync({ itemId: resolving ?? '', note });
          setResolving(null);
        }}
      />
      <ConfirmDialog
        open={!!matching}
        onOpenChange={(o) => !o && setMatching(null)}
        title="Match to a payment"
        confirmLabel="Match"
        onConfirm={async () => {
          await act.match.mutateAsync({ itemId: matching?.id ?? '', domain, paymentId: paymentId.trim() });
          setMatching(null);
          setPaymentId('');
        }}
      >
        <Label htmlFor="m-domain">Book</Label>
        <Select id="m-domain" value={domain} onChange={(e) => setDomain(e.target.value as typeof domain)}>
          <option value="BUSINESS">Client payment</option>
          <option value="REGISTRATION">Registration fee</option>
        </Select>
        <Label htmlFor="m-id">Payment id</Label>
        <Input id="m-id" value={paymentId} onChange={(e) => setPaymentId(e.target.value)} />
      </ConfirmDialog>
    </>
  );
}

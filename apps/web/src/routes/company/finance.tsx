import type { ColumnDef } from '@tanstack/react-table';
import { ArrowLeft, CreditCard, FileText, Landmark } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { INVOICE_STATUSES, type BusinessPaymentView, type InvoiceView } from '@bijliwala/contracts';
import { useCan } from '@/app/auth';
import { DataTable, useListParams } from '@/components/data-table/data-table';
import { PageHeader, StatusBadge } from '@/components/layout/page-parts';
import { Button } from '@/components/ui/button';
import { Card, CardContent, Checkbox, Select, Skeleton } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/toast';
import { ActionError } from '@/features/allocation/components';
import { useMyCompany } from '@/features/demand/api';
import { openInvoicePdf, useInvoice, useInvoices, usePayments, usePayOnline } from '@/features/finance/api';
import { InvoiceSummary, OfflinePaymentDialog } from '@/features/finance/components';
import { formatDate, formatDateTime, formatMoney, humanize } from '@/lib/format';

const PAYABLE = new Set(['ISSUED', 'PARTIALLY_PAID', 'OVERDUE']);

/** Pay online or record an offline payment for the chosen invoices. */
function PayActions({ invoices, companyId }: { invoices: InvoiceView[]; companyId?: string }) {
  const canPay = useCan('payment.create');
  const canRecord = useCan('payment.record_offline');
  const toast = useToast();
  const pay = usePayOnline();
  const [offline, setOffline] = useState(false);
  const payable = invoices.filter((i) => PAYABLE.has(i.status) && i.balancePaise > 0);
  const due = payable.reduce((a, i) => a + i.balancePaise, 0);
  if (payable.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {canPay && (
          <Button
            loading={pay.isPending}
            onClick={() =>
              pay.mutate(
                { invoiceIds: payable.map((i) => i.id) },
                {
                  onSuccess: (r) =>
                    r === 'paid' &&
                    toast({
                      title: 'Payment received',
                      description: 'We are confirming it with the bank. The invoice updates in a moment.',
                      tone: 'success',
                    }),
                },
              )
            }
          >
            <CreditCard aria-hidden /> Pay {formatMoney(due)} online
          </Button>
        )}
        {canRecord && (
          <Button variant="outline" onClick={() => setOffline(true)}>
            <Landmark aria-hidden /> I paid by bank / cheque
          </Button>
        )}
      </div>
      <ActionError error={pay.error} />
      {offline && (
        <OfflinePaymentDialog
          open={offline}
          onOpenChange={setOffline}
          side="company"
          companyId={companyId}
          proofOwner={companyId ? { type: 'COMPANY', id: companyId } : undefined}
          invoices={payable}
        />
      )}
    </div>
  );
}

export function CompanyInvoicesPage() {
  const { page, pageSize, filters, setPage, setFilter } = useListParams(['status'] as const);
  const list = useInvoices({ page, pageSize, ...filters }, 'company');
  const company = useMyCompany();
  const [selected, setSelected] = useState<Record<string, InvoiceView>>({});
  const toggle = (inv: InvoiceView) =>
    setSelected((s) => {
      const next = { ...s };
      if (next[inv.id]) delete next[inv.id];
      else next[inv.id] = inv;
      return next;
    });
  const cols: ColumnDef<InvoiceView, unknown>[] = [
    {
      id: 'sel',
      header: '',
      cell: ({ row }) =>
        PAYABLE.has(row.original.status) ? (
          <Checkbox
            aria-label={`Select ${row.original.invoiceNo}`}
            checked={!!selected[row.original.id]}
            onChange={() => toggle(row.original)}
          />
        ) : null,
    },
    {
      header: 'Invoice',
      id: 'no',
      cell: ({ row }) => (
        <Link className="font-medium underline" to={`/company/invoices/${row.original.id}`}>
          {row.original.invoiceNo}
        </Link>
      ),
    },
    { header: 'Job', id: 'job', cell: ({ row }) => row.original.jobNo ?? '—' },
    { header: 'Issued', id: 'iss', cell: ({ row }) => formatDate(row.original.issueDate) },
    { header: 'Due', id: 'due', cell: ({ row }) => formatDate(row.original.dueDate) },
    {
      header: 'Total',
      id: 'tot',
      cell: ({ row }) => <span className="tabular">{formatMoney(row.original.totalPaise)}</span>,
    },
    {
      header: 'Balance',
      id: 'bal',
      cell: ({ row }) => (
        <span className="tabular font-medium">{formatMoney(row.original.balancePaise)}</span>
      ),
    },
    { header: 'Status', id: 'st', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
  ];
  const chosen = Object.values(selected);
  return (
    <>
      <PageHeader
        title="Invoices"
        description="Pay online, or tell us about a bank transfer or cheque. Choose invoices to pay them together."
        actions={
          <Button asChild variant="outline">
            <Link to="/company/payments">Payment history</Link>
          </Button>
        }
      />
      {chosen.length > 0 && (
        <Card className="mb-4">
          <CardContent className="pt-6">
            <PayActions invoices={chosen} companyId={company.data?.id} />
          </CardContent>
        </Card>
      )}
      <DataTable
        columns={cols}
        data={list.data?.items}
        meta={list.data?.meta}
        isLoading={list.isLoading}
        onPageChange={setPage}
        emptyTitle="No invoices yet"
        emptyDescription="Invoices appear here once we bill your jobs."
        renderMobileCard={(inv) => (
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              {PAYABLE.has(inv.status) && (
                <Checkbox
                  aria-label={`Select ${inv.invoiceNo}`}
                  checked={!!selected[inv.id]}
                  onChange={() => toggle(inv)}
                />
              )}
              <div>
                <Link className="font-medium underline" to={`/company/invoices/${inv.id}`}>
                  {inv.invoiceNo}
                </Link>
                <p className="text-xs text-muted-foreground">Due {formatDate(inv.dueDate)}</p>
              </div>
            </div>
            <div className="text-right">
              <p className="tabular font-medium">{formatMoney(inv.balancePaise)}</p>
              <StatusBadge status={inv.status} />
            </div>
          </div>
        )}
        toolbar={
          <Select
            value={filters.status ?? ''}
            onChange={(e) => setFilter('status', e.target.value || undefined)}
            className="sm:w-44"
            aria-label="Status"
          >
            <option value="">All statuses</option>
            {INVOICE_STATUSES.filter((s) => s !== 'DRAFT' && s !== 'CANCELLED').map((s) => (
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

export function CompanyInvoicePage() {
  const { id } = useParams();
  const inv = useInvoice(id, 'company');
  const company = useMyCompany();
  if (inv.isLoading) return <Skeleton className="h-96 w-full" />;
  if (!inv.data) return <ActionError error={inv.error} />;
  const i = inv.data;
  return (
    <>
      <Link
        to="/company/invoices"
        className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden /> Invoices
      </Link>
      <PageHeader
        title={`Invoice ${i.invoiceNo ?? ''}`}
        actions={
          <Button variant="outline" onClick={() => openInvoicePdf(i, 'company')}>
            <FileText aria-hidden /> PDF
          </Button>
        }
      />
      <Card className="mb-4">
        <CardContent className="pt-6">
          <PayActions invoices={[i]} companyId={company.data?.id} />
          <div className="mt-4">
            <InvoiceSummary inv={i} />
          </div>
        </CardContent>
      </Card>
    </>
  );
}

const paymentCols: ColumnDef<BusinessPaymentView, unknown>[] = [
  {
    header: 'Payment',
    id: 'no',
    cell: ({ row }) => <span className="font-medium">{row.original.paymentNo}</span>,
  },
  { header: 'Date', id: 'at', cell: ({ row }) => formatDateTime(row.original.createdAt) },
  {
    header: 'Method',
    id: 'm',
    cell: ({ row }) =>
      row.original.mode === 'ONLINE'
        ? 'Online'
        : `${humanize(row.original.method ?? '')} · ${row.original.offline?.reference ?? ''}`,
  },
  {
    header: 'Amount',
    id: 'amt',
    cell: ({ row }) => <span className="tabular">{formatMoney(row.original.amountPaise)}</span>,
  },
  {
    header: 'Applied to',
    id: 'inv',
    cell: ({ row }) =>
      row.original.allocations
        .filter((a) => !a.reversedAt)
        .map((a) => a.invoiceNo)
        .join(', ') || '—',
  },
  { header: 'Status', id: 'st', cell: ({ row }) => <StatusBadge status={row.original.displayStatus} /> },
];

export function CompanyPaymentsPage() {
  const { page, pageSize, setPage } = useListParams([] as const);
  const list = usePayments({ page, pageSize }, 'company');
  return (
    <>
      <PageHeader title="Payments" description="Everything you have paid us, and where it was applied." />
      <DataTable
        columns={paymentCols}
        data={list.data?.items}
        meta={list.data?.meta}
        isLoading={list.isLoading}
        onPageChange={setPage}
        emptyTitle="No payments yet"
      />
    </>
  );
}

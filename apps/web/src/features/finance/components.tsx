import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import {
  businessOfflinePaymentSchema,
  OFFLINE_METHODS,
  type BusinessOfflinePaymentInput,
  type InvoiceView,
} from '@bijliwala/contracts';
import { FileUpload } from '@/components/forms/file-upload';
import { applyServerErrors, FormField } from '@/components/forms/form-field';
import { MoneyInput } from '@/components/forms/inputs';
import { StatusBadge } from '@/components/layout/page-parts';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Input,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/primitives';
import { useToast } from '@/components/ui/toast';
import { ActionError } from '@/features/allocation/components';
import { documentUploadApi } from '@/features/providers/api';
import { formatDate, formatDateTime, formatMoney, humanize } from '@/lib/format';
import { useRecordOffline } from './api';

export const todayIst = (): string => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

/** Lines, GST split and totals of one invoice (FR-INVC-03). */
export function InvoiceSummary({ inv }: { inv: InvoiceView }) {
  const intra = inv.supplyType === 'INTRA';
  return (
    <div className="space-y-4">
      <div className="grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <p className="text-xs uppercase text-muted-foreground">Billed to</p>
          <p className="font-medium">{inv.buyer.legalName}</p>
          {inv.buyer.gstin && <p className="text-muted-foreground">GSTIN {inv.buyer.gstin}</p>}
          <p className="text-muted-foreground">{inv.buyer.address}</p>
        </div>
        <div className="sm:text-right">
          <p>
            <StatusBadge status={inv.status} />
          </p>
          {inv.issueDate && <p className="mt-1 text-muted-foreground">Issued {formatDate(inv.issueDate)}</p>}
          {inv.dueDate && <p className="text-muted-foreground">Due {formatDate(inv.dueDate)}</p>}
          {inv.jobNo && <p className="text-muted-foreground">Job {inv.jobNo}</p>}
          {inv.period && (
            <p className="text-muted-foreground">
              Period {formatDate(inv.period.from)} to {formatDate(inv.period.to)}
            </p>
          )}
        </div>
      </div>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Description</TableHead>
              <TableHead className="text-right">Qty</TableHead>
              <TableHead className="text-right">Rate</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead className="text-right">{intra ? 'CGST + SGST' : 'IGST'}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {inv.lines.map((l, i) => (
              <TableRow key={i}>
                <TableCell>
                  {l.description}
                  <span className="block text-xs text-muted-foreground">
                    SAC {l.sacCode} · GST {l.gstRateBp / 100}%
                  </span>
                </TableCell>
                <TableCell className="tabular text-right">
                  {l.quantity} {l.unit}
                </TableCell>
                <TableCell className="tabular text-right">{formatMoney(l.ratePaise)}</TableCell>
                <TableCell className="tabular text-right">{formatMoney(l.amountPaise)}</TableCell>
                <TableCell className="tabular text-right">
                  {formatMoney(l.cgstPaise + l.sgstPaise + l.igstPaise)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <dl className="ml-auto grid max-w-xs grid-cols-2 gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted-foreground">Taxable value</dt>
        <dd className="tabular text-right">{formatMoney(inv.subtotalPaise)}</dd>
        <dt className="text-muted-foreground">GST</dt>
        <dd className="tabular text-right">{formatMoney(inv.taxPaise)}</dd>
        {inv.roundOffPaise !== 0 && (
          <>
            <dt className="text-muted-foreground">Round off</dt>
            <dd className="tabular text-right">{formatMoney(inv.roundOffPaise)}</dd>
          </>
        )}
        <dt className="font-semibold">Total</dt>
        <dd className="tabular text-right font-semibold">{formatMoney(inv.totalPaise)}</dd>
        {inv.creditedPaise > 0 && (
          <>
            <dt className="text-muted-foreground">Credit notes</dt>
            <dd className="tabular text-right">−{formatMoney(inv.creditedPaise)}</dd>
          </>
        )}
        <dt className="text-muted-foreground">Paid</dt>
        <dd className="tabular text-right">{formatMoney(inv.paidPaise)}</dd>
        <dt className="font-semibold">Balance due</dt>
        <dd className="tabular text-right font-semibold">{formatMoney(inv.balancePaise)}</dd>
      </dl>
      {(inv.payments.length > 0 || inv.creditNotes.length > 0) && (
        <ul className="divide-y rounded-lg border text-sm">
          {inv.payments.map((p) => (
            <li key={p.paymentId + p.at} className="flex justify-between px-3 py-2">
              <span>
                Payment {p.paymentNo} · {formatDateTime(p.at)}
              </span>
              <span className="tabular">{formatMoney(p.amountPaise)}</span>
            </li>
          ))}
          {inv.creditNotes.map((c) => (
            <li key={c.id} className="flex justify-between px-3 py-2">
              <span>
                Credit note {c.creditNoteNo} · {c.reason}
              </span>
              <span className="tabular">−{formatMoney(c.totalPaise)}</span>
            </li>
          ))}
        </ul>
      )}
      {inv.notes && <p className="text-sm text-muted-foreground">{inv.notes}</p>}
    </div>
  );
}

/**
 * Records a bank transfer, UPI, cheque or cash payment with its proof (FR-BPAY-02). The money only
 * counts once finance verifies it. Company users upload the proof as the company; staff as the platform.
 */
export function OfflinePaymentDialog({
  open,
  onOpenChange,
  side,
  companyId,
  proofOwner,
  invoices,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  side: 'admin' | 'company';
  companyId: string | undefined;
  proofOwner: { type: 'COMPANY' | 'PLATFORM'; id: string } | undefined;
  invoices: InvoiceView[];
}) {
  const toast = useToast();
  const record = useRecordOffline(side);
  const [proofName, setProofName] = useState<string | null>(null);
  const due = invoices.reduce((a, i) => a + i.balancePaise, 0);
  const form = useForm<BusinessOfflinePaymentInput>({
    resolver: zodResolver(businessOfflinePaymentSchema),
    defaultValues: {
      method: 'NEFT',
      amountPaise: due,
      reference: '',
      bank: '',
      paidOn: todayIst(),
      invoiceIds: invoices.map((i) => i.id),
    },
  });
  const method = form.watch('method');
  const submit = form.handleSubmit((v) =>
    record.mutate(
      { ...v, ...(v.bank ? {} : { bank: undefined }), ...(side === 'admin' ? { companyId } : {}) },
      {
        onSuccess: (p) => {
          toast({
            title: `Payment ${p.paymentNo} recorded`,
            description: 'Finance will verify it shortly.',
            tone: 'success',
          });
          form.reset();
          setProofName(null);
          onOpenChange(false);
        },
        onError: (e) => applyServerErrors(e, form.setError),
      },
    ),
  );
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Record a payment you made</DialogTitle>
          <DialogDescription>
            {invoices.length > 0
              ? `For ${invoices.map((i) => i.invoiceNo).join(', ')} (${formatMoney(due)} due).`
              : 'It will be applied to your oldest invoices first.'}
          </DialogDescription>
        </DialogHeader>
        <form id="offline-payment" className="grid gap-4 sm:grid-cols-2" onSubmit={submit} noValidate>
          <FormField
            control={form.control}
            name="method"
            label="Method"
            required
            render={(f, a) => (
              <Select {...a} value={f.value} onChange={(e) => f.onChange(e.target.value)}>
                {OFFLINE_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m === 'NEFT' || m === 'RTGS' || m === 'IMPS'
                      ? m
                      : m === 'UPI_DIRECT'
                        ? 'UPI'
                        : humanize(m)}
                  </option>
                ))}
              </Select>
            )}
          />
          <FormField
            control={form.control}
            name="amountPaise"
            label="Amount"
            required
            render={(f, a) => (
              <MoneyInput {...a} value={f.value} onChange={(v) => f.onChange(v ?? 0)} onBlur={f.onBlur} />
            )}
          />
          <FormField
            control={form.control}
            name="reference"
            label={method === 'CHEQUE' ? 'Cheque number' : 'UTR / transaction number'}
            required
            render={(f, a) => <Input {...a} {...f} autoComplete="off" />}
          />
          <FormField
            control={form.control}
            name="bank"
            label="Bank"
            render={(f, a) => <Input {...a} {...f} value={f.value ?? ''} />}
          />
          <FormField
            control={form.control}
            name="paidOn"
            label="Paid on"
            required
            render={(f, a) => <Input {...a} {...f} type="date" max={todayIst()} />}
          />
          {method === 'CHEQUE' && (
            <FormField
              control={form.control}
              name="chequeDate"
              label="Cheque date"
              required
              render={(f, a) => <Input {...a} {...f} value={f.value ?? ''} type="date" />}
            />
          )}
          <div className="sm:col-span-2">
            <FormField
              control={form.control}
              name="proofDocId"
              label="Proof of payment"
              required
              hint="Bank receipt, screenshot or cheque photo"
              render={(f) =>
                proofOwner ? (
                  <FileUpload
                    accept={['application/pdf', 'image/jpeg', 'image/png', 'image/webp']}
                    maxSizeBytes={5 * 1024 * 1024}
                    label={proofName ? `Added: ${proofName}` : 'Upload proof'}
                    hint="PDF or image, up to 5 MB"
                    api={documentUploadApi({ typeCode: 'PAYMENT_PROOF', owner: proofOwner })}
                    onUploaded={(id, file) => {
                      setProofName(file.name);
                      f.onChange(id);
                    }}
                  />
                ) : (
                  <p className="text-sm text-muted-foreground">Loading…</p>
                )
              }
            />
          </div>
        </form>
        <ActionError error={record.error} />
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="offline-payment" loading={record.isPending}>
            Submit for verification
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

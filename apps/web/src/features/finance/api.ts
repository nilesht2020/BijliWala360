import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AgeingRow,
  AllocationsInput,
  BankStatementInput,
  BusinessOfflinePaymentInput,
  BusinessPaymentView,
  BusinessRefundInput,
  BusinessRefundView,
  InvoiceView,
  OnlineOrderResponse,
  PayrollLineView,
  PayrollRunCreateInput,
  PayrollRunView,
  ReconItemView,
  ReconRunView,
  UnappliedPaymentView,
  VendorPayrollStatement,
} from '@bijliwala/contracts';
import { api } from '@/lib/api-client';
import { openDocumentViewer } from '@/components/document-viewer';
import { useActionKey } from '@/features/allocation/api';

/**
 * Data hooks for Phase 7: invoices, business payments and refunds, reconciliation and payroll.
 * Money-moving calls send an Idempotency-Key that is reused on retry and renewed on success.
 */

type ListParams = Record<string, string | number | boolean | undefined>;

function useInvalidate(...prefixes: string[]) {
  const qc = useQueryClient();
  return () => Promise.all(prefixes.map((p) => qc.invalidateQueries({ queryKey: [p] })));
}

/* ================================================================ invoices */

export function useInvoices(params: ListParams, side: 'admin' | 'company') {
  return useQuery({
    queryKey: ['invoices', side, params],
    queryFn: () => api.page<InvoiceView>(side === 'admin' ? '/admin/invoices' : '/invoices', params),
    placeholderData: keepPreviousData,
  });
}

export function useInvoice(id: string | undefined, side: 'admin' | 'company') {
  return useQuery({
    queryKey: ['invoices', side, 'one', id],
    queryFn: () => api.get<InvoiceView>(side === 'admin' ? `/admin/invoices/${id}` : `/invoices/${id}`),
    enabled: !!id,
  });
}

export function openInvoicePdf(inv: InvoiceView, side: 'admin' | 'company'): void {
  openDocumentViewer({
    urlPath: side === 'admin' ? `/admin/invoices/${inv.id}/pdf-url` : `/invoices/${inv.id}/pdf-url`,
    title: inv.invoiceNo ?? 'Draft invoice',
    mime: 'application/pdf',
  });
}

export function useInvoiceActions() {
  const invalidate = useInvalidate('invoices', 'payments');
  const issueKey = useActionKey();
  const cnKey = useActionKey();
  return {
    generate: useMutation({
      mutationFn: (v: {
        jobId: string;
        basis: 'MILESTONE' | 'ATTENDANCE';
        milestoneRef?: string;
        from?: string;
        to?: string;
      }) => {
        const { jobId, ...body } = v;
        return api.post<InvoiceView>(`/admin/jobs/${jobId}/invoices`, body);
      },
      onSuccess: invalidate,
    }),
    billingRun: useMutation({
      mutationFn: (v: { from: string; to: string; companyId?: string }) =>
        api.post<{ created: string[]; skipped: Array<{ jobId: string; reason: string }> }>(
          '/admin/billing/run',
          v,
        ),
      onSuccess: invalidate,
    }),
    update: useMutation({
      mutationFn: (v: { id: string; dueDate?: string; notes?: string }) => {
        const { id, ...body } = v;
        return api.patch<InvoiceView>(`/admin/invoices/${id}`, body);
      },
      onSuccess: invalidate,
    }),
    issue: useMutation({
      mutationFn: (id: string) =>
        api.post<InvoiceView>(`/admin/invoices/${id}/issue`, undefined, { idempotencyKey: issueKey.get() }),
      onSuccess: async () => {
        issueKey.reset();
        await invalidate();
      },
    }),
    cancel: useMutation({
      mutationFn: (v: { id: string; reason: string }) =>
        api.post<InvoiceView>(`/admin/invoices/${v.id}/cancel`, { reason: v.reason }),
      onSuccess: invalidate,
    }),
    creditNote: useMutation({
      mutationFn: (v: { id: string; taxablePaise: number; reason: string }) =>
        api.post<InvoiceView>(
          `/admin/invoices/${v.id}/credit-notes`,
          { taxablePaise: v.taxablePaise, reason: v.reason },
          { idempotencyKey: cnKey.get() },
        ),
      onSuccess: async () => {
        cnKey.reset();
        await invalidate();
      },
    }),
  };
}

export function useAgeing() {
  return useQuery({
    queryKey: ['invoices', 'ageing'],
    queryFn: () => api.get<AgeingRow[]>('/admin/receivables/ageing'),
  });
}

/* ================================================================ payments (company side) */

export interface CheckoutResult {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

function loadCheckoutScript(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Could not load the payment window. Check your connection.'));
    document.body.appendChild(s);
  });
}

/**
 * Collects an order created by the API: Razorpay Checkout, or the development simulator when the
 * API runs the fake gateway. Returns the signed result, or null when the payer closed the window.
 * Shared by every online payment (invoices, advertising).
 */
export async function collectCheckout(order: OnlineOrderResponse): Promise<CheckoutResult | null> {
  if (order.mode === 'fake')
    return api.post<CheckoutResult>('/dev/payments/simulate', {
      orderId: order.razorpay.orderId,
      outcome: 'success',
    });
  await loadCheckoutScript();
  return new Promise<CheckoutResult | null>((resolve) => {
    const Razorpay = window.Razorpay;
    if (!Razorpay) return resolve(null);
    new Razorpay({
      key: order.razorpay.keyId,
      order_id: order.razorpay.orderId,
      amount: order.razorpay.amount,
      currency: order.razorpay.currency,
      name: order.razorpay.name,
      description: order.razorpay.description,
      handler: (r: CheckoutResult) => resolve(r),
      modal: { ondismiss: () => resolve(null) },
    }).open();
  });
}

/**
 * Pays the chosen invoices online: the server sets the amount (never more than the balance), Razorpay
 * Checkout (or the development simulator with the fake gateway) collects it, and the signed result is
 * confirmed. The webhook is what finally settles the payment.
 */
export function usePayOnline() {
  const invalidate = useInvalidate('invoices', 'payments');
  const k = useActionKey();
  return useMutation({
    mutationFn: async (v: { invoiceIds: string[]; amountPaise?: number }): Promise<'paid' | 'cancelled'> => {
      const order = await api.post<OnlineOrderResponse>('/payments/online', v, { idempotencyKey: k.get() });
      const result = await collectCheckout(order);
      k.reset();
      if (!result) return 'cancelled';
      await api.post(`/payments/${order.paymentId}/verify`, result);
      return 'paid';
    },
    onSettled: invalidate,
  });
}

export function useRecordOffline(side: 'admin' | 'company') {
  const invalidate = useInvalidate('invoices', 'payments');
  const k = useActionKey();
  return useMutation({
    mutationFn: (v: BusinessOfflinePaymentInput & { companyId?: string }) =>
      api.post<BusinessPaymentView>(side === 'admin' ? '/admin/payments/offline' : '/payments/offline', v, {
        idempotencyKey: k.get(),
      }),
    onSuccess: async () => {
      k.reset();
      await invalidate();
    },
  });
}

export function usePayments(params: ListParams, side: 'admin' | 'company') {
  return useQuery({
    queryKey: ['payments', side, params],
    queryFn: () => api.page<BusinessPaymentView>(side === 'admin' ? '/admin/payments' : '/payments', params),
    placeholderData: keepPreviousData,
  });
}

/* ================================================================ payments (admin) */

export function usePayment(id: string | undefined) {
  return useQuery({
    queryKey: ['payments', 'admin', 'one', id],
    queryFn: () => api.get<BusinessPaymentView>(`/admin/payments/${id}`),
    enabled: !!id,
  });
}

export function useUnapplied() {
  return useQuery({
    queryKey: ['payments', 'unapplied'],
    queryFn: () => api.get<UnappliedPaymentView[]>('/admin/payments/unapplied'),
  });
}

export function usePaymentActions() {
  const invalidate = useInvalidate('invoices', 'payments', 'refunds');
  const verifyKey = useActionKey();
  const allocKey = useActionKey();
  const refundKey = useActionKey();
  const completeKey = useActionKey();
  return {
    verify: useMutation({
      mutationFn: (v: { id: string; allocations?: AllocationsInput['allocations'] }) =>
        api.post<BusinessPaymentView>(
          `/admin/payments/${v.id}/verify`,
          v.allocations ? { allocations: v.allocations } : {},
          { idempotencyKey: verifyKey.get() },
        ),
      onSuccess: async () => {
        verifyKey.reset();
        await invalidate();
      },
    }),
    reject: useMutation({
      mutationFn: (v: { id: string; reason: string }) =>
        api.post<BusinessPaymentView>(`/admin/payments/${v.id}/reject`, { reason: v.reason }),
      onSuccess: invalidate,
    }),
    cheque: useMutation({
      mutationFn: (v: { id: string; status: 'DEPOSITED' | 'CLEARED' | 'BOUNCED'; note?: string }) =>
        api.post<BusinessPaymentView>(`/admin/payments/${v.id}/cheque-status`, {
          status: v.status,
          note: v.note,
        }),
      onSuccess: invalidate,
    }),
    allocate: useMutation({
      mutationFn: (v: { id: string } & AllocationsInput) =>
        api.post<BusinessPaymentView>(
          `/admin/payments/${v.id}/allocations`,
          { allocations: v.allocations },
          { idempotencyKey: allocKey.get() },
        ),
      onSuccess: async () => {
        allocKey.reset();
        await invalidate();
      },
    }),
    reverse: useMutation({
      mutationFn: (v: { allocationId: string; reason: string }) =>
        api.post<BusinessPaymentView>(`/admin/payment-allocations/${v.allocationId}/reverse`, {
          reason: v.reason,
        }),
      onSuccess: invalidate,
    }),
    refund: useMutation({
      mutationFn: (v: { id: string } & BusinessRefundInput) => {
        const { id, ...body } = v;
        return api.post<BusinessRefundView>(`/admin/payments/${id}/refunds`, body, {
          idempotencyKey: refundKey.get(),
        });
      },
      onSuccess: async () => {
        refundKey.reset();
        await invalidate();
      },
    }),
    approveRefund: useMutation({
      mutationFn: (id: string) => api.post<BusinessRefundView>(`/admin/business-refunds/${id}/approve`),
      onSuccess: invalidate,
    }),
    rejectRefund: useMutation({
      mutationFn: (v: { id: string; reason: string }) =>
        api.post<BusinessRefundView>(`/admin/business-refunds/${v.id}/reject`, { reason: v.reason }),
      onSuccess: invalidate,
    }),
    completeRefund: useMutation({
      mutationFn: (v: { id: string; reference: string }) =>
        api.post<BusinessRefundView>(
          `/admin/business-refunds/${v.id}/offline-complete`,
          { reference: v.reference },
          { idempotencyKey: completeKey.get() },
        ),
      onSuccess: async () => {
        completeKey.reset();
        await invalidate();
      },
    }),
  };
}

export function useBusinessRefunds(params: ListParams) {
  return useQuery({
    queryKey: ['refunds', 'business', params],
    queryFn: () => api.page<BusinessRefundView>('/admin/business-refunds', params),
    placeholderData: keepPreviousData,
  });
}

/* ================================================================ reconciliation */

export function useReconRuns(params: ListParams) {
  return useQuery({
    queryKey: ['recon', 'runs', params],
    queryFn: () => api.page<ReconRunView>('/admin/reconciliation/runs', params),
    placeholderData: keepPreviousData,
  });
}

export function useReconItems(runId: string | undefined, params: ListParams) {
  return useQuery({
    queryKey: ['recon', 'items', runId, params],
    queryFn: () => api.page<ReconItemView>(`/admin/reconciliation/runs/${runId}/items`, params),
    enabled: !!runId,
    placeholderData: keepPreviousData,
  });
}

export function useReconActions() {
  const invalidate = useInvalidate('recon', 'payments');
  return {
    gateway: useMutation({
      mutationFn: (v: { from: string; to: string }) =>
        api.post<ReconRunView>('/admin/reconciliation/runs', v),
      onSuccess: invalidate,
    }),
    statement: useMutation({
      mutationFn: (v: BankStatementInput) =>
        api.post<ReconRunView>('/admin/reconciliation/bank-statements', v),
      onSuccess: invalidate,
    }),
    match: useMutation({
      mutationFn: (v: { itemId: string; domain: 'REGISTRATION' | 'BUSINESS'; paymentId: string }) =>
        api.post(`/admin/reconciliation/items/${v.itemId}/match`, {
          domain: v.domain,
          paymentId: v.paymentId,
        }),
      onSuccess: invalidate,
    }),
    resolve: useMutation({
      mutationFn: (v: { itemId: string; note: string }) =>
        api.post(`/admin/reconciliation/items/${v.itemId}/resolve`, { note: v.note }),
      onSuccess: invalidate,
    }),
  };
}

/* ================================================================ payroll */

export function usePayrollRuns(params: ListParams) {
  return useQuery({
    queryKey: ['payroll', 'runs', params],
    queryFn: () => api.page<PayrollRunView>('/admin/payroll-runs', params),
    placeholderData: keepPreviousData,
  });
}

export function usePayrollRun(id: string | undefined) {
  return useQuery({
    queryKey: ['payroll', 'run', id],
    queryFn: () => api.get<PayrollRunView>(`/admin/payroll-runs/${id}`),
    enabled: !!id,
  });
}

export function usePayrollLines(runId: string | undefined) {
  return useQuery({
    queryKey: ['payroll', 'lines', runId],
    queryFn: () => api.get<PayrollLineView[]>(`/admin/payroll-runs/${runId}/lines`),
    enabled: !!runId,
  });
}

export function usePayrollActions() {
  const invalidate = useInvalidate('payroll');
  const createKey = useActionKey();
  const approveKey = useActionKey();
  const paidKey = useActionKey();
  return {
    create: useMutation({
      mutationFn: (v: PayrollRunCreateInput) =>
        api.post<PayrollRunView>('/admin/payroll-runs', v, { idempotencyKey: createKey.get() }),
      onSuccess: async () => {
        createKey.reset();
        await invalidate();
      },
    }),
    approve: useMutation({
      mutationFn: (id: string) =>
        api.post<PayrollRunView>(`/admin/payroll-runs/${id}/approve`, undefined, {
          idempotencyKey: approveKey.get(),
        }),
      onSuccess: async () => {
        approveKey.reset();
        await invalidate();
      },
    }),
    cancel: useMutation({
      mutationFn: (id: string) => api.post<PayrollRunView>(`/admin/payroll-runs/${id}/cancel`),
      onSuccess: invalidate,
    }),
    markPaid: useMutation({
      mutationFn: (v: { lineId: string; paidOn: string; transactionRef: string }) =>
        api.post(
          `/admin/payroll-lines/${v.lineId}/mark-paid`,
          { paidOn: v.paidOn, transactionRef: v.transactionRef },
          { idempotencyKey: paidKey.get() },
        ),
      onSuccess: async () => {
        paidKey.reset();
        await invalidate();
      },
    }),
    hold: useMutation({
      mutationFn: (v: { lineId: string; reason: string | null }) =>
        v.reason
          ? api.post(`/admin/payroll-lines/${v.lineId}/hold`, { reason: v.reason })
          : api.post(`/admin/payroll-lines/${v.lineId}/release`),
      onSuccess: invalidate,
    }),
  };
}

export function openPayslip(lineId: string, side: 'admin' | 'self'): void {
  openDocumentViewer({
    urlPath:
      side === 'admin'
        ? `/admin/payroll-lines/${lineId}/payslip-url`
        : `/payroll/lines/${lineId}/payslip-url`,
    title: 'Payslip',
    mime: 'application/pdf',
  });
}

export function useMyEarnings(enabled: boolean) {
  return useQuery({
    queryKey: ['payroll', 'me'],
    queryFn: () => api.get<PayrollLineView[]>('/payroll/me'),
    enabled,
  });
}

export function useVendorPayroll(enabled: boolean) {
  return useQuery({
    queryKey: ['payroll', 'vendor'],
    queryFn: () => api.get<VendorPayrollStatement>('/vendors/me/payroll'),
    enabled,
  });
}

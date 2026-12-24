import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AdAssetUploadIntentView,
  AdAssetView,
  AdInventoryView,
  AdInvoiceView,
  AdPackageView,
  AdPaymentCheckView,
  AdPaymentView,
  AdProductCategoryInput,
  AdProductCategoryView,
  AdRefundRequestInput,
  AdRefundView,
  AdvCampaignAdminActionInput,
  AdvCampaignInput,
  AdvCampaignOwnerAction,
  AdvCampaignStatsView,
  AdvCampaignView,
  AdvertiserActionInput,
  AdvertiserDashboardView,
  AdvertiserProfileInput,
  AdvertiserView,
  OnlineOrderResponse,
} from '@bijliwala/contracts';
import { openDocumentViewer } from '@/components/document-viewer';
import type { FileUploadApi } from '@/components/forms/file-upload';
import { useActionKey } from '@/features/allocation/api';
import { collectCheckout } from '@/features/finance/api';
import { api, ApiError } from '@/lib/api-client';

/**
 * Data hooks for the advertiser marketplace (DEVELOPMENT_PLAN Phase 8b): the advertiser portal,
 * the public price list, and the staff screens for advertisers, campaign review, payments and refunds.
 * Every key starts with `adv` so one invalidation refreshes the marketplace screens.
 */

type ListParams = Record<string, string | number | boolean | undefined>;

function useInvalidate() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ['adv'] });
}

/* ================================================================ public */

export function usePublicAdPackages() {
  return useQuery({
    queryKey: ['adv', 'public', 'packages'],
    queryFn: () => api.get<AdPackageView[]>('/public/advertising/packages'),
  });
}

/* ================================================================ advertiser portal */

/** The signed-in advertiser's profile; `null` before registration (404 ADVERTISER_PROFILE_MISSING). */
export function useAdvertiserProfile() {
  return useQuery({
    queryKey: ['adv', 'profile'],
    queryFn: async () => {
      try {
        return await api.get<AdvertiserView>('/advertiser/profile');
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) return null;
        throw e;
      }
    },
  });
}

export function useSaveAdvertiserProfile(mode: 'register' | 'update', onRegistered?: () => Promise<void>) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (v: AdvertiserProfileInput) =>
      mode === 'register'
        ? api.post<AdvertiserView>('/advertiser/profile', v)
        : api.put<AdvertiserView>('/advertiser/profile', v),
    onSuccess: async () => {
      // Registration grants the advertiser role: reload the session so its permissions apply.
      if (mode === 'register') await onRegistered?.();
      await invalidate();
    },
  });
}

export function useAdvertiserDashboard() {
  return useQuery({
    queryKey: ['adv', 'dashboard'],
    queryFn: () => api.get<AdvertiserDashboardView>('/advertiser/dashboard'),
  });
}

export function useAdvertiserCategories() {
  return useQuery({
    queryKey: ['adv', 'categories', 'active'],
    queryFn: () => api.get<AdProductCategoryView[]>('/advertiser/categories'),
    staleTime: 5 * 60_000,
  });
}

export function useOnSalePackages() {
  return useQuery({
    queryKey: ['adv', 'packages'],
    queryFn: () => api.get<AdPackageView[]>('/advertiser/packages'),
  });
}

/** Free bookings per placement over a date range (FR-ADV-04). */
export function useAdInventory(
  side: 'advertiser' | 'admin',
  q: { from: string; to: string; exclusive?: boolean } | null,
) {
  return useQuery({
    queryKey: ['adv', 'inventory', side, q],
    queryFn: () =>
      api.get<AdInventoryView[]>(side === 'admin' ? '/admin/ad-inventory' : '/advertiser/inventory', q ?? {}),
    enabled: !!q && !!q.from && !!q.to && q.to >= q.from,
    placeholderData: keepPreviousData,
  });
}

/** Wires <FileUpload> to the advertiser's checked creative pipeline. */
export function advertiserUploadApi(onAsset: (asset: AdAssetView) => void): FileUploadApi {
  return {
    requestIntent: async (file) => {
      const intent = await api.post<AdAssetUploadIntentView>('/advertiser/assets/upload-intent', {
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
      });
      return { documentId: intent.asset.id, uploadUrl: intent.uploadUrl, headers: intent.headers };
    },
    complete: async (assetId) => {
      onAsset(await api.post<AdAssetView>(`/advertiser/assets/${assetId}/complete`));
    },
  };
}

export function useMyAdvCampaigns(params: ListParams) {
  return useQuery({
    queryKey: ['adv', 'mine', 'list', params],
    queryFn: () => api.page<AdvCampaignView>('/advertiser/campaigns', params),
    placeholderData: keepPreviousData,
  });
}

export function useMyAdvCampaign(id: string | undefined) {
  return useQuery({
    queryKey: ['adv', 'mine', 'one', id],
    queryFn: () => api.get<AdvCampaignView>(`/advertiser/campaigns/${id}`),
    enabled: !!id,
  });
}

export function useSaveAdvCampaign() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (v: { id?: string; version?: number; input: AdvCampaignInput }) =>
      v.id
        ? api.put<AdvCampaignView>(
            `/advertiser/campaigns/${v.id}`,
            v.input,
            v.version != null ? { ifMatch: v.version } : {},
          )
        : api.post<AdvCampaignView>('/advertiser/campaigns', v.input),
    onSuccess: invalidate,
  });
}

export function useAdvCampaignOwnerActions(id: string) {
  const invalidate = useInvalidate();
  return {
    act: useMutation({
      mutationFn: (action: AdvCampaignOwnerAction) =>
        api.post<AdvCampaignView>(`/advertiser/campaigns/${id}/actions`, { action }),
      onSuccess: invalidate,
    }),
    remove: useMutation({
      mutationFn: () => api.delete<void>(`/advertiser/campaigns/${id}`),
      onSuccess: invalidate,
    }),
  };
}

/** Submit by id (used right after the wizard creates a campaign). */
export function useSubmitAdvCampaign() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) =>
      api.post<AdvCampaignView>(`/advertiser/campaigns/${id}/actions`, { action: 'submit' }),
    onSuccess: invalidate,
  });
}

/**
 * Pays an approved campaign (FR-CAMP-05): the API prices it from the frozen package, Checkout
 * collects it, and only the Razorpay webhook finally marks the campaign paid.
 */
export function usePayAdvCampaign(id: string) {
  const invalidate = useInvalidate();
  const k = useActionKey();
  return useMutation({
    mutationFn: async (): Promise<'paid' | 'cancelled'> => {
      const order = await api.post<OnlineOrderResponse>(`/advertiser/campaigns/${id}/pay`, undefined, {
        idempotencyKey: k.get(),
      });
      const result = await collectCheckout(order);
      k.reset();
      if (!result) return 'cancelled';
      await api.post(`/advertiser/payments/${order.paymentId}/verify`, result);
      return 'paid';
    },
    onSettled: invalidate,
  });
}

export function useAdvCampaignStats(side: 'advertiser' | 'admin', id: string | undefined) {
  return useQuery({
    queryKey: ['adv', side, 'stats', id],
    queryFn: () =>
      api.get<AdvCampaignStatsView>(
        side === 'admin' ? `/admin/advertiser-campaigns/${id}/stats` : `/advertiser/campaigns/${id}/stats`,
      ),
    enabled: !!id,
  });
}

export function useAdvCampaignPayments(side: 'advertiser' | 'admin', id: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ['adv', side, 'campaign-payments', id],
    queryFn: () =>
      api.get<AdPaymentView[]>(
        side === 'admin'
          ? `/admin/advertiser-campaigns/${id}/payments`
          : `/advertiser/campaigns/${id}/payments`,
      ),
    enabled: !!id && enabled,
  });
}

export function useMyAdPayments(params: ListParams) {
  return useQuery({
    queryKey: ['adv', 'mine', 'payments', params],
    queryFn: () => api.page<AdPaymentView>('/advertiser/payments', params),
    placeholderData: keepPreviousData,
  });
}

export function useMyAdInvoices() {
  return useQuery({
    queryKey: ['adv', 'mine', 'invoices'],
    queryFn: () => api.get<AdInvoiceView[]>('/advertiser/invoices'),
  });
}

export function openAdInvoicePdf(
  inv: Pick<AdInvoiceView, 'id' | 'invoiceNo'>,
  side: 'advertiser' | 'admin',
): void {
  openDocumentViewer({
    urlPath:
      side === 'admin' ? `/admin/ad-invoices/${inv.id}/pdf-url` : `/advertiser/invoices/${inv.id}/pdf-url`,
    title: inv.invoiceNo,
    mime: 'application/pdf',
  });
}

/* ================================================================ staff: advertisers */

export function useAdvertisers(params: ListParams) {
  return useQuery({
    queryKey: ['adv', 'admin', 'advertisers', params],
    queryFn: () => api.page<AdvertiserView>('/admin/advertisers', params),
    placeholderData: keepPreviousData,
  });
}

export function useAdvertiser(id: string | undefined) {
  return useQuery({
    queryKey: ['adv', 'admin', 'advertiser', id],
    queryFn: () => api.get<AdvertiserView>(`/admin/advertisers/${id}`),
    enabled: !!id,
  });
}

export function useAdvertiserAction(id: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (v: AdvertiserActionInput) => api.post<AdvertiserView>(`/admin/advertisers/${id}/actions`, v),
    onSuccess: invalidate,
  });
}

export function useAdProductCategories() {
  return useQuery({
    queryKey: ['adv', 'admin', 'categories'],
    queryFn: () => api.get<AdProductCategoryView[]>('/admin/ad-product-categories'),
  });
}

export function useSaveAdProductCategory() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (v: { id?: string; input: AdProductCategoryInput }) =>
      v.id
        ? api.put<AdProductCategoryView>(`/admin/ad-product-categories/${v.id}`, v.input)
        : api.post<AdProductCategoryView>('/admin/ad-product-categories', v.input),
    onSuccess: invalidate,
  });
}

/* ================================================================ staff: campaigns */

export function useAdminAdvCampaigns(params: ListParams) {
  return useQuery({
    queryKey: ['adv', 'admin', 'campaigns', params],
    queryFn: () => api.page<AdvCampaignView>('/admin/advertiser-campaigns', params),
    placeholderData: keepPreviousData,
  });
}

export function useAdminAdvCampaign(id: string | undefined) {
  return useQuery({
    queryKey: ['adv', 'admin', 'campaign', id],
    queryFn: () => api.get<AdvCampaignView>(`/admin/advertiser-campaigns/${id}`),
    enabled: !!id,
  });
}

export function useAdminAdvCampaignAction(id: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (v: AdvCampaignAdminActionInput) =>
      api.post<AdvCampaignView>(`/admin/advertiser-campaigns/${id}/actions`, v),
    onSuccess: invalidate,
  });
}

/* ================================================================ staff: payments and refunds */

export function useAdPayments(params: ListParams) {
  return useQuery({
    queryKey: ['adv', 'admin', 'payments', params],
    queryFn: () => api.page<AdPaymentView>('/admin/ad-payments', params),
    placeholderData: keepPreviousData,
  });
}

export function useAdPaymentRefunds(paymentId: string | undefined) {
  return useQuery({
    queryKey: ['adv', 'admin', 'payment-refunds', paymentId],
    queryFn: () => api.get<AdRefundView[]>(`/admin/ad-payments/${paymentId}/refunds`),
    enabled: !!paymentId,
  });
}

export function useAdRefunds(params: ListParams) {
  return useQuery({
    queryKey: ['adv', 'admin', 'refunds', params],
    queryFn: () => api.page<AdRefundView>('/admin/ad-refunds', params),
    placeholderData: keepPreviousData,
  });
}

/** Staff "Check with Razorpay": settles an advertising payment Razorpay captured if the webhook was lost. */
export function useCheckAdPaymentWithGateway() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (paymentId: string) =>
      api.post<AdPaymentCheckView>(`/admin/ad-payments/${paymentId}/check-gateway`),
    onSettled: invalidate,
  });
}

export function useAdRefundActions() {
  const invalidate = useInvalidate();
  const requestKey = useActionKey();
  const approveKey = useActionKey();
  return {
    request: useMutation({
      mutationFn: (v: { paymentId: string; input: AdRefundRequestInput }) =>
        api.post<AdRefundView>(`/admin/ad-payments/${v.paymentId}/refunds`, v.input, {
          idempotencyKey: requestKey.get(),
        }),
      onSuccess: async () => {
        requestKey.reset();
        await invalidate();
      },
    }),
    approve: useMutation({
      mutationFn: (id: string) =>
        api.post<AdRefundView>(`/admin/ad-refunds/${id}/approve`, undefined, {
          idempotencyKey: approveKey.get(),
        }),
      onSuccess: async () => {
        approveKey.reset();
        await invalidate();
      },
    }),
    reject: useMutation({
      mutationFn: (v: { id: string; reason: string }) =>
        api.post<AdRefundView>(`/admin/ad-refunds/${v.id}/reject`, { reason: v.reason }),
      onSuccess: invalidate,
    }),
  };
}

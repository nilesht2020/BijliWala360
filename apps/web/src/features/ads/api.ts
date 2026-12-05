import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AdAnalyticsOverview,
  AdAssetUploadIntentView,
  AdAssetView,
  AdBulkStatusInput,
  AdBulkStatusResult,
  AdCampaignAction,
  AdCampaignInput,
  AdCampaignView,
  AdPackageInput,
  AdPackageStatus,
  AdPackageView,
  AdPlacementStatus,
  AdPlacementUpdateInput,
  AdPlacementView,
  AdPreviewView,
  AdStatusChangeInput,
  AdvertisementInput,
  AdExportFormat,
  AdPerformanceRow,
  AdReportType,
  AdTrendPoint,
  AdvertisementView,
  CampaignPerformanceRow,
  ConfigEntryView,
  PlacementPerformanceRow,
} from '@bijliwala/contracts';
import type { FileUploadApi } from '@/components/forms/file-upload';
import { api, http } from '@/lib/api-client';

export const adKeys = {
  all: ['ads'] as const,
  list: (params: object) => ['ads', 'list', params] as const,
  detail: (id: string) => ['ads', 'detail', id] as const,
  preview: (id: string) => ['ads', 'preview', id] as const,
  placements: ['ads', 'placements'] as const,
  placement: (id: string) => ['ads', 'placements', id] as const,
  campaigns: (params: object) => ['ads', 'campaigns', params] as const,
  campaign: (id: string) => ['ads', 'campaign', id] as const,
  packages: (params: object) => ['ads', 'packages', params] as const,
  settings: ['ads', 'settings'] as const,
};

export interface AdListParams {
  page: number;
  pageSize: number;
  search?: string;
  status?: string;
  adType?: string;
  placementId?: string;
  campaignId?: string;
  sort?: string;
}

export function useAds(params: AdListParams) {
  return useQuery({
    queryKey: adKeys.list(params),
    queryFn: () => api.page<AdvertisementView>('/admin/ads', params),
    placeholderData: (prev) => prev,
  });
}

export function useAd(id: string) {
  return useQuery({
    queryKey: adKeys.detail(id),
    queryFn: () => api.get<AdvertisementView>(`/admin/ads/${id}`),
    enabled: !!id,
  });
}

export function useAdPreview(id: string) {
  return useQuery({
    queryKey: adKeys.preview(id),
    queryFn: () => api.post<AdPreviewView>(`/admin/ads/${id}/preview`),
    enabled: !!id,
  });
}

export function useAdPlacements() {
  return useQuery({
    queryKey: adKeys.placements,
    queryFn: () => api.get<AdPlacementView[]>('/admin/ad-placements'),
    staleTime: 5 * 60_000,
  });
}

export function useAdSettings() {
  return useQuery({
    queryKey: adKeys.settings,
    queryFn: () => api.get<ConfigEntryView[]>('/admin/ad-settings'),
  });
}

/** Payload sent to the API: dates as ISO strings (the contract coerces them back). */
export type AdPayload = Omit<AdvertisementInput, 'schedule'> & {
  schedule: Omit<AdvertisementInput['schedule'], 'startAt' | 'endAt'> & {
    startAt: string;
    endAt?: string | null;
  };
};

export function useSaveAd(id?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ input, version }: { input: AdPayload; version?: number }) =>
      id
        ? api.put<AdvertisementView>(`/admin/ads/${id}`, input, { ifMatch: version })
        : api.post<AdvertisementView>('/admin/ads', input),
    onSuccess: async (ad) => {
      qc.setQueryData(adKeys.detail(ad.id), ad);
      await qc.invalidateQueries({ queryKey: adKeys.all });
    },
  });
}

export function useAdStatus(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ input, version }: { input: AdStatusChangeInput; version?: number }) =>
      api.patch<AdvertisementView>(`/admin/ads/${id}/status`, input, { ifMatch: version }),
    onSuccess: async (ad) => {
      qc.setQueryData(adKeys.detail(ad.id), ad);
      await qc.invalidateQueries({ queryKey: adKeys.all });
    },
  });
}

export function useBulkAdStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: AdBulkStatusInput) => api.post<AdBulkStatusResult>('/admin/ads/bulk-status', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: adKeys.all }),
  });
}

export function useDeleteAd() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<void>(`/admin/ads/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: adKeys.all }),
  });
}

/**
 * Wires the shared <FileUpload> to the creative endpoints. `onAsset` receives the checked image
 * (URL and real dimensions) once the server accepts it.
 */
export function creativeUploadApi(onAsset: (asset: AdAssetView) => void): FileUploadApi {
  return {
    requestIntent: async (file) => {
      const intent = await api.post<AdAssetUploadIntentView>('/admin/ad-assets/upload-intent', {
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
      });
      return { documentId: intent.asset.id, uploadUrl: intent.uploadUrl, headers: intent.headers };
    },
    complete: async (assetId) => {
      onAsset(await api.post<AdAssetView>(`/admin/ad-assets/${assetId}/complete`));
    },
  };
}

/* ------------------------------------------------------------------ placements */

export function useAdPlacement(placementId: string) {
  return useQuery({
    queryKey: adKeys.placement(placementId),
    queryFn: () => api.get<AdPlacementView>(`/admin/ad-placements/${placementId}`),
    enabled: !!placementId,
  });
}

export function useUpdatePlacement(placementId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ input, version }: { input: AdPlacementUpdateInput; version: number }) =>
      api.put<AdPlacementView>(`/admin/ad-placements/${placementId}`, input, { ifMatch: version }),
    onSuccess: async (p) => {
      qc.setQueryData(adKeys.placement(placementId), p);
      await qc.invalidateQueries({ queryKey: adKeys.all });
    },
  });
}

export function useSetPlacementStatus(placementId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (status: AdPlacementStatus) =>
      api.patch<AdPlacementView>(`/admin/ad-placements/${placementId}/status`, { status }),
    onSuccess: async (p) => {
      qc.setQueryData(adKeys.placement(placementId), p);
      await qc.invalidateQueries({ queryKey: adKeys.all });
    },
  });
}

/* ------------------------------------------------------------------ packages */

export interface PackageListParams {
  page: number;
  pageSize: number;
  search?: string;
  status?: string;
  pricingModel?: string;
  placementId?: string;
  sort?: string;
}

export function usePackages(params: PackageListParams, enabled = true) {
  return useQuery({
    queryKey: adKeys.packages(params),
    queryFn: () => api.page<AdPackageView>('/admin/ad-packages', params),
    placeholderData: (prev) => prev,
    enabled,
  });
}

export function useSavePackage(id?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ input, version }: { input: AdPackageInput; version?: number }) =>
      id
        ? api.put<AdPackageView>(`/admin/ad-packages/${id}`, input, { ifMatch: version })
        : api.post<AdPackageView>('/admin/ad-packages', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: adKeys.all }),
  });
}

export function useSetPackageStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status, version }: { id: string; status: AdPackageStatus; version?: number }) =>
      api.patch<AdPackageView>(`/admin/ad-packages/${id}/status`, { status }, { ifMatch: version }),
    onSuccess: () => qc.invalidateQueries({ queryKey: adKeys.all }),
  });
}

/* ------------------------------------------------------------------ campaigns */

export interface CampaignListParams {
  page: number;
  pageSize: number;
  search?: string;
  status?: string;
  sort?: string;
}

export function useCampaigns(params: CampaignListParams, enabled = true) {
  return useQuery({
    queryKey: adKeys.campaigns(params),
    queryFn: () => api.page<AdCampaignView>('/admin/ad-campaigns', params),
    placeholderData: (prev) => prev,
    enabled,
  });
}

export function useCampaign(id: string) {
  return useQuery({
    queryKey: adKeys.campaign(id),
    queryFn: () => api.get<AdCampaignView>(`/admin/ad-campaigns/${id}`),
    enabled: !!id,
  });
}

export function useSaveCampaign(id?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ input, version }: { input: AdCampaignInput; version?: number }) =>
      id
        ? api.put<AdCampaignView>(`/admin/ad-campaigns/${id}`, input, { ifMatch: version })
        : api.post<AdCampaignView>('/admin/ad-campaigns', input),
    onSuccess: async (c) => {
      qc.setQueryData(adKeys.campaign(c.id), c);
      await qc.invalidateQueries({ queryKey: adKeys.all });
    },
  });
}

export function useCampaignStatus(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ action, version }: { action: AdCampaignAction; version?: number }) =>
      api.patch<AdCampaignView>(`/admin/ad-campaigns/${id}/status`, { action }, { ifMatch: version }),
    onSuccess: async (c) => {
      qc.setQueryData(adKeys.campaign(c.id), c);
      await qc.invalidateQueries({ queryKey: adKeys.all });
    },
  });
}

export function useDeleteCampaign() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<void>(`/admin/ad-campaigns/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: adKeys.all }),
  });
}

/** Adds (`remove: false`) or removes ads from a campaign. */
export function useCampaignAds(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ adIds, remove }: { adIds: string[]; remove?: boolean }) =>
      api.post<AdCampaignView>(`/admin/ad-campaigns/${id}/ads${remove ? '/remove' : ''}`, { adIds }),
    onSuccess: async (c) => {
      qc.setQueryData(adKeys.campaign(c.id), c);
      await qc.invalidateQueries({ queryKey: adKeys.all });
    },
  });
}

/* ------------------------------------------------------------------ analytics */

export type AdRangePreset = 'today' | 'yesterday' | '7d' | '30d' | 'custom';

export const RANGE_LABELS: Record<AdRangePreset, string> = {
  today: 'Today',
  yesterday: 'Yesterday',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  custom: 'Custom range',
};

/** Today's date in India (reports use IST calendar days). */
export function istToday(now = Date.now()): string {
  return new Date(now + 330 * 60_000).toISOString().slice(0, 10);
}

export function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Inclusive from/to for a preset; `custom` uses the given dates (falling back to 30 days). */
export function rangeFor(
  preset: AdRangePreset,
  custom: { from?: string; to?: string } = {},
  today = istToday(),
): { from: string; to: string } {
  switch (preset) {
    case 'today':
      return { from: today, to: today };
    case 'yesterday':
      return { from: shiftDate(today, -1), to: shiftDate(today, -1) };
    case '7d':
      return { from: shiftDate(today, -6), to: today };
    case 'custom':
      if (custom.from && custom.to) return { from: custom.from, to: custom.to };
      return { from: shiftDate(today, -29), to: today };
    default:
      return { from: shiftDate(today, -29), to: today };
  }
}

export interface AnalyticsFilters {
  from: string;
  to: string;
  adId?: string;
  campaignId?: string;
  placementId?: string;
  device?: string;
}

const analyticsKey = (kind: string, f: AnalyticsFilters) => ['ads', 'analytics', kind, f] as const;
const clean = (f: AnalyticsFilters) =>
  Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined && v !== '')) as AnalyticsFilters;

export function useAdOverview(f: AnalyticsFilters, enabled = true) {
  return useQuery({
    queryKey: analyticsKey('overview', f),
    queryFn: () => api.get<AdAnalyticsOverview>('/admin/ad-analytics/overview', clean(f)),
    placeholderData: (prev) => prev,
    enabled,
  });
}

export function useAdTrends(f: AnalyticsFilters, enabled = true) {
  return useQuery({
    queryKey: analyticsKey('trends', f),
    queryFn: () => api.get<AdTrendPoint[]>('/admin/ad-analytics/trends', clean(f)),
    placeholderData: (prev) => prev,
    enabled,
  });
}

export function useAdPerformance(f: AnalyticsFilters, enabled = true) {
  return useQuery({
    queryKey: analyticsKey('ads', f),
    queryFn: () => api.get<AdPerformanceRow[]>('/admin/ad-analytics/ads', clean(f)),
    placeholderData: (prev) => prev,
    enabled,
  });
}

export function usePlacementPerformance(f: AnalyticsFilters, enabled = true) {
  return useQuery({
    queryKey: analyticsKey('placements', f),
    queryFn: () => api.get<PlacementPerformanceRow[]>('/admin/ad-analytics/placements', clean(f)),
    placeholderData: (prev) => prev,
    enabled,
  });
}

export function useCampaignPerformance(f: AnalyticsFilters, enabled = true) {
  return useQuery({
    queryKey: analyticsKey('campaigns', f),
    queryFn: () => api.get<CampaignPerformanceRow[]>('/admin/ad-analytics/campaigns', clean(f)),
    placeholderData: (prev) => prev,
    enabled,
  });
}

/** Downloads a report file (sent with the user's token, so it cannot be a plain link). */
export async function downloadAdReport(
  f: AnalyticsFilters,
  report: AdReportType,
  format: AdExportFormat,
): Promise<void> {
  const res = await http.get<Blob>('/admin/ad-analytics/export', {
    params: { ...clean(f), report, format },
    responseType: 'blob',
  });
  const disposition = String(res.headers['content-disposition'] ?? '');
  const fileName = /filename="([^"]+)"/.exec(disposition)?.[1] ?? `ad-report-${report}.${format}`;
  const url = URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

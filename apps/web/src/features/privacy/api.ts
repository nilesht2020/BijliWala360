import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  ErasureRequestInput,
  MyPrivacyView,
  PrivacyDecisionInput,
  PrivacyRequestView,
  StaffErasureRequestInput,
} from '@bijliwala/contracts';
import { api } from '@/lib/api-client';

/** DPDP Act 2023 rights (SRS §10.4): consent history, data export and erasure requests. */
export const privacyKeys = {
  all: ['privacy'] as const,
  mine: ['privacy', 'me'] as const,
  admin: (params: object) => ['privacy', 'admin', params] as const,
};

export function useMyPrivacy() {
  return useQuery({ queryKey: privacyKeys.mine, queryFn: () => api.get<MyPrivacyView>('/me/privacy') });
}

/** Downloads everything held about the caller as one JSON file. */
export function useExportMyData() {
  return useMutation({
    mutationFn: async () => {
      const data = await api.get<Record<string, unknown>>('/me/privacy/export');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `my-data-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    },
  });
}

export function useRequestErasure() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ErasureRequestInput) =>
      api.post<PrivacyRequestView>('/me/privacy/erasure-requests', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: privacyKeys.all }),
  });
}

export function useCancelErasure() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<PrivacyRequestView>(`/me/privacy/erasure-requests/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: privacyKeys.all }),
  });
}

export function useAdminPrivacyRequests(params: Record<string, string | number | undefined>) {
  return useQuery({
    queryKey: privacyKeys.admin(params),
    queryFn: () => api.page<PrivacyRequestView>('/admin/privacy-requests', params),
    placeholderData: keepPreviousData,
  });
}

export function useRecordErasure() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: StaffErasureRequestInput) =>
      api.post<PrivacyRequestView>('/admin/privacy-requests', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: privacyKeys.all }),
  });
}

export function usePrivacyDecision() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      decision,
      ...body
    }: PrivacyDecisionInput & { id: string; decision: 'complete' | 'reject' }) =>
      api.post<PrivacyRequestView>(`/admin/privacy-requests/${id}/${decision}`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: privacyKeys.all }),
  });
}

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AdminKpisView,
  ApplyDepartmentTemplateInput,
  DepartmentCreateInput,
  DepartmentUpdateInput,
  DepartmentView,
  ReportDefinition,
  ReportExportCreateInput,
  ReportExportView,
  ReportFilter,
  ReportKey,
  ReportResult,
  UserDetailView,
} from '@bijliwala/contracts';
import { api } from '@/lib/api-client';

/** Departments, reports and dashboard KPIs (Phase 10). */
export const orgKeys = {
  departments: ['admin', 'departments'] as const,
  reports: ['admin', 'reports', 'catalogue'] as const,
  report: (key: string, filter: object) => ['admin', 'reports', 'run', key, filter] as const,
  exports: ['admin', 'reports', 'exports'] as const,
  kpis: ['admin', 'dashboard', 'kpis'] as const,
};

/* ------------------------------------------------------------------ departments */

export function useDepartments(enabled = true) {
  return useQuery({
    queryKey: orgKeys.departments,
    queryFn: () => api.get<DepartmentView[]>('/admin/departments'),
    enabled,
  });
}

export function useSaveDepartment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (
      input:
        | { id?: undefined; body: DepartmentCreateInput }
        | { id: string; version: number; body: DepartmentUpdateInput },
    ) =>
      input.id
        ? api.patch<DepartmentView>(`/admin/departments/${input.id}`, input.body, { ifMatch: input.version })
        : api.post<DepartmentView>('/admin/departments', input.body),
    onSuccess: () => qc.invalidateQueries({ queryKey: orgKeys.departments }),
  });
}

export function useDeleteDepartment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/admin/departments/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: orgKeys.departments }),
  });
}

export function useSetUserDepartments(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (departmentIds: string[]) =>
      api.put<UserDetailView>(`/admin/users/${userId}/departments`, { departmentIds }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'users'] });
      void qc.invalidateQueries({ queryKey: orgKeys.departments });
    },
  });
}

export function useApplyDepartmentTemplate(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ApplyDepartmentTemplateInput) =>
      api.post<UserDetailView>(`/admin/users/${userId}/department-template`, input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'users'] });
      void qc.invalidateQueries({ queryKey: orgKeys.departments });
    },
  });
}

/* ------------------------------------------------------------------ reports */

export function useReportCatalogue() {
  return useQuery({
    queryKey: orgKeys.reports,
    queryFn: () => api.get<ReportDefinition[]>('/admin/reports'),
    staleTime: 10 * 60_000,
  });
}

export function useReport(key: ReportKey | undefined, filter: ReportFilter) {
  return useQuery({
    queryKey: orgKeys.report(key ?? '', filter),
    queryFn: () => api.get<ReportResult>(`/admin/reports/${key}`, filter),
    enabled: !!key,
    placeholderData: keepPreviousData,
  });
}

export function useReportExports(enabled: boolean) {
  return useQuery({
    queryKey: orgKeys.exports,
    queryFn: () => api.get<ReportExportView[]>('/admin/reports/exports'),
    enabled,
    // Poll while an export is being built.
    refetchInterval: (q) =>
      (q.state.data ?? []).some((e) => e.status === 'QUEUED' || e.status === 'RUNNING') ? 3000 : false,
  });
}

export function useCreateReportExport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ReportExportCreateInput) =>
      api.post<ReportExportView>('/admin/reports/exports', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: orgKeys.exports }),
  });
}

export function exportDownloadUrl(id: string) {
  return api.get<{ url: string }>(`/admin/reports/exports/${id}/download`);
}

/* ------------------------------------------------------------------ dashboard */

export function useAdminKpis(enabled: boolean) {
  return useQuery({
    queryKey: orgKeys.kpis,
    queryFn: () => api.get<AdminKpisView>('/admin/dashboard/kpis'),
    enabled,
    refetchInterval: 5 * 60_000,
  });
}

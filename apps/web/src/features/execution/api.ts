import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AttendanceCorrectionInput,
  AttendanceReviewInput,
  AttendanceSummary,
  AttendanceView,
  CheckInInput,
  CheckOutInput,
  ComplaintCreateInput,
  ComplaintOutcome,
  ComplaintView,
  CorrectionRequestInput,
  DailyOpsView,
  LeaveCreateInput,
  LeaveView,
  PerformanceView,
  ProxyAttendanceInput,
  RatingCreateInput,
  RatingView,
  SiteCodeView,
} from '@bijliwala/contracts';
import { api } from '@/lib/api-client';
import { useActionKey } from '@/features/allocation/api';

/** Data hooks for Phase 6: attendance, daily operations, complaints, ratings, performance and leave. */

type ListParams = Record<string, string | number | undefined>;

function useInvalidate(...prefixes: string[]) {
  const qc = useQueryClient();
  return () => Promise.all(prefixes.map((p) => qc.invalidateQueries({ queryKey: [p] })));
}

/* ================================================================ attendance */

export function useAttendance(params: ListParams, enabled = true) {
  return useQuery({
    queryKey: ['attendance', params],
    queryFn: () => api.page<AttendanceView>('/attendance', params),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useCheckInOut(assignmentId: string) {
  const invalidate = useInvalidate('attendance', 'assignments', 'operations');
  const inKey = useActionKey();
  const outKey = useActionKey();
  return {
    checkIn: useMutation({
      mutationFn: (input: CheckInInput) =>
        api.post<AttendanceView>(`/assignments/${assignmentId}/attendance/check-in`, input, {
          idempotencyKey: inKey.get(),
        }),
      onSuccess: async () => {
        inKey.reset();
        await invalidate();
      },
    }),
    checkOut: useMutation({
      mutationFn: (input: CheckOutInput) =>
        api.post<AttendanceView>(`/assignments/${assignmentId}/attendance/check-out`, input, {
          idempotencyKey: outKey.get(),
        }),
      onSuccess: async () => {
        outKey.reset();
        await invalidate();
      },
    }),
  };
}

export function useProxyAttendance() {
  const invalidate = useInvalidate('attendance', 'assignments');
  const k = useActionKey();
  return useMutation({
    mutationFn: (input: ProxyAttendanceInput) =>
      api.post<AttendanceView>('/vendors/me/attendance/proxy', input, { idempotencyKey: k.get() }),
    onSuccess: async () => {
      k.reset();
      await invalidate();
    },
  });
}

export function useAttendanceReview() {
  const invalidate = useInvalidate('attendance', 'operations', 'complaints');
  return {
    review: useMutation({
      mutationFn: ({ id, input }: { id: string; input: AttendanceReviewInput }) =>
        api.post<AttendanceView>(`/attendance/${id}/review`, input),
      onSuccess: invalidate,
    }),
    confirmMany: useMutation({
      mutationFn: (ids: string[]) => api.post<{ confirmed: number }>('/attendance/confirm', { ids }),
      onSuccess: invalidate,
    }),
  };
}

export function useCorrectionRequest() {
  const invalidate = useInvalidate('attendance');
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: CorrectionRequestInput }) =>
      api.post<AttendanceView>(`/attendance/${id}/correction-request`, input),
    onSuccess: invalidate,
  });
}

export function useAdminAttendance(params: ListParams) {
  return useQuery({
    queryKey: ['attendance', 'admin', params],
    queryFn: () => api.page<AttendanceView>('/admin/attendance', params),
    placeholderData: keepPreviousData,
  });
}

export function useCorrectAttendance() {
  const invalidate = useInvalidate('attendance', 'operations');
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: AttendanceCorrectionInput }) =>
      api.post<AttendanceView>(`/admin/attendance/${id}/correct`, input),
    onSuccess: invalidate,
  });
}

export function useAttendanceSummary(jobId: string, from: string, to: string) {
  return useQuery({
    queryKey: ['attendance', 'summary', jobId, from, to],
    queryFn: () => api.get<AttendanceSummary>('/admin/attendance/summary', { jobId, from, to }),
    enabled: !!from && !!to && to >= from,
  });
}

export function useDailyOps(params: { jobId?: string; date?: string }, admin = false) {
  return useQuery({
    queryKey: ['operations', admin, params],
    queryFn: () => api.get<DailyOpsView>(admin ? '/admin/operations/daily' : '/operations/daily', params),
    refetchInterval: 60_000,
  });
}

export function useSiteCode(siteId: string | undefined, admin = false) {
  return useQuery({
    queryKey: ['site-code', siteId],
    queryFn: () =>
      api.get<SiteCodeView>(admin ? '/admin/attendance/site-code' : '/attendance/site-code', { siteId }),
    enabled: !!siteId,
    // Refresh shortly before the code rotates.
    refetchInterval: (q) => {
      const until = q.state.data ? new Date(q.state.data.validUntil).getTime() - Date.now() : 30_000;
      return Math.max(5_000, until + 1_000);
    },
  });
}

/* ================================================================ complaints */

export function useComplaints(params: ListParams, admin = false) {
  return useQuery({
    queryKey: ['complaints', admin, params],
    queryFn: () => api.page<ComplaintView>(admin ? '/admin/complaints' : '/complaints', params),
    placeholderData: keepPreviousData,
  });
}

export function useComplaint(id: string, admin = false) {
  return useQuery({
    queryKey: ['complaints', admin, 'detail', id],
    queryFn: () => api.get<ComplaintView>(admin ? `/admin/complaints/${id}` : `/complaints/${id}`),
  });
}

export function useComplaintActions(admin = false) {
  const invalidate = useInvalidate('complaints');
  const base = admin ? '/admin/complaints' : '/complaints';
  return {
    raise: useMutation({
      mutationFn: (input: ComplaintCreateInput) => api.post<ComplaintView>(base, input),
      onSuccess: invalidate,
    }),
    comment: useMutation({
      mutationFn: ({ id, text, internal }: { id: string; text: string; internal?: boolean }) =>
        api.post<ComplaintView>(`${base}/${id}/comments`, admin ? { text, internal: !!internal } : { text }),
      onSuccess: invalidate,
    }),
    reopen: useMutation({
      mutationFn: ({ id, reason }: { id: string; reason: string }) =>
        api.post<ComplaintView>(`/complaints/${id}/reopen`, { reason }),
      onSuccess: invalidate,
    }),
    start: useMutation({
      mutationFn: (id: string) => api.post<ComplaintView>(`/admin/complaints/${id}/start`),
      onSuccess: invalidate,
    }),
    resolve: useMutation({
      mutationFn: ({ id, outcome, note }: { id: string; outcome: ComplaintOutcome; note: string }) =>
        api.post<ComplaintView>(`/admin/complaints/${id}/resolve`, { outcome, note }),
      onSuccess: invalidate,
    }),
    close: useMutation({
      mutationFn: (id: string) => api.post<ComplaintView>(`/admin/complaints/${id}/close`),
      onSuccess: invalidate,
    }),
  };
}

/* ================================================================ ratings and performance */

export function useRatedAssignments(ids: string[]) {
  return useQuery({
    queryKey: ['ratings', ids.join(',')],
    queryFn: () => api.get<string[]>('/ratings/rated', { assignmentIds: ids.join(',') }),
    enabled: ids.length > 0,
  });
}

export function useRate() {
  const invalidate = useInvalidate('ratings', 'assignments');
  return useMutation({
    mutationFn: ({ assignmentId, input }: { assignmentId: string; input: RatingCreateInput }) =>
      api.post<RatingView>(`/assignments/${assignmentId}/rating`, input),
    onSuccess: invalidate,
  });
}

export function useMyPerformance(enabled = true) {
  return useQuery({
    queryKey: ['performance', 'me'],
    queryFn: () => api.get<PerformanceView>('/performance/me'),
    enabled,
  });
}

/* ================================================================ leave */

export function useMyLeave(params: ListParams = {}) {
  return useQuery({
    queryKey: ['leave', 'mine', params],
    queryFn: () => api.page<LeaveView>('/leave-requests/mine', { pageSize: 50, ...params }),
  });
}

export function useLeaveActions() {
  const invalidate = useInvalidate('leave');
  return {
    create: useMutation({
      mutationFn: (input: LeaveCreateInput) => api.post<LeaveView>('/leave-requests', input),
      onSuccess: invalidate,
    }),
    cancel: useMutation({
      mutationFn: (id: string) => api.post<LeaveView>(`/leave-requests/${id}/cancel`),
      onSuccess: invalidate,
    }),
  };
}

export function useAdminLeave(params: ListParams) {
  return useQuery({
    queryKey: ['leave', 'admin', params],
    queryFn: () => api.page<LeaveView>('/admin/leave-requests', params),
    placeholderData: keepPreviousData,
  });
}

export function useLeaveDecision() {
  const invalidate = useInvalidate('leave');
  return useMutation({
    mutationFn: ({ id, decision, note }: { id: string; decision: 'approve' | 'reject'; note?: string }) =>
      api.post<LeaveView>(`/admin/leave-requests/${id}/${decision}`, note ? { note } : {}),
    onSuccess: invalidate,
  });
}

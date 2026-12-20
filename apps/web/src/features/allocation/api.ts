import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import type {
  AllocationCandidateView,
  AssignmentView,
  ChangeRequestView,
  EligibleWorkerView,
  InvitationResponseInput,
  InvitationSendResult,
  InvitationView,
  MatchOverrideInput,
  MatchRunSummary,
  MatchRunView,
  ProposalApproveResult,
  ProposalLineInput,
  ProposalView,
  WorkOrderSignInput,
  WorkOrderUpdateInput,
  WorkOrderView,
} from '@bijliwala/contracts';
import { openDocumentViewer } from '@/components/document-viewer';
import { api } from '@/lib/api-client';
import { newIdempotencyKey } from '@/lib/utils';

/**
 * Data hooks for Phase 5: work orders, matching, invitations, allocation proposals and
 * assignments. Allocation mutations carry an Idempotency-Key that is generated once per user
 * action and reused if the same action is retried (double click, network retry).
 */

type ListParams = Record<string, string | number | undefined>;

function useInvalidate(...prefixes: string[]) {
  const qc = useQueryClient();
  return () => Promise.all(prefixes.map((p) => qc.invalidateQueries({ queryKey: [p] })));
}

/** A stable idempotency key per logical action; `reset()` after success starts a new action. */
export function useActionKey() {
  const ref = useRef<string>(newIdempotencyKey());
  return {
    get: () => ref.current,
    reset: () => {
      ref.current = newIdempotencyKey();
    },
  };
}

export function openWorkOrderPdf(path: string): void {
  openDocumentViewer({ urlPath: path, title: 'Work order', mime: 'application/pdf' });
}

/* ================================================================ work orders */

export function useAdminWorkOrders(params: ListParams) {
  return useQuery({
    queryKey: ['work-orders', 'admin', params],
    queryFn: () => api.page<WorkOrderView>('/admin/work-orders', params),
    placeholderData: keepPreviousData,
  });
}

export function useAdminWorkOrder(id: string | undefined) {
  return useQuery({
    queryKey: ['work-orders', 'admin', 'detail', id],
    queryFn: () => api.get<WorkOrderView>(`/admin/work-orders/${id}`),
    enabled: !!id,
  });
}

/** The current work order of a job (null when none). */
export function useJobWorkOrder(jobId: string) {
  return useQuery({
    queryKey: ['work-orders', 'admin', 'job', jobId],
    queryFn: async () => {
      const page = await api.page<WorkOrderView>('/admin/work-orders', { jobId, pageSize: 20 });
      return page.items.find((w) => w.isLatest) ?? null;
    },
  });
}

export function useAdminWorkOrderActions() {
  const invalidate = useInvalidate('work-orders', 'jobs');
  const issueKey = useActionKey();
  return {
    createForJob: useMutation({
      mutationFn: (jobId: string) => api.post<WorkOrderView>(`/admin/jobs/${jobId}/work-order`),
      onSuccess: invalidate,
    }),
    update: useMutation({
      mutationFn: ({ id, input, rev }: { id: string; input: WorkOrderUpdateInput; rev: number }) =>
        api.patch<WorkOrderView>(`/admin/work-orders/${id}`, input, { ifMatch: rev }),
      onSuccess: invalidate,
    }),
    issue: useMutation({
      mutationFn: (id: string) =>
        api.post<WorkOrderView>(`/admin/work-orders/${id}/issue`, undefined, {
          idempotencyKey: issueKey.get(),
        }),
      onSuccess: async () => {
        issueKey.reset();
        await invalidate();
      },
    }),
    amend: useMutation({
      mutationFn: (id: string) => api.post<WorkOrderView>(`/admin/work-orders/${id}/amend`),
      onSuccess: invalidate,
    }),
    cancel: useMutation({
      mutationFn: ({ id, reason }: { id: string; reason: string }) =>
        api.post<WorkOrderView>(`/admin/work-orders/${id}/cancel`, { reason }),
      onSuccess: invalidate,
    }),
  };
}

export function useCompanyWorkOrders(params: ListParams) {
  return useQuery({
    queryKey: ['work-orders', 'mine', params],
    queryFn: () => api.page<WorkOrderView>('/work-orders', params),
    placeholderData: keepPreviousData,
  });
}

export function useCompanyWorkOrder(id: string) {
  return useQuery({
    queryKey: ['work-orders', 'mine', 'detail', id],
    queryFn: () => api.get<WorkOrderView>(`/work-orders/${id}`),
  });
}

export function useSignWorkOrder(id: string) {
  const invalidate = useInvalidate('work-orders');
  const key = useActionKey();
  return useMutation({
    mutationFn: (input: WorkOrderSignInput) =>
      api.post<WorkOrderView>(`/work-orders/${id}/sign`, input, { idempotencyKey: key.get() }),
    onSuccess: async () => {
      key.reset();
      await invalidate();
    },
  });
}

/* ================================================================ matching and invitations (admin) */

export function useMatchRuns(jobId: string) {
  return useQuery({
    queryKey: ['match-runs', jobId],
    queryFn: () => api.get<MatchRunSummary[]>(`/admin/jobs/${jobId}/match-runs`),
  });
}

export function useMatchRun(id: string | undefined) {
  return useQuery({
    queryKey: ['match-runs', 'detail', id],
    queryFn: () => api.get<MatchRunView>(`/admin/match-runs/${id}`),
    enabled: !!id,
  });
}

export function useMatchingActions(jobId: string) {
  const invalidate = useInvalidate('match-runs', 'jobs', 'invitations');
  const sendKey = useActionKey();
  return {
    run: useMutation({
      mutationFn: (positionId: string) =>
        api.post<MatchRunView>(`/admin/jobs/${jobId}/positions/${positionId}/match-runs`),
      onSuccess: invalidate,
    }),
    override: useMutation({
      mutationFn: ({ runId, input }: { runId: string; input: MatchOverrideInput }) =>
        api.post<MatchRunView>(`/admin/match-runs/${runId}/overrides`, input),
      onSuccess: invalidate,
    }),
    invite: useMutation({
      mutationFn: ({
        runId,
        candidates,
        deadlineHours,
      }: {
        runId: string;
        candidates: Array<{ kind: 'PROFESSIONAL' | 'VENDOR'; providerId: string }>;
        deadlineHours?: number;
      }) =>
        api.post<InvitationSendResult>(
          `/admin/match-runs/${runId}/invitations`,
          { candidates, ...(deadlineHours ? { deadlineHours } : {}) },
          { idempotencyKey: sendKey.get() },
        ),
      onSuccess: async () => {
        sendKey.reset();
        await invalidate();
      },
    }),
  };
}

export function useJobInvitations(jobId: string, params: ListParams = {}) {
  return useQuery({
    queryKey: ['invitations', 'admin', jobId, params],
    queryFn: () => api.page<InvitationView>(`/admin/jobs/${jobId}/invitations`, { pageSize: 100, ...params }),
  });
}

export function useWithdrawInvitation() {
  const invalidate = useInvalidate('invitations', 'allocation-candidates');
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      api.post<InvitationView>(`/admin/invitations/${id}/withdraw`, { reason }),
    onSuccess: invalidate,
  });
}

/* ================================================================ proposals (admin) */

export function useAllocationCandidates(jobId: string, positionId?: string) {
  return useQuery({
    queryKey: ['allocation-candidates', jobId, positionId],
    queryFn: () =>
      api.get<AllocationCandidateView[]>(
        `/admin/jobs/${jobId}/allocation-candidates`,
        positionId ? { positionId } : {},
      ),
  });
}

export function useProposals(params: ListParams, enabled = true) {
  return useQuery({
    queryKey: ['proposals', params],
    queryFn: () => api.page<ProposalView>('/admin/allocation-proposals', params),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useProposal(id: string) {
  return useQuery({
    queryKey: ['proposals', 'detail', id],
    queryFn: () => api.get<ProposalView>(`/admin/allocation-proposals/${id}`),
  });
}

export function useProposalActions() {
  const invalidate = useInvalidate(
    'proposals',
    'jobs',
    'allocation-candidates',
    'assignments',
    'work-orders',
  );
  const submitKey = useActionKey();
  const approveKey = useActionKey();
  return {
    create: useMutation({
      mutationFn: ({ jobId, lines, note }: { jobId: string; lines: ProposalLineInput[]; note?: string }) =>
        api.post<ProposalView>(`/admin/jobs/${jobId}/allocation-proposals`, {
          lines,
          ...(note ? { note } : {}),
        }),
      onSuccess: invalidate,
    }),
    replacement: useMutation({
      mutationFn: ({
        assignmentId,
        invitationId,
        workerId,
      }: {
        assignmentId: string;
        invitationId: string;
        workerId?: string;
      }) =>
        api.post<ProposalView>(`/admin/assignments/${assignmentId}/replacement-proposal`, {
          invitationId,
          ...(workerId ? { workerId } : {}),
        }),
      onSuccess: invalidate,
    }),
    validate: useMutation({
      mutationFn: (id: string) => api.post<ProposalView>(`/admin/allocation-proposals/${id}/validate`),
      onSuccess: invalidate,
    }),
    ack: useMutation({
      mutationFn: ({ id, lineId, codes }: { id: string; lineId: string; codes: string[] }) =>
        api.post<ProposalView>(`/admin/allocation-proposals/${id}/warnings/ack`, { lineId, codes }),
      onSuccess: invalidate,
    }),
    submit: useMutation({
      mutationFn: (id: string) =>
        api.post<ProposalView>(`/admin/allocation-proposals/${id}/submit`, undefined, {
          idempotencyKey: submitKey.get(),
        }),
      onSuccess: async () => {
        submitKey.reset();
        await invalidate();
      },
    }),
    approve: useMutation({
      mutationFn: (id: string) =>
        api.post<ProposalApproveResult>(`/admin/allocation-proposals/${id}/approve`, undefined, {
          idempotencyKey: approveKey.get(),
        }),
      onSuccess: async () => {
        approveKey.reset();
        await invalidate();
      },
    }),
    reject: useMutation({
      mutationFn: ({ id, reason }: { id: string; reason: string }) =>
        api.post<ProposalView>(`/admin/allocation-proposals/${id}/reject`, { reason }),
      onSuccess: invalidate,
    }),
    cancel: useMutation({
      mutationFn: (id: string) => api.post<ProposalView>(`/admin/allocation-proposals/${id}/cancel`),
      onSuccess: invalidate,
    }),
    clone: useMutation({
      mutationFn: (id: string) => api.post<ProposalView>(`/admin/allocation-proposals/${id}/clone`),
      onSuccess: invalidate,
    }),
  };
}

/* ================================================================ assignments */

export function useAdminAssignments(params: ListParams, enabled = true) {
  return useQuery({
    queryKey: ['assignments', 'admin', params],
    queryFn: () => api.page<AssignmentView>('/admin/assignments', params),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useAssignmentActions() {
  const invalidate = useInvalidate('assignments', 'jobs', 'change-requests');
  return {
    cancel: useMutation({
      mutationFn: ({ id, reason }: { id: string; reason: string }) =>
        api.post<AssignmentView>(`/admin/assignments/${id}/cancel`, { reason }),
      onSuccess: invalidate,
    }),
    complete: useMutation({
      mutationFn: (id: string) => api.post<AssignmentView>(`/admin/assignments/${id}/complete`),
      onSuccess: invalidate,
    }),
    noShow: useMutation({
      mutationFn: (id: string) => api.post<AssignmentView>(`/admin/assignments/${id}/mark-no-show`),
      onSuccess: invalidate,
    }),
  };
}

export function useChangeRequests(params: ListParams) {
  return useQuery({
    queryKey: ['change-requests', params],
    queryFn: () => api.page<ChangeRequestView>('/admin/assignment-change-requests', params),
    placeholderData: keepPreviousData,
  });
}

export function useChangeRequestActions() {
  const invalidate = useInvalidate('change-requests', 'assignments', 'jobs');
  return {
    approve: useMutation({
      mutationFn: ({ id, note }: { id: string; note?: string }) =>
        api.post<ChangeRequestView>(`/admin/assignment-change-requests/${id}/approve`, note ? { note } : {}),
      onSuccess: invalidate,
    }),
    reject: useMutation({
      mutationFn: ({ id, note }: { id: string; note?: string }) =>
        api.post<ChangeRequestView>(`/admin/assignment-change-requests/${id}/reject`, note ? { note } : {}),
      onSuccess: invalidate,
    }),
  };
}

/** Company and provider portals share `/assignments`; the server shapes the view per audience. */
export function useMyAssignments(params: ListParams, enabled = true) {
  return useQuery({
    queryKey: ['assignments', 'mine', params],
    queryFn: () => api.page<AssignmentView>('/assignments', params),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useMyAssignment(id: string) {
  return useQuery({
    queryKey: ['assignments', 'mine', 'detail', id],
    queryFn: () => api.get<AssignmentView>(`/assignments/${id}`),
  });
}

export function useRequestCancellation(id: string) {
  const invalidate = useInvalidate('assignments');
  return useMutation({
    mutationFn: (reason: string) =>
      api.post<ChangeRequestView>(`/assignments/${id}/change-requests`, { type: 'CANCELLATION', reason }),
    onSuccess: invalidate,
  });
}

/* ================================================================ invitations (provider) */

export function useMyInvitations(params: ListParams, enabled = true) {
  return useQuery({
    queryKey: ['invitations', 'mine', params],
    queryFn: () => api.page<InvitationView>('/invitations', params),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useMyInvitation(id: string) {
  return useQuery({
    queryKey: ['invitations', 'mine', 'detail', id],
    queryFn: () => api.get<InvitationView>(`/invitations/${id}`),
  });
}

export function useEligibleWorkers(id: string, enabled: boolean) {
  return useQuery({
    queryKey: ['invitations', 'mine', 'workers', id],
    queryFn: () => api.get<EligibleWorkerView[]>(`/invitations/${id}/eligible-workers`),
    enabled,
  });
}

export function useInvitationActions(id: string) {
  const invalidate = useInvalidate('invitations');
  const key = useActionKey();
  return {
    viewed: useMutation({
      mutationFn: () => api.post<InvitationView>(`/invitations/${id}/viewed`),
      onSuccess: invalidate,
    }),
    respond: useMutation({
      mutationFn: (input: InvitationResponseInput) =>
        api.put<InvitationView>(`/invitations/${id}/response`, input, { idempotencyKey: key.get() }),
      onSuccess: async () => {
        key.reset();
        await invalidate();
      },
    }),
  };
}

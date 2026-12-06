import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { InboxItem, NotificationPreferences, PushConfigView } from '@bijliwala/contracts';
import { useAuth } from '@/app/auth';
import { api, http } from '@/lib/api-client';

export const notificationKeys = {
  all: ['notifications'] as const,
  unread: ['notifications', 'unread'] as const,
  inbox: ['notifications', 'inbox'] as const,
  prefs: ['notifications', 'prefs'] as const,
};

/** Unread badge count; polled every minute while signed in. */
export function useUnreadCount() {
  const { status } = useAuth();
  return useQuery({
    queryKey: notificationKeys.unread,
    queryFn: () => api.get<{ count: number }>('/notifications/unread-count'),
    enabled: status === 'authenticated',
    refetchInterval: 60_000,
    select: (d) => d.count,
  });
}

export function useInbox() {
  return useInfiniteQuery({
    queryKey: notificationKeys.inbox,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      const res = await http.get<{ data: InboxItem[]; meta: { nextCursor: string | null } }>(
        '/notifications',
        {
          params: { limit: 20, ...(pageParam ? { cursor: pageParam } : {}) },
        },
      );
      return res.data;
    },
    getNextPageParam: (last) => last.meta.nextCursor ?? undefined,
  });
}

export function useMarkRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string | 'all') =>
      id === 'all' ? api.post('/notifications/read-all') : api.post(`/notifications/${id}/read`),
    onSuccess: () => qc.invalidateQueries({ queryKey: notificationKeys.all }),
  });
}

export function usePreferences() {
  return useQuery({
    queryKey: notificationKeys.prefs,
    queryFn: () => api.get<NotificationPreferences>('/notifications/preferences'),
  });
}

export function useSavePreferences() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (prefs: NotificationPreferences) =>
      api.put<NotificationPreferences>('/notifications/preferences', prefs),
    onSuccess: (data) => qc.setQueryData(notificationKeys.prefs, data),
  });
}

/* ---------------------------------------------------------------- browser push (Phase 9) */

const pushKeys = ['notifications', 'push'] as const;

export function pushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

function keyBytes(base64url: string): Uint8Array {
  const b64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export function usePushConfig() {
  return useQuery({
    queryKey: pushKeys,
    queryFn: () => api.get<PushConfigView>('/notifications/push'),
    enabled: pushSupported(),
  });
}

/** Turns browser notifications on (permission → service worker → subscribe → server) or off. */
export function usePushToggle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ on, publicKey }: { on: boolean; publicKey?: string }) => {
      const registration = await navigator.serviceWorker.register('/sw.js');
      const existing = await registration.pushManager.getSubscription();
      if (!on) {
        if (existing) {
          await api.post<PushConfigView>('/notifications/push/unsubscribe', { endpoint: existing.endpoint });
          await existing.unsubscribe();
        }
        return;
      }
      if (!publicKey) throw new Error('Browser notifications are not available.');
      const permission = await Notification.requestPermission();
      if (permission !== 'granted')
        throw new Error('Allow notifications for this site in your browser settings.');
      const sub =
        existing ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyBytes(publicKey),
        }));
      const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
      await api.post<PushConfigView>('/notifications/push/subscriptions', {
        endpoint: json.endpoint,
        keys: json.keys,
      });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: pushKeys }),
  });
}

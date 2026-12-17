import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  SiteContentKey,
  SiteContentMap,
  SiteContentSummaryView,
  SiteContentView,
} from '@bijliwala/contracts';
import { api } from '@/lib/api-client';

/**
 * Editable text of the coded public pages and the header/footer (FR-CMS-04). The starting text lives
 * in `src/content/site/` and is passed in by each page, so a page only loads its own copy.
 */
export const siteContentKeys = {
  public: (key: SiteContentKey) => ['cms', 'site-content', key] as const,
  list: ['cms', 'admin', 'site-content'] as const,
  admin: (key: SiteContentKey) => ['cms', 'admin', 'site-content', key] as const,
};

/**
 * The saved text of a key, or `fallback` when nothing is saved or the API cannot be reached.
 * `data` is undefined only while the first request is in flight, so pages can show a skeleton
 * instead of flashing the starting text before the edited text.
 */
export function useSiteContent<K extends SiteContentKey>(key: K, fallback: SiteContentMap[K]) {
  const q = useQuery({
    queryKey: siteContentKeys.public(key),
    queryFn: () => api.get<SiteContentView<K>>(`/public/site-content/${key}`),
    staleTime: 60_000,
    retry: false,
  });
  const data: SiteContentMap[K] | undefined = q.isPending ? undefined : (q.data?.data ?? fallback);
  return { data, isPending: q.isPending };
}

/* ---------------------------------------------------------------- admin */

export function useSiteContentList() {
  return useQuery({
    queryKey: siteContentKeys.list,
    queryFn: () => api.get<SiteContentSummaryView[]>('/admin/cms/site-content'),
  });
}

export function useAdminSiteContent<K extends SiteContentKey>(key: K) {
  return useQuery({
    queryKey: siteContentKeys.admin(key),
    queryFn: () => api.get<SiteContentView<K>>(`/admin/cms/site-content/${key}`),
  });
}

function useInvalidateCms() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ['cms'] });
}

export function useSaveSiteContent<K extends SiteContentKey>(key: K) {
  const invalidate = useInvalidateCms();
  return useMutation({
    mutationFn: ({ data, version }: { data: SiteContentMap[K]; version: number }) =>
      api.put<SiteContentView<K>>(`/admin/cms/site-content/${key}`, data, { ifMatch: version }),
    onSuccess: invalidate,
  });
}

export function useResetSiteContent<K extends SiteContentKey>(key: K) {
  const invalidate = useInvalidateCms();
  return useMutation({
    mutationFn: () => api.delete<SiteContentView<K>>(`/admin/cms/site-content/${key}`),
    onSuccess: invalidate,
  });
}

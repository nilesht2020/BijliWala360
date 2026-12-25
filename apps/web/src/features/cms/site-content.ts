import { createContext, useContext } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  PublicSitePage,
  SiteContentKey,
  SiteContentMap,
  SiteContentSummaryView,
  SiteContentView,
  SitePageCreateInput,
  SitePageSummaryView,
  SitePageUpdateInput,
  SitePageView,
} from '@bijliwala/contracts';
import { api } from '@/lib/api-client';

/**
 * Editable text of the coded public pages and the header/footer (FR-CMS-04). The starting text lives
 * in `src/content/site/` and is passed in by each page, so a page only loads its own copy.
 */
export const siteContentKeys = {
  public: (key: SiteContentKey) => ['cms', 'site-content', key] as const,
  list: ['cms', 'admin', 'site-content'] as const,
  publicPage: (path: string) => ['cms', 'site-page', path] as const,
  pages: ['cms', 'admin', 'site-pages'] as const,
  page: (id: string) => ['cms', 'admin', 'site-pages', id] as const,
  admin: (key: SiteContentKey) => ['cms', 'admin', 'site-content', key] as const,
};

/** Set around a page duplicated from Site content (FR-CMS-06): the design shows the copy's content. */
export const SitePageCopyContext = createContext<Pick<PublicSitePage, 'template' | 'data'> | null>(null);

/**
 * The saved text of a key, or `fallback` when nothing is saved or the API cannot be reached.
 * `data` is undefined only while the first request is in flight, so pages can show a skeleton
 * instead of flashing the starting text before the edited text.
 */
export function useSiteContent<K extends SiteContentKey>(key: K, fallback: SiteContentMap[K]) {
  const copy = useContext(SitePageCopyContext);
  const isCopy = copy?.template === key;
  const q = useQuery({
    enabled: !isCopy,
    queryKey: siteContentKeys.public(key),
    queryFn: () => api.get<SiteContentView<K>>(`/public/site-content/${key}`),
    staleTime: 60_000,
    retry: false,
  });
  if (isCopy) return { data: copy.data as SiteContentMap[K], isPending: false };
  const data: SiteContentMap[K] | undefined = q.isPending ? undefined : (q.data?.data ?? fallback);
  return { data, isPending: q.isPending };
}

/** The duplicated page visitors see at a path; null when there is none. */
export function usePublicSitePage(path: string) {
  return useQuery({
    queryKey: siteContentKeys.publicPage(path),
    queryFn: async () =>
      (await api.get<{ page: PublicSitePage | null }>('/public/site-page', { path })).page ?? null,
    staleTime: 60_000,
    retry: false,
  });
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

/* ---------------------------------------------------------------- duplicated pages (FR-CMS-06) */

export function useSitePages() {
  return useQuery({
    queryKey: siteContentKeys.pages,
    queryFn: () => api.get<SitePageSummaryView[]>('/admin/cms/site-pages'),
  });
}

export function useAdminSitePage(id: string) {
  return useQuery({
    queryKey: siteContentKeys.page(id),
    queryFn: () => api.get<SitePageView>(`/admin/cms/site-pages/${id}`),
    retry: false,
  });
}

export function useCreateSitePage() {
  const invalidate = useInvalidateCms();
  return useMutation({
    mutationFn: (input: SitePageCreateInput) => api.post<SitePageView>('/admin/cms/site-pages', input),
    onSuccess: invalidate,
  });
}

export function useSaveSitePage(id: string) {
  const invalidate = useInvalidateCms();
  return useMutation({
    mutationFn: ({ input, version }: { input: SitePageUpdateInput; version: number }) =>
      api.put<SitePageView>(`/admin/cms/site-pages/${id}`, input, { ifMatch: version }),
    onSuccess: invalidate,
  });
}

export function useDeleteSitePage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<void>(`/admin/cms/site-pages/${id}`),
    onSuccess: (_, id) => {
      qc.removeQueries({ queryKey: siteContentKeys.page(id) });
      return qc.invalidateQueries({ queryKey: siteContentKeys.pages });
    },
  });
}

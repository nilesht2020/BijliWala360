import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CmsMediaUploadIntentInput,
  CmsMediaUploadIntentView,
  CmsMediaView,
  CmsMenuInput,
  CmsMenuKey,
  CmsMenuView,
  CmsPageCreateInput,
  CmsPageListQuery,
  CmsPageSummaryView,
  CmsPageUpdateInput,
  CmsPageVersionView,
  CmsPageView,
  GeoCityInput,
  GeoCityView,
  GeoDistrictInput,
  GeoDistrictView,
  GeoImportInput,
  GeoImportResult,
  GeoPinCodeView,
  GeoStateView,
  PublicCmsPageView,
  PublicSiteView,
  SiteScripts,
  SiteScriptsView,
} from '@bijliwala/contracts';
import { api, ApiError } from '@/lib/api-client';

export const cmsKeys = {
  site: ['cms', 'site'] as const,
  page: (path: string) => ['cms', 'page', path] as const,
  cityPages: (stateId?: string) => ['cms', 'city-pages', stateId ?? 'all'] as const,
  admin: ['cms', 'admin'] as const,
  pages: (q: Partial<CmsPageListQuery>) => ['cms', 'admin', 'pages', q] as const,
  pageById: (id: string) => ['cms', 'admin', 'page', id] as const,
  versions: (id: string) => ['cms', 'admin', 'versions', id] as const,
  menu: (key: CmsMenuKey) => ['cms', 'admin', 'menu', key] as const,
  media: (q: object) => ['cms', 'admin', 'media', q] as const,
  siteScripts: ['cms', 'admin', 'site-scripts'] as const,
  siteLinks: (name: string) => ['cms', 'admin', 'site-links', name] as const,
};

/* ---------------------------------------------------------------- public */

/** Contact details, menus and SEO defaults. Cached for the session; the footer and header use it. */
export function useSite() {
  return useQuery({
    queryKey: cmsKeys.site,
    queryFn: () => api.get<PublicSiteView>('/public/site'),
    staleTime: 5 * 60_000,
    retry: false,
  });
}

/**
 * The published CMS page at a path, or `null` when there is none (404). Other errors are thrown so
 * the page can show an error state.
 */
export function useCmsPage(path: string, enabled = true) {
  return useQuery({
    queryKey: cmsKeys.page(path),
    queryFn: async () => {
      try {
        return await api.get<PublicCmsPageView>('/public/cms/page', { path });
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) return null;
        throw err;
      }
    },
    enabled,
    staleTime: 60_000,
    retry: false,
  });
}

export function useCityPages(stateId?: string) {
  return useQuery({
    queryKey: cmsKeys.cityPages(stateId),
    queryFn: () =>
      api.get<Array<{ name: string; path: string; stateId: string }>>(
        '/public/cms/city-pages',
        stateId ? { stateId } : undefined,
      ),
    staleTime: 5 * 60_000,
  });
}

/* ---------------------------------------------------------------- admin: pages */

export function useCmsPages(q: Partial<CmsPageListQuery>) {
  return useQuery({
    queryKey: cmsKeys.pages(q),
    queryFn: () => api.page<CmsPageSummaryView>('/admin/cms/pages', { pageSize: 100, ...q }),
  });
}

export function useCmsPageById(id: string) {
  return useQuery({
    queryKey: cmsKeys.pageById(id),
    queryFn: () => api.get<CmsPageView>(`/admin/cms/pages/${id}`),
  });
}

export function useCmsVersions(id: string) {
  return useQuery({
    queryKey: cmsKeys.versions(id),
    queryFn: () => api.get<CmsPageVersionView[]>(`/admin/cms/pages/${id}/versions`),
  });
}

function useCmsInvalidate() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ['cms'] });
}

export function useCreateCmsPage() {
  const invalidate = useCmsInvalidate();
  return useMutation({
    mutationFn: (input: CmsPageCreateInput) => api.post<CmsPageView>('/admin/cms/pages', input),
    onSuccess: invalidate,
  });
}

export function useSaveCmsPage(id: string) {
  const invalidate = useCmsInvalidate();
  return useMutation({
    mutationFn: ({ input, version }: { input: CmsPageUpdateInput; version: number }) =>
      api.patch<CmsPageView>(`/admin/cms/pages/${id}`, input, { ifMatch: version }),
    onSuccess: invalidate,
  });
}

export function useCmsPageAction(id: string) {
  const invalidate = useCmsInvalidate();
  return useMutation({
    mutationFn: (
      a:
        | { kind: 'publish' }
        | { kind: 'unpublish' }
        | { kind: 'delete' }
        | { kind: 'restore'; publishNo: number },
    ) => {
      if (a.kind === 'publish') return api.post<CmsPageView>(`/admin/cms/pages/${id}/publish`);
      if (a.kind === 'unpublish') return api.post<CmsPageView>(`/admin/cms/pages/${id}/unpublish`);
      if (a.kind === 'restore')
        return api.post<CmsPageView>(`/admin/cms/pages/${id}/versions/${a.publishNo}/restore`);
      return api.delete<undefined>(`/admin/cms/pages/${id}`);
    },
    onSuccess: invalidate,
  });
}

/* ---------------------------------------------------------------- admin: menus and media */

export function useCmsMenu(key: CmsMenuKey) {
  return useQuery({
    queryKey: cmsKeys.menu(key),
    queryFn: () => api.get<CmsMenuView>(`/admin/cms/menus/${key}`),
  });
}

export function useSaveCmsMenu(key: CmsMenuKey) {
  const invalidate = useCmsInvalidate();
  return useMutation({
    mutationFn: ({ input, version }: { input: CmsMenuInput; version: number }) =>
      api.put<CmsMenuView>(`/admin/cms/menus/${key}`, input, { ifMatch: version }),
    onSuccess: invalidate,
  });
}

export interface SocialLink {
  label: string;
  href: string;
}
export interface AppLinks {
  appStore: string;
  playStore: string;
}
interface SiteLinks {
  social: SocialLink[];
  apps: AppLinks;
}

/** Footer social (`site.social`) or app download (`site.appLinks`) links, with the version for If-Match. */
export function useSiteLinks<K extends keyof SiteLinks>(name: K) {
  return useQuery({
    queryKey: cmsKeys.siteLinks(name),
    queryFn: () => api.get<{ value: SiteLinks[K]; version: number }>(`/admin/cms/site-links/${name}`),
  });
}

export function useSaveSiteLinks<K extends keyof SiteLinks>(name: K) {
  const invalidate = useCmsInvalidate();
  return useMutation({
    mutationFn: ({ value, version }: { value: SiteLinks[K]; version: number }) =>
      api.put<{ value: SiteLinks[K]; version: number }>(
        `/admin/cms/site-links/${name}`,
        { value },
        { ifMatch: version },
      ),
    onSuccess: invalidate,
  });
}

/** Header, body and footer scripts of the public site (Super Admin only). */
export function useSiteScripts(enabled: boolean) {
  return useQuery({
    queryKey: cmsKeys.siteScripts,
    queryFn: () => api.get<SiteScriptsView>('/admin/cms/site-scripts'),
    enabled,
  });
}

export function useSaveSiteScripts() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ scripts, version }: { scripts: SiteScripts; version: number }) =>
      api.put<SiteScriptsView>('/admin/cms/site-scripts', scripts, { ifMatch: version }),
    onSuccess: (view) => qc.setQueryData(cmsKeys.siteScripts, view),
  });
}

export function useCmsMedia(q: { q?: string; page?: number }) {
  return useQuery({
    queryKey: cmsKeys.media(q),
    queryFn: () => api.page<CmsMediaView>('/admin/cms/media', { pageSize: 48, ...q }),
  });
}

/** Changes an uploaded image's alternative text; pages already using the image keep their own. */
export function useUpdateCmsMediaAlt() {
  const invalidate = useCmsInvalidate();
  return useMutation({
    mutationFn: ({ id, alt }: { id: string; alt: string }) =>
      api.patch<CmsMediaView>(`/admin/cms/media/${id}`, { alt }),
    onSuccess: invalidate,
  });
}

/** Upload intent → PUT the bytes → complete (server checks type, size, dimensions and scans). */
export function useUploadCmsMedia() {
  const invalidate = useCmsInvalidate();
  return useMutation({
    mutationFn: async ({ file, alt, tags = [] }: { file: File; alt?: string; tags?: string[] }) => {
      const intent = await api.post<CmsMediaUploadIntentView>('/admin/cms/media/upload-intent', {
        fileName: file.name,
        mimeType: file.type as CmsMediaUploadIntentInput['mimeType'],
        sizeBytes: file.size,
        ...(alt ? { alt } : {}),
        tags,
      } satisfies CmsMediaUploadIntentInput);
      const put = await fetch(intent.uploadUrl, { method: 'PUT', headers: intent.headers, body: file });
      if (!put.ok) throw new Error('The upload failed. Try again.');
      return api.post<CmsMediaView>(`/admin/cms/media/${intent.media.id}/complete`);
    },
    onSuccess: invalidate,
  });
}

/* ---------------------------------------------------------------- geography */

export const geoKeys = {
  states: ['geo', 'states'] as const,
  districts: (stateId: string) => ['geo', 'districts', stateId] as const,
  cities: (q: object) => ['geo', 'cities', q] as const,
  admin: ['geo', 'admin'] as const,
};

export function useGeoStates() {
  return useQuery({
    queryKey: geoKeys.states,
    queryFn: () => api.get<GeoStateView[]>('/public/geo/states'),
    staleTime: 60 * 60_000,
  });
}

/** Cities of a state by GST state code (address forms only know the code). Empty when unknown. */
export function useGeoCitiesByStateCode(stateCode: string | undefined) {
  return useQuery({
    queryKey: geoKeys.cities({ stateCode }),
    queryFn: () => api.get<GeoCityView[]>('/public/geo/cities', { stateCode }),
    enabled: !!stateCode && /^\d{2}$/.test(stateCode),
    staleTime: 60 * 60_000,
    retry: false,
  });
}

export async function lookupPinCode(pin: string): Promise<GeoPinCodeView | null> {
  try {
    return await api.get<GeoPinCodeView>(`/public/geo/pincodes/${pin}`);
  } catch {
    return null;
  }
}

export function useAdminGeoStates() {
  return useQuery({
    queryKey: [...geoKeys.admin, 'states'],
    queryFn: () => api.get<GeoStateView[]>('/admin/geo/states'),
  });
}

export function useAdminGeoDistricts(stateId: string | undefined) {
  return useQuery({
    queryKey: [...geoKeys.admin, 'districts', stateId],
    queryFn: () => api.get<GeoDistrictView[]>('/admin/geo/districts', { stateId }),
    enabled: !!stateId,
  });
}

export function useAdminGeoCities(districtId: string | undefined) {
  return useQuery({
    queryKey: [...geoKeys.admin, 'cities', districtId],
    queryFn: () => api.get<GeoCityView[]>('/admin/geo/cities', { districtId }),
    enabled: !!districtId,
  });
}

export function useGeoMutations() {
  const qc = useQueryClient();
  const invalidate = () => qc.invalidateQueries({ queryKey: ['geo'] });
  return {
    createDistrict: useMutation({
      mutationFn: (input: GeoDistrictInput) => api.post<GeoDistrictView>('/admin/geo/districts', input),
      onSuccess: invalidate,
    }),
    createCity: useMutation({
      mutationFn: (input: GeoCityInput) => api.post<GeoCityView>('/admin/geo/cities', input),
      onSuccess: invalidate,
    }),
    setCityActive: useMutation({
      mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
        api.patch<GeoCityView>(`/admin/geo/cities/${id}`, { isActive }),
      onSuccess: invalidate,
    }),
    setDistrictActive: useMutation({
      mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
        api.patch<GeoDistrictView>(`/admin/geo/districts/${id}`, { isActive }),
      onSuccess: invalidate,
    }),
    importCsv: useMutation({
      mutationFn: (input: GeoImportInput) => api.post<GeoImportResult>('/admin/geo/import', input),
      onSuccess: (r) => {
        if (!r.dryRun) void invalidate();
      },
    }),
  };
}

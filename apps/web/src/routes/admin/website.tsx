import type { ColumnDef } from '@tanstack/react-table';
import {
  ArrowDown,
  ArrowUp,
  ExternalLink,
  Eye,
  ImagePlus,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { NavLink, useNavigate, useParams } from 'react-router-dom';
import {
  AD_PLACEMENT_IDS,
  CMS_BLOCK_TYPES,
  CMS_EMBEDS,
  CMS_MENU_KEYS,
  CMS_PAGE_STATUSES,
  CMS_PAGE_TYPES,
  cmsMediaUrl,
  cmsMenuSchema,
  cmsPageCreateSchema,
  cmsPageUpdateSchema,
  placementDefinition,
  SITE_CONTENT_META,
  SITE_SCRIPTS_ROLE,
  type CmsBlock,
  type CmsBlockType,
  type CmsMenuItem,
  type CmsMenuKey,
  type CmsMenuView,
  type CmsPageSummaryView,
  type CmsPageType,
  type CmsPageView,
  type CmsSeo,
} from '@bijliwala/contracts';
import { useAuth, useCan } from '@/app/auth';
import { CmsBlocks } from '@/components/cms/blocks';
import { DataTable, useListParams } from '@/components/data-table/data-table';
import { ConfirmDialog } from '@/components/layout/confirm-dialog';
import { PageHeader, StatusBadge } from '@/components/layout/page-parts';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  Alert,
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  Input,
  Label,
  Select,
  Skeleton,
  Textarea,
} from '@/components/ui/primitives';
import {
  useCmsMedia,
  useCmsMenu,
  useCmsPageAction,
  useCmsPageById,
  useCmsPages,
  useCmsVersions,
  useCreateCmsPage,
  useGeoCitiesByStateCode,
  useGeoStates,
  useSaveCmsMenu,
  useSaveCmsPage,
  useSaveSiteLinks,
  useSiteLinks,
  useUploadCmsMedia,
  type AppLinks,
  type SocialLink,
} from '@/features/cms/api';
import { designedPageAt } from '@/features/cms/page-text';
import type { ApiError } from '@/lib/api-client';
import { formatDateTime, humanize } from '@/lib/format';
import { cn } from '@/lib/utils';

/* ------------------------------------------------------------------ shared */

/** Tabs of the Website section; also used by the site content screens. */
export function WebsiteTabs() {
  const { user } = useAuth();
  const tabs = [
    { to: '/admin/website', label: 'Pages', end: true },
    { to: '/admin/website/content', label: 'Site content' },
    { to: '/admin/website/menus', label: 'Menus' },
    { to: '/admin/website/footer-links', label: 'Footer links' },
    { to: '/admin/website/media', label: 'Media' },
    ...(user?.roleCodes.includes(SITE_SCRIPTS_ROLE)
      ? [{ to: '/admin/website/scripts', label: 'Scripts' }]
      : []),
  ];
  return (
    <nav aria-label="Website sections" className="mb-6 flex gap-1 border-b">
      {tabs.map((t) => (
        <NavLink
          key={t.to}
          to={t.to}
          end={t.end}
          className={({ isActive }) =>
            cn(
              '-mb-px border-b-2 px-4 py-2 text-sm font-medium transition-colors',
              isActive
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )
          }
        >
          {t.label}
        </NavLink>
      ))}
    </nav>
  );
}

function Field({
  label,
  id,
  hint,
  children,
}: {
  label: string;
  id: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Drops empty strings so optional fields are left out (the contract rejects an empty link). */
function clean<T>(value: T): T {
  if (Array.isArray(value)) return value.map((v: unknown) => clean(v)) as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v === '' || v === undefined) continue;
      out[k] = clean(v);
    }
    return out as T;
  }
  return value;
}

function issuesOf(error: { issues: Array<{ path: PropertyKey[]; message: string }> }): string[] {
  return error.issues.slice(0, 8).map((i) => `${i.path.map(String).join(' › ') || 'Page'}: ${i.message}`);
}

function Errors({ errors }: { errors: string[] }) {
  if (errors.length === 0) return null;
  return (
    <Alert className="mb-4">
      {errors.map((e) => (
        <p key={e}>{e}</p>
      ))}
    </Alert>
  );
}

/**
 * A CMS page at an address the site shows a designed page for (Home, About, Services…) is never
 * shown to visitors; say so and link to where the visible page's words are edited.
 */
function DesignedPageNotice({ path }: { path: string }) {
  const key = designedPageAt(path);
  if (!key) return null;
  const label = SITE_CONTENT_META[key].label;
  return (
    <Alert tone="warning" className="mb-4">
      <p>
        Visitors to <span className="font-mono">{path}</span> see the designed {label} page, so changes
        published here do not appear on the site.
      </p>
      <p className="mt-1">
        <NavLink to={`/admin/website/content/${key}`} className="font-semibold underline">
          Edit the {label} page in Site content
        </NavLink>
      </p>
    </Alert>
  );
}

/* ------------------------------------------------------------------ pages list */

const pageColumns: ColumnDef<CmsPageSummaryView, unknown>[] = [
  {
    header: 'Page',
    cell: ({ row }) => (
      <div>
        <p className="font-medium">{row.original.title}</p>
        <p className="font-mono text-xs text-muted-foreground">{row.original.path}</p>
      </div>
    ),
  },
  { header: 'Type', cell: ({ row }) => humanize(row.original.type) },
  {
    header: 'Status',
    cell: ({ row }) => (
      <div className="flex flex-wrap gap-1">
        <StatusBadge status={row.original.status} />
        {row.original.hasUnpublishedChanges && row.original.status === 'PUBLISHED' && (
          <Badge tone="warning">Unpublished changes</Badge>
        )}
        {designedPageAt(row.original.path) && <Badge tone="warning">Not shown: designed page</Badge>}
      </div>
    ),
  },
  { header: 'Updated', cell: ({ row }) => formatDateTime(row.original.updatedAt) },
];

/** Website pages (FR-WEB-01..04): every public page is a CMS page editors can change and publish. */
export function WebsitePagesPage() {
  const navigate = useNavigate();
  const { page, filters, setPage, setFilter } = useListParams(['q', 'status', 'type'] as const);
  const pages = useCmsPages({
    page,
    ...(filters.q ? { q: filters.q } : {}),
    ...(filters.status ? { status: filters.status as CmsPageSummaryView['status'] } : {}),
    ...(filters.type ? { type: filters.type as CmsPageType } : {}),
  });
  const [search, setSearch] = useState(filters.q ?? '');
  const [creating, setCreating] = useState(false);
  return (
    <>
      <PageHeader
        title="Website"
        description="Pages, menus and images of the public website. Changes go live when a page is published."
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus /> New page
          </Button>
        }
      />
      <WebsiteTabs />
      <DataTable
        columns={pageColumns}
        data={pages.data?.items}
        meta={pages.data?.meta}
        isLoading={pages.isLoading}
        onPageChange={setPage}
        getRowId={(p) => p.id}
        onRowClick={(p) => navigate(`/admin/website/pages/${p.id}`)}
        emptyTitle="No pages match these filters"
        renderMobileCard={(p) => (
          <div className="space-y-1">
            <p className="font-medium">{p.title}</p>
            <p className="font-mono text-xs text-muted-foreground">{p.path}</p>
            <StatusBadge status={p.status} />
          </div>
        )}
        toolbar={
          <>
            <form
              className="flex-1"
              onSubmit={(e) => {
                e.preventDefault();
                setFilter('q', search.trim() || undefined);
              }}
            >
              <Input
                placeholder="Search title or address"
                aria-label="Search pages"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </form>
            <Select
              aria-label="Page type"
              className="sm:w-40"
              value={filters.type ?? ''}
              onChange={(e) => setFilter('type', e.target.value || undefined)}
            >
              <option value="">All types</option>
              {CMS_PAGE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {humanize(t)}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Status"
              className="sm:w-40"
              value={filters.status ?? ''}
              onChange={(e) => setFilter('status', e.target.value || undefined)}
            >
              <option value="">All statuses</option>
              {CMS_PAGE_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {humanize(s)}
                </option>
              ))}
            </Select>
          </>
        }
      />
      <NewPageDialog open={creating} onOpenChange={setCreating} />
    </>
  );
}

function NewPageDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const navigate = useNavigate();
  const create = useCreateCmsPage();
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [type, setType] = useState<CmsPageType>('STATIC');
  const [errors, setErrors] = useState<string[]>([]);
  const submit = () => {
    const parsed = cmsPageCreateSchema.safeParse({ title, slug, type });
    if (!parsed.success) return setErrors(issuesOf(parsed.error));
    setErrors([]);
    create.mutate(parsed.data, {
      onSuccess: (p) => {
        onOpenChange(false);
        navigate(`/admin/website/pages/${p.id}`);
      },
      onError: (e) => setErrors([(e as ApiError).message]),
    });
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New page</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <Field label="Title" id="new-page-title">
            <Input id="new-page-title" value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field
            label="Address"
            id="new-page-slug"
            hint="Lower-case words with hyphens, e.g. solar-installation or locations/nagpur."
          >
            <Input id="new-page-slug" value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} />
          </Field>
          <Field label="Type" id="new-page-type">
            <Select id="new-page-type" value={type} onChange={(e) => setType(e.target.value as CmsPageType)}>
              {CMS_PAGE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {humanize(t)}
                </option>
              ))}
            </Select>
          </Field>
          <Errors errors={errors} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} loading={create.isPending}>
            Create page
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ page editor */

interface Draft {
  title: string;
  slug: string;
  type: CmsPageType;
  seo: CmsSeo;
  blocks: CmsBlock[];
  cityId?: string;
  showInSitemap: boolean;
}

const BLOCK_LABELS: Record<CmsBlockType, string> = {
  hero: 'Hero banner',
  richText: 'Text',
  cardGrid: 'Cards',
  faq: 'Questions and answers',
  cta: 'Call to action',
  image: 'Image',
  adSlot: 'Advertisement slot',
  categoryList: 'Service categories',
  cityList: 'City links',
  embed: 'Form or widget',
};

const EMBED_LABELS: Record<(typeof CMS_EMBEDS)[number], string> = {
  REQUEST_QUOTE_FORM: 'Request a quote form',
  TECHNICIAN_SIGNUP: 'Technician sign-up',
  VENDOR_SIGNUP: 'Vendor sign-up',
  ADVERTISER_SIGNUP: 'Advertiser sign-up',
  CONTACT_DETAILS: 'Contact details',
};

function newBlock(type: CmsBlockType): CmsBlock {
  switch (type) {
    case 'hero':
      return { type, heading: 'New heading' };
    case 'richText':
      return { type, html: '<p>Write here.</p>' };
    case 'cardGrid':
      return { type, columns: 3, cards: [{ title: 'Card title' }] };
    case 'faq':
      return { type, items: [{ question: 'Question', answer: 'Answer' }] };
    case 'cta':
      return { type, heading: 'Ready to start?', buttonLabel: 'Contact us', buttonHref: '/contact' };
    case 'image':
      return { type, mediaId: '' };
    case 'adSlot':
      return { type, placementId: 'AD_HOME_MIDDLE' };
    case 'categoryList':
      return { type, heading: 'Our services' };
    case 'cityList':
      return { type, heading: 'Cities we serve' };
    case 'embed':
      return { type, embed: 'CONTACT_DETAILS' };
  }
}

function draftOf(page: CmsPageView): Draft {
  return {
    title: page.draft.title,
    slug: page.slug,
    type: page.type,
    seo: page.draft.seo ?? {},
    blocks: page.draft.blocks ?? [],
    ...(page.cityId ? { cityId: page.cityId } : {}),
    showInSitemap: page.showInSitemap,
  };
}

export function WebsitePageEditor() {
  const { id = '' } = useParams();
  const page = useCmsPageById(id);
  if (page.isLoading) return <Skeleton className="h-96" />;
  if (!page.data) return <Alert>{(page.error as ApiError | null)?.message ?? 'Page not found.'}</Alert>;
  return <PageEditor key={page.data.id} page={page.data} />;
}

function PageEditor({ page }: { page: CmsPageView }) {
  const navigate = useNavigate();
  const canPublish = useCan('cms.publish');
  const save = useSaveCmsPage(page.id);
  const action = useCmsPageAction(page.id);
  const [draft, setDraft] = useState<Draft>(() => draftOf(page));
  const [dirty, setDirty] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [confirm, setConfirm] = useState<'publish' | 'unpublish' | 'delete' | null>(null);

  const update = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setDirty(true);
    setNotice(null);
  };
  const setBlock = (i: number, block: CmsBlock) =>
    update({ blocks: draft.blocks.map((b, j) => (j === i ? block : b)) });
  const moveBlock = (i: number, by: number) => {
    const blocks = [...draft.blocks];
    const [b] = blocks.splice(i, 1);
    blocks.splice(i + by, 0, b as CmsBlock);
    update({ blocks });
  };

  const submit = () => {
    const input = clean({
      title: draft.title,
      ...(page.isSystem ? {} : { slug: draft.slug }),
      type: draft.type,
      seo: draft.seo,
      blocks: draft.blocks,
      ...(draft.cityId ? { cityId: draft.cityId } : {}),
      showInSitemap: draft.showInSitemap,
    });
    const parsed = cmsPageUpdateSchema.safeParse(input);
    if (!parsed.success) return setErrors(issuesOf(parsed.error));
    setErrors([]);
    save.mutate(
      { input: parsed.data, version: page.version },
      {
        onSuccess: (saved) => {
          setDraft(draftOf(saved));
          setDirty(false);
          setNotice('Draft saved. Visitors still see the published version until you publish.');
        },
        onError: (e) => setErrors([(e as ApiError).message]),
      },
    );
  };

  const run = async (kind: 'publish' | 'unpublish' | 'delete') => {
    setErrors([]);
    try {
      await action.mutateAsync({ kind });
      if (kind === 'delete') navigate('/admin/website');
      else
        setNotice(kind === 'publish' ? 'Published. The page is live.' : 'Unpublished. The page is offline.');
    } catch (e) {
      setErrors([(e as ApiError).message]);
      throw e;
    }
  };

  const upToDate = page.status === 'PUBLISHED' && !page.hasUnpublishedChanges;

  return (
    <>
      <PageHeader
        title={draft.title || 'Untitled page'}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono">{page.path}</span>
            <StatusBadge status={page.status} />
            {page.hasUnpublishedChanges && page.status === 'PUBLISHED' && (
              <Badge tone="warning">Unpublished changes</Badge>
            )}
            {page.isSystem && <Badge>Linked from the site</Badge>}
          </span>
        }
        actions={
          <>
            {page.status === 'PUBLISHED' && (
              <Button asChild variant="outline">
                <a href={page.path} target="_blank" rel="noreferrer">
                  <ExternalLink /> View live
                </a>
              </Button>
            )}
            <Button variant="outline" onClick={() => setPreview(true)}>
              <Eye /> Preview
            </Button>
            <Button variant="outline" onClick={submit} loading={save.isPending} disabled={!dirty}>
              Save draft
            </Button>
            {canPublish && (
              <Button onClick={() => setConfirm('publish')} disabled={dirty || upToDate}>
                Publish
              </Button>
            )}
          </>
        }
      />
      <Errors errors={errors} />
      <DesignedPageNotice path={page.path} />
      {notice && (
        <Alert tone="success" className="mb-4">
          {notice}
        </Alert>
      )}
      {dirty && canPublish && (
        <p className="mb-4 text-sm text-muted-foreground">
          You have unsaved changes. Save the draft before publishing.
        </p>
      )}
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Page</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <Field label="Title" id="page-title">
                <Input
                  id="page-title"
                  value={draft.title}
                  onChange={(e) => update({ title: e.target.value })}
                />
              </Field>
              <Field
                label="Address"
                id="page-slug"
                hint={page.isSystem ? 'Other pages link here, so the address is fixed.' : undefined}
              >
                <Input
                  id="page-slug"
                  value={draft.slug}
                  disabled={page.isSystem}
                  onChange={(e) => update({ slug: e.target.value.toLowerCase() })}
                />
              </Field>
              <Field label="Type" id="page-type">
                <Select
                  id="page-type"
                  value={draft.type}
                  onChange={(e) => update({ type: e.target.value as CmsPageType })}
                >
                  {CMS_PAGE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {humanize(t)}
                    </option>
                  ))}
                </Select>
              </Field>
              {draft.type === 'CITY' && (
                <CityPicker value={draft.cityId} onChange={(cityId) => update({ cityId })} />
              )}
              <label className="flex items-center gap-2 text-sm sm:col-span-2">
                <Checkbox
                  checked={draft.showInSitemap}
                  onChange={(e) => update({ showInSitemap: e.target.checked })}
                />
                List in the sitemap and in city lists
              </label>
            </CardContent>
          </Card>

          {draft.blocks.map((block, i) => (
            <Card key={block.id ?? `new-${i}`}>
              <CardHeader className="flex-row items-center justify-between gap-2 space-y-0">
                <CardTitle className="text-base">
                  {i + 1}. {BLOCK_LABELS[block.type]}
                </CardTitle>
                <div className="flex gap-1">
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Move block ${i + 1} up`}
                    disabled={i === 0}
                    onClick={() => moveBlock(i, -1)}
                  >
                    <ArrowUp />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Move block ${i + 1} down`}
                    disabled={i === draft.blocks.length - 1}
                    onClick={() => moveBlock(i, 1)}
                  >
                    <ArrowDown />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Remove block ${i + 1}`}
                    onClick={() => update({ blocks: draft.blocks.filter((_, j) => j !== i) })}
                  >
                    <Trash2 />
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                <BlockFields block={block} prefix={`b${i}`} onChange={(b) => setBlock(i, b)} />
              </CardContent>
            </Card>
          ))}
          <AddBlock onAdd={(type) => update({ blocks: [...draft.blocks, newBlock(type)] })} />
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Search engines</CardTitle>
              <CardDescription>Shown in Google results and when the page is shared.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Field label="SEO title" id="seo-title" hint={`${(draft.seo.title ?? '').length}/70`}>
                <Input
                  id="seo-title"
                  value={draft.seo.title ?? ''}
                  onChange={(e) => update({ seo: { ...draft.seo, title: e.target.value } })}
                />
              </Field>
              <Field
                label="Meta description"
                id="seo-description"
                hint={`${(draft.seo.description ?? '').length}/170`}
              >
                <Textarea
                  id="seo-description"
                  rows={3}
                  value={draft.seo.description ?? ''}
                  onChange={(e) => update({ seo: { ...draft.seo, description: e.target.value } })}
                />
              </Field>
              <MediaField
                label="Share image"
                id="seo-og"
                value={draft.seo.ogImageMediaId}
                onChange={(ogImageMediaId) => update({ seo: { ...draft.seo, ogImageMediaId } })}
              />
              <Field
                label="Canonical URL"
                id="seo-canonical"
                hint="Only when the same content lives at another address."
              >
                <Input
                  id="seo-canonical"
                  placeholder="https://"
                  value={draft.seo.canonical ?? ''}
                  onChange={(e) => update({ seo: { ...draft.seo, canonical: e.target.value } })}
                />
              </Field>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={draft.seo.noIndex ?? false}
                  onChange={(e) => update({ seo: { ...draft.seo, noIndex: e.target.checked } })}
                />
                Hide from search engines
              </label>
            </CardContent>
          </Card>
          <VersionsCard
            page={page}
            onRestored={(restored) => {
              setDraft(draftOf(restored));
              setDirty(false);
              setNotice('Version restored into the draft. Publish to make it live.');
            }}
          />
          {canPublish && page.status === 'PUBLISHED' && (
            <Button variant="outline" className="w-full" onClick={() => setConfirm('unpublish')}>
              Unpublish
            </Button>
          )}
          {!page.isSystem && !page.publishedAt && (
            <Button variant="destructive" className="w-full" onClick={() => setConfirm('delete')}>
              <Trash2 /> Delete page
            </Button>
          )}
        </div>
      </div>

      <Dialog open={preview} onOpenChange={setPreview}>
        <DialogContent className="max-h-[90dvh] max-w-5xl overflow-y-auto p-0">
          <DialogHeader className="px-6 pt-6">
            <DialogTitle>Preview: {draft.title}</DialogTitle>
          </DialogHeader>
          <div className="pb-6">
            {draft.blocks[0]?.type !== 'hero' && (
              <h1 className="container pt-6 text-3xl font-bold tracking-tight">{draft.title}</h1>
            )}
            <CmsBlocks blocks={clean(draft.blocks)} />
          </div>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={confirm === 'publish'}
        onOpenChange={(o) => !o && setConfirm(null)}
        title="Publish this page?"
        description={`The saved draft goes live at ${page.path}. Earlier versions stay in the history.`}
        confirmLabel="Publish"
        onConfirm={() => run('publish')}
      />
      <ConfirmDialog
        open={confirm === 'unpublish'}
        onOpenChange={(o) => !o && setConfirm(null)}
        title="Unpublish this page?"
        description="Visitors will see “page not found”. The page and its history are kept."
        confirmLabel="Unpublish"
        destructive
        onConfirm={() => run('unpublish')}
      />
      <ConfirmDialog
        open={confirm === 'delete'}
        onOpenChange={(o) => !o && setConfirm(null)}
        title="Delete this page?"
        description="The draft is removed for good."
        confirmLabel="Delete"
        destructive
        onConfirm={() => run('delete')}
      />
    </>
  );
}

function AddBlock({ onAdd }: { onAdd: (type: CmsBlockType) => void }) {
  const [type, setType] = useState<CmsBlockType>('richText');
  return (
    <Card className="border-dashed">
      <CardContent className="flex flex-col gap-2 pt-6 sm:flex-row">
        <Select
          aria-label="Block type"
          value={type}
          onChange={(e) => setType(e.target.value as CmsBlockType)}
          className="sm:w-64"
        >
          {CMS_BLOCK_TYPES.map((t) => (
            <option key={t} value={t}>
              {BLOCK_LABELS[t]}
            </option>
          ))}
        </Select>
        <Button variant="outline" onClick={() => onAdd(type)}>
          <Plus /> Add block
        </Button>
      </CardContent>
    </Card>
  );
}

function TextInput({
  label,
  id,
  value,
  onChange,
  multiline,
  hint,
  mono,
}: {
  label: string;
  id: string;
  value: string | undefined;
  onChange: (v: string) => void;
  multiline?: boolean;
  hint?: ReactNode;
  mono?: boolean;
}) {
  return (
    <Field label={label} id={id} hint={hint}>
      {multiline ? (
        <Textarea
          id={id}
          rows={mono ? 10 : 3}
          className={cn(mono && 'font-mono text-xs')}
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <Input id={id} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
      )}
    </Field>
  );
}

const LINK_HINT = 'A site path such as /contact, or a full https:// address.';

function BlockFields({
  block,
  prefix,
  onChange,
}: {
  block: CmsBlock;
  prefix: string;
  onChange: (b: CmsBlock) => void;
}) {
  const set = <B extends CmsBlock>(b: B, patch: Partial<B>) => onChange({ ...b, ...patch });
  const id = (name: string) => `${prefix}-${name}`;
  switch (block.type) {
    case 'hero':
      return (
        <div className="grid gap-4 sm:grid-cols-2">
          <TextInput
            label="Small heading"
            id={id('eyebrow')}
            value={block.eyebrow}
            onChange={(eyebrow) => set(block, { eyebrow })}
          />
          <TextInput
            label="Heading"
            id={id('heading')}
            value={block.heading}
            onChange={(heading) => set(block, { heading })}
          />
          <div className="sm:col-span-2">
            <TextInput
              label="Text"
              id={id('sub')}
              multiline
              value={block.subheading}
              onChange={(subheading) => set(block, { subheading })}
            />
          </div>
          <TextInput
            label="Button text"
            id={id('cta')}
            value={block.ctaLabel}
            onChange={(ctaLabel) => set(block, { ctaLabel })}
          />
          <TextInput
            label="Button link"
            id={id('ctaHref')}
            hint={LINK_HINT}
            value={block.ctaHref}
            onChange={(ctaHref) => set(block, { ctaHref })}
          />
          <TextInput
            label="Second button text"
            id={id('cta2')}
            value={block.secondaryCtaLabel}
            onChange={(secondaryCtaLabel) => set(block, { secondaryCtaLabel })}
          />
          <TextInput
            label="Second button link"
            id={id('cta2Href')}
            value={block.secondaryCtaHref}
            onChange={(secondaryCtaHref) => set(block, { secondaryCtaHref })}
          />
          <MediaField
            label="Image"
            id={id('image')}
            value={block.imageMediaId}
            onChange={(imageMediaId) => set(block, { imageMediaId })}
          />
        </div>
      );
    case 'richText':
      return (
        <TextInput
          label="Text (HTML)"
          id={id('html')}
          multiline
          mono
          value={block.html}
          onChange={(html) => set(block, { html })}
          hint="Allowed: paragraphs, headings h2–h4, bold, italic, lists, links, quotes and tables. Anything else is removed on save."
        />
      );
    case 'cardGrid':
      return (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-[1fr_1fr_120px]">
            <TextInput
              label="Heading"
              id={id('heading')}
              value={block.heading}
              onChange={(heading) => set(block, { heading })}
            />
            <TextInput
              label="Intro"
              id={id('intro')}
              value={block.intro}
              onChange={(intro) => set(block, { intro })}
            />
            <Field label="Columns" id={id('cols')}>
              <Select
                id={id('cols')}
                value={String(block.columns ?? 3)}
                onChange={(e) => set(block, { columns: Number(e.target.value) as 2 | 3 | 4 })}
              >
                <option value="2">2</option>
                <option value="3">3</option>
                <option value="4">4</option>
              </Select>
            </Field>
          </div>
          <ItemList<(typeof block.cards)[number]>
            items={block.cards}
            label="card"
            onChange={(cards) => set(block, { cards })}
            make={() => ({ title: 'Card title' })}
            render={(card, setCard, j) => (
              <div className="grid gap-3 sm:grid-cols-2">
                <TextInput
                  label="Title"
                  id={id(`c${j}-title`)}
                  value={card.title}
                  onChange={(title) => setCard({ ...card, title })}
                />
                <TextInput
                  label="Link"
                  id={id(`c${j}-href`)}
                  value={card.href}
                  onChange={(href) => setCard({ ...card, href })}
                />
                <div className="sm:col-span-2">
                  <TextInput
                    label="Text"
                    id={id(`c${j}-text`)}
                    multiline
                    value={card.text}
                    onChange={(text) => setCard({ ...card, text })}
                  />
                </div>
                <MediaField
                  label="Image"
                  id={id(`c${j}-img`)}
                  value={card.imageMediaId}
                  onChange={(imageMediaId) => setCard({ ...card, imageMediaId })}
                />
              </div>
            )}
          />
        </div>
      );
    case 'faq':
      return (
        <div className="space-y-4">
          <TextInput
            label="Heading"
            id={id('heading')}
            value={block.heading}
            onChange={(heading) => set(block, { heading })}
          />
          <ItemList
            items={block.items}
            label="question"
            onChange={(items) => set(block, { items })}
            make={() => ({ question: 'Question', answer: 'Answer' })}
            render={(item, setItem, j) => (
              <div className="space-y-3">
                <TextInput
                  label="Question"
                  id={id(`q${j}`)}
                  value={item.question}
                  onChange={(question) => setItem({ ...item, question })}
                />
                <TextInput
                  label="Answer"
                  id={id(`a${j}`)}
                  multiline
                  value={item.answer}
                  onChange={(answer) => setItem({ ...item, answer })}
                />
              </div>
            )}
          />
        </div>
      );
    case 'cta':
      return (
        <div className="grid gap-4 sm:grid-cols-2">
          <TextInput
            label="Heading"
            id={id('heading')}
            value={block.heading}
            onChange={(heading) => set(block, { heading })}
          />
          <TextInput
            label="Text"
            id={id('text')}
            value={block.text}
            onChange={(text) => set(block, { text })}
          />
          <TextInput
            label="Button text"
            id={id('btn')}
            value={block.buttonLabel}
            onChange={(buttonLabel) => set(block, { buttonLabel })}
          />
          <TextInput
            label="Button link"
            id={id('href')}
            hint={LINK_HINT}
            value={block.buttonHref}
            onChange={(buttonHref) => set(block, { buttonHref })}
          />
        </div>
      );
    case 'image':
      return (
        <div className="grid gap-4 sm:grid-cols-2">
          <MediaField
            label="Image"
            id={id('media')}
            value={block.mediaId || undefined}
            onChange={(mediaId) => set(block, { mediaId: mediaId ?? '' })}
          />
          <div className="space-y-4">
            <TextInput
              label="Alternative text"
              id={id('alt')}
              value={block.alt}
              onChange={(alt) => set(block, { alt })}
            />
            <TextInput
              label="Caption"
              id={id('caption')}
              value={block.caption}
              onChange={(caption) => set(block, { caption })}
            />
          </div>
        </div>
      );
    case 'adSlot':
      return (
        <Field
          label="Placement"
          id={id('placement')}
          hint="The placement decides the size, the formats and how many ads rotate. Manage ads under Advertising."
        >
          <Select
            id={id('placement')}
            value={block.placementId}
            onChange={(e) => set(block, { placementId: e.target.value as typeof block.placementId })}
          >
            {AD_PLACEMENT_IDS.map((p) => (
              <option key={p} value={p}>
                {placementDefinition(p)?.name ?? p}
              </option>
            ))}
          </Select>
        </Field>
      );
    case 'categoryList':
      return (
        <TextInput
          label="Heading"
          id={id('heading')}
          value={block.heading}
          onChange={(heading) => set(block, { heading })}
          hint="Lists the active service categories from the catalogue."
        />
      );
    case 'cityList':
      return (
        <div className="grid gap-4 sm:grid-cols-2">
          <TextInput
            label="Heading"
            id={id('heading')}
            value={block.heading}
            onChange={(heading) => set(block, { heading })}
          />
          <StateSelect
            id={id('state')}
            value={block.stateId}
            onChange={(stateId) => set(block, { stateId })}
          />
        </div>
      );
    case 'embed':
      return (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Widget" id={id('embed')}>
            <Select
              id={id('embed')}
              value={block.embed}
              onChange={(e) => set(block, { embed: e.target.value as typeof block.embed })}
            >
              {CMS_EMBEDS.map((e) => (
                <option key={e} value={e}>
                  {EMBED_LABELS[e]}
                </option>
              ))}
            </Select>
          </Field>
          <TextInput
            label="Heading"
            id={id('heading')}
            value={block.heading}
            onChange={(heading) => set(block, { heading })}
          />
        </div>
      );
    default:
      return null;
  }
}

function ItemList<T>({
  items,
  label,
  onChange,
  make,
  render,
}: {
  items: T[];
  label: string;
  onChange: (items: T[]) => void;
  make: () => T;
  render: (item: T, setItem: (item: T) => void, index: number) => ReactNode;
}) {
  return (
    <div className="space-y-3">
      {items.map((item, j) => (
        <div key={j} className="rounded-lg border p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-medium text-muted-foreground">
              {humanize(label)} {j + 1}
            </span>
            <Button
              size="sm"
              variant="ghost"
              disabled={items.length <= 1}
              onClick={() => onChange(items.filter((_, k) => k !== j))}
            >
              Remove
            </Button>
          </div>
          {render(item, (next) => onChange(items.map((it, k) => (k === j ? next : it))), j)}
        </div>
      ))}
      <Button size="sm" variant="outline" onClick={() => onChange([...items, make()])}>
        <Plus /> Add {label}
      </Button>
    </div>
  );
}

function StateSelect({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string | undefined;
  onChange: (stateId: string | undefined) => void;
}) {
  const states = useGeoStates();
  return (
    <Field label="Only cities in" id={id}>
      <Select id={id} value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)}>
        <option value="">All states</option>
        {(states.data ?? []).map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </Select>
    </Field>
  );
}

/** State, then city: CITY pages are tied to a geography city (city lists and the sitemap use it). */
function CityPicker({ value, onChange }: { value: string | undefined; onChange: (cityId?: string) => void }) {
  const states = useGeoStates();
  const [stateCode, setStateCode] = useState('');
  const cities = useGeoCitiesByStateCode(stateCode || undefined);
  return (
    <div className="grid gap-3 sm:col-span-2 sm:grid-cols-2">
      <Field label="State of the city" id="page-city-state">
        <Select id="page-city-state" value={stateCode} onChange={(e) => setStateCode(e.target.value)}>
          <option value="">Choose a state</option>
          {(states.data ?? []).map((s) => (
            <option key={s.id} value={s.gstStateCode}>
              {s.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="City" id="page-city">
        <Select id="page-city" value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)}>
          <option value="">{stateCode ? 'Choose a city' : 'Choose a state first'}</option>
          {value && !cities.data?.some((c) => c.id === value) && <option value={value}>Current city</option>}
          {(cities.data ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </Field>
    </div>
  );
}

function VersionsCard({ page, onRestored }: { page: CmsPageView; onRestored: (p: CmsPageView) => void }) {
  const versions = useCmsVersions(page.id);
  const action = useCmsPageAction(page.id);
  const [restoring, setRestoring] = useState<number | null>(null);
  return (
    <Card>
      <CardHeader>
        <CardTitle>History</CardTitle>
        <CardDescription>Every publish is kept. Restoring copies a version into the draft.</CardDescription>
      </CardHeader>
      <CardContent>
        {versions.isLoading ? (
          <Skeleton className="h-16" />
        ) : (versions.data ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">Not published yet.</p>
        ) : (
          <ul className="divide-y text-sm">
            {(versions.data ?? []).map((v) => (
              <li key={v.publishNo} className="flex items-center justify-between gap-2 py-2">
                <span>
                  <span className="font-medium">Version {v.publishNo}</span>
                  <span className="block text-xs text-muted-foreground">{formatDateTime(v.publishedAt)}</span>
                </span>
                <Button size="sm" variant="ghost" onClick={() => setRestoring(v.publishNo)}>
                  <RotateCcw /> Restore
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      <ConfirmDialog
        open={restoring !== null}
        onOpenChange={(o) => !o && setRestoring(null)}
        title={`Restore version ${restoring ?? ''}?`}
        description="The draft is replaced with this version. Publish afterwards to make it live."
        confirmLabel="Restore"
        onConfirm={async () => {
          if (restoring === null) return;
          const restored = await action.mutateAsync({ kind: 'restore', publishNo: restoring });
          if (restored) onRestored(restored);
        }}
      />
    </Card>
  );
}

/* ------------------------------------------------------------------ media */

function MediaField({
  label,
  id,
  value,
  onChange,
}: {
  label: string;
  id: string;
  value: string | undefined;
  onChange: (mediaId: string | undefined) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Field label={label} id={id}>
      <div className="flex items-center gap-3">
        {value ? (
          <img src={cmsMediaUrl(value)} alt="" className="size-16 rounded-lg border object-cover" />
        ) : (
          <div className="flex size-16 items-center justify-center rounded-lg border border-dashed text-muted-foreground">
            <ImagePlus className="size-5" aria-hidden />
          </div>
        )}
        <div className="flex flex-col gap-1">
          <Button id={id} size="sm" variant="outline" onClick={() => setOpen(true)}>
            {value ? 'Change' : 'Choose image'}
          </Button>
          {value && (
            <Button size="sm" variant="ghost" onClick={() => onChange(undefined)}>
              Remove
            </Button>
          )}
        </div>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Choose an image</DialogTitle>
          </DialogHeader>
          <MediaLibrary
            onPick={(mediaId) => {
              onChange(mediaId);
              setOpen(false);
            }}
          />
        </DialogContent>
      </Dialog>
    </Field>
  );
}

function MediaUpload() {
  const upload = useUploadCmsMedia();
  const [alt, setAlt] = useState('');
  const [file, setFile] = useState<File | null>(null);
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <Field label="Image file" id="media-file" hint="JPEG, PNG, WebP or GIF, up to 3 MB.">
          <Input
            id="media-file"
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </Field>
        <Field label="Alternative text" id="media-alt">
          <Input id="media-alt" value={alt} onChange={(e) => setAlt(e.target.value)} />
        </Field>
        <Button
          disabled={!file}
          loading={upload.isPending}
          onClick={() =>
            file &&
            upload.mutate(
              { file, ...(alt.trim() ? { alt: alt.trim() } : {}) },
              {
                onSuccess: () => {
                  setFile(null);
                  setAlt('');
                },
              },
            )
          }
        >
          <Upload /> Upload
        </Button>
      </div>
      {upload.error && <Alert>{(upload.error as ApiError).message}</Alert>}
    </div>
  );
}

const MEDIA_PAGE_SIZE = 48;

function MediaLibrary({ onPick }: { onPick?: (mediaId: string) => void }) {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const media = useCmsMedia({ ...(q ? { q } : {}), page });
  const items = media.data?.items ?? [];
  const total = media.data?.meta.total ?? 0;
  return (
    <div className="space-y-4">
      <MediaUpload />
      <Input
        aria-label="Search images"
        placeholder="Search file name or tag"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setPage(1);
        }}
      />
      {media.isLoading ? (
        <Skeleton className="h-40" />
      ) : items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No images yet. Upload one above.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" aria-label="Images">
          {items.map((m) => (
            <li key={m.id} className="overflow-hidden rounded-lg border">
              {m.url ? (
                <img src={m.url} alt={m.alt ?? ''} className="aspect-video w-full object-cover" />
              ) : (
                <div className="flex aspect-video items-center justify-center bg-muted text-xs text-muted-foreground">
                  {humanize(m.status)}
                </div>
              )}
              <div className="space-y-1 p-2 text-xs">
                <p className="truncate font-medium" title={m.fileName}>
                  {m.fileName}
                </p>
                {m.width && m.height && (
                  <p className="text-muted-foreground">
                    {m.width}×{m.height}
                  </p>
                )}
                {m.status === 'REJECTED' && (
                  <p className="text-destructive">{m.rejectionReason ?? 'Rejected'}</p>
                )}
                {onPick && m.status === 'READY' && (
                  <Button size="sm" className="w-full" onClick={() => onPick(m.id)}>
                    Use this image
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {total > MEDIA_PAGE_SIZE && (
        <div className="flex justify-between">
          <Button size="sm" variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>
            Previous
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={page * MEDIA_PAGE_SIZE >= total}
            onClick={() => setPage(page + 1)}
          >
            Next
          </Button>
        </div>
      )}
    </div>
  );
}

export function WebsiteMediaPage() {
  return (
    <>
      <PageHeader
        title="Website"
        description="Images for website pages. Uploads are checked for type, size and viruses before use."
      />
      <WebsiteTabs />
      <MediaLibrary />
    </>
  );
}

/* ------------------------------------------------------------------ menus */

const MENU_LABELS: Record<CmsMenuKey, string> = {
  HEADER: 'Header',
  FOOTER: 'Footer',
  FOOTER_LEGAL: 'Footer legal links',
};

export function WebsiteMenusPage() {
  const [key, setKey] = useState<CmsMenuKey>('HEADER');
  const menu = useCmsMenu(key);
  return (
    <>
      <PageHeader title="Website" description="Links in the site header and footer." />
      <WebsiteTabs />
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Menu">
        {CMS_MENU_KEYS.map((k) => (
          <Button
            key={k}
            variant={k === key ? 'default' : 'outline'}
            size="sm"
            aria-pressed={k === key}
            onClick={() => setKey(k)}
          >
            {MENU_LABELS[k]}
          </Button>
        ))}
      </div>
      {menu.isLoading || !menu.data ? (
        <Skeleton className="h-64" />
      ) : (
        <MenuEditor key={key} menu={menu.data} />
      )}
    </>
  );
}

function MenuEditor({ menu }: { menu: CmsMenuView }) {
  const save = useSaveCmsMenu(menu.key);
  const [list, setList] = useState<CmsMenuItem[]>(menu.items);
  const [errors, setErrors] = useState<string[]>([]);
  const nested = menu.key !== 'FOOTER_LEGAL';

  const setItem = (i: number, item: CmsMenuItem) => setList(list.map((it, j) => (j === i ? item : it)));
  const move = (i: number, by: number) => {
    const next = [...list];
    const [it] = next.splice(i, 1);
    next.splice(i + by, 0, it as CmsMenuItem);
    setList(next);
  };
  const submit = () => {
    const parsed = cmsMenuSchema.safeParse(clean({ items: list }));
    if (!parsed.success) return setErrors(issuesOf(parsed.error));
    setErrors([]);
    save.mutate(
      { input: parsed.data, version: menu.version },
      { onSuccess: (m) => setList(m.items), onError: (e) => setErrors([(e as ApiError).message]) },
    );
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{MENU_LABELS[menu.key]}</CardTitle>
        <CardDescription>
          {menu.key === 'FOOTER'
            ? 'Each entry is a column; its links are listed under it.'
            : menu.key === 'HEADER'
              ? 'Entries with links under them open a small menu.'
              : 'Shown in one line at the bottom of every page.'}{' '}
          Links are site paths such as /contact, or full https:// addresses.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Errors errors={errors} />
        {save.isSuccess && <Alert tone="success">Menu saved. The site shows it within a minute.</Alert>}
        {list.map((item, i) => (
          <div key={i} className="rounded-lg border p-3">
            <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <Input
                aria-label={`Label ${i + 1}`}
                value={item.label}
                onChange={(e) => setItem(i, { ...item, label: e.target.value })}
              />
              <Input
                aria-label={`Link ${i + 1}`}
                value={item.href}
                onChange={(e) => setItem(i, { ...item, href: e.target.value })}
              />
              <div className="flex gap-1">
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Move entry ${i + 1} up`}
                  disabled={i === 0}
                  onClick={() => move(i, -1)}
                >
                  <ArrowUp />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Move entry ${i + 1} down`}
                  disabled={i === list.length - 1}
                  onClick={() => move(i, 1)}
                >
                  <ArrowDown />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Remove entry ${i + 1}`}
                  onClick={() => setList(list.filter((_, j) => j !== i))}
                >
                  <Trash2 />
                </Button>
              </div>
            </div>
            {nested && (
              <div className="mt-2 space-y-2 border-l pl-3 sm:ml-4">
                {(item.children ?? []).map((child, c) => (
                  <div key={c} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                    <Input
                      aria-label={`Label ${i + 1}.${c + 1}`}
                      value={child.label}
                      onChange={(e) =>
                        setItem(i, {
                          ...item,
                          children: item.children.map((ch, k) =>
                            k === c ? { ...ch, label: e.target.value } : ch,
                          ),
                        })
                      }
                    />
                    <Input
                      aria-label={`Link ${i + 1}.${c + 1}`}
                      value={child.href}
                      onChange={(e) =>
                        setItem(i, {
                          ...item,
                          children: item.children.map((ch, k) =>
                            k === c ? { ...ch, href: e.target.value } : ch,
                          ),
                        })
                      }
                    />
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Remove link ${i + 1}.${c + 1}`}
                      onClick={() =>
                        setItem(i, { ...item, children: item.children.filter((_, k) => k !== c) })
                      }
                    >
                      <Trash2 />
                    </Button>
                  </div>
                ))}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    setItem(i, {
                      ...item,
                      children: [...(item.children ?? []), { label: 'New link', href: '/' }],
                    })
                  }
                >
                  <Plus /> Add link under {item.label || 'this entry'}
                </Button>
              </div>
            )}
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => setList([...list, { label: 'New entry', href: '/', children: [] }])}
          >
            <Plus /> Add entry
          </Button>
          <Button onClick={submit} loading={save.isPending}>
            Save menu
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ social links */

/** Platforms the footer has an icon for; any other name shows its first letter. */
const SOCIAL_PLATFORMS = ['Facebook', 'Twitter', 'Instagram', 'LinkedIn', 'YouTube'] as const;

export function WebsiteFooterLinksPage() {
  const social = useSiteLinks('social');
  const apps = useSiteLinks('apps');
  return (
    <>
      <PageHeader
        title="Website"
        description="Social media and app download links shown in the site footer."
      />
      <WebsiteTabs />
      <div className="space-y-6">
        {social.isLoading || !social.data ? (
          <Skeleton className="h-64" />
        ) : (
          <SocialLinksEditor initial={social.data.value} version={social.data.version} />
        )}
        {apps.isLoading || !apps.data ? (
          <Skeleton className="h-48" />
        ) : (
          <AppLinksEditor initial={apps.data.value} version={apps.data.version} />
        )}
      </div>
    </>
  );
}

const HTTPS_URL = /^https:\/\/\S+\.\S+/;

function AppLinksEditor({ initial, version }: { initial: AppLinks; version: number }) {
  const save = useSaveSiteLinks('apps');
  const canPublish = useCan('cms.publish');
  const [links, setLinks] = useState<AppLinks>(initial);
  const [current, setCurrent] = useState(version);
  const [errors, setErrors] = useState<string[]>([]);

  const submit = () => {
    const cleaned = { appStore: links.appStore.trim(), playStore: links.playStore.trim() };
    const bad = [
      ...(cleaned.appStore && !HTTPS_URL.test(cleaned.appStore)
        ? ['App Store: enter a full https:// address.']
        : []),
      ...(cleaned.playStore && !HTTPS_URL.test(cleaned.playStore)
        ? ['Google Play: enter a full https:// address.']
        : []),
    ];
    if (bad.length) return setErrors(bad);
    setErrors([]);
    save.mutate(
      { value: cleaned, version: current },
      {
        onSuccess: (e) => {
          setLinks(e.value);
          setCurrent(e.version);
        },
        onError: (e) => setErrors([(e as ApiError).message]),
      },
    );
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>App download links</CardTitle>
        <CardDescription>
          The App Store and Google Play buttons in the footer open these store pages. Leave one empty while
          the app is not published there; its button then shows as "coming soon" without a link.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Errors errors={errors} />
        {save.isSuccess && (
          <Alert tone="success">App links saved. The site shows them within a minute.</Alert>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="app-store-url">App Store (iPhone) page</Label>
            <Input
              id="app-store-url"
              placeholder="https://apps.apple.com/…"
              value={links.appStore}
              onChange={(e) => setLinks({ ...links, appStore: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="play-store-url">Google Play (Android) page</Label>
            <Input
              id="play-store-url"
              placeholder="https://play.google.com/store/apps/details?id=…"
              value={links.playStore}
              onChange={(e) => setLinks({ ...links, playStore: e.target.value })}
            />
          </div>
        </div>
        {canPublish ? (
          <Button onClick={submit} loading={save.isPending}>
            Save app links
          </Button>
        ) : (
          <p className="text-xs text-muted-foreground">Saving needs the website publish permission.</p>
        )}
      </CardContent>
    </Card>
  );
}

function SocialLinksEditor({ initial, version }: { initial: SocialLink[]; version: number }) {
  const save = useSaveSiteLinks('social');
  const canPublish = useCan('cms.publish');
  const [list, setList] = useState<SocialLink[]>(initial);
  const [current, setCurrent] = useState(version);
  const [errors, setErrors] = useState<string[]>([]);

  const setItem = (i: number, item: SocialLink) => setList(list.map((it, j) => (j === i ? item : it)));
  const move = (i: number, by: number) => {
    const next = [...list];
    const [it] = next.splice(i, 1);
    next.splice(i + by, 0, it as SocialLink);
    setList(next);
  };
  const submit = () => {
    const cleaned = list.map((l) => ({ label: l.label.trim(), href: l.href.trim() }));
    const bad = cleaned.flatMap((l, i) => [
      ...(l.label ? [] : [`Link ${i + 1}: choose a platform.`]),
      ...(HTTPS_URL.test(l.href) ? [] : [`Link ${i + 1}: enter a full https:// address.`]),
    ]);
    if (bad.length) return setErrors(bad);
    setErrors([]);
    save.mutate(
      { value: cleaned, version: current },
      {
        onSuccess: (e) => {
          setList(e.value);
          setCurrent(e.version);
        },
        onError: (e) => setErrors([(e as ApiError).message]),
      },
    );
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Social links</CardTitle>
        <CardDescription>
          Shown as round icons under "Social Links" in the footer, in this order. Use the full address of your
          profile page, such as https://www.instagram.com/yourpage. Until you save at least one link, the
          footer shows placeholder icons for Facebook, Twitter, Instagram and LinkedIn.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Errors errors={errors} />
        {save.isSuccess && (
          <Alert tone="success">Social links saved. The site shows them within a minute.</Alert>
        )}
        {list.length === 0 && <p className="text-sm text-muted-foreground">No social links saved yet.</p>}
        {list.map((item, i) => (
          <div key={i} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[180px_1fr_auto]">
            <Select
              aria-label={`Platform ${i + 1}`}
              value={item.label}
              onChange={(e) => setItem(i, { ...item, label: e.target.value })}
            >
              {!(SOCIAL_PLATFORMS as readonly string[]).includes(item.label) && (
                <option value={item.label}>{item.label || 'Choose a platform'}</option>
              )}
              {SOCIAL_PLATFORMS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </Select>
            <Input
              aria-label={`Profile address ${i + 1}`}
              placeholder="https://"
              value={item.href}
              onChange={(e) => setItem(i, { ...item, href: e.target.value })}
            />
            <div className="flex gap-1">
              <Button
                size="icon"
                variant="ghost"
                aria-label={`Move link ${i + 1} up`}
                disabled={i === 0}
                onClick={() => move(i, -1)}
              >
                <ArrowUp />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                aria-label={`Move link ${i + 1} down`}
                disabled={i === list.length - 1}
                onClick={() => move(i, 1)}
              >
                <ArrowDown />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                aria-label={`Remove link ${i + 1}`}
                onClick={() => setList(list.filter((_, j) => j !== i))}
              >
                <Trash2 />
              </Button>
            </div>
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={list.length >= 10}
            onClick={() => {
              const unused = SOCIAL_PLATFORMS.find((p) => !list.some((l) => l.label === p)) ?? 'Facebook';
              setList([...list, { label: unused, href: '' }]);
            }}
          >
            <Plus /> Add social link
          </Button>
          {canPublish && (
            <Button onClick={submit} loading={save.isPending}>
              Save social links
            </Button>
          )}
        </div>
        {!canPublish && (
          <p className="text-xs text-muted-foreground">Saving needs the website publish permission.</p>
        )}
      </CardContent>
    </Card>
  );
}

import { Copy, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  SITE_CONTENT_META,
  sitePageCreateSchema,
  type SiteContentView,
  type SitePageTemplate,
  type SitePageView,
} from '@bijliwala/contracts';
import { useCan } from '@/app/auth';
import { ConfirmDialog } from '@/components/layout/confirm-dialog';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Alert, Badge, Card, Input, Label, Skeleton } from '@/components/ui/primitives';
import { SITE_CONTENT_DEFAULTS } from '@/content/site';
import { useCreateSitePage, useDeleteSitePage, useSitePages } from '@/features/cms/site-content';
import { api, type ApiError } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { slugOf } from './category-editor';

/** What to duplicate: a Site content page, or (with `pageId`) a page that is itself a duplicate. */
interface DuplicateSource {
  template: SitePageTemplate;
  name: string;
  pageId?: string;
}

/** The source's content as visitors see it now: saved text, else the design's starting text. */
async function contentOf(source: DuplicateSource): Promise<object> {
  if (source.pageId) return (await api.get<SitePageView>(`/admin/cms/site-pages/${source.pageId}`)).data;
  const saved = await api.get<SiteContentView>(`/admin/cms/site-content/${source.template}`);
  return saved.data ?? SITE_CONTENT_DEFAULTS[source.template];
}

export function DuplicateButton({ source }: { source: DuplicateSource }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        aria-label={`Duplicate ${source.name}`}
        onClick={() => setOpen(true)}
      >
        <Copy /> Duplicate
      </Button>
      {open && <DuplicateDialog source={source} onClose={() => setOpen(false)} />}
    </>
  );
}

function DuplicateDialog({ source, onClose }: { source: DuplicateSource; onClose: () => void }) {
  const navigate = useNavigate();
  const create = useCreateSitePage();
  const [name, setName] = useState('');
  const [address, setAddress] = useState<string | null>(null); // null: follows the name
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const slug = address ?? slugOf(name);

  const submit = async () => {
    setError(null);
    setBusy(true);
    try {
      const data = await contentOf(source);
      const seo = 'seo' in data && data.seo && typeof data.seo === 'object' ? data.seo : {};
      const parsed = sitePageCreateSchema.safeParse({
        template: source.template,
        name,
        slug: slug.replace(/^\/+/, ''),
        // Its own search title, so search engines do not see two pages with the same one.
        data: { ...data, seo: { ...seo, title: name.trim() } },
      });
      if (!parsed.success) {
        const issue = parsed.error.issues[0]!;
        setError(`${issue.path[0] === 'slug' ? 'Page address' : 'Page name'}: ${issue.message}`);
        return;
      }
      const page = await create.mutateAsync(parsed.data);
      await navigate(`/admin/website/content/pages/${page.id}`);
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Duplicate {source.name}</DialogTitle>
          <DialogDescription>
            Makes a new page with the same design, words and images. It stays hidden until you show it on the
            website.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="dup-name">Page name</Label>
            <Input
              id="dup-name"
              autoFocus
              maxLength={80}
              placeholder="Electrical services in Pune"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="dup-slug">Page address</Label>
            <Input id="dup-slug" maxLength={120} value={slug} onChange={(e) => setAddress(e.target.value)} />
            <p className="text-xs text-muted-foreground">
              Opens at <span className="font-mono">/{slug || '…'}</span>. Lower-case words joined by hyphens.
            </p>
          </div>
          {error && <Alert>{error}</Alert>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={busy} disabled={!name.trim() || !slug}>
              Create page
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Pages made by duplicating, under the list of the site's own pages. */
export function SitePagesCard() {
  const pages = useSitePages();
  const canPublish = useCan('cms.publish');
  const remove = useDeleteSitePage();
  const [deleting, setDeleting] = useState<{ id: string; name: string; published: boolean } | null>(null);
  return (
    <section className="mt-8 space-y-3" aria-labelledby="site-pages-heading">
      <h2 id="site-pages-heading" className="text-lg font-semibold">
        Duplicated pages
      </h2>
      {pages.isLoading ? (
        <Skeleton className="h-24" />
      ) : pages.error ? (
        <Alert>{(pages.error as ApiError).message}</Alert>
      ) : !pages.data?.length ? (
        <p className="text-sm text-muted-foreground">
          None yet. Use Duplicate beside a page above to make a new page from it.
        </p>
      ) : (
        <Card>
          <ul className="divide-y">
            {pages.data.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{p.name}</p>
                  <p className="text-xs text-muted-foreground">
                    <span className="font-mono">{p.path}</span> · from {SITE_CONTENT_META[p.template].label} ·
                    edited {formatDateTime(p.updatedAt)}
                  </p>
                </div>
                {p.published ? <Badge tone="success">On the website</Badge> : <Badge>Hidden</Badge>}
                <Button asChild size="sm" variant="outline">
                  <Link to={`/admin/website/content/pages/${p.id}`} aria-label={`Edit ${p.name}`}>
                    <Pencil /> Edit
                  </Link>
                </Button>
                {canPublish && (
                  <>
                    <DuplicateButton source={{ template: p.template, name: p.name, pageId: p.id }} />
                    <Button
                      size="sm"
                      variant="outline"
                      aria-label={`Delete ${p.name}`}
                      onClick={() => setDeleting(p)}
                    >
                      <Trash2 /> Delete
                    </Button>
                  </>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete ${deleting?.name ?? 'page'}?`}
        description={`${deleting?.published ? 'Visitors to its address will see “Page not found”. ' : ''}The original page is not affected. This cannot be undone.`}
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          if (deleting) await remove.mutateAsync(deleting.id);
        }}
      />
    </section>
  );
}

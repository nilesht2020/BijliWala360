import { ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  SITE_CONTENT_META,
  SITE_CONTENT_SCHEMAS,
  sitePageUpdateSchema,
  type SitePageView,
} from '@bijliwala/contracts';
import { useCan } from '@/app/auth';
import { PageHeader } from '@/components/layout/page-parts';
import { Button } from '@/components/ui/button';
import {
  Alert,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Checkbox,
  Input,
  Label,
  Skeleton,
} from '@/components/ui/primitives';
import { useAdminSitePage, useSaveSitePage } from '@/features/cms/site-content';
import type { ApiError } from '@/lib/api-client';
import { ContentForm, issuesOf } from './site-content';
import { WebsiteTabs } from './website';

/** Edits a page duplicated from Site content (FR-CMS-06): its name, address, visibility and content. */
export function SitePageEditorPage() {
  const { id = '' } = useParams();
  const page = useAdminSitePage(id);
  // Kept here because the editor starts afresh on each saved version.
  const [done, setDone] = useState<string | null>(null);
  return (
    <>
      <PageHeader
        title={page.data?.name ?? 'Duplicated page'}
        description={
          <Link to="/admin/website/content" className="hover:underline">
            ← All site content
          </Link>
        }
        actions={
          page.data ? (
            <Button asChild variant="outline" size="sm">
              <a
                href={page.data.published ? page.data.path : `/preview/${page.data.id}`}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink /> {page.data.published ? 'View page' : 'Preview'}
              </a>
            </Button>
          ) : undefined
        }
      />
      <WebsiteTabs />
      {page.data ? (
        <Editor key={`${id}-${page.data.version}`} saved={page.data} done={done} setDone={setDone} />
      ) : page.error ? (
        <Alert>{(page.error as ApiError).message}</Alert>
      ) : (
        <Skeleton className="h-96" />
      )}
    </>
  );
}

function Editor({
  saved,
  done,
  setDone,
}: {
  saved: SitePageView;
  done: string | null;
  setDone: (message: string | null) => void;
}) {
  const canPublish = useCan('cms.publish');
  const save = useSaveSitePage(saved.id);
  const [name, setName] = useState(saved.name);
  const [slug, setSlug] = useState(saved.slug);
  const [published, setPublished] = useState(saved.published);
  const [data, setData] = useState(() => structuredClone(saved.data));
  const [errors, setErrors] = useState<string[]>([]);

  const submit = () => {
    setDone(null);
    const page = sitePageUpdateSchema.safeParse({ name, slug, published, data });
    const content = SITE_CONTENT_SCHEMAS[saved.template].safeParse(data);
    if (!page.success || !content.success)
      return setErrors([
        ...(page.success ? [] : issuesOf(page.error)),
        ...(content.success ? [] : issuesOf(content.error)),
      ]);
    setErrors([]);
    // The promise settles even though saving replaces this editor; per-call callbacks would not run.
    save.mutateAsync({ input: { ...page.data, data: content.data }, version: saved.version }).then(
      (p) =>
        setDone(
          p.published
            ? 'Saved. The site shows the changes within a minute.'
            : 'Saved. The page is still hidden from visitors.',
        ),
      (e: unknown) => setErrors([(e as ApiError).message]),
    );
  };

  return (
    <div className="space-y-6 pb-24">
      {!canPublish && (
        <Alert>You can view this page, but saving needs the “publish website pages” permission.</Alert>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Page</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="site-page-name">Page name</Label>
              <Input
                id="site-page-name"
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                For this list only. Design: {SITE_CONTENT_META[saved.template].label}.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="site-page-slug">Page address</Label>
              <Input
                id="site-page-slug"
                maxLength={120}
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Opens at <span className="font-mono">/{slug || '…'}</span>.
                {saved.published && slug !== saved.slug && ' Links to the old address will stop working.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox
              id="site-page-published"
              checked={published}
              onChange={(e) => setPublished(e.target.checked)}
            />
            <Label htmlFor="site-page-published">Show this page on the website</Label>
          </div>
        </CardContent>
      </Card>
      <ContentForm contentKey={saved.template} value={data} onChange={setData} />
      <div className="sticky bottom-0 z-10 -mx-1 space-y-3 border-t bg-background/95 px-1 py-3 backdrop-blur">
        {errors.length > 0 && (
          <Alert>
            {errors.map((e) => (
              <p key={e}>{e}</p>
            ))}
          </Alert>
        )}
        {done && <Alert tone="success">{done}</Alert>}
        <Button onClick={submit} loading={save.isPending} disabled={!canPublish}>
          Save changes
        </Button>
      </div>
    </div>
  );
}

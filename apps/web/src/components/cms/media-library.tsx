import { Upload } from 'lucide-react';
import { useState } from 'react';
import type { CmsMediaView } from '@bijliwala/contracts';
import { Button } from '@/components/ui/button';
import { Alert, Input, Label, Skeleton } from '@/components/ui/primitives';
import { useCmsMedia, useUpdateCmsMediaAlt, useUploadCmsMedia } from '@/features/cms/api';
import type { ApiError } from '@/lib/api-client';
import { humanize } from '@/lib/format';

function MediaUpload({ onUploaded }: { onUploaded?: ((m: CmsMediaView) => void) | undefined }) {
  const upload = useUploadCmsMedia();
  const [alt, setAlt] = useState('');
  const [file, setFile] = useState<File | null>(null);
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="space-y-1.5">
          <Label htmlFor="media-file">Image file</Label>
          <Input
            id="media-file"
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="media-alt">Alternative text</Label>
          <Input id="media-alt" maxLength={200} value={alt} onChange={(e) => setAlt(e.target.value)} />
        </div>
        <Button
          type="button"
          disabled={!file}
          loading={upload.isPending}
          onClick={() =>
            file &&
            upload.mutate(
              { file, ...(alt.trim() ? { alt: alt.trim() } : {}) },
              {
                onSuccess: (media) => {
                  setFile(null);
                  setAlt('');
                  onUploaded?.(media);
                },
              },
            )
          }
        >
          <Upload /> {onUploaded ? 'Upload and use' : 'Upload'}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">JPEG, PNG, WebP or GIF, up to 3 MB.</p>
      {upload.error && <Alert>{(upload.error as ApiError).message}</Alert>}
    </div>
  );
}

/** An uploaded image's alternative text, with a way to change it. */
function MediaAlt({ media }: { media: CmsMediaView }) {
  const update = useUpdateCmsMediaAlt();
  const [draft, setDraft] = useState<string | null>(null);
  if (draft === null)
    return (
      <div className="space-y-1">
        <p className="line-clamp-2 text-muted-foreground">
          {media.alt ? `Alt text: ${media.alt}` : 'No alt text'}
        </p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="w-full"
          aria-label={`Edit alt text of ${media.fileName}`}
          onClick={() => setDraft(media.alt ?? '')}
        >
          Edit alt text
        </Button>
      </div>
    );
  return (
    <div className="space-y-1">
      <Input
        autoFocus
        aria-label={`Alternative text of ${media.fileName}`}
        maxLength={200}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
      />
      {update.error && <p className="text-destructive">{(update.error as ApiError).message}</p>}
      <div className="flex gap-1">
        <Button
          type="button"
          size="sm"
          loading={update.isPending}
          onClick={() =>
            update.mutate({ id: media.id, alt: draft.trim() }, { onSuccess: () => setDraft(null) })
          }
        >
          Save
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setDraft(null)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

const MEDIA_PAGE_SIZE = 48;

/** Uploaded website images, with upload and search. With `onPick`, an upload is chosen at once. */
export function MediaLibrary({ onPick }: { onPick?: (media: CmsMediaView) => void }) {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const media = useCmsMedia({ ...(q ? { q } : {}), page });
  const items = media.data?.items ?? [];
  const total = media.data?.meta.total ?? 0;
  if (media.error)
    return (
      <Alert>
        {(media.error as ApiError).code === 'FORBIDDEN'
          ? 'Uploading and choosing uploaded images needs the "manage website" permission.'
          : (media.error as ApiError).message}
      </Alert>
    );
  return (
    <div className="space-y-4">
      <MediaUpload onUploaded={onPick} />
      <p className="text-xs text-muted-foreground">
        Alternative (alt) text describes an image to search engines and screen readers. It is filled in when
        you choose the image for a page; pages already using the image keep their own text.
      </p>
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
                {m.status === 'READY' && <MediaAlt media={m} />}
                {onPick && m.status === 'READY' && (
                  <Button type="button" size="sm" className="w-full" onClick={() => onPick(m)}>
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
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={page === 1}
            onClick={() => setPage(page - 1)}
          >
            Previous
          </Button>
          <Button
            type="button"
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

import { ExternalLink } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  categoryUpdateSchema,
  SITE_CONTENT_META,
  type CategoryView,
  type PageTextContent,
} from '@bijliwala/contracts';
import { ImageField } from '@/components/cms/image-field';
import { PageTextForm } from '@/components/cms/page-text-form';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Alert, Checkbox, Input, Label, Textarea } from '@/components/ui/primitives';
import { SERVICE_PAGE_TEMPLATE, servicePageOf } from '@/content/service-page';
import { useCatalogMutations } from '@/features/admin/onboarding-api';
import { designedPageAt } from '@/features/cms/page-text';
import type { ApiError } from '@/lib/api-client';

/** Same rule as the API's slugify: the URL name a category gets from its name. */
export function slugOf(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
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

interface Draft {
  name: string;
  slug: string;
  slugTouched: boolean;
  description: string;
  imageUrl: string;
  imageAlt: string;
  isActive: boolean;
  seoTitle: string;
  seoDescription: string;
  page: PageTextContent;
}

function draftOf(c: CategoryView): Draft {
  return {
    name: c.name,
    slug: c.slug,
    slugTouched: false,
    description: c.description ?? '',
    imageUrl: c.imageUrl ?? '',
    imageAlt: c.imageAlt ?? '',
    isActive: c.isActive,
    seoTitle: c.seo?.title ?? '',
    seoDescription: c.seo?.description ?? '',
    page: servicePageOf(c.page),
  };
}

/**
 * Edits a service category and the words of its public page (/services/:slug): name and address,
 * description, image, search engine text and the page text (headline, deliverables, sections,
 * questions). Renaming moves the page to a matching address; the old one redirects.
 */
export function CategoryEditor({ category, onClose }: { category: CategoryView; onClose: () => void }) {
  const { updateCategory } = useCatalogMutations();
  const [draft, setDraft] = useState<Draft>(() => draftOf(category));
  const [errors, setErrors] = useState<string[]>([]);
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const designed = designedPageAt(`/services/${category.slug}`);

  const save = () => {
    const parsed = categoryUpdateSchema.safeParse({
      name: draft.name,
      slug: draft.slug,
      description: draft.description,
      ...(draft.imageUrl.trim() ? { imageUrl: draft.imageUrl.trim() } : {}),
      imageAlt: draft.imageAlt,
      isActive: draft.isActive,
      seo: { title: draft.seoTitle.trim(), description: draft.seoDescription.trim() },
      page: draft.page,
    });
    if (!parsed.success) {
      setErrors(
        parsed.error.issues
          .slice(0, 8)
          .map((i) => `${i.path.map(String).join(' › ') || 'Category'}: ${i.message}`),
      );
      return;
    }
    setErrors([]);
    updateCategory.mutate(
      { id: category.id, input: parsed.data },
      { onSuccess: onClose, onError: (e) => setErrors([(e as ApiError).message]) },
    );
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit service: {category.name}</DialogTitle>
        </DialogHeader>
        <div className="space-y-6">
          {designed && (
            <Alert tone="warning">
              Visitors to <span className="font-mono">/services/{category.slug}</span> see the designed{' '}
              {SITE_CONTENT_META[designed].label} page.{' '}
              <Link to={`/admin/website/content/${designed}`} className="font-semibold underline">
                Edit its words in Site content
              </Link>
              . The name, description and image here are still used in service lists.
            </Alert>
          )}

          <section className="space-y-4" aria-labelledby="cat-details">
            <h3 id="cat-details" className="text-base font-semibold">
              Service details
            </h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Name" id="cat-edit-name">
                <Input
                  id="cat-edit-name"
                  value={draft.name}
                  maxLength={80}
                  onChange={(e) =>
                    set({
                      name: e.target.value,
                      ...(draft.slugTouched ? {} : { slug: slugOf(e.target.value) || draft.slug }),
                    })
                  }
                />
              </Field>
              <Field
                label="Page address"
                id="cat-edit-slug"
                hint={
                  draft.slug !== category.slug
                    ? `The page moves to /services/${draft.slug}. /services/${category.slug} will redirect there.`
                    : 'Follows the name. Lower-case words with hyphens.'
                }
              >
                <div className="flex items-center gap-1">
                  <span className="font-mono text-sm text-muted-foreground">/services/</span>
                  <Input
                    id="cat-edit-slug"
                    className="font-mono"
                    value={draft.slug}
                    maxLength={80}
                    onChange={(e) => set({ slug: e.target.value.toLowerCase(), slugTouched: true })}
                  />
                </div>
              </Field>
            </div>
            <Field
              label="Short description"
              id="cat-edit-description"
              hint="Shown on service cards, and as the page introduction when the page text has none."
            >
              <Textarea
                id="cat-edit-description"
                rows={2}
                maxLength={500}
                value={draft.description}
                onChange={(e) => set({ description: e.target.value })}
              />
            </Field>
            <ImageField
              label="Image"
              hint="Shown on the service cards and at the top of the service's page."
              value={draft.imageUrl}
              onChange={(imageUrl, alt) => set({ imageUrl, ...(alt ? { imageAlt: alt } : {}) })}
            />
            <Field label="Image description (alt text)" id="cat-edit-image-alt">
              <Input
                id="cat-edit-image-alt"
                maxLength={200}
                value={draft.imageAlt}
                onChange={(e) => set({ imageAlt: e.target.value })}
              />
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={draft.isActive} onChange={(e) => set({ isActive: e.target.checked })} />
              Shown on the website
            </label>
          </section>

          <section className="space-y-4" aria-labelledby="cat-seo">
            <h3 id="cat-seo" className="text-base font-semibold">
              Search engines
            </h3>
            <Field
              label="Search title"
              id="cat-edit-seo-title"
              hint={`${draft.seoTitle.length}/70. Empty: the page headline is used.`}
            >
              <Input
                id="cat-edit-seo-title"
                maxLength={70}
                value={draft.seoTitle}
                onChange={(e) => set({ seoTitle: e.target.value })}
              />
            </Field>
            <Field
              label="Search description"
              id="cat-edit-seo-description"
              hint={`${draft.seoDescription.length}/160. Empty: the page introduction is used.`}
            >
              <Textarea
                id="cat-edit-seo-description"
                rows={2}
                maxLength={160}
                value={draft.seoDescription}
                onChange={(e) => set({ seoDescription: e.target.value })}
              />
            </Field>
          </section>

          <section className="space-y-3" aria-labelledby="cat-page">
            <div className="flex items-center justify-between gap-2">
              <h3 id="cat-page" className="text-base font-semibold">
                Page text
              </h3>
              <Button asChild variant="outline" size="sm">
                <a href={`/services/${category.slug}`} target="_blank" rel="noreferrer">
                  <ExternalLink /> View page
                </a>
              </Button>
            </div>
            <p className="text-sm text-muted-foreground">
              Empty fields are left out of the page. The tag, introduction, deliverables, scope and billing
              also fill this service&apos;s card on the Services page.
            </p>
            <PageTextForm
              defaults={SERVICE_PAGE_TEMPLATE}
              value={draft.page}
              onChange={(page) => set({ page })}
            />
          </section>

          {errors.length > 0 && (
            <Alert>
              {errors.map((e) => (
                <p key={e}>{e}</p>
              ))}
            </Alert>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} loading={updateCategory.isPending}>
            Save changes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

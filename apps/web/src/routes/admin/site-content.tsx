import { ArrowDown, ArrowUp, ExternalLink, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  SITE_CONTENT_META,
  SITE_CONTENT_SCHEMAS,
  isDesignedPageKey,
  isSiteContentKey,
  isSitePageTemplate,
  type BlogContent,
  type BlogPostContent,
  type HeaderFooterContent,
  type LegalPageContent,
  type LegalSectionContent,
  type PageTextContent,
  type RefundPolicyContent,
  type SiteContentKey,
  type SiteContentMap,
  type SiteContentView,
} from '@bijliwala/contracts';
import { useCan } from '@/app/auth';
import { ImageField } from '@/components/cms/image-field';
import { KEYWORDS_HINT, PageTextForm } from '@/components/cms/page-text-form';
import { RichTextEditor } from '@/components/cms/rich-text-editor';
import { ConfirmDialog } from '@/components/layout/confirm-dialog';
import { PageHeader } from '@/components/layout/page-parts';
import { Button } from '@/components/ui/button';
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
import { DESIGNED_PAGE_CHOICES, SITE_CONTENT_DEFAULTS } from '@/content/site';
import {
  useAdminSiteContent,
  useResetSiteContent,
  useSaveSiteContent,
  useSiteContentList,
} from '@/features/cms/site-content';
import type { ApiError } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { DuplicateButton, SitePagesCard } from './site-pages';
import { WebsiteTabs } from './website';

/* ------------------------------------------------------------------ list */

/**
 * Site content (FR-CMS-04): the text of the coded public pages and of the header and footer. The
 * pages keep their approved design; only their words, links and lists change.
 */
export function SiteContentListPage() {
  const list = useSiteContentList();
  const canPublish = useCan('cms.publish');
  return (
    <>
      <PageHeader
        title="Website"
        description="Edit the header, footer and every designed page of the public site, or duplicate a page to make a new one."
      />
      <WebsiteTabs />
      {list.isLoading ? (
        <Skeleton className="h-64" />
      ) : list.error ? (
        <Alert>{(list.error as ApiError).message}</Alert>
      ) : (
        <Card>
          <ul className="divide-y">
            {(list.data ?? []).map((row) => (
              <li key={row.key} className="flex flex-wrap items-center gap-3 px-5 py-4">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{row.label}</p>
                  <p className="font-mono text-xs text-muted-foreground">{row.path ?? 'Every public page'}</p>
                </div>
                {row.customised ? (
                  <Badge tone="success">Edited {row.updatedAt ? formatDateTime(row.updatedAt) : ''}</Badge>
                ) : (
                  <Badge>Starting text</Badge>
                )}
                <Button asChild size="sm" variant="outline">
                  <Link to={`/admin/website/content/${row.key}`} aria-label={`Edit ${row.label}`}>
                    <Pencil /> Edit
                  </Link>
                </Button>
                {isSitePageTemplate(row.key) && canPublish && (
                  <DuplicateButton source={{ template: row.key, name: row.label }} />
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
      <SitePagesCard />
    </>
  );
}

/* ------------------------------------------------------------------ editor shell */

export function SiteContentEditorPage() {
  const { key = '' } = useParams();
  if (!isSiteContentKey(key)) {
    return (
      <>
        <PageHeader title="Website" />
        <WebsiteTabs />
        <Alert>
          There is no editable content called “{key}”.{' '}
          <Link to="/admin/website/content" className="underline">
            Back to site content
          </Link>
        </Alert>
      </>
    );
  }
  return <EditorLoader key={key} contentKey={key} />;
}

function EditorLoader<K extends SiteContentKey>({ contentKey }: { contentKey: K }) {
  const saved = useAdminSiteContent(contentKey);
  // Kept here because the editor starts afresh on each saved version.
  const [done, setDone] = useState<string | null>(null);
  const meta = SITE_CONTENT_META[contentKey];
  return (
    <>
      <PageHeader
        title={meta.label}
        description={
          <Link to="/admin/website/content" className="hover:underline">
            ← All site content
          </Link>
        }
        actions={
          meta.path ? (
            <Button asChild variant="outline" size="sm">
              <a href={meta.path} target="_blank" rel="noreferrer">
                <ExternalLink /> View page
              </a>
            </Button>
          ) : undefined
        }
      />
      <WebsiteTabs />
      {saved.isLoading || !saved.data ? (
        saved.error ? (
          <Alert>{(saved.error as ApiError).message}</Alert>
        ) : (
          <Skeleton className="h-96" />
        )
      ) : (
        <Editor key={`${saved.data.version}`} saved={saved.data} done={done} setDone={setDone} />
      )}
    </>
  );
}

export function issuesOf(error: { issues: Array<{ path: PropertyKey[]; message: string }> }): string[] {
  return error.issues
    .slice(0, 8)
    .map(
      (i) =>
        `${i.path.map((p) => (typeof p === 'number' ? p + 1 : String(p))).join(' › ') || 'Content'}: ${i.message}`,
    );
}

/** The form for a key's whole content: also used for pages duplicated from it. */
export function ContentForm<K extends SiteContentKey>({
  contentKey: key,
  value,
  onChange,
}: {
  contentKey: K;
  value: SiteContentMap[K];
  onChange: (v: SiteContentMap[K]) => void;
}) {
  const set = (v: SiteContentMap[SiteContentKey]) => onChange(v as SiteContentMap[K]);
  if (isDesignedPageKey(key))
    return (
      <PageTextForm
        defaults={SITE_CONTENT_DEFAULTS[key]}
        value={value as PageTextContent}
        onChange={set}
        choices={DESIGNED_PAGE_CHOICES[key] ?? {}}
      />
    );
  switch (key) {
    case 'header-footer':
      return <HeaderFooterForm value={value as HeaderFooterContent} onChange={set} />;
    case 'blog':
      return <BlogForm value={value as BlogContent} onChange={set} />;
    case 'refund-policy':
      return <RefundForm value={value as RefundPolicyContent} onChange={set} />;
    default:
      return <LegalForm value={value as LegalPageContent} onChange={set} />;
  }
}

function Editor<K extends SiteContentKey>({
  saved,
  done,
  setDone,
}: {
  saved: SiteContentView<K>;
  done: string | null;
  setDone: (message: string | null) => void;
}) {
  const key = saved.key;
  const canPublish = useCan('cms.publish');
  const save = useSaveSiteContent(key);
  const reset = useResetSiteContent(key);
  const [draft, setDraft] = useState<SiteContentMap[K]>(
    () => structuredClone(saved.data ?? SITE_CONTENT_DEFAULTS[key]) as SiteContentMap[K],
  );
  const [errors, setErrors] = useState<string[]>([]);
  const [confirmReset, setConfirmReset] = useState(false);

  const submit = () => {
    setDone(null);
    const parsed = SITE_CONTENT_SCHEMAS[key].safeParse(draft);
    if (!parsed.success) return setErrors(issuesOf(parsed.error));
    setErrors([]);
    // The promise settles even though saving replaces this editor; per-call callbacks would not run.
    save.mutateAsync({ data: parsed.data as SiteContentMap[K], version: saved.version }).then(
      () => setDone('Saved. The site shows the changes within a minute.'),
      (e: unknown) => setErrors([(e as ApiError).message]),
    );
  };

  return (
    <div className="space-y-6 pb-24">
      {saved.data ? (
        <p className="text-sm text-muted-foreground">
          Edited {saved.updatedAt ? formatDateTime(saved.updatedAt) : ''}. Saving replaces the live text at
          once.
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">
          The site shows its starting text. Saving replaces it at once; you can go back with “Reset to
          starting text”.
        </p>
      )}
      {!canPublish && (
        <Alert>You can view this content, but saving needs the “publish website pages” permission.</Alert>
      )}
      <ContentForm contentKey={key} value={draft} onChange={setDraft} />
      <div className="sticky bottom-0 z-10 -mx-1 space-y-3 border-t bg-background/95 px-1 py-3 backdrop-blur">
        {errors.length > 0 && (
          <Alert>
            {errors.map((e) => (
              <p key={e}>{e}</p>
            ))}
          </Alert>
        )}
        {done && <Alert tone="success">{done}</Alert>}
        <div className="flex flex-wrap gap-2">
          <Button onClick={submit} loading={save.isPending} disabled={!canPublish}>
            Save changes
          </Button>
          {saved.data && (
            <Button variant="outline" disabled={!canPublish} onClick={() => setConfirmReset(true)}>
              <RotateCcw /> Reset to starting text
            </Button>
          )}
        </div>
      </div>
      <ConfirmDialog
        open={confirmReset}
        onOpenChange={setConfirmReset}
        title="Reset to starting text?"
        description="Your saved text is removed and the site shows the text it was built with. This cannot be undone."
        confirmLabel="Reset"
        destructive
        onConfirm={async () => {
          setDone(null);
          await reset.mutateAsync();
        }}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ field helpers */

function TextField({
  label,
  value,
  onChange,
  multiline = false,
  hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  multiline?: boolean;
  hint?: ReactNode;
}) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {multiline ? (
        <Textarea id={id} value={value} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} />
      )}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent className="space-y-4">{children}</CardContent>
    </Card>
  );
}

const move = <T,>(list: T[], i: number, by: number): T[] => {
  const next = [...list];
  const [it] = next.splice(i, 1);
  next.splice(i + by, 0, it as T);
  return next;
};

/** Up, down and remove buttons for an entry in a list. */
function RowActions({
  name,
  index,
  count,
  onMove,
  onRemove,
}: {
  name: string;
  index: number;
  count: number;
  onMove: (by: number) => void;
  onRemove: () => void;
}) {
  return (
    <div className="flex shrink-0 gap-1">
      <Button
        type="button"
        size="icon"
        variant="ghost"
        aria-label={`Move ${name} up`}
        disabled={index === 0}
        onClick={() => onMove(-1)}
      >
        <ArrowUp />
      </Button>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        aria-label={`Move ${name} down`}
        disabled={index === count - 1}
        onClick={() => onMove(1)}
      >
        <ArrowDown />
      </Button>
      <Button type="button" size="icon" variant="ghost" aria-label={`Remove ${name}`} onClick={onRemove}>
        <Trash2 />
      </Button>
    </div>
  );
}

type LinkItem = { label: string; href: string };

function LinkList({
  label,
  value,
  onChange,
  max,
}: {
  label: string;
  value: LinkItem[];
  onChange: (v: LinkItem[]) => void;
  max: number;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{label}</legend>
      {value.map((link, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
          <Input
            aria-label={`${label} ${i + 1} text`}
            value={link.label}
            onChange={(e) => onChange(value.map((l, j) => (j === i ? { ...l, label: e.target.value } : l)))}
          />
          <Input
            aria-label={`${label} ${i + 1} link`}
            placeholder="/contact or https://…"
            value={link.href}
            onChange={(e) => onChange(value.map((l, j) => (j === i ? { ...l, href: e.target.value } : l)))}
          />
          {max > 1 && (
            <RowActions
              name={`${label.toLowerCase()} ${i + 1}`}
              index={i}
              count={value.length}
              onMove={(by) => onChange(move(value, i, by))}
              onRemove={() => onChange(value.filter((_, j) => j !== i))}
            />
          )}
        </div>
      ))}
      {value.length < max && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => onChange([...value, { label: 'New link', href: '/' }])}
        >
          <Plus /> Add link
        </Button>
      )}
    </fieldset>
  );
}

function StringList({
  label,
  value,
  onChange,
  max,
  itemName,
}: {
  label: string;
  value: string[];
  onChange: (v: string[]) => void;
  max: number;
  itemName: string;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{label}</legend>
      {value.map((item, i) => (
        <div key={i} className="flex items-center gap-2">
          <Input
            aria-label={`${itemName} ${i + 1}`}
            value={item}
            onChange={(e) => onChange(value.map((v, j) => (j === i ? e.target.value : v)))}
          />
          <RowActions
            name={`${itemName.toLowerCase()} ${i + 1}`}
            index={i}
            count={value.length}
            onMove={(by) => onChange(move(value, i, by))}
            onRemove={() => onChange(value.filter((_, j) => j !== i))}
          />
        </div>
      ))}
      {value.length < max && (
        <Button type="button" size="sm" variant="outline" onClick={() => onChange([...value, ''])}>
          <Plus /> Add {itemName.toLowerCase()}
        </Button>
      )}
    </fieldset>
  );
}

type TitledText = { title: string; text: string };

function TitledTextList({
  label,
  value,
  onChange,
  max,
  itemName,
}: {
  label: string;
  value: TitledText[];
  onChange: (v: TitledText[]) => void;
  max: number;
  itemName: string;
}) {
  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-medium">{label}</legend>
      {value.map((item, i) => (
        <div key={i} className="space-y-2 rounded-lg border p-3">
          <div className="flex items-center gap-2">
            <Input
              aria-label={`${itemName} ${i + 1} title`}
              value={item.title}
              onChange={(e) => onChange(value.map((v, j) => (j === i ? { ...v, title: e.target.value } : v)))}
            />
            <RowActions
              name={`${itemName.toLowerCase()} ${i + 1}`}
              index={i}
              count={value.length}
              onMove={(by) => onChange(move(value, i, by))}
              onRemove={() => onChange(value.filter((_, j) => j !== i))}
            />
          </div>
          <Textarea
            aria-label={`${itemName} ${i + 1} text`}
            className="min-h-16"
            value={item.text}
            onChange={(e) => onChange(value.map((v, j) => (j === i ? { ...v, text: e.target.value } : v)))}
          />
        </div>
      ))}
      {value.length < max && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => onChange([...value, { title: `New ${itemName.toLowerCase()}`, text: '' }])}
        >
          <Plus /> Add {itemName.toLowerCase()}
        </Button>
      )}
    </fieldset>
  );
}

function SeoFields({
  value,
  onChange,
}: {
  value: { title: string; description: string; keywords: string };
  onChange: (v: { title: string; description: string; keywords: string }) => void;
}) {
  return (
    <Section title="Search engines" description="Shown in the browser tab and in search results.">
      <TextField label="Page title" value={value.title} onChange={(title) => onChange({ ...value, title })} />
      <TextField
        label="Description"
        multiline
        value={value.description}
        onChange={(description) => onChange({ ...value, description })}
      />
      <TextField
        label="Focus keywords"
        value={value.keywords ?? ''}
        onChange={(keywords) => onChange({ ...value, keywords })}
        hint={KEYWORDS_HINT}
      />
    </Section>
  );
}

/* ------------------------------------------------------------------ header and footer */

function HeaderFooterForm({
  value,
  onChange,
}: {
  value: HeaderFooterContent;
  onChange: (v: HeaderFooterContent) => void;
}) {
  const a = value.announcement;
  const f = value.footer;
  const setA = (patch: Partial<HeaderFooterContent['announcement']>) =>
    onChange({ ...value, announcement: { ...a, ...patch } });
  const setF = (patch: Partial<HeaderFooterContent['footer']>) =>
    onChange({ ...value, footer: { ...f, ...patch } });
  const enabledId = useId();
  return (
    <>
      <Section
        title="Announcement bar"
        description="The dark strip above the header. Its links are hidden on phones."
      >
        <div className="flex items-center gap-2">
          <Checkbox
            id={enabledId}
            checked={a.enabled}
            onChange={(e) => setA({ enabled: e.target.checked })}
          />
          <Label htmlFor={enabledId}>Show the announcement bar</Label>
        </div>
        <TextField label="Badge" value={a.badge} onChange={(badge) => setA({ badge })} />
        <TextField
          label="Message"
          value={a.text}
          onChange={(text) => setA({ text })}
          hint="Wrap words in **double asterisks** to show them in bold."
        />
        <LinkList label="Links" value={a.links} onChange={(links) => setA({ links })} max={4} />
      </Section>
      <Section title="Header" description="Menu links are edited under Menus.">
        <TextField
          label="Line under the logo"
          value={value.tagline}
          onChange={(tagline) => onChange({ ...value, tagline })}
        />
      </Section>
      <Section
        title="Footer"
        description="Footer link columns and legal links are edited under Menus; contact details and social links under Settings."
      >
        <TextField label="About text" multiline value={f.blurb} onChange={(blurb) => setF({ blurb })} />
        <StringList
          label="Badges"
          itemName="Badge"
          value={f.badges}
          onChange={(badges) => setF({ badges })}
          max={6}
        />
        <TextField
          label="Copyright line"
          value={f.copyright}
          onChange={(copyright) => setF({ copyright })}
          hint="{year} is replaced with the current year."
        />
      </Section>
    </>
  );
}

/* ------------------------------------------------------------------ legal pages */

const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50) || 'section';

function uniqueAnchor(base: string, taken: string[]): string {
  let anchor = base;
  for (let n = 2; taken.includes(anchor); n += 1) anchor = `${base}-${n}`;
  return anchor;
}

function LegalForm({
  value,
  onChange,
}: {
  value: LegalPageContent;
  onChange: (v: LegalPageContent) => void;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const setSection = (i: number, s: LegalSectionContent) =>
    onChange({ ...value, sections: value.sections.map((x, j) => (j === i ? s : x)) });
  const side = value.sideCard;
  return (
    <>
      <SeoFields value={value.seo} onChange={(seo) => onChange({ ...value, seo })} />
      <Section title="Top of the page">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Badge" value={value.badge} onChange={(badge) => onChange({ ...value, badge })} />
          <TextField
            label="Effective date"
            value={value.effectiveDate}
            onChange={(effectiveDate) => onChange({ ...value, effectiveDate })}
            hint="Shown as “Effective Date: …”."
          />
        </div>
        <TextField label="Heading" value={value.title} onChange={(title) => onChange({ ...value, title })} />
        <RichTextEditor
          label="Introduction"
          inline
          value={value.intro}
          onChange={(intro) => onChange({ ...value, intro })}
        />
        <RichTextEditor
          label="Highlighted notice"
          inline
          value={value.notice}
          onChange={(notice) => onChange({ ...value, notice })}
        />
      </Section>

      <Section
        title={`Sections (${value.sections.length})`}
        description="Numbered cards in page order. The short title appears in the “On This Page” list."
      >
        <ol className="space-y-3">
          {value.sections.map((s, i) => (
            <li key={s.anchor + i} className="rounded-lg border">
              <div className="flex items-center gap-2 p-3">
                <span className="w-7 shrink-0 text-sm font-semibold text-muted-foreground">{i + 1}.</span>
                <button
                  type="button"
                  className="min-w-0 flex-1 truncate text-left font-medium hover:underline"
                  aria-expanded={open === i}
                  onClick={() => setOpen(open === i ? null : i)}
                >
                  {s.heading || 'Untitled section'}
                </button>
                <RowActions
                  name={`section ${i + 1}`}
                  index={i}
                  count={value.sections.length}
                  onMove={(by) => {
                    onChange({ ...value, sections: move(value.sections, i, by) });
                    setOpen(null);
                  }}
                  onRemove={() => {
                    onChange({ ...value, sections: value.sections.filter((_, j) => j !== i) });
                    setOpen(null);
                  }}
                />
              </div>
              {open === i && (
                <div className="space-y-4 border-t p-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <TextField
                      label="Heading"
                      value={s.heading}
                      onChange={(heading) => setSection(i, { ...s, heading })}
                    />
                    <TextField
                      label="Short title (On This Page)"
                      value={s.toc}
                      onChange={(toc) => setSection(i, { ...s, toc })}
                    />
                  </div>
                  <RichTextEditor
                    label="Text"
                    value={s.html}
                    onChange={(html) => setSection(i, { ...s, html })}
                  />
                  <TitledTextList
                    label="Cards under the text (optional)"
                    itemName="Card"
                    value={s.cards}
                    onChange={(cards) => setSection(i, { ...s, cards })}
                    max={12}
                  />
                  <StringList
                    label="Chips under the text (optional)"
                    itemName="Chip"
                    value={s.chips}
                    onChange={(chips) => setSection(i, { ...s, chips })}
                    max={12}
                  />
                  <TextField
                    label="Anchor"
                    value={s.anchor}
                    onChange={(anchor) => setSection(i, { ...s, anchor })}
                    hint={`Links to this section use #${s.anchor || '…'}. Change it only if nothing links here.`}
                  />
                </div>
              )}
            </li>
          ))}
        </ol>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            const anchor = uniqueAnchor(
              slugify('new section'),
              value.sections.map((s) => s.anchor),
            );
            onChange({
              ...value,
              sections: [
                ...value.sections,
                { anchor, toc: 'New section', heading: 'New section', html: '<p></p>', cards: [], chips: [] },
              ],
            });
            setOpen(value.sections.length);
          }}
        >
          <Plus /> Add section
        </Button>
      </Section>

      <Section
        title="Help card"
        description="The card under the “On This Page” list. Leave the title and text empty to hide it."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Badge"
            value={side.badge}
            onChange={(badge) => onChange({ ...value, sideCard: { ...side, badge } })}
          />
          <TextField
            label="Title"
            value={side.title}
            onChange={(title) => onChange({ ...value, sideCard: { ...side, title } })}
          />
        </div>
        <RichTextEditor
          label="Text"
          inline
          value={side.html}
          onChange={(html) => onChange({ ...value, sideCard: { ...side, html } })}
        />
        <LinkList
          label="Buttons"
          value={side.actions}
          onChange={(actions) => onChange({ ...value, sideCard: { ...side, actions } })}
          max={2}
        />
      </Section>
    </>
  );
}

/* ------------------------------------------------------------------ refund policy */

function RefundForm({
  value,
  onChange,
}: {
  value: RefundPolicyContent;
  onChange: (v: RefundPolicyContent) => void;
}) {
  const set = <F extends keyof RefundPolicyContent>(field: F, v: RefundPolicyContent[F]) =>
    onChange({ ...value, [field]: v });
  const list = (field: 'eligible' | 'nonRefundable', title: string, itemName: string) => {
    const l = value[field];
    return (
      <Section title={title}>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Heading"
            value={l.heading}
            onChange={(heading) => set(field, { ...l, heading })}
          />
          <TextField
            label="Line under the heading"
            value={l.subline}
            onChange={(subline) => set(field, { ...l, subline })}
          />
        </div>
        <TitledTextList
          label="Points"
          itemName={itemName}
          value={l.items}
          onChange={(items) => set(field, { ...l, items })}
          max={10}
        />
      </Section>
    );
  };
  const t = value.timeline;
  return (
    <>
      <SeoFields value={value.seo} onChange={(seo) => set('seo', seo)} />
      <Section title="Top of the page">
        <TextField label="Badge" value={value.badge} onChange={(v) => set('badge', v)} />
        <TextField label="Heading" value={value.title} onChange={(v) => set('title', v)} />
        <TextField
          label="Introduction"
          multiline
          value={value.subtitle}
          onChange={(v) => set('subtitle', v)}
        />
        <LinkList
          label="Button"
          value={[value.headerAction]}
          onChange={(links) => links[0] && set('headerAction', links[0])}
          max={1}
        />
      </Section>
      <Section title="1. Registration fee">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Heading"
            value={value.scope.heading}
            onChange={(heading) => set('scope', { ...value.scope, heading })}
          />
          <TextField
            label="Line under the heading"
            value={value.scope.subline}
            onChange={(subline) => set('scope', { ...value.scope, subline })}
          />
        </div>
        <RichTextEditor
          label="Text"
          value={value.scope.html}
          onChange={(html) => set('scope', { ...value.scope, html })}
          hint="{fee} is replaced with the current technician registration fee."
        />
      </Section>
      {list('eligible', 'Refundable cases', 'Case')}
      {list('nonRefundable', 'Non-refundable cases', 'Case')}
      <Section title="2. Refund timeline">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Heading"
            value={t.heading}
            onChange={(heading) => set('timeline', { ...t, heading })}
          />
          <TextField
            label="Line under the heading"
            value={t.subline}
            onChange={(subline) => set('timeline', { ...t, subline })}
          />
        </div>
        {t.steps.map((step, i) => {
          const setStep = (patch: Partial<typeof step>) =>
            set('timeline', { ...t, steps: t.steps.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
          return (
            <div key={i} className="space-y-3 rounded-lg border p-3">
              <div className="flex items-end gap-2">
                <div className="grid flex-1 gap-3 sm:grid-cols-2">
                  <TextField
                    label={`Step ${i + 1} label`}
                    value={step.when}
                    onChange={(when) => setStep({ when })}
                  />
                  <TextField
                    label={`Step ${i + 1} title`}
                    value={step.title}
                    onChange={(title) => setStep({ title })}
                  />
                </div>
                <RowActions
                  name={`step ${i + 1}`}
                  index={i}
                  count={t.steps.length}
                  onMove={(by) => set('timeline', { ...t, steps: move(t.steps, i, by) })}
                  onRemove={() => set('timeline', { ...t, steps: t.steps.filter((_, j) => j !== i) })}
                />
              </div>
              <RichTextEditor
                label={`Step ${i + 1} text`}
                inline
                value={step.html}
                onChange={(html) => setStep({ html })}
              />
            </div>
          );
        })}
        {t.steps.length < 6 && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() =>
              set('timeline', { ...t, steps: [...t.steps, { when: '', title: 'New step', html: '' }] })
            }
          >
            <Plus /> Add step
          </Button>
        )}
      </Section>
      <Section title="Help strip" description="The highlighted strip at the end of the page.">
        <RichTextEditor
          label="Text"
          inline
          value={value.help.html}
          onChange={(html) => set('help', { ...value.help, html })}
        />
        <LinkList
          label="Button"
          value={[value.help.action]}
          onChange={(links) => links[0] && set('help', { ...value.help, action: links[0] })}
          max={1}
        />
      </Section>
    </>
  );
}

/* ------------------------------------------------------------------ blog */

function BlogForm({ value, onChange }: { value: BlogContent; onChange: (v: BlogContent) => void }) {
  const [open, setOpen] = useState<number | null>(null);
  const setPost = (i: number, p: BlogPostContent) =>
    onChange({ ...value, posts: value.posts.map((x, j) => (j === i ? p : x)) });
  const labels = new Map(value.categories.map((c) => [c.key, c.label]));
  const cta = value.cta;
  return (
    <>
      <SeoFields value={value.seo} onChange={(seo) => onChange({ ...value, seo })} />
      <Section title="Top of the page">
        <TextField
          label="Badge"
          value={value.eyebrow}
          onChange={(eyebrow) => onChange({ ...value, eyebrow })}
        />
        <TextField label="Heading" value={value.title} onChange={(title) => onChange({ ...value, title })} />
        <TextField
          label="Introduction"
          multiline
          value={value.intro}
          onChange={(intro) => onChange({ ...value, intro })}
        />
      </Section>

      <Section
        title="Categories"
        description="Filter buttons above the articles. The key is used by articles; keep it when renaming."
      >
        {value.categories.map((c, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
            <Input
              aria-label={`Category ${i + 1} name`}
              value={c.label}
              onChange={(e) =>
                onChange({
                  ...value,
                  categories: value.categories.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)),
                })
              }
            />
            <Input
              aria-label={`Category ${i + 1} key`}
              className="font-mono sm:max-w-48"
              value={c.key}
              onChange={(e) =>
                onChange({
                  ...value,
                  categories: value.categories.map((x, j) => (j === i ? { ...x, key: e.target.value } : x)),
                })
              }
            />
            <RowActions
              name={`category ${i + 1}`}
              index={i}
              count={value.categories.length}
              onMove={(by) => onChange({ ...value, categories: move(value.categories, i, by) })}
              onRemove={() => onChange({ ...value, categories: value.categories.filter((_, j) => j !== i) })}
            />
          </div>
        ))}
        {value.categories.length < 10 && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() =>
              onChange({
                ...value,
                categories: [
                  ...value.categories,
                  {
                    key: uniqueAnchor(
                      'new-category',
                      value.categories.map((c) => c.key),
                    ),
                    label: 'New category',
                  },
                ],
              })
            }
          >
            <Plus /> Add category
          </Button>
        )}
      </Section>

      <Section
        title={`Articles (${value.posts.length})`}
        description="Shown newest first in this order. The featured article is shown large at the top."
      >
        <ol className="space-y-3">
          {value.posts.map((p, i) => (
            <li key={p.slug + i} className="rounded-lg border">
              <div className="flex items-center gap-2 p-3">
                <button
                  type="button"
                  className="min-w-0 flex-1 truncate text-left font-medium hover:underline"
                  aria-expanded={open === i}
                  onClick={() => setOpen(open === i ? null : i)}
                >
                  {p.title || 'Untitled article'}
                </button>
                {p.featured && <Badge tone="warning">Featured</Badge>}
                <span className="hidden text-xs text-muted-foreground sm:inline">
                  {labels.get(p.category) ?? 'No category'}
                </span>
                <RowActions
                  name={`article ${i + 1}`}
                  index={i}
                  count={value.posts.length}
                  onMove={(by) => {
                    onChange({ ...value, posts: move(value.posts, i, by) });
                    setOpen(null);
                  }}
                  onRemove={() => {
                    onChange({ ...value, posts: value.posts.filter((_, j) => j !== i) });
                    setOpen(null);
                  }}
                />
              </div>
              {open === i && (
                <BlogPostFields post={p} value={value} index={i} onChange={onChange} setPost={setPost} />
              )}
            </li>
          ))}
        </ol>
        {value.posts.length < 60 && (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              onChange({
                ...value,
                posts: [
                  ...value.posts,
                  {
                    slug: uniqueAnchor(
                      'new-article',
                      value.posts.map((x) => x.slug),
                    ),
                    featured: false,
                    category: value.categories[0]?.key ?? '',
                    date: '',
                    readTime: '',
                    title: 'New article',
                    excerpt: 'Short summary shown on the card.',
                    image: '',
                    imageAlt: '',
                    html: '<p></p>',
                    tags: '',
                  },
                ],
              });
              setOpen(value.posts.length);
            }}
          >
            <Plus /> Add article
          </Button>
        )}
      </Section>

      <Section
        title="Call to action"
        description="The dark panel under the articles. Leave heading and text empty to hide it."
      >
        <TextField
          label="Badge"
          value={cta.badge}
          onChange={(badge) => onChange({ ...value, cta: { ...cta, badge } })}
        />
        <TextField
          label="Heading"
          value={cta.heading}
          onChange={(heading) => onChange({ ...value, cta: { ...cta, heading } })}
        />
        <TextField
          label="Text"
          multiline
          value={cta.text}
          onChange={(text) => onChange({ ...value, cta: { ...cta, text } })}
        />
        <LinkList
          label="Buttons"
          value={cta.actions}
          onChange={(actions) => onChange({ ...value, cta: { ...cta, actions } })}
          max={2}
        />
      </Section>
    </>
  );
}

function BlogPostFields({
  post,
  value,
  index,
  onChange,
  setPost,
}: {
  post: BlogPostContent;
  value: BlogContent;
  index: number;
  onChange: (v: BlogContent) => void;
  setPost: (i: number, p: BlogPostContent) => void;
}) {
  const set = (patch: Partial<BlogPostContent>) => setPost(index, { ...post, ...patch });
  const featuredId = useId();
  const categoryId = useId();
  return (
    <div className="space-y-4 border-t p-4">
      <TextField label="Title" value={post.title} onChange={(title) => set({ title })} />
      <TextField label="Summary" multiline value={post.excerpt} onChange={(excerpt) => set({ excerpt })} />
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor={categoryId}>Category</Label>
          <Select id={categoryId} value={post.category} onChange={(e) => set({ category: e.target.value })}>
            {value.categories.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
          </Select>
        </div>
        <TextField
          label="Date"
          value={post.date}
          onChange={(date) => set({ date })}
          hint="For example 12 Dec 2026."
        />
        <TextField label="Reading time" value={post.readTime} onChange={(readTime) => set({ readTime })} />
      </div>
      <div className="flex items-center gap-2">
        <Checkbox
          id={featuredId}
          checked={post.featured}
          onChange={(e) =>
            // Only one featured article: choosing this one clears the others.
            onChange({
              ...value,
              posts: value.posts.map((x, j) =>
                j === index
                  ? { ...x, featured: e.target.checked }
                  : e.target.checked
                    ? { ...x, featured: false }
                    : x,
              ),
            })
          }
        />
        <Label htmlFor={featuredId}>Feature this article at the top of the page</Label>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <ImageField
          label="Image"
          value={post.image}
          onChange={(image, alt) => set({ image, ...(alt ? { imageAlt: alt.slice(0, 160) } : {}) })}
        />
        <TextField
          label="Image description (alt text)"
          value={post.imageAlt}
          onChange={(imageAlt) => set({ imageAlt })}
        />
      </div>
      <RichTextEditor label="Article text" value={post.html} onChange={(html) => set({ html })} />
      <TextField
        label="Hashtags"
        value={post.tags ?? ''}
        onChange={(tags) => set({ tags })}
        hint="Shown under the article, separated by spaces, for example #FieldOps #GSTBilling."
      />
      <TextField
        label="Address"
        value={post.slug}
        onChange={(slug) => set({ slug })}
        hint={`Opens at /blog/${post.slug || '…'}. Change it only if nothing links here.`}
      />
    </div>
  );
}

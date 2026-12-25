import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useId } from 'react';
import { PAGE_TEXT_LIMITS, type PageTextContent, type PageTextValue } from '@bijliwala/contracts';
import { ImageField } from '@/components/cms/image-field';
import { Button } from '@/components/ui/button';
import { Checkbox, Input, Label, Select, Textarea } from '@/components/ui/primitives';
import { blankOf } from '@/features/cms/page-text';

/**
 * Form for a designed page's text (FR-CMS-04), built from the page's starting text: every field
 * there gets an input of its kind (text, number, switch, list or group). Lists can be reordered,
 * extended and shortened; groups keep their fields.
 */

/** Fields whose value must be one of a fixed set (such as the icon of a card), per page. */
export type PageTextChoices = Record<string, readonly string[]>;

const LABELS: Record<string, string> = {
  seo: 'Search engines',
  cta: 'Button',
  ctas: 'Buttons',
  href: 'Link',
  eyebrow: 'Small heading above',
  faqs: 'Questions and answers',
  q: 'Question',
  a: 'Answer',
  stats: 'Figures',
  img: 'Image',
  imgAlt: 'Image description (alt text)',
  keywords: 'Focus keywords',
};

/** "primaryCta" → "Primary cta"; "ctaHref" → "Cta link". */
export function fieldLabel(name: string): string {
  if (LABELS[name]) return LABELS[name];
  const words = name
    .replace(/Href$/, 'Link')
    .replace(/Alt$/, 'Description (alt text)')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Fields holding the address of a picture: `image`, `img`, `photo`, `smallPhoto`… (not `photoAlt`). */
const isImageField = (name: string) => /^(image|img|photo)$|(Image|Photo)$/.test(name);

const isGroup = (v: unknown): v is Record<string, PageTextValue> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);

/** What an entry of a list is called in its summary: its title, label or name, else "Entry n". */
function entryName(item: PageTextValue, i: number): string {
  if (isGroup(item)) {
    for (const k of ['title', 'label', 'name', 'q', 'heading', 'tag', 'value']) {
      const v = item[k];
      if (typeof v === 'string' && v.trim()) return v.replace(/\*\*/g, '');
    }
  }
  if (typeof item === 'string' && item.trim()) return item;
  return `Entry ${i + 1}`;
}

export const KEYWORDS_HINT =
  'Words people search for, separated by commas. Use them in the title, description and headings too: search engines mainly rank the words on the page.';

const move = <T,>(list: T[], i: number, by: number): T[] => {
  const next = [...list];
  const [it] = next.splice(i, 1);
  next.splice(i + by, 0, it as T);
  return next;
};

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

interface FieldProps {
  name: string;
  /** The starting value: decides the kind of input and the shape of new list entries. */
  template: PageTextValue;
  value: PageTextValue;
  /** `alt`: the alternative text that comes with a newly chosen picture. */
  onChange: (v: PageTextValue, alt?: string) => void;
  choices: PageTextChoices;
  label?: string;
}

function hintFor(name: string, template: PageTextValue): string | undefined {
  if (name === 'keywords') return KEYWORDS_HINT;
  if (name === 'href' || name.endsWith('Href'))
    return 'A site path such as /contact, a #section on this page, or a full https:// address.';
  if (typeof template === 'string' && template.includes('**'))
    return 'Wrap words in **double asterisks** to show them in the highlight colour.';
  if (typeof template === 'string' && /\n\s*\n/.test(template))
    return 'Leave a blank line between paragraphs.';
  return undefined;
}

function Field({ name, template, value, onChange, choices, label = fieldLabel(name) }: FieldProps) {
  const id = useId();
  if (Array.isArray(template))
    return (
      <ListField
        name={name}
        label={label}
        template={template}
        value={Array.isArray(value) ? value : template}
        onChange={onChange}
        choices={choices}
      />
    );
  if (isGroup(template))
    return (
      <fieldset className="space-y-4 rounded-lg border p-4">
        <legend className="px-1 text-sm font-semibold">{label}</legend>
        <GroupFields
          template={template}
          value={isGroup(value) ? value : template}
          onChange={onChange}
          choices={choices}
        />
      </fieldset>
    );
  if (typeof template === 'boolean')
    return (
      <div className="flex items-center gap-2">
        <Checkbox id={id} checked={value === true} onChange={(e) => onChange(e.target.checked)} />
        <Label htmlFor={id}>{label}</Label>
      </div>
    );
  if (typeof template === 'string' && isImageField(name))
    return <ImageField label={label} value={String(value)} original={template} onChange={onChange} />;
  const hint = hintFor(name, template);
  const options = choices[name];
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {options ? (
        <Select id={id} value={String(value)} onChange={(e) => onChange(e.target.value)}>
          {options.map((o) => (
            <option key={o} value={o}>
              {fieldLabel(o)}
            </option>
          ))}
        </Select>
      ) : typeof template === 'number' ? (
        <Input
          id={id}
          type="number"
          value={typeof value === 'number' ? value : ''}
          onChange={(e) => onChange(e.target.value === '' ? 0 : Number(e.target.value))}
        />
      ) : template.length > 90 || template.includes('\n') ? (
        <Textarea
          id={id}
          rows={Math.min(10, Math.max(3, Math.ceil(template.length / 90)))}
          maxLength={PAGE_TEXT_LIMITS.textLength}
          value={String(value)}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <Input
          id={id}
          maxLength={PAGE_TEXT_LIMITS.textLength}
          value={String(value)}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function GroupFields({
  template,
  value,
  onChange,
  choices,
}: {
  template: Record<string, PageTextValue>;
  value: Record<string, PageTextValue>;
  onChange: (v: Record<string, PageTextValue>) => void;
  choices: PageTextChoices;
}) {
  /** A new picture brings its alt text along; the original picture gets its original text back. */
  const altFor = (k: string, v: PageTextValue, alt: string | undefined) => {
    const altKey = `${k}Alt`;
    if (!isImageField(k) || !(altKey in template)) return {};
    if (v !== '' && v === template[k]) return { [altKey]: template[altKey] as PageTextValue };
    return alt ? { [altKey]: alt } : {};
  };
  return (
    <>
      {Object.entries(template).map(([k, t]) => (
        <Field
          key={k}
          name={k}
          template={t}
          value={k in value ? (value[k] as PageTextValue) : t}
          onChange={(v, alt) => onChange({ ...value, [k]: v, ...altFor(k, v, alt) })}
          choices={choices}
        />
      ))}
    </>
  );
}

/** A list's entries share the first one as template, so its pictures are nobody's "original". */
const withoutImages = (template: PageTextValue): PageTextValue =>
  isGroup(template)
    ? Object.fromEntries(Object.entries(template).map(([k, v]) => [k, isImageField(k) ? '' : v]))
    : template;

function ListField({
  name,
  label,
  template,
  value,
  onChange,
  choices,
}: {
  name: string;
  label: string;
  template: PageTextValue[];
  value: PageTextValue[];
  onChange: (v: PageTextValue[]) => void;
  choices: PageTextChoices;
}) {
  const first = template[0];
  if (first === undefined) return null;
  const itemName = fieldLabel(name).replace(/s$/, '').toLowerCase() || 'entry';
  const add = () => {
    const blank = blankOf(first);
    // A new entry of a fixed-choice field starts on the first choice rather than blank.
    if (isGroup(blank))
      for (const k of Object.keys(blank)) if (choices[k]?.[0] && blank[k] === '') blank[k] = choices[k][0];
    onChange([...value, blank]);
  };
  const actions = (i: number) => (
    <RowActions
      name={`${itemName} ${i + 1}`}
      index={i}
      count={value.length}
      onMove={(by) => onChange(move(value, i, by))}
      onRemove={() => onChange(value.filter((_, j) => j !== i))}
    />
  );
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold">{label}</legend>
      {typeof first === 'string' && !choices[name]
        ? value.map((item, i) => (
            <div key={i} className="flex items-center gap-2">
              <Input
                aria-label={`${fieldLabel(name)} ${i + 1}`}
                value={String(item)}
                maxLength={PAGE_TEXT_LIMITS.textLength}
                onChange={(e) => onChange(value.map((v, j) => (j === i ? e.target.value : v)))}
              />
              {actions(i)}
            </div>
          ))
        : value.map((item, i) => (
            <details key={i} className="rounded-lg border bg-muted/20">
              <summary className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm">
                <span className="min-w-0 flex-1 truncate font-medium">{entryName(item, i)}</span>
                {actions(i)}
              </summary>
              <div className="space-y-4 border-t p-4">
                <Field
                  name={name}
                  label={`${fieldLabel(name)} ${i + 1}`}
                  template={withoutImages(first)}
                  value={item}
                  onChange={(v) => onChange(value.map((x, j) => (j === i ? v : x)))}
                  choices={choices}
                />
              </div>
            </details>
          ))}
      {value.length < PAGE_TEXT_LIMITS.listItems && (
        <Button type="button" size="sm" variant="outline" onClick={add}>
          <Plus /> Add {itemName}
        </Button>
      )}
    </fieldset>
  );
}

/**
 * One collapsible card per section of the page (top-level field), in the page's order. The search
 * engine section is open; the rest open on click.
 */
export function PageTextForm({
  defaults,
  value,
  onChange,
  choices = {},
}: {
  defaults: PageTextContent;
  value: PageTextContent;
  onChange: (v: PageTextContent) => void;
  choices?: PageTextChoices;
}) {
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        The page keeps its design; change its words, images, links and lists here. Each section below matches
        a part of the page, top to bottom.
      </p>
      {Object.entries(defaults).map(([k, t], i) => (
        <details key={k} open={i === 0} className="rounded-xl border bg-card shadow-sm">
          <summary className="cursor-pointer px-5 py-4 text-base font-semibold">{fieldLabel(k)}</summary>
          <div className="space-y-4 border-t px-5 py-5">
            {isGroup(t) ? (
              <GroupFields
                template={t}
                value={isGroup(value[k]) ? (value[k] as Record<string, PageTextValue>) : t}
                onChange={(v) => onChange({ ...value, [k]: v })}
                choices={choices}
              />
            ) : (
              <Field
                name={k}
                template={t}
                value={k in value ? (value[k] as PageTextValue) : t}
                onChange={(v) => onChange({ ...value, [k]: v })}
                choices={choices}
              />
            )}
          </div>
        </details>
      ))}
    </div>
  );
}

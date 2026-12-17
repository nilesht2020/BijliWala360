import { Bold, Code, Italic, Link2, List, ListOrdered, Unlink } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { isSafeHref, sanitizeRichText } from '@bijliwala/contracts';
import { Button } from '@/components/ui/button';
import { Input, Label, Textarea } from '@/components/ui/primitives';
import { cn } from '@/lib/utils';

/**
 * Small visual editor for CMS rich text: bold, italic, lists and links, with an HTML view. The value
 * is cleaned with the same allowlist the API uses, so what admins see is what the site shows.
 * `inline` fields (intros, notices) are a single paragraph: Enter does nothing and lists are hidden.
 */
export function RichTextEditor({
  label,
  value,
  onChange,
  inline = false,
  hint,
}: {
  label: string;
  value: string;
  onChange: (html: string) => void;
  inline?: boolean;
  hint?: ReactNode;
}) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  const savedRange = useRef<Range | null>(null);
  const [mode, setMode] = useState<'visual' | 'html'>('visual');
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkHref, setLinkHref] = useState('');
  const [linkError, setLinkError] = useState('');

  // Show outside changes (load, reset, HTML view) without moving the caret while typing.
  useEffect(() => {
    const el = ref.current;
    if (!el || mode !== 'visual') return;
    if (el.innerHTML !== value) el.innerHTML = sanitizeRichText(value);
  }, [value, mode]);

  const emit = () => {
    const el = ref.current;
    if (el) onChange(el.innerHTML === '<br>' ? '' : el.innerHTML);
  };

  const run = (command: string, arg?: string) => {
    ref.current?.focus();
    // Browsers still support execCommand for contenteditable; it keeps undo history working.
    document.execCommand(command, false, arg);
    emit();
  };

  const saveSelection = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && ref.current?.contains(sel.anchorNode)) {
      savedRange.current = sel.getRangeAt(0).cloneRange();
    }
  };

  const applyLink = () => {
    const href = linkHref.trim();
    if (!isSafeHref(href)) {
      setLinkError('Use a link starting with /, https://, mailto: or tel:');
      return;
    }
    ref.current?.focus();
    const sel = window.getSelection();
    if (savedRange.current && sel) {
      sel.removeAllRanges();
      sel.addRange(savedRange.current);
    }
    run('createLink', href);
    setLinkOpen(false);
    setLinkHref('');
    setLinkError('');
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (inline && e.key === 'Enter') e.preventDefault();
  };

  const tool = (title: string, icon: ReactNode, onClick: () => void) => (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      className="size-8"
      aria-label={title}
      title={title}
      disabled={mode === 'html'}
      // Keep the text selection in the editor when a toolbar button is pressed.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {icon}
    </Button>
  );

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} onClick={() => ref.current?.focus()}>
        {label}
      </Label>
      <div className="rounded-md border focus-within:ring-2 focus-within:ring-ring">
        <div className="flex flex-wrap items-center gap-0.5 border-b bg-muted/40 px-1 py-0.5">
          {tool('Bold', <Bold />, () => run('bold'))}
          {tool('Italic', <Italic />, () => run('italic'))}
          {!inline && tool('Bulleted list', <List />, () => run('insertUnorderedList'))}
          {!inline && tool('Numbered list', <ListOrdered />, () => run('insertOrderedList'))}
          {tool('Add link', <Link2 />, () => {
            saveSelection();
            setLinkOpen(true);
          })}
          {tool('Remove link', <Unlink />, () => run('unlink'))}
          <Button
            type="button"
            size="sm"
            variant={mode === 'html' ? 'secondary' : 'ghost'}
            className="ml-auto h-8"
            aria-pressed={mode === 'html'}
            onClick={() => setMode(mode === 'html' ? 'visual' : 'html')}
          >
            <Code /> HTML
          </Button>
        </div>
        {linkOpen && (
          <div className="flex flex-wrap items-start gap-2 border-b p-2">
            <div className="min-w-56 flex-1">
              <Input
                aria-label="Link address"
                placeholder="/contact or https://…"
                value={linkHref}
                autoFocus
                onChange={(e) => setLinkHref(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    applyLink();
                  }
                }}
              />
              {linkError && <p className="mt-1 text-xs text-destructive">{linkError}</p>}
            </div>
            <Button type="button" size="sm" onClick={applyLink}>
              Apply
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setLinkOpen(false)}>
              Cancel
            </Button>
          </div>
        )}
        {mode === 'visual' ? (
          <div
            id={id}
            ref={ref}
            role="textbox"
            aria-multiline={!inline}
            tabIndex={0}
            contentEditable
            suppressContentEditableWarning
            className={cn(
              'cms-prose px-3 py-2 text-sm outline-none [&_a]:text-primary',
              inline ? 'min-h-10' : 'min-h-28',
            )}
            onFocus={() => document.execCommand('defaultParagraphSeparator', false, 'p')}
            onInput={emit}
            onBlur={emit}
            onKeyDown={onKeyDown}
          />
        ) : (
          <Textarea
            id={id}
            className="min-h-28 rounded-none border-0 font-mono text-xs focus-visible:ring-0"
            value={value}
            onChange={(e) => onChange(e.target.value)}
          />
        )}
      </div>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

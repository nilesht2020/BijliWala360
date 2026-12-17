import type { MouseEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { sanitizeRichText } from '@bijliwala/contracts';

/**
 * Admin-edited rich text. Cleaned by the API on save and again here, so a bad row can never inject
 * markup. Clicks on site paths (`/contact`) use the router instead of reloading the page.
 */
export function RichHtml({
  html,
  className,
  as: Tag = 'div',
  transform,
}: {
  html: string;
  className?: string;
  as?: 'div' | 'span';
  /** Runs on the cleaned markup, for markup the page adds itself (heading anchors). */
  transform?: (clean: string) => string;
}) {
  const navigate = useNavigate();
  const onClick = (e: MouseEvent<HTMLElement>) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const link = (e.target as HTMLElement).closest('a');
    const href = link?.getAttribute('href');
    if (!href || !href.startsWith('/') || href.startsWith('//')) return;
    e.preventDefault();
    navigate(href);
  };
  return (
    // The handler only forwards clicks on the links inside, which stay keyboard-reachable.
    <Tag
      className={className}
      onClick={onClick}
      dangerouslySetInnerHTML={{
        __html: transform ? transform(sanitizeRichText(html)) : sanitizeRichText(html),
      }}
    />
  );
}

/** `**bold**` in short plain-text fields (announcement bar) as <strong>. */
export function withBold(text: string) {
  return text.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part));
}

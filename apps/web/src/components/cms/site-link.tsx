import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

/** Internal paths use the router; anything else (https, mailto, tel) is a plain link. */
export function SiteLink({
  href,
  className,
  children,
  onClick,
  'aria-label': ariaLabel,
}: {
  href: string;
  className?: string;
  children: ReactNode;
  onClick?: () => void;
  'aria-label'?: string;
}) {
  if (href.startsWith('/') && !href.startsWith('//'))
    return (
      <Link to={href} className={className} onClick={onClick} aria-label={ariaLabel}>
        {children}
      </Link>
    );
  const external = /^https?:/i.test(href);
  return (
    <a
      href={href}
      className={className}
      onClick={onClick}
      aria-label={ariaLabel}
      {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
    >
      {children}
    </a>
  );
}

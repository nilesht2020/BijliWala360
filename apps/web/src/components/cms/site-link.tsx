import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

/** Internal paths use the router; anything else (https, mailto, tel) is a plain link. */
export function SiteLink({
  href,
  className,
  children,
  onClick,
}: {
  href: string;
  className?: string;
  children: ReactNode;
  onClick?: () => void;
}) {
  if (href.startsWith('/') && !href.startsWith('//'))
    return (
      <Link to={href} className={className} onClick={onClick}>
        {children}
      </Link>
    );
  const external = /^https?:/i.test(href);
  return (
    <a
      href={href}
      className={className}
      onClick={onClick}
      {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
    >
      {children}
    </a>
  );
}

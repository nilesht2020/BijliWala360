import { ImageOff } from 'lucide-react';
import { useState } from 'react';
import type { AdNativeContent, SupportedAdType } from '@bijliwala/contracts';
import { cn } from '@/lib/utils';

export interface AdCreativeProps {
  adType: SupportedAdType;
  image: { url: string; altText: string; width: number; height: number };
  native?: AdNativeContent;
  callToAction?: string;
  /** Box reserved for the slot (CSS px). The creative scales down to the available width. */
  size: { width: number; height: number };
  /** When set, the creative is a link (public site: the signed click redirect). */
  href?: string;
  /** Called instead of showing the broken-image placeholder (the public slot hides itself). */
  onImageError?: () => void;
  onImageLoad?: () => void;
  /** Receives the outer element (the public slot watches whether it is on screen). */
  rootRef?: (el: HTMLElement | null) => void;
  className?: string;
}

/**
 * Renders one ad exactly as visitors see it. Used by the admin preview and by the public
 * <Advertisement> slot, so the preview never drifts from the live rendering.
 * The box keeps the slot's aspect ratio before the image loads (no layout shift).
 */
export function AdCreative({
  adType,
  image,
  native,
  callToAction,
  size,
  href,
  onImageError,
  onImageLoad,
  rootRef,
  className,
}: AdCreativeProps) {
  const [broken, setBroken] = useState(false);
  const Wrapper = href ? 'a' : 'div';
  const linkProps = href ? { href, target: '_blank', rel: 'sponsored noopener noreferrer' } : {};

  const img = broken ? (
    <div className="flex size-full items-center justify-center bg-muted text-muted-foreground">
      <ImageOff className="size-6" aria-label="Image unavailable" />
    </div>
  ) : (
    <img
      src={image.url}
      alt={image.altText}
      width={image.width}
      height={image.height}
      loading="lazy"
      decoding="async"
      onLoad={onImageLoad}
      onError={() => (onImageError ? onImageError() : setBroken(true))}
      className="size-full object-contain"
    />
  );

  if (adType === 'NATIVE' && native) {
    return (
      <Wrapper
        ref={rootRef}
        {...linkProps}
        className={cn(
          'group flex w-full overflow-hidden rounded-xl border bg-card text-left shadow-sm transition-shadow hover:shadow-md',
          size.width >= 480 ? 'flex-row' : 'flex-col',
          className,
        )}
        style={{ maxWidth: size.width }}
        data-ad-type="NATIVE"
      >
        <div
          className={cn('shrink-0 bg-muted', size.width >= 480 ? 'w-2/5' : 'w-full')}
          style={{ aspectRatio: `${image.width} / ${image.height}` }}
        >
          {img}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5 p-4">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Sponsored
          </span>
          <p className="font-semibold leading-snug">{native.headline}</p>
          <p className="line-clamp-3 text-sm text-muted-foreground">{native.body}</p>
          <span className="mt-auto inline-flex w-fit rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground group-hover:bg-primary/90">
            {native.ctaLabel}
          </span>
        </div>
      </Wrapper>
    );
  }

  return (
    <Wrapper
      ref={rootRef}
      {...linkProps}
      className={cn('relative block w-full overflow-hidden rounded-lg bg-muted', className)}
      style={{ maxWidth: size.width, aspectRatio: `${size.width} / ${size.height}` }}
      data-ad-type="IMAGE_BANNER"
      {...(callToAction ? { 'aria-label': `${image.altText} – ${callToAction}` } : {})}
    >
      {img}
      <span className="absolute right-1 top-1 rounded bg-background/80 px-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        Ad
      </span>
    </Wrapper>
  );
}

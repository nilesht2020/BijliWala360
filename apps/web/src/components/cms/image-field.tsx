import { ImagePlus } from 'lucide-react';
import { useId, useState } from 'react';
import { MediaLibrary } from '@/components/cms/media-library';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

/** Pictures shipped with the site (public/images), offered next to the uploaded ones. */
const SITE_IMAGES = [
  '/images/hero/electrical-panel.webp',
  '/images/hero/hvac-technician.webp',
  '/images/hero/industrial-crew.webp',
  '/images/hero/carpentry-tools.webp',
  '/images/hero/security-guard.webp',
  '/images/services/electrical.webp',
  '/images/services/plumbing.webp',
  '/images/services/hvac.webp',
  '/images/services/carpentry.webp',
  '/images/services/housekeeping.webp',
  '/images/services/security.webp',
  '/images/industries/manufacturing.webp',
  '/images/industries/commercial.webp',
  '/images/industries/construction.webp',
  '/images/industries/retail-warehousing.webp',
  '/images/industries/healthcare.webp',
  '/images/industries/hospitality.webp',
  '/images/blog/preventive-amc.webp',
  '/images/blog/billing-compliance.webp',
];

const nameOf = (path: string) => (path.split('/').pop() ?? path).replace(/\.\w+$/, '').replace(/-/g, ' ');

/**
 * Chooses a website picture and gives back its address: upload a new one, or pick from Media or the
 * pictures that come with the site. `original` adds a way back to the picture the design came with.
 */
export function ImageField({
  label,
  hint,
  value,
  original,
  onChange,
}: {
  label: string;
  hint?: string;
  value: string;
  original?: string;
  /** `alt` is the uploaded image's own alternative text, when it has one. */
  onChange: (address: string, alt?: string) => void;
}) {
  const labelId = useId();
  const [open, setOpen] = useState(false);
  const pick = (address: string, alt?: string) => {
    onChange(address, alt);
    setOpen(false);
  };
  return (
    <div role="group" aria-labelledby={labelId} className="space-y-1.5">
      <p id={labelId} className="text-sm font-medium">
        {label}
      </p>
      <div className="flex items-center gap-3">
        {value ? (
          <img src={value} alt={`Current: ${label}`} className="h-20 w-32 rounded-lg border object-cover" />
        ) : (
          <div className="flex h-20 w-32 items-center justify-center rounded-lg border border-dashed text-muted-foreground">
            <ImagePlus className="size-5" aria-hidden />
          </div>
        )}
        <div className="flex flex-col items-start gap-1">
          <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}>
            {value ? 'Change image' : 'Choose image'}
          </Button>
          {original && value !== original && (
            <Button type="button" size="sm" variant="ghost" onClick={() => onChange(original)}>
              Use original image
            </Button>
          )}
        </div>
      </div>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Choose an image</DialogTitle>
            <DialogDescription>
              Upload a new picture or choose one below. The website changes when you save.
            </DialogDescription>
          </DialogHeader>
          <MediaLibrary onPick={(m) => m.url && pick(m.url, m.alt)} />
          <h3 className="text-sm font-semibold">Pictures that come with the site</h3>
          <ul className="grid grid-cols-3 gap-3 sm:grid-cols-5" aria-label="Site pictures">
            {SITE_IMAGES.map((src) => (
              <li key={src}>
                <button
                  type="button"
                  onClick={() => pick(src)}
                  className="block w-full overflow-hidden rounded-lg border hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <img
                    src={src}
                    alt={`Use ${nameOf(src)}`}
                    loading="lazy"
                    className="aspect-video w-full object-cover"
                  />
                </button>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </div>
  );
}

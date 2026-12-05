import { QrCode, Star } from 'lucide-react';
import { useState } from 'react';
import type { AssignmentView } from '@bijliwala/contracts';
import { useCan } from '@/app/auth';
import { PageHeader } from '@/components/layout/page-parts';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label, Select, Textarea } from '@/components/ui/primitives';
import { ActionError } from '@/features/allocation/components';
import { useMySites } from '@/features/demand/api';
import { useRate } from '@/features/execution/api';
import { DailyOpsBoard, SiteQrDialog } from '@/features/execution/components';
import { cn } from '@/lib/utils';

/** Client daily operations (FR-PRJ-04) with the site attendance QR for supervisors. */
export function OperationsPage() {
  const canReview = useCan('attendance.review');
  const sites = useMySites();
  const [siteId, setSiteId] = useState('');
  const site = sites.data?.find((s) => s.id === siteId);
  return (
    <>
      <PageHeader
        title="Daily operations"
        description="Who is on site today. Confirm attendance or dispute it; disputes open a complaint."
        actions={
          canReview && (sites.data?.length ?? 0) > 0 ? (
            <div className="flex items-center gap-2">
              <Select
                aria-label="Site for QR"
                value={siteId}
                onChange={(e) => setSiteId(e.target.value)}
                className="w-48"
              >
                <option value="">Show site QR…</option>
                {sites.data?.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
              <QrCode className="size-5 text-muted-foreground" aria-hidden />
            </div>
          ) : null
        }
      />
      <DailyOpsBoard canReview={canReview} />
      {site && (
        <SiteQrDialog siteId={site.id} siteName={site.name} open onOpenChange={(o) => !o && setSiteId('')} />
      )}
    </>
  );
}

/** Rating prompt for a completed assignment (FR-PERF-01). */
export function RateDialog({
  a,
  open,
  onOpenChange,
}: {
  a: AssignmentView;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const rate = useRate();
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Rate {a.assignee.name}</DialogTitle>
        </DialogHeader>
        <ActionError error={rate.error} />
        <div className="flex gap-1" role="radiogroup" aria-label="Stars">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              role="radio"
              aria-checked={stars === n}
              aria-label={`${n} star${n > 1 ? 's' : ''}`}
              onClick={() => setStars(n)}
              className="p-1"
            >
              <Star
                className={cn('size-8', n <= stars ? 'fill-warning text-warning' : 'text-muted-foreground')}
                aria-hidden
              />
            </button>
          ))}
        </div>
        <Label htmlFor="rate-comment">Comment (optional)</Label>
        <Textarea id="rate-comment" rows={3} value={comment} onChange={(e) => setComment(e.target.value)} />
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Later
          </Button>
          <Button
            disabled={stars === 0}
            loading={rate.isPending}
            onClick={() =>
              rate
                .mutateAsync({
                  assignmentId: a.id,
                  input: { stars, ...(comment.trim() ? { comment: comment.trim() } : {}) },
                })
                .then(() => onOpenChange(false))
                .catch(() => undefined)
            }
          >
            Submit rating
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

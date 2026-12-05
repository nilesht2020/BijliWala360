import type { AdvCampaignAction, AdvCampaignStatus } from '@bijliwala/contracts';
import { DomainError } from '../../../core/errors/domain-error';

/**
 * Advertiser campaign state machine (FR-CAMP-04):
 *
 *   DRAFT / CHANGES_REQUIRED --submit--> SUBMITTED --start_review--> UNDER_REVIEW
 *   SUBMITTED / UNDER_REVIEW --approve--> APPROVED (days reserved, payment due)
 *                            --request_changes--> CHANGES_REQUIRED
 *   SUBMITTED / UNDER_REVIEW / CHANGES_REQUIRED / APPROVED / PAYMENT_PENDING --reject--> REJECTED
 *   APPROVED --start_payment--> PAYMENT_PENDING
 *   APPROVED / PAYMENT_PENDING --paid--> SCHEDULED (or ACTIVE when the start date has come)
 *   APPROVED / PAYMENT_PENDING --lapse (payment window passed)--> EXPIRED
 *   SCHEDULED --go_live--> ACTIVE
 *   SCHEDULED / ACTIVE --pause--> PAUSED --resume--> SCHEDULED or ACTIVE
 *   SCHEDULED / ACTIVE / PAUSED --stop / expire--> EXPIRED
 *   ACTIVE / PAUSED --exhaust--> BUDGET_EXHAUSTED
 */
export type AdvEvent =
  | AdvCampaignAction
  | 'start_payment'
  | 'paid'
  | 'lapse'
  | 'go_live'
  | 'expire'
  | 'exhaust';

const FROM: Record<AdvEvent, readonly AdvCampaignStatus[]> = {
  submit: ['DRAFT', 'CHANGES_REQUIRED'],
  start_review: ['SUBMITTED'],
  approve: ['SUBMITTED', 'UNDER_REVIEW'],
  request_changes: ['SUBMITTED', 'UNDER_REVIEW'],
  reject: ['SUBMITTED', 'UNDER_REVIEW', 'CHANGES_REQUIRED', 'APPROVED', 'PAYMENT_PENDING'],
  start_payment: ['APPROVED', 'PAYMENT_PENDING'],
  paid: ['APPROVED', 'PAYMENT_PENDING'],
  lapse: ['APPROVED', 'PAYMENT_PENDING'],
  go_live: ['SCHEDULED'],
  pause: ['SCHEDULED', 'ACTIVE'],
  resume: ['PAUSED'],
  stop: ['SCHEDULED', 'ACTIVE', 'PAUSED'],
  expire: ['SCHEDULED', 'ACTIVE', 'PAUSED'],
  exhaust: ['ACTIVE', 'PAUSED'],
};

const LABEL: Partial<Record<AdvEvent, string>> = {
  submit: 'submitted',
  start_review: 'taken into review',
  approve: 'approved',
  request_changes: 'sent back for changes',
  reject: 'rejected',
  start_payment: 'paid for',
  pause: 'paused',
  resume: 'resumed',
  stop: 'stopped',
};

/**
 * Next status, or INVALID_STATE_TRANSITION. `today` is the IST date (YYYY-MM-DD). `wentLive` is true
 * once the campaign has been ACTIVE, so resuming it goes straight back to ACTIVE.
 */
export function advTransition(
  from: AdvCampaignStatus,
  event: AdvEvent,
  dates: { startDate: string; today: string; wentLive?: boolean },
): AdvCampaignStatus {
  if (!FROM[event].includes(from))
    throw new DomainError(
      'INVALID_STATE_TRANSITION',
      `A campaign that is ${from.toLowerCase().replace(/_/g, ' ')} cannot be ${LABEL[event] ?? event}.`,
    );
  switch (event) {
    case 'submit':
      return 'SUBMITTED';
    case 'start_review':
      return 'UNDER_REVIEW';
    case 'approve':
      return 'APPROVED';
    case 'request_changes':
      return 'CHANGES_REQUIRED';
    case 'reject':
      return 'REJECTED';
    case 'start_payment':
      return 'PAYMENT_PENDING';
    case 'resume':
      if (dates.wentLive) return 'ACTIVE';
      return dates.startDate <= dates.today ? 'ACTIVE' : 'SCHEDULED';
    case 'paid':
      return dates.startDate <= dates.today ? 'ACTIVE' : 'SCHEDULED';
    case 'go_live':
      return 'ACTIVE';
    case 'pause':
      return 'PAUSED';
    case 'lapse':
    case 'stop':
    case 'expire':
      return 'EXPIRED';
    case 'exhaust':
      return 'BUDGET_EXHAUSTED';
  }
}

/** Every calendar day from `from` to `to` inclusive (YYYY-MM-DD). */
export function datesBetween(from: string, to: string): string[] {
  const out: string[] = [];
  const d = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  while (d.getTime() <= end.getTime() && out.length < 400) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

/** Free bookings on a day: none once an exclusive booking holds it; an exclusive booking needs an empty day. */
export function freeOn(
  day: { reserved: number; exclusive: boolean } | undefined,
  capacity: number,
  exclusive: boolean,
): number {
  const reserved = day?.reserved ?? 0;
  if (day?.exclusive) return 0;
  if (exclusive) return reserved === 0 && capacity > 0 ? 1 : 0;
  return Math.max(0, capacity - reserved);
}

/** CGST+SGST within the supplier's state, IGST across states; the halves differ by at most a paisa. */
export function splitGst(
  gstPaise: number,
  supplierStateCode: string,
  placeOfSupply: string,
): { supplyType: 'INTRA' | 'INTER'; cgstPaise: number; sgstPaise: number; igstPaise: number } {
  if (supplierStateCode === placeOfSupply) {
    const cgstPaise = Math.floor(gstPaise / 2);
    return { supplyType: 'INTRA', cgstPaise, sgstPaise: gstPaise - cgstPaise, igstPaise: 0 };
  }
  return { supplyType: 'INTER', cgstPaise: 0, sgstPaise: 0, igstPaise: gstPaise };
}

/** Splits a refund into the revenue and GST parts in the proportion they were charged. */
export function refundSplit(
  amountPaise: number,
  charged: { subtotalPaise: number; gstPaise: number },
): { revenuePaise: number; gstPaise: number } {
  const total = charged.subtotalPaise + charged.gstPaise;
  if (total <= 0) return { revenuePaise: amountPaise, gstPaise: 0 };
  const gstPaise = Math.round((amountPaise * charged.gstPaise) / total);
  return { revenuePaise: amountPaise - gstPaise, gstPaise };
}

/** Advertiser account status changes (FR-ADV-02). */
export function advertiserNextStatus(
  from: 'PENDING' | 'APPROVED' | 'ACTIVE' | 'REJECTED' | 'SUSPENDED',
  action: 'approve' | 'reject' | 'suspend' | 'reactivate',
): 'APPROVED' | 'REJECTED' | 'SUSPENDED' {
  if (action === 'approve' && from === 'PENDING') return 'APPROVED';
  if (action === 'reject' && from === 'PENDING') return 'REJECTED';
  if (action === 'suspend' && (from === 'APPROVED' || from === 'ACTIVE')) return 'SUSPENDED';
  if (action === 'reactivate' && from === 'SUSPENDED') return 'APPROVED';
  throw new DomainError(
    'INVALID_STATE_TRANSITION',
    `An advertiser that is ${from.toLowerCase()} cannot be ${
      action === 'reactivate' ? 'reactivated' : action === 'approve' ? 'approved' : `${action}ed`
    }.`,
  );
}

import { DomainError } from '../../../core/errors/domain-error';
import { advertiserNextStatus, advTransition, datesBetween, freeOn, refundSplit, splitGst } from './domain';

describe('advertiser campaign state machine (FR-CAMP-04)', () => {
  const dates = { startDate: '2026-12-10', today: '2026-12-05' };

  it('walks the review and payment path', () => {
    expect(advTransition('DRAFT', 'submit', dates)).toBe('SUBMITTED');
    expect(advTransition('SUBMITTED', 'start_review', dates)).toBe('UNDER_REVIEW');
    expect(advTransition('UNDER_REVIEW', 'request_changes', dates)).toBe('CHANGES_REQUIRED');
    expect(advTransition('CHANGES_REQUIRED', 'submit', dates)).toBe('SUBMITTED');
    expect(advTransition('SUBMITTED', 'approve', dates)).toBe('APPROVED');
    expect(advTransition('APPROVED', 'start_payment', dates)).toBe('PAYMENT_PENDING');
    expect(advTransition('PAYMENT_PENDING', 'lapse', dates)).toBe('EXPIRED');
  });

  it('schedules a future campaign when paid and runs one that has started', () => {
    expect(advTransition('PAYMENT_PENDING', 'paid', dates)).toBe('SCHEDULED');
    expect(advTransition('PAYMENT_PENDING', 'paid', { ...dates, today: '2026-12-10' })).toBe('ACTIVE');
    expect(advTransition('SCHEDULED', 'go_live', dates)).toBe('ACTIVE');
  });

  it('resumes to ACTIVE once the campaign has been live, otherwise by date', () => {
    expect(advTransition('PAUSED', 'resume', dates)).toBe('SCHEDULED');
    expect(advTransition('PAUSED', 'resume', { ...dates, wentLive: true })).toBe('ACTIVE');
    expect(advTransition('PAUSED', 'resume', { ...dates, today: '2026-12-11' })).toBe('ACTIVE');
  });

  it('refuses transitions from the wrong status', () => {
    expect(() => advTransition('DRAFT', 'approve', dates)).toThrow(DomainError);
    expect(() => advTransition('ACTIVE', 'submit', dates)).toThrow(DomainError);
    expect(() => advTransition('EXPIRED', 'resume', dates)).toThrow(DomainError);
    expect(() => advTransition('SCHEDULED', 'exhaust', dates)).toThrow(DomainError);
  });
});

describe('inventory helpers (FR-ADS-01..03)', () => {
  it('lists every day of a range', () => {
    expect(datesBetween('2026-12-30', '2027-01-02')).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ]);
  });

  it('counts free bookings, with exclusive bookings needing an empty day', () => {
    expect(freeOn(undefined, 3, false)).toBe(3);
    expect(freeOn({ reserved: 2, exclusive: false }, 3, false)).toBe(1);
    expect(freeOn({ reserved: 1, exclusive: true }, 3, false)).toBe(0);
    expect(freeOn({ reserved: 1, exclusive: false }, 3, true)).toBe(0);
    expect(freeOn(undefined, 0, true)).toBe(0);
  });
});

describe('GST and refunds', () => {
  it('splits GST into CGST+SGST within the state and IGST across states', () => {
    expect(splitGst(27_001, '27', '27')).toEqual({
      supplyType: 'INTRA',
      cgstPaise: 13_500,
      sgstPaise: 13_501,
      igstPaise: 0,
    });
    expect(splitGst(27_000, '27', '29')).toEqual({
      supplyType: 'INTER',
      cgstPaise: 0,
      sgstPaise: 0,
      igstPaise: 27_000,
    });
  });

  it('refunds revenue and GST in the charged proportion', () => {
    expect(refundSplit(118_000, { subtotalPaise: 100_000, gstPaise: 18_000 })).toEqual({
      revenuePaise: 100_000,
      gstPaise: 18_000,
    });
    expect(refundSplit(59_000, { subtotalPaise: 100_000, gstPaise: 18_000 })).toEqual({
      revenuePaise: 50_000,
      gstPaise: 9_000,
    });
  });
});

describe('advertiser account status (FR-ADV-02)', () => {
  it('approves, rejects, suspends and reactivates only from the right status', () => {
    expect(advertiserNextStatus('PENDING', 'approve')).toBe('APPROVED');
    expect(advertiserNextStatus('PENDING', 'reject')).toBe('REJECTED');
    expect(advertiserNextStatus('ACTIVE', 'suspend')).toBe('SUSPENDED');
    expect(advertiserNextStatus('SUSPENDED', 'reactivate')).toBe('APPROVED');
    expect(() => advertiserNextStatus('APPROVED', 'approve')).toThrow(DomainError);
    expect(() => advertiserNextStatus('REJECTED', 'approve')).toThrow(DomainError);
  });
});

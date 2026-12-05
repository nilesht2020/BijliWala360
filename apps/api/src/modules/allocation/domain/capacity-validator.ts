import type { BlockingCode, LineValidation, WarningCode } from '@bijliwala/contracts';

/**
 * Facts the service gathers for one proposal line. The validator only applies the rules, so the
 * rules can be tested without a database (FR-ALC-04, FR-ALC-05).
 */
export interface LineFacts {
  lineId: string;
  positionId: string;
  invitationId: string;
  personId: string;
  /** Vendor lines only: the vendor invitation's places are counted per invitation. */
  isVendorLine: boolean;
  /** (a) why the person is no longer eligible (status, documents, skill, blocked by the company). */
  eligibilityProblems: string[];
  /** Vendor lines: the named worker does not belong to the vendor or is not active. */
  workerProblem?: string;
  /** (b) overlapping commitments held or confirmed elsewhere. */
  conflicts: string[];
  /** (e) the person already has an active assignment on this job. */
  alreadyAssignedInJob: boolean;
  /** (f) the source response. */
  response: { interested: boolean; closedReason?: string };
  fullPeriod: boolean;
  ratingAvg: number;
  ratingCount: number;
  /** Added to the match run through an override (FR-MAT-05). */
  overridden: boolean;
  acknowledged: string[];
}

export interface CapacityFacts {
  /** Places this proposal may still use per position (own holds included when pending). */
  positionRemaining: Map<string, number>;
  /** Vendor invitations: offered − reserved − confirmed (own holds included when pending). */
  vendorRemaining: Map<string, number>;
}

export interface ValidatorOptions {
  lowRatingThreshold: number;
  /** Replacement proposals reuse the replaced person's confirmed place: no position capacity check. */
  skipPositionCapacity?: boolean;
}

export function validateProposal(
  lines: LineFacts[],
  capacity: CapacityFacts,
  opts: ValidatorOptions,
): Map<string, LineValidation> {
  const result = new Map<string, LineValidation>();
  const usedPositions = new Map<string, number>();
  const usedVendor = new Map<string, number>();
  const seenPersons = new Set<string>();

  for (const line of lines) {
    const blocking: LineValidation['blocking'] = [];
    const block = (code: BlockingCode, message: string) => blocking.push({ code, message });

    // (a) eligibility
    for (const p of line.eligibilityProblems) block('PROVIDER_NOT_ELIGIBLE', p);
    if (line.workerProblem) block('WORKER_NOT_ELIGIBLE', line.workerProblem);
    // (b) commitments
    for (const c of line.conflicts) block('COMMITMENT_CONFLICT', `Already committed: ${c}`);
    // (c) vendor offered headcount
    if (line.isVendorLine) {
      const used = (usedVendor.get(line.invitationId) ?? 0) + 1;
      usedVendor.set(line.invitationId, used);
      const remaining = capacity.vendorRemaining.get(line.invitationId) ?? 0;
      if (used > remaining)
        block(
          'VENDOR_HEADCOUNT_EXCEEDED',
          `The vendor offered ${remaining} more worker(s) for this position; this line would be number ${used}.`,
        );
    }
    // (d) position capacity
    if (!opts.skipPositionCapacity) {
      const used = (usedPositions.get(line.positionId) ?? 0) + 1;
      usedPositions.set(line.positionId, used);
      const remaining = capacity.positionRemaining.get(line.positionId) ?? 0;
      if (used > remaining)
        block(
          'ALLOCATION_CAPACITY_EXCEEDED',
          `The position has ${remaining} open place(s); this line would be number ${used}.`,
        );
    }
    // (e) the same person twice
    if (seenPersons.has(line.personId))
      block('DUPLICATE_PERSON_IN_JOB', 'This person is already on another line.');
    else if (line.alreadyAssignedInJob)
      block('DUPLICATE_PERSON_IN_JOB', 'This person is already assigned to this job.');
    seenPersons.add(line.personId);
    // (f) the source response
    if (!line.response.interested)
      block(
        'RESPONSE_NOT_INTERESTED',
        line.response.closedReason ?? 'The invitation response is not "interested".',
      );

    const warnings: LineValidation['warnings'] = [];
    const warn = (code: WarningCode, message: string) =>
      warnings.push({ code, message, acknowledged: line.acknowledged.includes(code) });
    if (line.ratingCount > 0 && line.ratingAvg < opts.lowRatingThreshold)
      warn(
        'LOW_RATING',
        `Rated ${line.ratingAvg.toFixed(1)} out of 5 (threshold ${opts.lowRatingThreshold}).`,
      );
    if (!line.fullPeriod) warn('PARTIAL_AVAILABILITY', 'Available on some of the job dates only.');
    if (line.overridden) warn('MATCH_OVERRIDE', 'Added to the match run through an override.');

    result.set(line.lineId, { blocking, warnings });
  }
  return result;
}

export function summarise(validations: Iterable<LineValidation>): {
  blocking: number;
  unacknowledgedWarnings: number;
} {
  let blocking = 0;
  let unacknowledgedWarnings = 0;
  for (const v of validations) {
    if (v.blocking.length > 0) blocking += 1;
    if (v.warnings.some((w) => !w.acknowledged)) unacknowledgedWarnings += 1;
  }
  return { blocking, unacknowledgedWarnings };
}

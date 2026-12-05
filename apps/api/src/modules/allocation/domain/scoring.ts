import type { MatchingWeights, ScoreBreakdown } from '@bijliwala/contracts';

/** Facts about one candidate that the score is computed from (FR-MAT-03). */
export interface ScoreInput {
  proficiency?: 'BEGINNER' | 'INTERMEDIATE' | 'EXPERT' | string;
  distanceKm: number;
  maxRadiusKm: number;
  experienceYears: number;
  minExperienceYears: number;
  ratingAvg: number;
  ratingCount: number;
  attendanceRate: number;
  noShowCount: number;
  /** Assignments with this company that were confirmed or completed. */
  pastAssignmentsWithCompany: number;
  /** Assignments currently confirmed or active anywhere. */
  activeAssignments: number;
}

const PROFICIENCY: Record<string, number> = { BEGINNER: 0.5, INTERMEDIATE: 0.75, EXPERT: 1 };
/** New providers are neither rewarded nor punished for having no history. */
const NEUTRAL = 0.6;

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const round = (v: number, digits = 3) => Math.round(v * 10 ** digits) / 10 ** digits;

/** Each factor normalised to 0..1, higher is better. */
export function breakdownOf(c: ScoreInput): ScoreBreakdown {
  const hasHistory = c.ratingCount > 0;
  const expTarget = Math.max(c.minExperienceYears * 2, 5);
  return {
    skill: round(PROFICIENCY[c.proficiency ?? ''] ?? 0.5),
    distance: round(clamp(1 - c.distanceKm / Math.max(c.maxRadiusKm, 1))),
    experience: round(clamp(c.experienceYears / expTarget)),
    rating: round(hasHistory ? clamp(c.ratingAvg / 5) : NEUTRAL),
    reliability: round(hasHistory ? clamp(c.attendanceRate - Math.min(c.noShowCount, 5) * 0.1) : NEUTRAL),
    companyHistory: c.pastAssignmentsWithCompany > 0 ? 1 : 0,
    workload: round(clamp(1 - c.activeAssignments / 3)),
  };
}

/** Weighted total on a 0..100 scale (weights sum to 1, validated by the config schema). */
export function score(breakdown: ScoreBreakdown, weights: MatchingWeights): number {
  let total = 0;
  for (const [k, w] of Object.entries(weights) as Array<[keyof ScoreBreakdown, number]>)
    total += (breakdown[k] ?? 0) * w;
  return Math.round(total * 1000) / 10;
}

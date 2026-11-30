import type { AdRotationStrategy } from '@bijliwala/contracts';

export interface Candidate {
  id: string;
  priority: number;
  rotationWeight: number;
  createdAt: Date;
}

/**
 * Deterministic order used by every strategy: priority (high first), then rotation weight (high
 * first), then oldest first, then id. Two requests with the same candidates always agree.
 */
export function stableOrder<T extends Candidate>(candidates: readonly T[]): T[] {
  return [...candidates].sort(
    (a, b) =>
      b.priority - a.priority ||
      b.rotationWeight - a.rotationWeight ||
      a.createdAt.getTime() - b.createdAt.getTime() ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
}

/**
 * Picks up to `maxAds` ads for a placement.
 * - PRIORITY: the top of the stable order.
 * - ROUND_ROBIN: a window into the stable order starting at `cursor`, so equal ads take equal turns
 *   (the cursor is a shared counter, advanced once per request).
 * - RANDOM: weighted by `rotationWeight`, without repeats. `random` is injectable for tests.
 */
export function selectAds<T extends Candidate>(
  candidates: readonly T[],
  strategy: AdRotationStrategy,
  maxAds: number,
  cursor = 0,
  random: () => number = Math.random,
): T[] {
  const ordered = stableOrder(candidates);
  const n = ordered.length;
  const take = Math.min(Math.max(maxAds, 0), n);
  if (take === 0) return [];

  if (strategy === 'PRIORITY') return ordered.slice(0, take);

  if (strategy === 'ROUND_ROBIN') {
    const start = ((cursor % n) + n) % n;
    return Array.from({ length: take }, (_, i) => ordered[(start + i) % n] as T);
  }

  const pool = [...ordered];
  const picked: T[] = [];
  while (picked.length < take) {
    const total = pool.reduce((sum, c) => sum + Math.max(c.rotationWeight, 1), 0);
    let roll = random() * total;
    let index = pool.length - 1;
    for (let i = 0; i < pool.length; i += 1) {
      roll -= Math.max(pool[i]!.rotationWeight, 1);
      if (roll < 0) {
        index = i;
        break;
      }
    }
    picked.push(pool.splice(index, 1)[0] as T);
  }
  return picked;
}

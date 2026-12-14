import { RARITIES } from '@shared/config';
import type { Rarity } from '@shared/types';

/** Rarities you can jump to with the skip button: Legendary and above. */
export const SKIP_MIN_RANK = 4;

/** French names for the skip button. */
export const SKIP_LABEL: Partial<Record<Rarity, string>> = {
  legendary: 'Légendaire',
  mythic: 'Mythique',
  ancient: 'Ancien',
  divine: 'Divin',
  secret: 'Secret',
};

export interface SkipTarget {
  index: number;
  rank: number;
  rarity: Rarity;
}

/** First card of each rarity from Legendary up, in reveal order. */
export function skipTargets(ranks: number[]): SkipTarget[] {
  const seen = new Set<number>();
  const targets: SkipTarget[] = [];
  ranks.forEach((rank, index) => {
    if (rank < SKIP_MIN_RANK || seen.has(rank)) return;
    seen.add(rank);
    targets.push({ index, rank, rarity: RARITIES[rank] });
  });
  return targets;
}

/** The next tier above the cursor, if the pack has one. */
export function nextSkipTarget(targets: SkipTarget[], cursor: number): SkipTarget | undefined {
  return targets.find((target) => target.index > cursor);
}

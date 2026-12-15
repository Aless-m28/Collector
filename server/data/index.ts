import type { SeedWork } from './types';
import type { ExtraCharacter } from './extra-factory';
import { extraToCharacter } from './extra-factory';
import { SEED_ANIME } from './anime';
import { SEED_GAMES } from './games';
import { SEED_MANGA } from './manga';
import { SEED_ANIME_EXTRA } from './anime-extra';
import { SEED_GAMES_EXTRA } from './games-extra';
import { EXTRAS as EXTRAS_SHONEN, WORKS as WORKS_SHONEN } from './roster-shonen';
import { EXTRAS as EXTRAS_ANIME, WORKS as WORKS_ANIME } from './roster-anime';
import { EXTRAS as EXTRAS_MANGA, WORKS as WORKS_MANGA } from './roster-manga';
import { EXTRAS as EXTRAS_GAMES_A, WORKS as WORKS_GAMES_A } from './roster-games-a';
import { EXTRAS as EXTRAS_GAMES_B, WORKS as WORKS_GAMES_B, WORKS_LATE as WORKS_GAMES_LATE } from './roster-games-b';
import { EXTRAS as EXTRAS_WORLDS, WORKS as WORKS_WORLDS } from './roster-worlds';

export type { SeedWork, SeedCharacter } from './types';
export type { ExtraCharacter } from './extra-factory';

const BASE_WORKS: SeedWork[] = [
  ...SEED_ANIME,
  ...SEED_MANGA,
  ...SEED_GAMES,
  ...SEED_ANIME_EXTRA,
  ...SEED_GAMES_EXTRA,
];

/** A work plus the extra characters that belong to the same universe. */
function withExtras(work: SeedWork, extras: ExtraCharacter[]): SeedWork {
  if (!extras.length) return work;
  const seen = new Set(work.characters.map((character) => character.name.trim().toLowerCase()));
  const added = [];
  for (const row of extras) {
    const key = row[0].trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    added.push(extraToCharacter(work.name, row));
  }
  return added.length ? { ...work, characters: [...work.characters, ...added] } : work;
}

/**
 * Merge the roster files. Extras attach to the first work with the same slug,
 * so a duplicated universe keeps one shared character list.
 */
function mergeCatalog(works: SeedWork[], rosters: Record<string, ExtraCharacter[]>[]): SeedWork[] {
  const merged: SeedWork[] = [];
  const extras = new Map<string, ExtraCharacter[]>();
  for (const roster of rosters) {
    for (const [slug, rows] of Object.entries(roster)) {
      const pool = extras.get(slug) ?? [];
      pool.push(...rows);
      extras.set(slug, pool);
    }
  }
  const used = new Set<string>();
  for (const work of works) {
    const rows = used.has(work.slug) ? [] : extras.get(work.slug) ?? [];
    used.add(work.slug);
    merged.push(withExtras(work, rows));
  }
  return merged;
}

export const SEED_WORKS: SeedWork[] = mergeCatalog(
  [...BASE_WORKS, ...WORKS_SHONEN, ...WORKS_ANIME, ...WORKS_MANGA, ...WORKS_GAMES_A, ...WORKS_GAMES_B, ...WORKS_WORLDS, ...WORKS_GAMES_LATE],
  [EXTRAS_SHONEN, EXTRAS_ANIME, EXTRAS_MANGA, EXTRAS_GAMES_A, EXTRAS_GAMES_B, EXTRAS_WORLDS],
);

import type { SeedWork } from './types';
import { SEED_ANIME } from './anime';
import { SEED_GAMES } from './games';
import { SEED_MANGA } from './manga';
import { SEED_ANIME_EXTRA } from './anime-extra';
import { SEED_GAMES_EXTRA } from './games-extra';

export type { SeedWork, SeedCharacter } from './types';

export const SEED_WORKS: SeedWork[] = [
  ...SEED_ANIME,
  ...SEED_MANGA,
  ...SEED_GAMES,
  ...SEED_ANIME_EXTRA,
  ...SEED_GAMES_EXTRA,
];

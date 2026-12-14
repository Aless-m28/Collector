import type { CharacterRole, WorkKind } from '../../shared/types';
import type { SeedCharacter, SeedWork } from './types';

export type ExtraCharacter = [name: string, role: CharacterRole, popularity: number, forms?: string[]];

function roleDescription(work: string, role: CharacterRole): string {
  switch (role) {
    case 'main':
      return `Personnage principal de ${work}.`;
    case 'antagonist':
      return `Antagoniste de ${work}.`;
    case 'boss':
      return `Boss de ${work}.`;
    case 'playable':
      return `Personnage jouable de ${work}.`;
    default:
      return `Personnage secondaire de ${work}.`;
  }
}

/** Turn a compact roster row into a seed character. One card follows, in catalog.ts. */
export function extraToCharacter(work: string, [name, role, popularity, forms]: ExtraCharacter): SeedCharacter {
  return {
    name,
    role,
    popularity,
    description: roleDescription(work, role),
    ...(forms ? { forms } : {}),
  };
}

function makeWork(
  kind: WorkKind,
  slug: string,
  name: string,
  year: number,
  genre: string,
  popularity: number,
  description: string,
  characters: ExtraCharacter[],
): SeedWork {
  return {
    slug,
    name,
    kind,
    franchise: name,
    year,
    genre,
    popularity,
    description,
    characters: characters.map((character) => extraToCharacter(name, character)),
  };
}

export function anime(
  slug: string,
  name: string,
  year: number,
  genre: string,
  popularity: number,
  description: string,
  characters: ExtraCharacter[],
): SeedWork {
  return makeWork('anime', slug, name, year, genre, popularity, description, characters);
}

export function manga(
  slug: string,
  name: string,
  year: number,
  genre: string,
  popularity: number,
  description: string,
  characters: ExtraCharacter[],
): SeedWork {
  return makeWork('manga', slug, name, year, genre, popularity, description, characters);
}

export function game(
  slug: string,
  name: string,
  year: number,
  genre: string,
  popularity: number,
  description: string,
  characters: ExtraCharacter[],
): SeedWork {
  return makeWork('game', slug, name, year, genre, popularity, description, characters);
}

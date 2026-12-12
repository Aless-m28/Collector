import type { CharacterRole, WorkKind } from '../../shared/types';
import type { SeedWork } from './types';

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
    characters: characters.map(([characterName, role, characterPopularity, forms]) => ({
      name: characterName,
      role,
      popularity: characterPopularity,
      description: roleDescription(name, role),
      ...(forms ? { forms } : {}),
    })),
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

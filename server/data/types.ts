import type { CharacterRole, WorkKind } from '../../shared/types';

/** Data contract for the seed catalogue. Only factual, verifiable entries. */
export interface SeedCharacter {
  name: string;
  role: CharacterRole;
  /** 0-100, editorial popularity used for rarity and sorting. */
  popularity: number;
  /** One factual sentence in French. */
  description: string;
  /** Canonical alternative forms / versions (optional). */
  forms?: string[];
}

export interface SeedWork {
  slug: string;
  name: string;
  kind: WorkKind;
  franchise?: string;
  year?: number;
  genre: string;
  popularity: number;
  description: string;
  /** Optional palette override: [primary, secondary, accent]. */
  palette?: [string, string, string];
  glyph?: string;
  characters: SeedCharacter[];
}

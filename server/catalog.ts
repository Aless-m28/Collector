import type { Rarity, Variant, WorkKind } from '../shared/types';
import { RARITY, VARIANT } from '../shared/config';
import type { SeedCharacter, SeedWork } from './data/types';

export interface GeneratedCard {
  name: string;
  description: string;
  rarity: Rarity;
  variant: Variant;
  edition: string;
  serialMax: number | null;
  baseValue: number;
  value: number;
  artSeed: string;
  template: string;
  characterName: string | null;
}

const PALETTES: [string, string, string][] = [
  ['#f0c46a', '#7c5cff', '#3aa0ff'],
  ['#ff7a45', '#ff3d81', '#ffc75a'],
  ['#5ff0d0', '#2f7dff', '#b7ffe9'],
  ['#c9a2ff', '#5b2bff', '#ff9de2'],
  ['#9be15d', '#1fa27c', '#e8ffb7'],
  ['#ff5ea8', '#7c3aff', '#ffb7d5'],
  ['#4fa8ff', '#123c8c', '#9fe0ff'],
  ['#ffd36e', '#b87333', '#fff3c4'],
  ['#ff4d4d', '#2c0b0b', '#ffb199'],
  ['#d9e6ff', '#5d7aa8', '#ffffff'],
];

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function paletteFor(seed: string, override?: [string, string, string]) {
  if (override) return { primary: override[0], secondary: override[1], accent: override[2] };
  return {
    primary: PALETTES[hash(seed) % PALETTES.length][0],
    secondary: PALETTES[hash(seed + 'b') % PALETTES.length][1],
    accent: PALETTES[hash(seed + 'c') % PALETTES.length][2],
  };
}

export function glyphFor(name: string, override?: string): string {
  if (override) return override;
  const letters = name.replace(/[^A-Za-z0-9]/g, '');
  return (letters[0] || '◈').toUpperCase();
}

export function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

/**
 * One character = one card. The rarity comes from the editorial popularity of
 * the character: the more famous the character, the rarer the card. Minor NPCs
 * stay Common or Uncommon, icons reach Divine or Secret.
 */
export function rarityForPopularity(popularity: number): Rarity {
  if (popularity >= 98) return 'secret';
  if (popularity >= 94) return 'divine';
  if (popularity >= 89) return 'ancient';
  if (popularity >= 83) return 'mythic';
  if (popularity >= 75) return 'legendary';
  if (popularity >= 66) return 'epic';
  if (popularity >= 56) return 'rare';
  if (popularity >= 42) return 'uncommon';
  return 'common';
}

/** Finishes allowed for a single card of that rarity. */
const VARIANTS_FOR_RARITY: Record<Rarity, Variant[]> = {
  common: ['standard'],
  uncommon: ['standard', 'holo'],
  rare: ['standard', 'holo', 'fullart'],
  epic: ['holo', 'fullart'],
  legendary: ['fullart', 'gold'],
  mythic: ['gold', 'rainbow'],
  ancient: ['rainbow', 'special'],
  divine: ['rainbow', 'animated'],
  secret: ['special', 'animated'],
};

export function valueFor(rarity: Rarity, variant: Variant, popularity: number, seed: string): number {
  const jitter = 0.92 + (hash(seed) % 17) / 100;
  const base = 55 * RARITY[rarity].value * VARIANT[variant].value * (0.6 + popularity / 100) * jitter;
  return Math.max(10, Math.round(base / 5) * 5);
}

/** One character = one single card. Rarity and finish follow the popularity. */
export function cardsForCharacter(work: SeedWork, character: SeedCharacter): GeneratedCard[] {
  const popularity = Math.max(5, Math.min(100, character.popularity));
  const rarity = rarityForPopularity(popularity);
  const variants = VARIANTS_FOR_RARITY[rarity];
  const variant = variants[hash(`${work.slug}:${character.name}`) % variants.length];
  const artSeed = `${work.slug}:${character.name}`;
  const value = valueFor(rarity, variant, popularity, artSeed);
  return [{
    name: character.name,
    description: character.description,
    rarity,
    variant,
    edition: 'Core Set',
    serialMax: null,
    baseValue: value,
    value,
    artSeed,
    template: 'origin',
    characterName: character.name,
  }];
}

/** One universe card per work: the key visual. It is not tied to a character. */
export function cardsForWork(work: SeedWork): GeneratedCard[] {
  const rarity = rarityForPopularity(Math.max(5, work.popularity - 8));
  const variant: Variant = work.popularity >= 82 ? 'fullart' : 'standard';
  const artSeed = `${work.slug}::keyvisual`;
  const value = valueFor(rarity, variant, work.popularity, artSeed);
  return [{
    name: `${work.name} · Key Visual`,
    description: work.description,
    rarity,
    variant,
    edition: 'Core Set',
    serialMax: null,
    baseValue: value,
    value,
    artSeed,
    template: 'keyvisual',
    characterName: null,
  }];
}

export function kindLabel(kind: WorkKind): string {
  return kind === 'anime' ? 'anime' : kind === 'manga' ? 'manga' : 'jeu vidéo';
}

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

interface Archetype {
  key: string;
  label: string;
  variant: Variant;
  edition: string;
  serialMax: number | null;
  minimumPopularity: number;
}

const ARCHETYPES: Archetype[] = [
  { key: 'origin', label: 'Origine', variant: 'standard', edition: 'Core Set', serialMax: null, minimumPopularity: 0 },
  { key: 'awakened', label: 'Éveil', variant: 'holo', edition: 'Core Set', serialMax: null, minimumPopularity: 0 },
  { key: 'ascension', label: 'Ascension', variant: 'fullart', edition: 'Full Art', serialMax: null, minimumPopularity: 0 },
  { key: 'ultimate', label: 'Forme Ultime', variant: 'limited', edition: 'Limited Edition', serialMax: 250, minimumPopularity: 58 },
  { key: 'divine', label: 'Apothéose', variant: 'rainbow', edition: 'Divine Edition', serialMax: 60, minimumPopularity: 86 },
  { key: 'secret', label: 'Secret', variant: 'animated', edition: 'Secret Edition', serialMax: 12, minimumPopularity: 95 },
];

function rarityFor(archetype: string, popularity: number): Rarity {
  switch (archetype) {
    case 'origin':
      return popularity >= 80 ? 'uncommon' : 'common';
    case 'awakened':
      return popularity >= 72 ? 'epic' : 'rare';
    case 'ascension':
      return popularity >= 88 ? 'mythic' : popularity >= 56 ? 'legendary' : 'epic';
    case 'ultimate':
      return popularity >= 90 ? 'ancient' : popularity >= 72 ? 'mythic' : 'legendary';
    case 'divine':
      return 'divine';
    case 'secret':
      return 'secret';
    default:
      return 'common';
  }
}

export function valueFor(rarity: Rarity, variant: Variant, popularity: number, seed: string): number {
  const jitter = 0.92 + (hash(seed) % 17) / 100;
  const base = 55 * RARITY[rarity].value * VARIANT[variant].value * (0.6 + popularity / 100) * jitter;
  return Math.max(10, Math.round(base / 5) * 5);
}

/** Expand one character into 3-6 collectible cards with real rarity variety. */
export function cardsForCharacter(work: SeedWork, character: SeedCharacter): GeneratedCard[] {
  const popularity = Math.max(5, Math.min(100, character.popularity));
  const forms = character.forms ?? [];
  const cards: GeneratedCard[] = [];
  for (const archetype of ARCHETYPES) {
    if (popularity < archetype.minimumPopularity) continue;
    const formName = forms[(hash(character.name + archetype.key) % Math.max(1, forms.length))] ?? null;
    const formLabel = ['awakened', 'ultimate', 'divine', 'secret'].includes(archetype.key) ? formName : null;
    const name = archetype.key === 'origin'
      ? character.name
      : `${character.name} · ${formLabel ?? archetype.label}`;
    const rarity = rarityFor(archetype.key, popularity);
    const variant: Variant = archetype.variant;
    const artSeed = `${work.slug}:${character.name}:${archetype.key}`;
    const description = archetype.key === 'origin'
      ? character.description
      : `${character.description} — ${archetype.label}${formName ? ` : ${formName}` : ''}.`;
    cards.push({
      name,
      description,
      rarity,
      variant,
      edition: archetype.edition,
      serialMax: archetype.serialMax,
      baseValue: valueFor(rarity, variant, popularity, artSeed),
      value: valueFor(rarity, variant, popularity, artSeed),
      artSeed,
      template: archetype.key,
      characterName: character.name,
    });
  }
  return cards;
}

export const WORK_CARD_TEMPLATES = [
  { key: 'keyvisual', label: 'Key Visual', variant: 'fullart' as Variant, edition: 'Core Set', serialMax: null },
  { key: 'emblem', label: 'Emblème', variant: 'standard' as Variant, edition: 'Core Set', serialMax: null },
  { key: 'anniversary', label: 'Édition Anniversaire', variant: 'gold' as Variant, edition: 'Gold Edition', serialMax: 500 },
];

export function cardsForWork(work: SeedWork): GeneratedCard[] {
  return WORK_CARD_TEMPLATES.map((template, index) => {
    const rarity: Rarity = index === 0
      ? (work.popularity >= 88 ? 'epic' : work.popularity >= 60 ? 'rare' : 'uncommon')
      : index === 1
        ? (work.popularity >= 82 ? 'rare' : 'common')
        : (work.popularity >= 90 ? 'legendary' : 'epic');
    const archetypeRarity = rarity;
    const artSeed = `${work.slug}::${template.key}`;
    const value = valueFor(archetypeRarity, template.variant, work.popularity, artSeed);
    return {
      name: `${work.name} · ${template.label}`,
      description: work.description,
      rarity: archetypeRarity,
      variant: template.variant,
      edition: template.edition,
      serialMax: template.serialMax,
      baseValue: value,
      value,
      artSeed,
      template: template.key,
      characterName: null,
    };
  });
}

export function kindLabel(kind: WorkKind): string {
  return kind === 'anime' ? 'anime' : kind === 'manga' ? 'manga' : 'jeu vidéo';
}

import type { Rarity, Variant, WorkKind } from './types';

interface RarityMeta {
  label: string;
  short: string;
  /** Relative value multiplier applied to the base card value. */
  value: number;
  /** Base draw weight in a standard booster (normalised server side). */
  weight: number;
  color: string;
  glow: string;
  tier: number;
}

export const RARITIES: Rarity[] = [
  'common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic', 'ancient', 'divine', 'secret',
];

export const RARITY: Record<Rarity, RarityMeta> = {
  common:    { label: 'Common',    short: 'C',  value: 1,      weight: 4200, color: '#9aa3b2', glow: 'rgba(154,163,178,.35)', tier: 1 },
  uncommon:  { label: 'Uncommon',  short: 'U',  value: 2.2,    weight: 2600, color: '#63c48b', glow: 'rgba(99,196,139,.35)',  tier: 2 },
  rare:      { label: 'Rare',      short: 'R',  value: 5,      weight: 1500, color: '#4fa8ff', glow: 'rgba(79,168,255,.4)',   tier: 3 },
  epic:      { label: 'Epic',      short: 'E',  value: 12,     weight: 720,  color: '#a678ff', glow: 'rgba(166,120,255,.45)',  tier: 4 },
  legendary: { label: 'Legendary', short: 'L',  value: 30,     weight: 330,  color: '#ffc75a', glow: 'rgba(255,199,90,.5)',   tier: 5 },
  mythic:    { label: 'Mythic',    short: 'M',  value: 85,     weight: 120,  color: '#ff7a45', glow: 'rgba(255,122,69,.55)',  tier: 6 },
  ancient:   { label: 'Ancient',   short: 'A',  value: 240,    weight: 42,   color: '#5ff0d0', glow: 'rgba(95,240,208,.5)',   tier: 7 },
  divine:    { label: 'Divine',    short: 'D',  value: 680,    weight: 14,   color: '#ffe9a8', glow: 'rgba(255,233,168,.6)',  tier: 8 },
  secret:    { label: 'Secret',    short: 'S',  value: 2400,   weight: 4,    color: '#ff5ea8', glow: 'rgba(255,94,168,.6)',   tier: 9 },
};

export const VARIANTS: Variant[] = [
  'standard', 'holo', 'fullart', 'gold', 'rainbow', 'limited', 'special', 'animated',
];

export const VARIANT: Record<Variant, { label: string; value: number; seal: string }> = {
  standard: { label: 'Standard',       value: 1,    seal: 'STD' },
  holo:     { label: 'Holographic',    value: 1.7,  seal: 'HOLO' },
  fullart:  { label: 'Full Art',       value: 2.2,  seal: 'FULL' },
  gold:     { label: 'Gold Edition',   value: 2.6,  seal: 'GOLD' },
  rainbow:  { label: 'Rainbow',        value: 3.1,  seal: 'RWBW' },
  limited:  { label: 'Limited Edition',value: 4,    seal: 'LTD' },
  special:  { label: 'Special Edition',value: 3.4,  seal: 'SPCL' },
  animated: { label: 'Animated',       value: 4.6,  seal: 'ANIM' },
};

export const WORK_KIND_LABEL: Record<WorkKind, string> = {
  anime: 'Anime',
  manga: 'Manga',
  game: 'Jeu vidéo',
};

export const WORK_KIND_PLURAL: Record<WorkKind, string> = {
  anime: 'Anime & Manga',
  manga: 'Manga',
  game: 'Jeux vidéo',
};

export const ROLE_LABEL: Record<string, string> = {
  main: 'Protagoniste',
  secondary: 'Secondaire',
  antagonist: 'Antagoniste',
  boss: 'Boss',
  playable: 'Jouable',
};

/** Level curve: xp required to go from level n to n+1. */
export function xpForLevel(level: number): number {
  return Math.round(120 * Math.pow(level, 1.28));
}

export function cumulativeXp(level: number): number {
  let total = 0;
  for (let i = 1; i < level; i++) total += xpForLevel(i);
  return total;
}

/** Most boosters a single "open the maximum" call may open. */
export const MAX_BATCH_OPEN = 50;

/** Forge: a duplicate gives these shards when it is melted. */
export const FORGE_MELT: Record<Rarity, number> = {
  common: 8,
  uncommon: 16,
  rare: 40,
  epic: 100,
  legendary: 250,
  mythic: 600,
  ancient: 1400,
  divine: 3000,
  secret: 6000,
};

/** Forge: a base card costs these shards to craft. */
export const FORGE_CRAFT: Record<Rarity, number> = {
  common: 60,
  uncommon: 120,
  rare: 300,
  epic: 750,
  legendary: 1800,
  mythic: 4500,
  ancient: 10000,
  divine: 22000,
  secret: 45000,
};

/** Seven-day daily ritual. Day 7 is the big reward, then the cycle repeats. */
export const DAILY_REWARDS: { coins: number; gems: number }[] = [
  { coins: 300, gems: 0 },
  { coins: 500, gems: 0 },
  { coins: 700, gems: 5 },
  { coins: 900, gems: 0 },
  { coins: 1200, gems: 8 },
  { coins: 1600, gems: 0 },
  { coins: 2500, gems: 25 },
];

/** Forge currency glyph, next to coins and gems. */
export const SHARD = '✦';

/** Secret codes typed in the booster shop. Each one gives coins and gems, and can be reused. */
export const SECRET_CODES: Record<string, { coins: number; gems: number }> = {
  jojo: { coins: 999_999_999, gems: 999_999_999 },
};

export function levelFromXp(xp: number): { level: number; into: number; next: number } {
  let level = 1;
  let remaining = xp;
  while (remaining >= xpForLevel(level) && level < 100) {
    remaining -= xpForLevel(level);
    level += 1;
  }
  return { level, into: remaining, next: xpForLevel(level) };
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat('fr-FR').format(Math.round(n));
}

export function formatCoins(n: number): string {
  return formatNumber(n);
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function timeLeft(iso: string): string {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return 'Terminé';
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  if (h >= 24) return `${Math.floor(h / 24)} j ${h % 24} h`;
  if (h > 0) return `${h} h ${m} min`;
  return `${Math.max(1, m)} min`;
}

export const CATEGORIES = [
  { key: 'anime', label: 'Anime & Manga', href: '/catalog/anime', icon: '⛩' },
  { key: 'anime-characters', label: "Personnages d'anime", href: '/catalog/anime-characters', icon: '魂' },
  { key: 'game', label: 'Jeux vidéo', href: '/catalog/games', icon: '◈' },
  { key: 'game-characters', label: 'Personnages de jeux', href: '/catalog/game-characters', icon: '⚔' },
] as const;

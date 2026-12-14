import type { Card, Character, Rarity, User, Work } from '@shared/types';
import { RARITIES } from '@shared/config';
import { SOLO_START_COINS, SOLO_START_GEMS, soloRequest } from './solo';

declare const __STATIC_DATA_VERSION__: string;

/** True only for the GitHub Pages / file-hosted build. The normal app keeps the API. */
export const STATIC_DEMO = import.meta.env.VITE_STATIC_DEMO === '1';

export type StaticUser = User & { settings: NonNullable<User['settings']> };

export const DEMO_USER: StaticUser = {
  id: 0,
  username: 'Aether',
  avatar: '◈',
  avatarColor: '#d4af37',
  banner: 'aurora',
  bio: 'Collectionneur solo. Progression sauvegardée dans ce navigateur.',
  title: 'Collectionneur',
  coins: SOLO_START_COINS,
  gems: SOLO_START_GEMS,
  xp: 0,
  level: 1,
  xpIntoLevel: 0,
  xpForNext: 120,
  isAdmin: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  theme: 'obsidian',
  settings: { reducedMotion: false, sound: false, compact: false },
  favoriteWork: null,
};

interface StaticCounts {
  works: number;
  characters: number;
  cards: number;
  baseCards: number;
  anime: number;
  manga: number;
  games: number;
  eventCards: number;
}

export interface StaticData {
  generatedAt: string;
  counts: StaticCounts;
  works: Work[];
  characters: Character[];
  cards: Card[];
}

const RARITY_ORDER: Rarity[] = [
  'common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic', 'ancient', 'divine', 'secret',
];

let dataPromise: Promise<StaticData> | null = null;

function loadData(): Promise<StaticData> {
  if (!dataPromise) {
    dataPromise = fetch(`${import.meta.env.BASE_URL}static-data.json?v=${__STATIC_DATA_VERSION__}`, { cache: 'force-cache' })
      .then((response) => {
        if (!response.ok) throw new Error('Les données statiques sont absentes. Reconstruis le site avec npm run build:static.');
        return response.json() as Promise<StaticData>;
      })
      .catch((error) => {
        dataPromise = null;
        throw error;
      });
  }
  return dataPromise;
}

function fail(message: string, status = 404): never {
  const error = new Error(message) as Error & { status: number };
  error.status = status;
  throw error;
}

function rank(rarity: Rarity): number {
  return RARITY_ORDER.indexOf(rarity);
}

function maxRarity(characterId: number, cards: Card[]): number {
  let best = 0;
  for (const card of cards) {
    if (card.characterId === characterId) best = Math.max(best, rank(card.rarity));
  }
  return best;
}

function positiveInt(value: string | null, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

function summary(data: StaticData) {
  const featured = [...data.works].sort((a, b) => b.popularity - a.popularity).slice(0, 8);
  const recent = [...data.works].sort((a, b) => b.id - a.id).slice(0, 6);
  return { counts: data.counts, featured, recent };
}

function listWorks(data: StaticData, params: URLSearchParams) {
  const kind = params.get('kind') ?? '';
  const q = (params.get('q') ?? '').trim().toLowerCase();
  const sort = params.get('sort') ?? 'popularity';
  const page = positiveInt(params.get('page'), 1);
  const limit = Math.min(250, Math.max(6, positiveInt(params.get('limit'), 24)));

  const works = data.works.filter((work) => {
    if (kind && ['anime', 'manga', 'game'].includes(kind) && work.kind !== kind) return false;
    if (q && !`${work.name} ${work.description} ${work.genre ?? ''}`.toLowerCase().includes(q)) return false;
    return true;
  });

  works.sort((a, b) => {
    if (sort === 'name') return a.name.localeCompare(b.name, 'fr');
    if (sort === 'year') return (b.year ?? 0) - (a.year ?? 0);
    if (sort === 'cards') return b.totalCards - a.totalCards;
    if (sort === 'new') return b.id - a.id;
    return b.popularity - a.popularity || a.name.localeCompare(b.name, 'fr');
  });

  const total = works.length;
  const pages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, pages);
  return {
    works: works.slice((safePage - 1) * limit, safePage * limit),
    total,
    page: safePage,
    limit,
    pages,
  };
}

function listCharacters(data: StaticData, params: URLSearchParams) {
  const category = params.get('category') ?? '';
  const workSlug = params.get('work') ?? '';
  const q = (params.get('q') ?? '').trim().toLowerCase();
  const sort = params.get('sort') ?? 'popularity';
  const page = positiveInt(params.get('page'), 1);
  const limit = Math.min(60, Math.max(6, positiveInt(params.get('limit'), 30)));

  const characters = data.characters.filter((character) => {
    if (category === 'anime' && character.work.kind === 'game') return false;
    if (category === 'game' && character.work.kind !== 'game') return false;
    if (workSlug && character.work.slug !== workSlug) return false;
    if (q && !`${character.name} ${character.work.name}`.toLowerCase().includes(q)) return false;
    return true;
  });

  characters.sort((a, b) => {
    if (sort === 'name') return a.name.localeCompare(b.name, 'fr');
    if (sort === 'cards') return b.cardCount - a.cardCount;
    if (sort === 'rarity') return maxRarity(b.id, data.cards) - maxRarity(a.id, data.cards);
    return b.popularity - a.popularity;
  });

  const total = characters.length;
  const pages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, pages);
  return {
    characters: characters.slice((safePage - 1) * limit, safePage * limit),
    total,
    page: safePage,
    limit,
    pages,
  };
}

function workDetail(data: StaticData, slug: string) {
  const work = data.works.find((item) => item.slug === slug);
  if (!work) fail('Œuvre introuvable');
  const allCards = data.cards.filter((card) => card.workId === work.id);
  const baseCards = allCards.filter((card) => card.serialMax === null);
  const baseTotal = baseCards.length;
  const cards = [...allCards]
    .sort((a, b) => rank(b.rarity) - rank(a.rarity) || a.id - b.id)
    .slice(0, 120);
  const characters = data.characters
    .filter((character) => character.work.id === work.id)
    .sort((a, b) => b.popularity - a.popularity);
  const rarityCounts = new Map<string, number>();
  for (const card of baseCards) rarityCounts.set(card.rarity, (rarityCounts.get(card.rarity) ?? 0) + 1);

  return {
    work: { ...work, totalCards: baseTotal, ownedCards: 0, characterCount: characters.length },
    characters,
    cards,
    completion: {
      owned: 0,
      total: baseTotal,
      percent: 0,
      claimed: false,
      rewardGems: 15 + Math.round(work.popularity / 4),
      rewardCoins: 400 + work.popularity * 12,
      rewardTitle: `${work.name} — Sceau complet`,
    },
    rarityBreakdown: RARITIES.map((rarity) => ({ rarity, n: rarityCounts.get(rarity) ?? 0 })).filter((entry) => entry.n > 0),
  };
}

function characterDetail(data: StaticData, slug: string) {
  const character = data.characters.find((item) => item.slug === slug);
  if (!character) fail('Personnage introuvable');
  const cards = data.cards
    .filter((card) => card.characterId === character.id)
    .sort((a, b) => Number(a.serialMax !== null) - Number(b.serialMax !== null) || b.value - a.value);
  return { character: { ...character, ownedCards: 0, cardCount: cards.length }, cards };
}

function cardDetail(data: StaticData, rawId: string) {
  const id = Number(rawId);
  if (!Number.isFinite(id)) fail('Identifiant invalide', 400);
  const card = data.cards.find((item) => item.id === id);
  if (!card) fail('Carte introuvable');
  return {
    card,
    owners: 0,
    issued: 0,
    copies: [],
    priceHistory: [{ price: card.value, kind: 'estimation', createdAt: data.generatedAt }],
    listings: [],
    watched: false,
  };
}

function search(data: StaticData, rawQuery: string) {
  const q = rawQuery.trim().toLowerCase();
  if (q.length < 2) return { works: [], characters: [], cards: [] };
  return {
    works: data.works.filter((work) => work.name.toLowerCase().includes(q)).sort((a, b) => b.popularity - a.popularity).slice(0, 6),
    characters: data.characters.filter((character) => character.name.toLowerCase().includes(q)).sort((a, b) => b.popularity - a.popularity).slice(0, 8),
    cards: data.cards.filter((card) => card.name.toLowerCase().includes(q)).sort((a, b) => b.value - a.value).slice(0, 6),
  };
}

function staticGet<T>(data: StaticData, path: string): T {
  const url = new URL(path, 'https://collector.static');
  const params = url.searchParams;
  const pathname = url.pathname;

  if (pathname === '/notifications') return [] as T;
  if (pathname === '/catalog/summary') return summary(data) as T;
  if (pathname === '/encyclopedia/stats') {
    return {
      totals: { works: data.counts.works, characters: data.counts.characters, cards: data.counts.cards },
      discovered: { works: 0, characters: 0, cards: 0 },
    } as T;
  }
  if (pathname === '/rarities') return RARITIES as T;
  if (pathname === '/works') return listWorks(data, params) as T;
  if (pathname === '/characters') return listCharacters(data, params) as T;
  if (pathname === '/search') return search(data, params.get('q') ?? '') as T;

  const workMatch = pathname.match(/^\/works\/([^/]+)$/);
  if (workMatch) return workDetail(data, decodeURIComponent(workMatch[1])) as T;

  const characterMatch = pathname.match(/^\/characters\/([^/]+)$/);
  if (characterMatch) return characterDetail(data, decodeURIComponent(characterMatch[1])) as T;

  const cardMatch = pathname.match(/^\/cards\/([^/]+)$/);
  if (cardMatch) return cardDetail(data, cardMatch[1]) as T;

  fail('Cette page n’est pas disponible dans le catalogue statique.');
}

export async function staticRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const method = (init?.method ?? 'GET').toUpperCase();
  const data = await loadData();
  const url = new URL(path, 'https://collector.static');
  const solo = soloRequest(url.pathname, url.searchParams, init, data);
  if (solo.handled) return solo.value as T;
  if (method !== 'GET') {
    fail('Cette action n’est pas disponible en mode solo.', 403);
  }
  return staticGet<T>(data, path);
}

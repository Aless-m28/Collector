import type {
  Achievement, Booster, Card, CollectionStats, DailyState, ForgeCardList, ForgeGroup, ForgeSummary, Listing, Mission, PackBatchResult, PackCardResult, PackOpening, Rarity, SoloExpedition, SoloExpeditionResult, SoloExpeditionTeamCard, SoloExpeditionTemplate, SoloHQStats, SoloHQView, SoloPassTier, SoloTalent, SoloTalentCode, User, WorkCompletion,
} from '@shared/types';
import { DAILY_REWARDS, FORGE_CRAFT, FORGE_MELT, MAX_BATCH_OPEN, RARITIES, RARITY, SECRET_CODES, levelFromXp } from '@shared/config';
import type { StaticData } from './staticData';

/**
 * Solo mode for the static build: boosters, market, collection and inventory
 * run entirely in the browser. Progress is saved in localStorage.
 */

export const SOLO_START_COINS = 4500;
export const SOLO_START_GEMS = 40;
/** Enough shards for a first visit to the Forge to craft a Common or an Uncommon. */
export const SOLO_START_SHARDS = 300;
const STORAGE_KEY = 'collector_solo_v1';
const PITY_THRESHOLD = 30;
const FEE_RATE = 0.05;
/** One free open every 10 minutes, with up to 10 stored. */
const FREE_COOLDOWN_MIN = 10;
const FREE_MAX_CHARGES = 10;
const RARITY_ORDER: Rarity[] = [...RARITIES];

interface SoloCopy {
  userCardId: number;
  cardId: number;
  serial: number | null;
  obtainedAt: string;
  source: string;
  favorite: boolean;
}

interface SoloBid {
  id: number;
  amount: number;
  createdAt: string;
}

interface SoloListing {
  id: number;
  kind: 'fixed' | 'auction';
  price: number;
  highestBid: number | null;
  highestBidder: 'you' | null;
  endsAt: string | null;
  createdAt: string;
  status: 'active' | 'sold' | 'expired' | 'cancelled';
  cardId: number;
  userCardId: number | null;
  seller: 'you' | string;
  sellerAvatar: string;
  sellerColor: string;
  bids: SoloBid[];
}

interface SoloTransaction {
  id: number;
  kind: 'sale' | 'auction';
  price: number;
  fee: number;
  buyer: string;
  seller: string;
  cardId: number;
  createdAt: string;
}

interface SoloExpeditionState {
  id: number;
  templateCode: string;
  startedAt: string;
  endsAt: string;
  cardIds: number[];
  power: number;
  chance: number;
  rewardCoins: number;
  rewardGems: number;
  rewardShards: number;
  rewardXp: number;
}

interface SoloState {
  version: 1;
  coins: number;
  gems: number;
  /** Forge currency, earned by melting duplicate cards. */
  shards: number;
  xp: number;
  copies: SoloCopy[];
  pity: Record<string, number>;
  packCounts: Record<string, number>;
  serialIssued: Record<string, number>;
  favorites: number[];
  listings: SoloListing[];
  seedListings: SoloListing[];
  transactions: SoloTransaction[];
  watch: number[];
  claims: number[];
  seeded: boolean;
  nextUserCardId: number;
  nextListingId: number;
  nextTxId: number;
  /** Stored free opens and the time they were last updated. */
  freeBank: { charges: number; updatedAt: string };
  freeClaims: number;
  /** Mission counters, keyed `${periodKey}:${metric}`. */
  counters: Record<string, number>;
  /** Claimed missions, keyed `${periodKey}:${missionId}`. */
  missionClaims: Record<string, boolean>;
  unlockedAchievements: Record<string, string>;
  achievementClaims: Record<string, boolean>;
  forgeCrafts: number;
  meltedCards: number;
  shardsEarned: number;
  daily: { lastClaimDay: string | null; streak: number };
  /** One expedition at a time, resolved when the player comes back. */
  expedition: SoloExpeditionState | null;
  expeditionsDone: number;
  expeditionsWon: number;
  /** Permanent solo perks bought with coins and gems. */
  talents: Partial<Record<SoloTalentCode, number>>;
  /** Claimed steps of the solo progression track. */
  passClaims: Record<string, boolean>;
}

interface SoloBoosterDef {
  slug: string;
  name: string;
  category: string;
  description: string;
  priceCoins: number;
  priceGems: number;
  cardsPerPack: number;
  odds: Record<string, number>;
  art: string;
  featuredSlug?: string;
  freePerDay?: number;
  freeCooldownMin?: number;
}

const BASE_ODDS: Record<string, number> = { common: 4200, uncommon: 2600, rare: 1600, epic: 780, legendary: 380, mythic: 140, ancient: 45, divine: 14, secret: 4 };
const CHARACTER_ODDS: Record<string, number> = { common: 2900, uncommon: 2400, rare: 1900, epic: 1150, legendary: 650, mythic: 300, ancient: 110, divine: 35, secret: 10 };
const MULTIVERSE_ODDS: Record<string, number> = { common: 3300, uncommon: 2700, rare: 1800, epic: 950, legendary: 500, mythic: 220, ancient: 80, divine: 25, secret: 8 };
const PREMIUM_ODDS: Record<string, number> = { common: 0, uncommon: 0, rare: 2600, epic: 3000, legendary: 1900, mythic: 900, ancient: 380, divine: 120, secret: 35 };
const EVENT_ODDS: Record<string, number> = { common: 2400, uncommon: 2600, rare: 2100, epic: 1400, legendary: 700, mythic: 300, ancient: 110, divine: 40, secret: 12 };

const BOOSTERS: SoloBoosterDef[] = [
  { slug: 'sceau-aube', name: "Sceau de l'Aube", category: 'free', description: 'Cinq cartes offertes, sans dépenser un seul coin. Un sceau gratuit toutes les 10 minutes, jusqu’à 10 en réserve.', priceCoins: 0, priceGems: 0, cardsPerPack: 5, odds: BASE_ODDS, art: 'multiverse', freePerDay: 1, freeCooldownMin: FREE_COOLDOWN_MIN },
  { slug: 'anime-sceau', name: 'Sceau Anime', category: 'anime', description: "L'essence des grands anime, scellée dans cinq cartes. Une porte vers les mondes animés.", priceCoins: 450, priceGems: 12, cardsPerPack: 5, odds: BASE_ODDS, art: 'anime', featuredSlug: undefined },
  { slug: 'manga-encre', name: 'Encre & Légende', category: 'manga', description: 'Le trait noir et l’or du manga. Chaque page cache une relique.', priceCoins: 420, priceGems: 12, cardsPerPack: 5, odds: BASE_ODDS, art: 'manga' },
  { slug: 'nexus-gaming', name: 'Nexus Gaming', category: 'gaming', description: 'Des mondes jouables aux réalités infinies. Le pack des univers vidéoludiques.', priceCoins: 480, priceGems: 12, cardsPerPack: 5, odds: BASE_ODDS, art: 'gaming' },
  { slug: 'portraits-multivers', name: 'Portraits du Multivers', category: 'characters', description: 'Uniquement des personnages. Les visages qui font basculer les mondes.', priceCoins: 550, priceGems: 15, cardsPerPack: 5, odds: CHARACTER_ODDS, art: 'character' },
  { slug: 'multivers-eclate', name: 'Multivers Éclaté', category: 'multiverse', description: 'Toutes les dimensions dans un seul sceau. Six cartes, toutes les catégories.', priceCoins: 800, priceGems: 20, cardsPerPack: 6, odds: MULTIVERSE_ODDS, art: 'multiverse' },
  { slug: 'relique-du-vide', name: 'Relique du Vide', category: 'premium', description: 'Sept cartes, aucune commune. Le booster des collectionneurs exigeants.', priceCoins: 0, priceGems: 55, cardsPerPack: 7, odds: PREMIUM_ODDS, art: 'void' },
  { slug: 'eclipse', name: 'Sceau Éclipse', category: 'event', description: "Le booster limité de l'Éclipse du Multivers. Cartes exclusives à série numérotée.", priceCoins: 550, priceGems: 16, cardsPerPack: 5, odds: EVENT_ODDS, art: 'eclipse' },
  { slug: 'neo-tokyo', name: 'Sceau Néo-Tokyo', category: 'event', description: 'Le booster de l’événement Néon de Néo-Tokyo. Univers cyber et néons.', priceCoins: 500, priceGems: 15, cardsPerPack: 5, odds: EVENT_ODDS, art: 'neon' },
  { slug: 'lames-crepuscule', name: 'Sceau des Lames', category: 'event', description: 'Le booster de l’événement Lames du Crépuscule. Duel et honneur.', priceCoins: 500, priceGems: 15, cardsPerPack: 5, odds: EVENT_ODDS, art: 'blades' },
];

const SELLERS = [
  { name: 'Kitsune', avatar: '狐', color: '#ff7a45' },
  { name: 'Nyx', avatar: '☾', color: '#a678ff' },
  { name: 'Orion', avatar: '✦', color: '#4fa8ff' },
  { name: 'Sable', avatar: '砂', color: '#5ff0d0' },
  { name: 'Mira', avatar: '◇', color: '#ff5ea8' },
  { name: 'Aether', avatar: '◈', color: '#d4af37' },
];

interface SoloTalentDef {
  code: SoloTalentCode;
  name: string;
  description: string;
  icon: string;
  maxLevel: number;
  effect: (level: number) => string;
}

const TALENT_DEFS: SoloTalentDef[] = [
  { code: 'fortune', name: 'Œil du destin', description: 'Chaque carte tirée peut être améliorée en Epic ou mieux.', icon: 'sparkle', maxLevel: 5, effect: (level) => (level > 0 ? `+${level * 3}% de chance d’épique` : 'Aucun bonus') },
  { code: 'alchemy', name: 'Alchimie d’éclats', description: 'Les doublons fondus donnent plus d’éclats à la Forge.', icon: 'flame', maxLevel: 5, effect: (level) => (level > 0 ? `+${level * 6}% d’éclats à la fonte` : 'Aucun bonus') },
  { code: 'scholar', name: 'Savoir ancien', description: 'Toutes les sources d’expérience donnent plus d’XP.', icon: 'book', maxLevel: 5, effect: (level) => (level > 0 ? `+${level * 6}% d’XP` : 'Aucun bonus') },
  { code: 'scout', name: 'Éclaireur', description: 'Les expéditions du QG durent moins longtemps.', icon: 'compass', maxLevel: 5, effect: (level) => (level > 0 ? `-${level * 5}% de durée d’expédition` : 'Aucun bonus') },
  { code: 'hoard', name: 'Réserve d’aube', description: 'Le Sceau de l’Aube stocke plus de charges gratuites.', icon: 'pack', maxLevel: 5, effect: (level) => (level > 0 ? `+${level} sceau gratuit stockable` : 'Aucun bonus') },
  { code: 'smith', name: 'Marteau du forgeur', description: 'Les cartes coûtent moins d’éclats à forger.', icon: 'shield', maxLevel: 5, effect: (level) => (level > 0 ? `-${level * 4}% de coût à la Forge` : 'Aucun bonus') },
];

const EXPEDITIONS: SoloExpeditionTemplate[] = [
  { code: 'patrol', name: 'Patrouille du seuil', description: 'Une reconnaissance courte aux frontières du multivers.', durationMin: 15, minPower: 2, rewardCoins: 140, rewardGems: 0, rewardShards: 10, rewardXp: 25 },
  { code: 'rift', name: 'Faille instable', description: 'Une déchirure récente. Les éclats y sont encore chauds.', durationMin: 60, minPower: 5, rewardCoins: 520, rewardGems: 2, rewardShards: 30, rewardXp: 55 },
  { code: 'ruins', name: 'Ruines du Nexus', description: 'Un ancien carrefour d’univers, gardé par des échos.', durationMin: 240, minPower: 9, rewardCoins: 1800, rewardGems: 6, rewardShards: 95, rewardXp: 140 },
  { code: 'void', name: 'Croisade du Vide', description: 'L’expédition la plus longue. Peu en reviennent intacts.', durationMin: 480, minPower: 14, rewardCoins: 4800, rewardGems: 15, rewardShards: 260, rewardXp: 340 },
];

interface SoloPassDef {
  id: number;
  code: string;
  title: string;
  description: string;
  metric: string;
  target: number;
  coins: number;
  gems: number;
  shards: number;
  xp: number;
}

const PASS_TIERS: SoloPassDef[] = [
  { id: 1, code: 'p_25', title: 'Première étagère', description: 'Posséder 25 cartes uniques.', metric: 'unique_cards', target: 25, coins: 500, gems: 5, shards: 0, xp: 60 },
  { id: 2, code: 'p_packs10', title: 'Ouvreur de sceaux', description: 'Ouvrir 10 boosters.', metric: 'packs_opened', target: 10, coins: 400, gems: 0, shards: 100, xp: 50 },
  { id: 3, code: 'p_forge1', title: 'Le marteau', description: 'Forger une carte à la Forge.', metric: 'forge_crafts', target: 1, coins: 300, gems: 3, shards: 0, xp: 45 },
  { id: 4, code: 'p_melt10', title: 'Le creuset', description: 'Fondre 10 doublons en éclats.', metric: 'melted_cards', target: 10, coins: 350, gems: 0, shards: 150, xp: 55 },
  { id: 5, code: 'p_level5', title: 'Collectionneur', description: 'Atteindre le niveau 5.', metric: 'level', target: 5, coins: 600, gems: 5, shards: 0, xp: 0 },
  { id: 6, code: 'p_100', title: 'Cent pièces', description: 'Posséder 100 cartes uniques.', metric: 'unique_cards', target: 100, coins: 1200, gems: 12, shards: 250, xp: 160 },
  { id: 7, code: 'p_works5', title: 'Cartographe', description: 'Compléter 5 univers.', metric: 'works_completed', target: 5, coins: 1500, gems: 15, shards: 0, xp: 180 },
  { id: 8, code: 'p_exp1', title: 'Premier retour', description: 'Réussir une expédition du QG.', metric: 'expeditions_won', target: 1, coins: 800, gems: 5, shards: 100, xp: 100 },
  { id: 9, code: 'p_forge10', title: 'Forge maîtresse', description: 'Forger 10 cartes.', metric: 'forge_crafts', target: 10, coins: 1200, gems: 8, shards: 300, xp: 140 },
  { id: 10, code: 'p_250', title: 'Bibliothèque', description: 'Posséder 250 cartes uniques.', metric: 'unique_cards', target: 250, coins: 3000, gems: 30, shards: 1000, xp: 300 },
  { id: 11, code: 'p_exp10', title: 'Vétéran du Vide', description: 'Réussir 10 expéditions.', metric: 'expeditions_won', target: 10, coins: 2500, gems: 25, shards: 500, xp: 260 },
  { id: 12, code: 'p_1000', title: 'Le grand archiviste', description: 'Posséder 1 000 cartes uniques.', metric: 'unique_cards', target: 1000, coins: 10000, gems: 100, shards: 5000, xp: 1000 },
];

let memoryState: SoloState | null = null;

function fail(message: string, status = 400): never {
  const error = new Error(message) as Error & { status: number };
  error.status = status;
  throw error;
}

function nowIso(): string {
  return new Date().toISOString();
}

function freshState(): SoloState {
  return {
    version: 1,
    coins: SOLO_START_COINS,
    gems: SOLO_START_GEMS,
    shards: SOLO_START_SHARDS,
    xp: 0,
    copies: [],
    pity: {},
    packCounts: {},
    serialIssued: {},
    favorites: [],
    listings: [],
    seedListings: [],
    transactions: [],
    watch: [],
    claims: [],
    seeded: false,
    nextUserCardId: 1,
    nextListingId: 1000,
    nextTxId: 1,
    freeBank: { charges: 1, updatedAt: nowIso() },
    freeClaims: 0,
    counters: {},
    missionClaims: {},
    unlockedAchievements: {},
    achievementClaims: {},
    forgeCrafts: 0,
    meltedCards: 0,
    shardsEarned: 0,
    daily: { lastClaimDay: null, streak: 0 },
    expedition: null,
    expeditionsDone: 0,
    expeditionsWon: 0,
    talents: {},
    passClaims: {},
  };
}

function loadState(): SoloState {
  if (memoryState) return memoryState;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SoloState;
      if (parsed && parsed.version === 1 && Array.isArray(parsed.copies)) {
        const base = freshState();
        memoryState = {
          ...base,
          ...parsed,
          daily: { ...base.daily, ...(parsed.daily ?? {}) },
          expedition: parsed.expedition ?? null,
          talents: { ...base.talents, ...(parsed.talents ?? {}) },
          passClaims: { ...base.passClaims, ...(parsed.passClaims ?? {}) },
        };
        return memoryState;
      }
    }
  } catch {
    /* private mode or corrupted save */
  }
  memoryState = freshState();
  return memoryState;
}

function saveState(state: SoloState): void {
  memoryState = state;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* the game keeps running in memory when storage is full or blocked */
  }
}

export function soloReset(): void {
  memoryState = freshState();
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rank(rarity: Rarity): number {
  return RARITY_ORDER.indexOf(rarity);
}

function baseCard(card: Card): boolean {
  return card.serialMax === null;
}

function eventCard(card: Card): boolean {
  return card.serialMax !== null || /Édition limitée/i.test(card.edition);
}

function feeFor(price: number): number {
  return Math.max(1, Math.round(price * FEE_RATE));
}

function addCopy(state: SoloState, cardId: number, source: string, serial: number | null): SoloCopy {
  const copy: SoloCopy = {
    userCardId: state.nextUserCardId++,
    cardId,
    serial,
    obtainedAt: nowIso(),
    source,
    favorite: false,
  };
  state.copies.push(copy);
  return copy;
}

function talentLevel(state: SoloState, code: SoloTalentCode): number {
  return Math.max(0, Math.min(5, state.talents[code] ?? 0));
}

function xpMultiplier(state: SoloState): number {
  return 1 + 0.06 * talentLevel(state, 'scholar');
}

function addXp(state: SoloState, amount: number): { leveledUp: boolean; level: number; coins: number; gems: number; gained: number } {
  const gained = Math.max(1, Math.round(amount * xpMultiplier(state)));
  state.xp += gained;
  const before = levelFromXp(state.xp - gained).level;
  const after = levelFromXp(state.xp).level;
  let coins = 0;
  let gems = 0;
  for (let level = before + 1; level <= after; level += 1) {
    coins += 150 + level * 25;
    gems += 2 + Math.floor(level / 3);
  }
  state.coins += coins;
  state.gems += gems;
  return { leveledUp: after > before, level: after, coins, gems, gained };
}

function meltUnit(state: SoloState, rarity: Rarity): number {
  return Math.max(1, Math.round(FORGE_MELT[rarity] * (1 + 0.06 * talentLevel(state, 'alchemy'))));
}

function forgeCostFor(state: SoloState, card: Card): number {
  return Math.max(1, Math.round(FORGE_CRAFT[card.rarity] * (1 - 0.04 * talentLevel(state, 'smith'))));
}

function freeMaxCharges(state: SoloState): number {
  return FREE_MAX_CHARGES + talentLevel(state, 'hoard');
}

function expeditionDuration(state: SoloState, minutes: number): number {
  return Math.max(1, Math.round(minutes * (1 - 0.05 * talentLevel(state, 'scout'))));
}

function talentCost(level: number): { coins: number; gems: number } {
  return { coins: 600 * Math.pow(2, level), gems: level >= 3 ? (level - 2) * 10 : 0 };
}

function talentTotal(state: SoloState): number {
  return TALENT_DEFS.reduce((sum, def) => sum + talentLevel(state, def.code), 0);
}

function seedStarterCards(state: SoloState, data: StaticData): void {
  if (state.copies.length > 0 || state.seeded) return;
  const random = mulberry32(20261212);
  const pool = data.cards.filter((card) => baseCard(card) && ['common', 'uncommon', 'rare'].includes(card.rarity));
  const picked = new Set<number>();
  let guard = 0;
  while (picked.size < 12 && guard < 800 && pool.length > 0) {
    guard += 1;
    const card = pool[Math.floor(random() * pool.length)];
    if (picked.has(card.id)) continue;
    picked.add(card.id);
    addCopy(state, card.id, 'starter', null);
  }
  saveState(state);
}

function seedMarket(state: SoloState, data: StaticData): void {
  if (state.seeded) return;
  const random = mulberry32(91377);
  const pool = data.cards.filter(baseCard);
  const byRarity = new Map<Rarity, Card[]>();
  for (const card of pool) {
    const list = byRarity.get(card.rarity) ?? [];
    list.push(card);
    byRarity.set(card.rarity, list);
  }
  const plan: { rarity: Rarity; auction?: boolean }[] = [
    { rarity: 'common' }, { rarity: 'common' }, { rarity: 'uncommon' }, { rarity: 'uncommon' },
    { rarity: 'rare' }, { rarity: 'rare' }, { rarity: 'rare' }, { rarity: 'rare' },
    { rarity: 'epic' }, { rarity: 'epic' }, { rarity: 'epic' }, { rarity: 'legendary' },
    { rarity: 'legendary' }, { rarity: 'mythic' }, { rarity: 'uncommon' },
    { rarity: 'epic', auction: true }, { rarity: 'legendary', auction: true },
  ];
  const used = new Set<number>();
  const listings: SoloListing[] = [];
  const startedAt = Date.now() - 3600000;
  plan.forEach((entry, index) => {
    const candidates = (byRarity.get(entry.rarity) ?? []).filter((card) => !used.has(card.id));
    if (candidates.length === 0) return;
    const card = candidates[Math.floor(random() * candidates.length)];
    used.add(card.id);
    const seller = SELLERS[index % SELLERS.length];
    const price = Math.max(30, Math.round((card.value * (0.85 + random() * 0.55)) / 5) * 5);
    listings.push({
      id: index + 1,
      kind: entry.auction ? 'auction' : 'fixed',
      price: entry.auction ? Math.max(25, Math.round(price * 0.7)) : price,
      highestBid: null,
      highestBidder: null,
      endsAt: entry.auction ? new Date(startedAt + (index === 15 ? 8 : 22) * 3600000).toISOString() : null,
      createdAt: new Date(startedAt - index * 1800000).toISOString(),
      status: 'active',
      cardId: card.id,
      userCardId: null,
      seller: seller.name,
      sellerAvatar: seller.avatar,
      sellerColor: seller.color,
      bids: [],
    });
  });
  state.seedListings = listings;
  state.seeded = true;
  saveState(state);
}

function allListings(state: SoloState): SoloListing[] {
  return [...state.seedListings, ...state.listings];
}

function settleAuctions(state: SoloState, data: StaticData): void {
  const cardsById = new Map(data.cards.map((card) => [card.id, card]));
  let changed = false;
  for (const listing of allListings(state)) {
    if (listing.kind !== 'auction' || listing.status !== 'active' || !listing.endsAt) continue;
    if (new Date(listing.endsAt).getTime() > Date.now()) continue;
    changed = true;
    if (listing.highestBidder === 'you') {
      listing.status = 'sold';
      const card = cardsById.get(listing.cardId);
      if (card) {
        addCopy(state, listing.cardId, 'market', null);
        const fee = feeFor(listing.highestBid ?? 0);
        state.transactions.push({
          id: state.nextTxId++,
          kind: 'auction',
          price: listing.highestBid ?? 0,
          fee,
          buyer: 'Aether',
          seller: listing.seller,
          cardId: listing.cardId,
          createdAt: nowIso(),
        });
        addXp(state, 25);
      }
    } else {
      listing.status = 'expired';
    }
  }
  if (changed) saveState(state);
}

function userFor(state: SoloState): User {
  const level = levelFromXp(state.xp);
  return {
    id: 0,
    username: 'Aether',
    avatar: '◈',
    avatarColor: '#d4af37',
    banner: 'aurora',
    bio: 'Collectionneur solo. Progression sauvegardée dans ce navigateur.',
    title: 'Collectionneur',
    coins: state.coins,
    gems: state.gems,
    xp: state.xp,
    level: level.level,
    xpIntoLevel: level.into,
    xpForNext: level.next,
    isAdmin: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    theme: 'obsidian',
    settings: { reducedMotion: false, sound: false, compact: false },
    favoriteWork: null,
  };
}

function cardWithOwner(card: Card, copy?: SoloCopy): Card {
  return {
    ...card,
    ...(copy ? { userCardId: copy.userCardId, serial: copy.serial, obtainedAt: copy.obtainedAt } : {}),
  };
}

function listingView(state: SoloState, listing: SoloListing, cardsById: Map<number, Card>): Listing {
  const card = cardsById.get(listing.cardId);
  if (!card) fail('Carte de l’annonce introuvable', 404);
  return {
    id: listing.id,
    kind: listing.kind,
    price: listing.price,
    buyout: null,
    highestBid: listing.highestBid,
    bidsCount: listing.bids.length,
    offersCount: 0,
    endsAt: listing.endsAt,
    createdAt: listing.createdAt,
    status: listing.status,
    seller: {
      id: listing.seller === 'you' ? 0 : undefined,
      username: listing.seller === 'you' ? 'Aether' : listing.seller,
      avatar: listing.seller === 'you' ? '◈' : listing.sellerAvatar,
      avatarColor: listing.seller === 'you' ? '#d4af37' : listing.sellerColor,
      level: listing.seller === 'you' ? levelFromXp(state.xp).level : 12,
    },
    card: cardWithOwner(card),
    userCardId: listing.userCardId ?? -listing.id,
    watched: state.watch.includes(listing.id),
    mine: listing.seller === 'you',
  };
}

function boosterPool(def: SoloBoosterDef, state: SoloState, data: StaticData): Card[] {
  const maxed = (card: Card) => card.serialMax !== null && (state.serialIssued[card.id] ?? 0) >= card.serialMax;
  const pool = data.cards.filter((card) => {
    if (maxed(card)) return false;
    if (def.category === 'event') return eventCard(card);
    if (eventCard(card)) return false;
    if (def.category === 'anime') return card.workKind === 'anime';
    if (def.category === 'manga') return card.workKind === 'manga';
    if (def.category === 'gaming') return card.workKind === 'game';
    if (def.category === 'characters') return card.characterId !== null;
    if (def.category === 'premium') return rank(card.rarity) >= 2;
    return true;
  });
  return pool;
}

function pickRarity(odds: Record<string, number>): Rarity {
  let total = 0;
  for (const rarity of RARITY_ORDER) total += Math.max(0, odds[rarity] ?? 0);
  if (total <= 0) return 'common';
  let roll = Math.random() * total;
  for (const rarity of RARITY_ORDER) {
    roll -= Math.max(0, odds[rarity] ?? 0);
    if (roll <= 0) return rarity;
  }
  return 'common';
}

function boosterView(def: SoloBoosterDef, state: SoloState, data: StaticData): Booster {
  const featured = def.featuredSlug ? data.works.find((work) => work.slug === def.featuredSlug) : null;
  const free = isFreeBooster(def);
  const bank = free ? freeBankState(state) : null;
  return {
    id: BOOSTERS.findIndex((entry) => entry.slug === def.slug) + 1,
    slug: def.slug,
    name: def.name,
    category: def.category,
    description: def.description,
    priceCoins: def.priceCoins,
    priceGems: def.priceGems,
    cardsPerPack: def.cardsPerPack,
    odds: def.odds,
    art: def.art,
    active: true,
    limitedUntil: null,
    packCount: state.packCounts[def.slug] ?? 0,
    freePerDay: free ? def.freePerDay ?? 1 : 0,
    freeCooldownMin: free ? def.freeCooldownMin ?? FREE_COOLDOWN_MIN : 0,
    freeAvailable: bank ? bank.whole >= 1 : undefined,
    freeNextAt: bank?.nextAt ?? null,
    freeCharges: bank?.whole ?? 0,
    freeMaxCharges: bank ? freeMaxCharges(state) : 0,
    featuredWork: featured ? { slug: featured.slug, name: featured.name } : null,
  };
}

function isFreeBooster(def: SoloBoosterDef): boolean {
  return (def.freeCooldownMin ?? 0) > 0 || (def.freePerDay ?? 0) > 0;
}

/** Read the stored free opens, adding one every 10 minutes up to the cap. */
function freeBankState(state: SoloState): { whole: number; nextAt: string | null } {
  const intervalMs = FREE_COOLDOWN_MIN * 60_000;
  const elapsed = Math.max(0, Date.now() - new Date(state.freeBank.updatedAt).getTime());
  const cap = freeMaxCharges(state);
  const stored = Math.min(cap, state.freeBank.charges + elapsed / intervalMs);
  const whole = Math.floor(stored);
  const nextAt = stored >= cap ? null : new Date(Date.now() + (whole + 1 - stored) * intervalMs).toISOString();
  return { whole, nextAt };
}

/** Spend one stored free open. Returns false when the bank is empty. */
function consumeFreeCharge(state: SoloState): boolean {
  const intervalMs = FREE_COOLDOWN_MIN * 60_000;
  const elapsed = Math.max(0, Date.now() - new Date(state.freeBank.updatedAt).getTime());
  const stored = Math.min(freeMaxCharges(state), state.freeBank.charges + elapsed / intervalMs);
  if (stored < 1) return false;
  state.freeBank = { charges: stored - 1, updatedAt: nowIso() };
  return true;
}

function collectionStats(state: SoloState, data: StaticData): CollectionStats {
  const counts = new Map<number, number>();
  for (const copy of state.copies) counts.set(copy.cardId, (counts.get(copy.cardId) ?? 0) + 1);
  const byRarity = Object.fromEntries(RARITIES.map((rarity) => [rarity, 0])) as Record<Rarity, number>;
  const byVariant: Record<string, number> = {};
  const byKind: Record<string, number> = { anime: 0, manga: 0, game: 0 };
  let totalValue = 0;
  let divine = 0;
  let secret = 0;
  const works = new Set<number>();
  const characters = new Set<number>();
  const cardById = new Map(data.cards.map((card) => [card.id, card]));
  for (const copy of state.copies) {
    const card = cardById.get(copy.cardId);
    if (!card) continue;
    totalValue += card.value;
    byRarity[card.rarity] += 1;
    byVariant[card.variant] = (byVariant[card.variant] ?? 0) + 1;
    byKind[card.workKind] = (byKind[card.workKind] ?? 0) + 1;
    if (card.rarity === 'divine') divine += 1;
    if (card.rarity === 'secret') secret += 1;
    works.add(card.workId);
    if (card.characterId) characters.add(card.characterId);
  }
  const unique = counts.size;
  const baseTotal = data.cards.filter(baseCard).length;
  const favoriteCards = new Set(state.favorites);
  for (const copy of state.copies) if (copy.favorite) favoriteCards.add(copy.cardId);
  return {
    cardsOwned: state.copies.length,
    uniqueCards: unique,
    totalValue,
    catalogSize: baseTotal,
    completion: baseTotal > 0 ? Math.round((unique / baseTotal) * 1000) / 10 : 0,
    duplicates: Math.max(0, state.copies.length - unique),
    divineCount: divine,
    secretCount: secret,
    mythicCount: state.copies.filter((copy) => {
      const card = cardById.get(copy.cardId);
      return card ? rank(card.rarity) >= 5 : false;
    }).length,
    worksCompleted: completions(state, data).filter((work) => work.percent >= 100).length,
    byRarity,
    byVariant: byVariant as CollectionStats['byVariant'],
    byKind: byKind as CollectionStats['byKind'],
    favorites: favoriteCards.size,
    discoveredCharacters: characters.size,
    discoveredWorks: works.size,
    totalCharacters: data.counts.characters,
    totalWorks: data.counts.works,
  };
}

function completions(state: SoloState, data: StaticData): WorkCompletion[] {
  const counts = new Map<number, number>();
  for (const copy of state.copies) counts.set(copy.cardId, (counts.get(copy.cardId) ?? 0) + 1);
  const ownedByWork = new Map<number, number>();
  const totalByWork = new Map<number, number>();
  for (const card of data.cards) {
    if (!baseCard(card)) continue;
    totalByWork.set(card.workId, (totalByWork.get(card.workId) ?? 0) + 1);
    if ((counts.get(card.id) ?? 0) > 0) ownedByWork.set(card.workId, (ownedByWork.get(card.workId) ?? 0) + 1);
  }
  return data.works
    .map((work) => {
      const total = totalByWork.get(work.id) ?? 0;
      const owned = ownedByWork.get(work.id) ?? 0;
      return {
        id: work.id,
        slug: work.slug,
        name: work.name,
        kind: work.kind,
        palette: work.palette,
        glyph: work.glyph,
        owned,
        total,
        percent: total > 0 ? Math.round((owned / total) * 1000) / 10 : 0,
        claimed: state.claims.includes(work.id),
        rewardGems: 15 + Math.round(work.popularity / 4),
        rewardCoins: 400 + work.popularity * 12,
        rewardTitle: `${work.name} — Sceau complet`,
      };
    })
    .filter((work) => work.total > 0);
}

/** Copies that can be melted: base cards only, never the first copy, favorites or listed cards. */
function meltableCopies(state: SoloState, data: StaticData): { copy: SoloCopy; card: Card }[] {
  const cardsById = new Map(data.cards.map((card) => [card.id, card]));
  const listed = new Set(
    state.listings
      .filter((listing) => listing.status === 'active' && listing.userCardId)
      .map((listing) => listing.userCardId as number),
  );
  const favoriteCards = new Set(state.favorites);
  const seen = new Map<number, number>();
  const out: { copy: SoloCopy; card: Card }[] = [];
  const copies = [...state.copies].sort((a, b) => a.obtainedAt.localeCompare(b.obtainedAt) || a.userCardId - b.userCardId);
  for (const copy of copies) {
    if (copy.favorite || listed.has(copy.userCardId)) continue;
    const card = cardsById.get(copy.cardId);
    if (!card || card.serialMax !== null || favoriteCards.has(card.id)) continue;
    const count = seen.get(card.id) ?? 0;
    seen.set(card.id, count + 1);
    if (count >= 1) out.push({ copy, card });
  }
  return out;
}

function forgeSummary(state: SoloState, data: StaticData): ForgeSummary {
  const meltable = meltableCopies(state, data);
  const byCard = new Map<number, ForgeGroup>();
  for (const entry of meltable) {
    const group = byCard.get(entry.card.id);
    if (group) {
      group.extra += 1;
      group.total += meltUnit(state, entry.card.rarity);
    } else {
      byCard.set(entry.card.id, {
        cardId: entry.card.id,
        name: entry.card.name,
        rarity: entry.card.rarity,
        workName: entry.card.workName,
        imageUrl: entry.card.imageUrl,
        extra: 1,
        unit: meltUnit(state, entry.card.rarity),
        total: meltUnit(state, entry.card.rarity),
      });
    }
  }
  const groups = [...byCard.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'fr'));
  return {
    shards: state.shards,
    meltableCount: meltable.length,
    meltableValue: meltable.reduce((sum, entry) => sum + meltUnit(state, entry.card.rarity), 0),
    craftableCount: data.cards.filter(baseCard).length,
    forgeCrafts: state.forgeCrafts,
    groups: groups.slice(0, 40),
  };
}

function forgeCards(state: SoloState, data: StaticData, search: URLSearchParams): ForgeCardList {
  const q = (search.get('q') ?? '').trim().toLowerCase();
  const rarity = search.get('rarity') ?? '';
  const kind = search.get('kind') ?? '';
  const page = Math.max(1, Number(search.get('page') ?? 1) || 1);
  const limit = 36;
  const owned = new Map<number, number>();
  for (const copy of state.copies) owned.set(copy.cardId, (owned.get(copy.cardId) ?? 0) + 1);
  const cards = data.cards
    .filter((card) => {
      if (!baseCard(card)) return false;
      if (rarity && card.rarity !== rarity) return false;
      if (kind && card.workKind !== kind) return false;
      if (q && !`${card.name} ${card.workName} ${card.characterName ?? ''}`.toLowerCase().includes(q)) return false;
      return true;
    })
    .sort((a, b) => {
      const aOwned = (owned.get(a.id) ?? 0) > 0 ? 1 : 0;
      const bOwned = (owned.get(b.id) ?? 0) > 0 ? 1 : 0;
      // Affordable cards first, then the cards the player is missing, then the rarest.
      const aAffordable = state.shards >= forgeCostFor(state, a) ? 1 : 0;
      const bAffordable = state.shards >= forgeCostFor(state, b) ? 1 : 0;
      return bAffordable - aAffordable || aOwned - bOwned || rank(b.rarity) - rank(a.rarity) || a.name.localeCompare(b.name, 'fr');
    });
  const total = cards.length;
  const pages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, pages);
  const items = cards.slice((safePage - 1) * limit, safePage * limit).map((card) => {
    const ownedCount = owned.get(card.id) ?? 0;
    const forgeCost = forgeCostFor(state, card);
    return { ...card, ownedCount, forgeCost, affordable: state.shards >= forgeCost };
  });
  return { items, total, page: safePage, pages };
}

function meltDuplicates(state: SoloState, data: StaticData, cardId: number | null, all: boolean): { melted: number; shards: number } {
  const meltable = meltableCopies(state, data);
  const selected = all ? meltable : meltable.filter((entry) => entry.card.id === cardId).slice(0, 1);
  if (selected.length === 0) fail(cardId ? 'Aucun doublon à fondre pour cette carte.' : 'Aucun doublon à fondre.');
  const ids = new Set(selected.map((entry) => entry.copy.userCardId));
  const total = selected.reduce((sum, entry) => sum + meltUnit(state, entry.card.rarity), 0);
  state.copies = state.copies.filter((copy) => !ids.has(copy.userCardId));
  state.shards += total;
  state.shardsEarned += total;
  state.meltedCards += selected.length;
  bumpCounter(state, 'melt_card', selected.length);
  addXp(state, selected.length * 3);
  saveState(state);
  return { melted: selected.length, shards: total };
}

function craftCard(state: SoloState, data: StaticData, cardId: number): { card: Card; cost: number; shards: number } {
  const card = data.cards.find((entry) => entry.id === cardId);
  if (!card) fail('Carte introuvable', 404);
  if (!baseCard(card)) fail('Les cartes à série numérotée ne peuvent pas être forgées.');
  const cost = forgeCostFor(state, card);
  if (state.shards < cost) fail(`Il te manque ${(cost - state.shards).toLocaleString('fr-FR')} éclats.`);
  state.shards -= cost;
  state.forgeCrafts += 1;
  const copy = addCopy(state, card.id, 'forge', null);
  bumpCounter(state, 'forge_craft', 1);
  addXp(state, 20 + rank(card.rarity) * 8);
  saveState(state);
  return { card: cardWithOwner(card, copy), cost, shards: state.shards };
}

function yesterdayKey(): string {
  const date = new Date();
  date.setDate(date.getDate() - 1);
  return dayKey(date);
}

function dailyView(state: SoloState): DailyState {
  const last = state.daily.lastClaimDay;
  const available = last !== dayKey();
  let streak = state.daily.streak;
  if (available && last !== yesterdayKey()) streak = 0;
  const day = available ? (streak % 7) + 1 : ((Math.max(1, streak) - 1) % 7) + 1;
  const reward = DAILY_REWARDS[day - 1];
  return {
    available,
    streak,
    day,
    rewardCoins: reward.coins,
    rewardGems: reward.gems,
    lastClaimed: last,
    rewards: DAILY_REWARDS,
  };
}

function claimDailyReward(state: SoloState): { coins: number; gems: number; streak: number; day: number } {
  const view = dailyView(state);
  if (!view.available) fail('Récompense déjà récupérée aujourd’hui.');
  const streak = state.daily.lastClaimDay === yesterdayKey() ? state.daily.streak + 1 : 1;
  const day = ((streak - 1) % 7) + 1;
  const reward = DAILY_REWARDS[day - 1];
  state.daily = { lastClaimDay: dayKey(), streak };
  state.coins += reward.coins;
  state.gems += reward.gems;
  addXp(state, 40);
  saveState(state);
  return { coins: reward.coins, gems: reward.gems, streak, day };
}

interface SoloMissionDef {
  id: number;
  code: string;
  title: string;
  description: string;
  scope: 'daily' | 'weekly' | 'monthly';
  metric: string;
  target: number;
  coins: number;
  gems: number;
  xp: number;
  difficulty: number;
}

interface SoloAchievementDef {
  id: number;
  code: string;
  title: string;
  description: string;
  metric: string;
  target: number;
  coins: number;
  gems: number;
  xp: number;
  hidden: boolean;
  rarity: Rarity;
}

const COUNTER_METRICS = new Set(['open_pack', 'free_pack', 'epic_pull', 'new_card', 'market_buy', 'market_list', 'forge_craft', 'melt_card', 'expedition_start', 'expedition_done', 'expedition_success', 'talent_buy', 'pass_claim']);

const MISSIONS: SoloMissionDef[] = [
  { id: 1, code: 'd_packs', title: 'Trois sceaux', description: 'Ouvrir 3 boosters.', scope: 'daily', metric: 'open_pack', target: 3, coins: 180, gems: 0, xp: 30, difficulty: 2 },
  { id: 2, code: 'd_free', title: 'Sceau de l’aube', description: 'Ouvrir un sceau gratuit.', scope: 'daily', metric: 'free_pack', target: 1, coins: 80, gems: 0, xp: 15, difficulty: 1 },
  { id: 3, code: 'd_epic', title: 'Éclat rare', description: 'Obtenir une carte Epic ou supérieure.', scope: 'daily', metric: 'epic_pull', target: 1, coins: 150, gems: 5, xp: 35, difficulty: 2 },
  { id: 4, code: 'd_new', title: 'Nouvelle pièce', description: 'Obtenir 3 nouvelles cartes.', scope: 'daily', metric: 'new_card', target: 3, coins: 120, gems: 0, xp: 20, difficulty: 1 },
  { id: 5, code: 'd_buy', title: 'Marché vivant', description: 'Acheter une carte sur le marché.', scope: 'daily', metric: 'market_buy', target: 1, coins: 220, gems: 0, xp: 30, difficulty: 2 },
  { id: 6, code: 'd_list', title: 'Offre au monde', description: 'Mettre une carte en vente.', scope: 'daily', metric: 'market_list', target: 1, coins: 120, gems: 2, xp: 20, difficulty: 1 },
  { id: 7, code: 'w_packs', title: 'Ouverture hebdo', description: 'Ouvrir 20 boosters cette semaine.', scope: 'weekly', metric: 'open_pack', target: 20, coins: 900, gems: 15, xp: 180, difficulty: 3 },
  { id: 8, code: 'w_epic', title: 'Chasse aux éclats', description: 'Obtenir 5 cartes Epic ou supérieures.', scope: 'weekly', metric: 'epic_pull', target: 5, coins: 600, gems: 8, xp: 120, difficulty: 2 },
  { id: 9, code: 'w_new', title: 'Nouvelles pièces', description: 'Obtenir 10 nouvelles cartes uniques.', scope: 'weekly', metric: 'new_card', target: 10, coins: 700, gems: 10, xp: 140, difficulty: 2 },
  { id: 10, code: 'w_unique', title: 'Bibliothèque qui grandit', description: 'Posséder 40 cartes uniques.', scope: 'weekly', metric: 'unique_cards', target: 40, coins: 1000, gems: 18, xp: 200, difficulty: 3 },
  { id: 11, code: 'm_packs', title: 'Moisson de sceaux', description: 'Ouvrir 60 boosters ce mois.', scope: 'monthly', metric: 'open_pack', target: 60, coins: 3000, gems: 40, xp: 600, difficulty: 3 },
  { id: 12, code: 'm_epic', title: 'Chasse aux éclats', description: 'Obtenir 20 cartes Epic ou supérieures ce mois.', scope: 'monthly', metric: 'epic_pull', target: 20, coins: 4500, gems: 60, xp: 950, difficulty: 3 },
  { id: 13, code: 'm_unique', title: 'Cartographe du mois', description: 'Posséder 120 cartes uniques.', scope: 'monthly', metric: 'unique_cards', target: 120, coins: 5200, gems: 70, xp: 1100, difficulty: 4 },
  { id: 14, code: 'd_forge', title: 'Le marteau et l’enclume', description: 'Forger une carte à la Forge.', scope: 'daily', metric: 'forge_craft', target: 1, coins: 220, gems: 3, xp: 35, difficulty: 2 },
  { id: 15, code: 'w_melt', title: 'Recyclage précieux', description: 'Fondre 15 doublons en éclats.', scope: 'weekly', metric: 'melt_card', target: 15, coins: 550, gems: 8, xp: 100, difficulty: 2 },
  { id: 16, code: 'd_exp', title: 'Premier terrain', description: 'Terminer une expédition du QG.', scope: 'daily', metric: 'expedition_done', target: 1, coins: 240, gems: 3, xp: 40, difficulty: 2 },
  { id: 17, code: 'w_exp', title: 'Les routes du multivers', description: 'Réussir 5 expéditions cette semaine.', scope: 'weekly', metric: 'expedition_success', target: 5, coins: 800, gems: 10, xp: 150, difficulty: 3 },
  { id: 18, code: 'm_exp', title: 'Conquérant du QG', description: 'Terminer 20 expéditions ce mois.', scope: 'monthly', metric: 'expedition_done', target: 20, coins: 3500, gems: 35, xp: 500, difficulty: 4 },
];

const ACHIEVEMENTS: SoloAchievementDef[] = [
  { id: 1, code: 'first_card', title: 'Première lumière', description: 'Obtenir ta première carte.', metric: 'unique_cards', target: 1, coins: 100, gems: 1, xp: 20, hidden: false, rarity: 'common' },
  { id: 2, code: 'cards_25', title: 'Apprenti', description: 'Posséder 25 cartes uniques.', metric: 'unique_cards', target: 25, coins: 250, gems: 3, xp: 60, hidden: false, rarity: 'uncommon' },
  { id: 3, code: 'cards_100', title: 'Conservateur', description: 'Posséder 100 cartes uniques.', metric: 'unique_cards', target: 100, coins: 800, gems: 10, xp: 200, hidden: false, rarity: 'epic' },
  { id: 4, code: 'cards_300', title: 'Archiviste', description: 'Posséder 300 cartes uniques.', metric: 'unique_cards', target: 300, coins: 2500, gems: 30, xp: 500, hidden: false, rarity: 'legendary' },
  { id: 5, code: 'works_5', title: 'Voyageur', description: 'Posséder des cartes de 5 univers.', metric: 'unique_works', target: 5, coins: 300, gems: 3, xp: 80, hidden: false, rarity: 'rare' },
  { id: 6, code: 'works_15', title: 'Cartographe', description: 'Posséder des cartes de 15 univers.', metric: 'unique_works', target: 15, coins: 1200, gems: 15, xp: 250, hidden: false, rarity: 'epic' },
  { id: 7, code: 'mythic_1', title: 'Écho mythique', description: 'Obtenir une carte Mythic ou supérieure.', metric: 'mythic_count', target: 1, coins: 600, gems: 8, xp: 150, hidden: false, rarity: 'mythic' },
  { id: 8, code: 'divine_1', title: 'Témoin du divin', description: 'Obtenir une carte Divine ou supérieure.', metric: 'divine_count', target: 1, coins: 3000, gems: 40, xp: 600, hidden: false, rarity: 'divine' },
  { id: 9, code: 'secret_1', title: 'Gardien du secret', description: 'Obtenir une carte Secret.', metric: 'secret_count', target: 1, coins: 12000, gems: 120, xp: 1500, hidden: true, rarity: 'secret' },
  { id: 10, code: 'level_10', title: 'Collectionneur aguerri', description: 'Atteindre le niveau 10.', metric: 'level', target: 10, coins: 500, gems: 5, xp: 0, hidden: false, rarity: 'rare' },
  { id: 11, code: 'packs_10', title: 'Rituel', description: 'Ouvrir 10 boosters.', metric: 'packs_opened', target: 10, coins: 300, gems: 4, xp: 80, hidden: false, rarity: 'uncommon' },
  { id: 12, code: 'packs_100', title: 'Maître des sceaux', description: 'Ouvrir 100 boosters.', metric: 'packs_opened', target: 100, coins: 1500, gems: 20, xp: 300, hidden: false, rarity: 'epic' },
  { id: 13, code: 'sale_1', title: 'Première vente', description: 'Vendre une carte sur le marché.', metric: 'market_sales', target: 1, coins: 200, gems: 2, xp: 50, hidden: false, rarity: 'uncommon' },
  { id: 14, code: 'buy_1', title: 'Négociateur', description: 'Acheter une carte sur le marché.', metric: 'market_purchases', target: 1, coins: 200, gems: 2, xp: 50, hidden: false, rarity: 'uncommon' },
  { id: 15, code: 'free_1', title: 'Cadeau de l’aube', description: 'Ouvrir ton premier sceau gratuit.', metric: 'free_packs', target: 1, coins: 120, gems: 1, xp: 25, hidden: false, rarity: 'common' },
  { id: 16, code: 'free_7', title: 'Aube fidèle', description: 'Ouvrir 7 sceaux gratuits.', metric: 'free_packs', target: 7, coins: 600, gems: 8, xp: 120, hidden: false, rarity: 'rare' },
  { id: 17, code: 'value_10k', title: 'Petite fortune', description: 'Collection d’une valeur de 10 000 coins.', metric: 'total_value', target: 10000, coins: 400, gems: 5, xp: 100, hidden: false, rarity: 'rare' },
  { id: 18, code: 'complete_1', title: 'Premier univers', description: 'Compléter une collection.', metric: 'works_completed', target: 1, coins: 800, gems: 10, xp: 200, hidden: false, rarity: 'epic' },
  { id: 19, code: 'forge_first', title: 'Alchimiste', description: 'Forger ta première carte.', metric: 'forge_crafts', target: 1, coins: 400, gems: 4, xp: 90, hidden: false, rarity: 'rare' },
  { id: 20, code: 'melt_25', title: 'Recycleur', description: 'Fondre 25 doublons.', metric: 'melted_cards', target: 25, coins: 600, gems: 6, xp: 120, hidden: false, rarity: 'uncommon' },
  { id: 21, code: 'shards_5000', title: 'Fortune d’éclats', description: 'Gagner 5 000 éclats à la Forge.', metric: 'shards_earned', target: 5000, coins: 2400, gems: 28, xp: 450, hidden: false, rarity: 'epic' },
  { id: 22, code: 'exp_first', title: 'Retour du terrain', description: 'Réussir ta première expédition.', metric: 'expeditions_won', target: 1, coins: 500, gems: 6, xp: 100, hidden: false, rarity: 'rare' },
  { id: 23, code: 'exp_10', title: 'Éclaireur du Vide', description: 'Réussir 10 expéditions.', metric: 'expeditions_won', target: 10, coins: 2200, gems: 25, xp: 400, hidden: false, rarity: 'epic' },
  { id: 24, code: 'talent_1', title: 'Premier talent', description: 'Améliorer un talent du QG.', metric: 'talent_levels', target: 1, coins: 400, gems: 4, xp: 80, hidden: false, rarity: 'uncommon' },
  { id: 25, code: 'talent_10', title: 'Architecte du QG', description: 'Atteindre 10 niveaux de talents.', metric: 'talent_levels', target: 10, coins: 2000, gems: 20, xp: 350, hidden: false, rarity: 'epic' },
  { id: 26, code: 'pass_3', title: 'Sur la route', description: 'Réclamer 3 paliers du QG.', metric: 'pass_claimed', target: 3, coins: 900, gems: 8, xp: 150, hidden: false, rarity: 'rare' },
  { id: 27, code: 'pass_all', title: 'Le grand passage', description: 'Réclamer les 12 paliers du QG.', metric: 'pass_claimed', target: 12, coins: 8000, gems: 80, xp: 1200, hidden: false, rarity: 'legendary' },
];

function dayKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function weekKey(date = new Date()): string {
  const tmp = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = tmp.getUTCDay() || 7;
  tmp.setUTCDate(tmp.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((tmp.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${tmp.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

function monthKey(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function missionPeriod(scope: SoloMissionDef['scope']): string {
  if (scope === 'monthly') return monthKey();
  return scope === 'daily' ? dayKey() : weekKey();
}

function missionEnd(scope: SoloMissionDef['scope']): string {
  const current = new Date();
  if (scope === 'daily') {
    const tomorrow = new Date(current);
    tomorrow.setHours(24, 0, 0, 0);
    return tomorrow.toISOString();
  }
  if (scope === 'weekly') {
    const monday = new Date(current);
    const day = monday.getDay() || 7;
    monday.setDate(monday.getDate() + (8 - day));
    monday.setHours(0, 0, 0, 0);
    return monday.toISOString();
  }
  return new Date(current.getFullYear(), current.getMonth() + 1, 1).toISOString();
}

/** Add one action to the daily, weekly and monthly mission buckets at once. */
function bumpCounter(state: SoloState, metric: string, amount = 1): void {
  for (const scope of ['daily', 'weekly', 'monthly'] as const) {
    const key = `${missionPeriod(scope)}:${metric}`;
    state.counters[key] = (state.counters[key] ?? 0) + amount;
  }
}

function soloMetric(state: SoloState, data: StaticData, metric: string): number {
  const cardsById = new Map(data.cards.map((card) => [card.id, card]));
  const owned = state.copies.map((copy) => cardsById.get(copy.cardId)).filter((card): card is Card => Boolean(card));
  switch (metric) {
    case 'cards_owned':
      return state.copies.length;
    case 'unique_cards':
      return new Set(state.copies.map((copy) => copy.cardId)).size;
    case 'total_value':
      return owned.reduce((sum, card) => sum + card.value, 0);
    case 'packs_opened':
      return Object.values(state.packCounts).reduce((sum, count) => sum + count, 0);
    case 'level':
      return levelFromXp(state.xp).level;
    case 'market_sales':
      return state.transactions.filter((transaction) => transaction.seller === 'you').length;
    case 'market_purchases':
      return state.transactions.filter((transaction) => transaction.buyer === 'you').length;
    case 'works_completed':
      return completions(state, data).filter((work) => work.percent >= 100).length;
    case 'unique_works':
      return new Set(owned.map((card) => card.workId)).size;
    case 'legendary_count':
      return owned.filter((card) => rank(card.rarity) >= 4).length;
    case 'mythic_count':
      return owned.filter((card) => rank(card.rarity) >= 5).length;
    case 'divine_count':
      return owned.filter((card) => rank(card.rarity) >= 7).length;
    case 'secret_count':
      return owned.filter((card) => card.rarity === 'secret').length;
    case 'free_packs':
      return state.freeClaims;
    case 'missions_claimed':
      return Object.keys(state.missionClaims).length;
    case 'achievements':
      return Object.keys(state.achievementClaims).length;
    case 'forge_crafts':
      return state.forgeCrafts;
    case 'melted_cards':
      return state.meltedCards;
    case 'shards_earned':
      return state.shardsEarned;
    case 'expeditions_done':
      return state.expeditionsDone;
    case 'expeditions_won':
      return state.expeditionsWon;
    case 'talent_levels':
      return talentTotal(state);
    case 'pass_claimed':
      return Object.keys(state.passClaims).length;
    default:
      return 0;
  }
}

function missionProgress(state: SoloState, data: StaticData, def: SoloMissionDef): number {
  const raw = COUNTER_METRICS.has(def.metric)
    ? state.counters[`${missionPeriod(def.scope)}:${def.metric}`] ?? 0
    : soloMetric(state, data, def.metric);
  return Math.min(raw, def.target);
}

function missionList(state: SoloState, data: StaticData): Mission[] {
  return MISSIONS.map((def) => {
    const claimed = Boolean(state.missionClaims[`${missionPeriod(def.scope)}:${def.id}`]);
    const progress = missionProgress(state, data, def);
    return {
      id: def.id,
      code: def.code,
      title: def.title,
      description: def.description,
      scope: def.scope,
      difficulty: def.difficulty,
      target: def.target,
      progress,
      rewardCoins: def.coins,
      rewardGems: def.gems,
      rewardXp: def.xp,
      claimed,
      completesAt: missionEnd(def.scope),
      readyToClaim: progress >= def.target && !claimed,
    };
  });
}

function achievementList(state: SoloState, data: StaticData): Achievement[] {
  return ACHIEVEMENTS.map((def) => {
    const progress = Math.min(soloMetric(state, data, def.metric), def.target);
    if (progress >= def.target && !state.unlockedAchievements[def.code]) {
      state.unlockedAchievements[def.code] = nowIso();
    }
    return {
      id: def.id,
      code: def.code,
      title: def.title,
      description: def.description,
      metric: def.metric,
      target: def.target,
      progress,
      rewardCoins: def.coins,
      rewardGems: def.gems,
      rewardXp: def.xp,
      unlockedAt: state.unlockedAchievements[def.code] ?? null,
      claimed: Boolean(state.achievementClaims[def.code]),
      hidden: def.hidden,
      rarity: def.rarity,
    };
  });
}

function expeditionView(state: SoloState, data: StaticData): SoloExpedition | null {
  const expedition = state.expedition;
  if (!expedition) return null;
  const template = EXPEDITIONS.find((entry) => entry.code === expedition.templateCode);
  const cardsById = new Map(data.cards.map((card) => [card.id, card]));
  const team: SoloExpeditionTeamCard[] = [];
  for (const userCardId of expedition.cardIds) {
    const copy = state.copies.find((entry) => entry.userCardId === userCardId);
    if (!copy) continue;
    const card = cardsById.get(copy.cardId);
    if (!card) continue;
    team.push({
      userCardId: copy.userCardId,
      cardId: card.id,
      name: card.name,
      rarity: card.rarity,
      variant: card.variant,
      workName: card.workName,
      imageUrl: card.imageUrl,
      glyph: card.glyph,
      palette: card.palette,
      artSeed: card.artSeed,
      workKind: card.workKind,
    });
  }
  return {
    id: expedition.id,
    templateCode: expedition.templateCode,
    templateName: template?.name ?? 'Expédition',
    description: template?.description ?? 'Une expédition aux frontières du multivers.',
    startedAt: expedition.startedAt,
    endsAt: expedition.endsAt,
    durationMin: Math.max(1, Math.round((new Date(expedition.endsAt).getTime() - new Date(expedition.startedAt).getTime()) / 60000)),
    power: expedition.power,
    chance: expedition.chance,
    rewardCoins: expedition.rewardCoins,
    rewardGems: expedition.rewardGems,
    rewardShards: expedition.rewardShards,
    rewardXp: expedition.rewardXp,
    team,
  };
}

function startExpedition(state: SoloState, data: StaticData, body: any): SoloExpedition {
  if (state.expedition) {
    if (new Date(state.expedition.endsAt).getTime() > Date.now()) fail('Une expédition est déjà en cours.');
    fail('Réclame d’abord l’expédition terminée.');
  }
  const template = EXPEDITIONS.find((entry) => entry.code === String(body.template ?? ''));
  if (!template) fail('Expédition inconnue.');
  const rawIds: number[] = Array.isArray(body.cardIds) ? body.cardIds.map(Number).filter((id: number) => Number.isFinite(id)) : [];
  const cardIds = [...new Set(rawIds)].slice(0, 3);
  if (cardIds.length === 0) fail('Choisis au moins une carte pour partir.');
  const cardsById = new Map(data.cards.map((card) => [card.id, card]));
  const selected = cardIds.map((id) => state.copies.find((copy) => copy.userCardId === id));
  if (selected.some((copy) => !copy)) fail('Une carte choisie est introuvable.');
  const power = selected.reduce((sum, copy) => {
    const card = copy ? cardsById.get(copy.cardId) : undefined;
    return sum + (card ? RARITY[card.rarity].tier : 0);
  }, 0);
  if (power < template.minPower) fail(`Puissance ${power}/${template.minPower}. Choisis des cartes plus rares.`);
  const duration = expeditionDuration(state, template.durationMin);
  const multiplier = 1 + Math.max(0, power - template.minPower) * 0.05;
  state.expedition = {
    id: Date.now(),
    templateCode: template.code,
    startedAt: nowIso(),
    endsAt: new Date(Date.now() + duration * 60000).toISOString(),
    cardIds,
    power,
    chance: Math.min(95, 55 + (power - template.minPower) * 4),
    rewardCoins: Math.round(template.rewardCoins * multiplier),
    rewardGems: Math.round(template.rewardGems * multiplier),
    rewardShards: Math.round(template.rewardShards * multiplier),
    rewardXp: Math.round(template.rewardXp * multiplier),
  };
  bumpCounter(state, 'expedition_start', 1);
  saveState(state);
  return expeditionView(state, data)!;
}

function collectExpedition(state: SoloState): SoloExpeditionResult {
  const expedition = state.expedition;
  if (!expedition) fail('Aucune expédition en cours.');
  const remaining = new Date(expedition.endsAt).getTime() - Date.now();
  if (remaining > 0) fail(`L’expédition revient dans ${Math.max(1, Math.ceil(remaining / 60000))} min.`);
  const template = EXPEDITIONS.find((entry) => entry.code === expedition.templateCode);
  const success = Math.random() * 100 < expedition.chance;
  const coins = success ? expedition.rewardCoins : Math.round(expedition.rewardCoins * 0.25);
  const gems = success ? expedition.rewardGems : 0;
  const shards = success ? expedition.rewardShards : 0;
  const xpBase = success ? expedition.rewardXp : Math.round(expedition.rewardXp * 0.2);
  state.coins += coins;
  state.gems += gems;
  state.shards += shards;
  state.shardsEarned += shards;
  const progression = addXp(state, xpBase);
  state.expeditionsDone += 1;
  if (success) state.expeditionsWon += 1;
  bumpCounter(state, 'expedition_done', 1);
  if (success) bumpCounter(state, 'expedition_success', 1);
  state.expedition = null;
  saveState(state);
  return {
    success,
    coins,
    gems,
    shards,
    xp: progression.gained,
    message: success
      ? `« ${template?.name ?? 'Expédition'} » réussie · +${coins} ◈${gems ? ` · +${gems} ◇` : ''}${shards ? ` · +${shards} ✦` : ''}.`
      : `« ${template?.name ?? 'Expédition'} » échouée · consolation de ${coins} ◈ et ${progression.gained} XP.`,
  };
}

function hqRoster(state: SoloState, data: StaticData): SoloExpeditionTeamCard[] {
  const cardsById = new Map(data.cards.map((card) => [card.id, card]));
  const seen = new Set<number>();
  const copies = [...state.copies].sort((a, b) => {
    const cardA = cardsById.get(a.cardId);
    const cardB = cardsById.get(b.cardId);
    return (cardB ? rank(cardB.rarity) : 0) - (cardA ? rank(cardA.rarity) : 0) || b.obtainedAt.localeCompare(a.obtainedAt);
  });
  const out: SoloExpeditionTeamCard[] = [];
  for (const copy of copies) {
    const card = cardsById.get(copy.cardId);
    if (!card || seen.has(card.id)) continue;
    seen.add(card.id);
    out.push({
      userCardId: copy.userCardId,
      cardId: card.id,
      name: card.name,
      rarity: card.rarity,
      variant: card.variant,
      workName: card.workName,
      imageUrl: card.imageUrl,
      glyph: card.glyph,
      palette: card.palette,
      artSeed: card.artSeed,
      workKind: card.workKind,
    });
    if (out.length >= 60) break;
  }
  return out;
}

function hqStats(state: SoloState, data: StaticData): SoloHQStats {
  const collection = collectionStats(state, data);
  return {
    packsOpened: Object.values(state.packCounts).reduce((sum, count) => sum + count, 0),
    freePacks: state.freeClaims,
    forgeCrafts: state.forgeCrafts,
    meltedCards: state.meltedCards,
    shardsEarned: state.shardsEarned,
    expeditionsDone: state.expeditionsDone,
    expeditionsWon: state.expeditionsWon,
    dailyStreak: state.daily.streak,
    uniqueCards: collection.uniqueCards,
    completion: collection.completion,
    totalValue: collection.totalValue,
    talentLevels: talentTotal(state),
  };
}

function talentViews(state: SoloState): SoloTalent[] {
  return TALENT_DEFS.map((def) => {
    const level = talentLevel(state, def.code);
    const maxed = level >= def.maxLevel;
    const cost = maxed ? { coins: 0, gems: 0 } : talentCost(level);
    return {
      code: def.code,
      name: def.name,
      description: def.description,
      icon: def.icon,
      level,
      maxLevel: def.maxLevel,
      effect: def.effect(level),
      nextEffect: maxed ? 'Niveau maximum' : def.effect(level + 1),
      costCoins: cost.coins,
      costGems: cost.gems,
      maxed,
    };
  });
}

function passViews(state: SoloState, data: StaticData): SoloPassTier[] {
  return PASS_TIERS.map((def) => ({
    id: def.id,
    code: def.code,
    title: def.title,
    description: def.description,
    metric: def.metric,
    target: def.target,
    progress: Math.min(soloMetric(state, data, def.metric), def.target),
    claimed: Boolean(state.passClaims[def.code]),
    rewardCoins: def.coins,
    rewardGems: def.gems,
    rewardShards: def.shards,
    rewardXp: def.xp,
  }));
}

function hqView(state: SoloState, data: StaticData): SoloHQView {
  const progression = levelFromXp(state.xp);
  return {
    coins: state.coins,
    gems: state.gems,
    shards: state.shards,
    level: progression.level,
    xpIntoLevel: progression.into,
    xpForNext: progression.next,
    expedition: expeditionView(state, data),
    templates: EXPEDITIONS.map((template) => ({ ...template, durationMin: expeditionDuration(state, template.durationMin) })),
    roster: hqRoster(state, data),
    talents: talentViews(state),
    pass: passViews(state, data),
    stats: hqStats(state, data),
  };
}

function buyTalent(state: SoloState, body: any): { code: SoloTalentCode; level: number } {
  const code = String(body.code ?? '') as SoloTalentCode;
  const def = TALENT_DEFS.find((entry) => entry.code === code);
  if (!def) fail('Talent inconnu.');
  const level = talentLevel(state, code);
  if (level >= def.maxLevel) fail('Ce talent est déjà au maximum.');
  const cost = talentCost(level);
  if (state.coins < cost.coins) fail('Coins insuffisants.');
  if (state.gems < cost.gems) fail('Gems insuffisants.');
  state.coins -= cost.coins;
  state.gems -= cost.gems;
  state.talents[code] = level + 1;
  bumpCounter(state, 'talent_buy', 1);
  saveState(state);
  return { code, level: level + 1 };
}

function claimPassTier(state: SoloState, data: StaticData, id: number): { coins: number; gems: number; shards: number; xp: number } {
  const tier = PASS_TIERS.find((entry) => entry.id === id);
  if (!tier) fail('Palier introuvable', 404);
  if (state.passClaims[tier.code]) fail('Palier déjà réclamé.');
  if (soloMetric(state, data, tier.metric) < tier.target) fail('Ce palier n’est pas encore atteint.');
  state.passClaims[tier.code] = true;
  state.coins += tier.coins;
  state.gems += tier.gems;
  state.shards += tier.shards;
  state.shardsEarned += tier.shards;
  const progression = addXp(state, tier.xp);
  bumpCounter(state, 'pass_claim', 1);
  saveState(state);
  return { coins: tier.coins, gems: tier.gems, shards: tier.shards, xp: progression.gained };
}

export interface SoloRequestResult {
  handled: boolean;
  value?: unknown;
}

function parseBody(init?: RequestInit): any {
  if (!init?.body) return {};
  try {
    return JSON.parse(String(init.body));
  } catch {
    return {};
  }
}

/** Draw one pack, pay it and update the pity counter. Used by the single and the batch route. */
function soloDrawPack(
  state: SoloState,
  def: SoloBoosterDef,
  data: StaticData,
  currency: 'coins' | 'gems',
): { draws: PackCardResult[]; xpGained: number; leveledUp: boolean; level: number; free: boolean } {
  const slug = def.slug;
  const free = isFreeBooster(def);
  if (free) {
    const bank = freeBankState(state);
    if (bank.whole < 1) {
      const minutes = bank.nextAt
        ? Math.max(1, Math.ceil((new Date(bank.nextAt).getTime() - Date.now()) / 60000))
        : FREE_COOLDOWN_MIN;
      fail(`Aucun sceau gratuit en réserve. Le prochain arrive dans ${minutes} min.`);
    }
    if (!consumeFreeCharge(state)) fail(`Aucun sceau gratuit en réserve. Le prochain arrive dans ${FREE_COOLDOWN_MIN} min.`);
    state.freeClaims += 1;
  } else {
    const costCoins = currency === 'coins' ? def.priceCoins : 0;
    const costGems = currency === 'gems' ? def.priceGems : 0;
    if (currency === 'gems' && def.priceGems <= 0) fail('Ce booster ne s’achète pas en gems.');
    if (state.coins < costCoins) fail('Coins insuffisants.');
    if (state.gems < costGems) fail('Gems insuffisants.');
    state.coins -= costCoins;
    state.gems -= costGems;
  }
  const pool = boosterPool(def, state, data);
  if (pool.length === 0) fail('Ce booster est momentanément vide.');
  const byRarity = new Map<Rarity, Card[]>();
  for (const card of pool) {
    const list = byRarity.get(card.rarity) ?? [];
    list.push(card);
    byRarity.set(card.rarity, list);
  }
  const counter = state.pity[slug] ?? 0;
  const pityForced = counter + 1 >= PITY_THRESHOLD;
  const draws: PackCardResult[] = [];
  for (let index = 0; index < def.cardsPerPack; index += 1) {
    let rarity = pickRarity(def.odds);
    if (index === def.cardsPerPack - 1 && rank(rarity) < 2) rarity = 'rare';
    if (pityForced && index === def.cardsPerPack - 1) rarity = 'mythic';
    const fortune = talentLevel(state, 'fortune');
    if (fortune > 0 && rank(rarity) < 3 && Math.random() < fortune * 0.03) rarity = 'epic';
    let candidates = byRarity.get(rarity) ?? [];
    let fallback = rank(rarity);
    while (candidates.length === 0 && fallback > 0) {
      fallback -= 1;
      candidates = byRarity.get(RARITY_ORDER[fallback]) ?? [];
    }
    if (candidates.length === 0) continue;
    const card = candidates[Math.floor(Math.random() * candidates.length)];
    let serial: number | null = null;
    if (card.serialMax !== null) {
      const issued = state.serialIssued[card.id] ?? 0;
      if (issued >= card.serialMax) continue;
      serial = issued + 1;
      state.serialIssued[card.id] = serial;
    }
    const isNew = !state.copies.some((copy) => copy.cardId === card.id);
    const copy = addCopy(state, card.id, 'booster', serial);
    draws.push({ userCardId: copy.userCardId, serial, isNew, card: cardWithOwner(card, copy) });
  }
  const best = draws.reduce((max, draw) => Math.max(max, rank(draw.card.rarity)), 0);
  state.pity[slug] = best >= 4 ? 0 : counter + 1;
  state.packCounts[slug] = (state.packCounts[slug] ?? 0) + 1;
  bumpCounter(state, 'open_pack', 1);
  if (free) bumpCounter(state, 'free_pack', 1);
  const epicPlus = draws.filter((draw) => rank(draw.card.rarity) >= 3).length;
  if (epicPlus > 0) bumpCounter(state, 'epic_pull', epicPlus);
  const freshCards = draws.filter((draw) => draw.isNew).length;
  if (freshCards > 0) bumpCounter(state, 'new_card', freshCards);
  const xpGained = draws.reduce((sum, draw) => sum + 8 + rank(draw.card.rarity) * 5, 0);
  const progression = addXp(state, xpGained);
  return { draws, xpGained: progression.gained, leveledUp: progression.leveledUp, level: progression.level, free };
}

/** How many packs the request may open: the asked count, the wallet and the batch cap. */
function soloAllowedCount(state: SoloState, def: SoloBoosterDef, currency: 'coins' | 'gems', requested: number): number {
  let count = Math.max(1, Math.min(MAX_BATCH_OPEN, Math.floor(requested) || 1));
  if (isFreeBooster(def)) {
    const bank = freeBankState(state);
    if (bank.whole < 1) fail(`Aucun sceau gratuit en réserve. Le prochain arrive dans ${FREE_COOLDOWN_MIN} min.`);
    return Math.min(count, bank.whole);
  }
  const price = currency === 'coins' ? def.priceCoins : def.priceGems;
  if (price <= 0) fail(currency === 'coins' ? 'Ce booster ne s’achète pas en coins.' : 'Ce booster ne s’achète pas en gems.');
  const balance = currency === 'coins' ? state.coins : state.gems;
  const affordable = Math.floor(balance / price);
  if (affordable < 1) fail(currency === 'coins' ? 'Coins insuffisants.' : 'Gems insuffisants.');
  return Math.min(count, affordable);
}

export function soloRequest(pathname: string, search: URLSearchParams, init: RequestInit | undefined, data: StaticData): SoloRequestResult {
  const method = (init?.method ?? 'GET').toUpperCase();
  const state = loadState();
  seedStarterCards(state, data);
  const cardsById = new Map(data.cards.map((card) => [card.id, card]));

  if (pathname === '/me') {
    return { handled: true, value: { user: userFor(state) } };
  }

  if (pathname === '/codes/redeem' && method === 'POST') {
    const code = String(parseBody(init).code ?? '').trim().toLowerCase();
    const reward = SECRET_CODES[code];
    if (!reward) fail('Code inconnu.', 404);
    state.coins += reward.coins;
    state.gems += reward.gems;
    saveState(state);
    return { handled: true, value: { coins: reward.coins, gems: reward.gems } };
  }

  if (pathname === '/economy/daily' && method === 'GET') {
    return { handled: true, value: dailyView(state) };
  }

  if (pathname === '/economy/daily' && method === 'POST') {
    return { handled: true, value: claimDailyReward(state) };
  }

  if (pathname === '/forge/summary' && method === 'GET') {
    return { handled: true, value: forgeSummary(state, data) };
  }

  if (pathname === '/forge/cards' && method === 'GET') {
    return { handled: true, value: forgeCards(state, data, search) };
  }

  if (pathname === '/forge/melt' && method === 'POST') {
    const body = parseBody(init);
    const cardId = body.cardId === undefined || body.cardId === null ? null : Number(body.cardId);
    return { handled: true, value: meltDuplicates(state, data, Number.isFinite(cardId) ? cardId : null, Boolean(body.all)) };
  }

  if (pathname === '/forge/craft' && method === 'POST') {
    const cardId = Number(parseBody(init).cardId);
    if (!Number.isFinite(cardId)) fail('Carte invalide.');
    return { handled: true, value: craftCard(state, data, cardId) };
  }

  if (pathname === '/solo/hq' && method === 'GET') {
    return { handled: true, value: hqView(state, data) };
  }

  if (pathname === '/solo/expedition/start' && method === 'POST') {
    return { handled: true, value: startExpedition(state, data, parseBody(init)) };
  }

  if (pathname === '/solo/expedition/collect' && method === 'POST') {
    return { handled: true, value: collectExpedition(state) };
  }

  if (pathname === '/solo/talent/buy' && method === 'POST') {
    return { handled: true, value: buyTalent(state, parseBody(init)) };
  }

  const passClaimMatch = pathname.match(/^\/solo\/pass\/(\d+)\/claim$/);
  if (passClaimMatch && method === 'POST') {
    return { handled: true, value: claimPassTier(state, data, Number(passClaimMatch[1])) };
  }

  if (pathname === '/boosters' && method === 'GET') {
    return { handled: true, value: BOOSTERS.map((def) => boosterView(def, state, data)) };
  }

  if (pathname === '/boosters/pity' && method === 'GET') {
    return { handled: true, value: { threshold: PITY_THRESHOLD, counters: { ...state.pity } } };
  }

  const openMatch = pathname.match(/^\/boosters\/([^/]+)\/open$/);
  if (openMatch && method === 'POST') {
    const def = BOOSTERS.find((entry) => entry.slug === decodeURIComponent(openMatch[1]));
    if (!def) fail('Booster introuvable', 404);
    const currency = parseBody(init).currency === 'gems' ? 'gems' : 'coins';
    const pack = soloDrawPack(state, def, data, currency);
    saveState(state);
    const opening: PackOpening = {
      openingId: state.packCounts[def.slug],
      booster: { slug: def.slug, name: def.name, art: def.art },
      cards: pack.draws,
      pity: { counter: state.pity[def.slug], threshold: PITY_THRESHOLD },
      free: pack.free,
      xpGained: pack.xpGained,
      leveledUp: pack.leveledUp,
      newLevel: pack.level,
    };
    return { handled: true, value: opening };
  }

  const openManyMatch = pathname.match(/^\/boosters\/([^/]+)\/open-many$/);
  if (openManyMatch && method === 'POST') {
    const def = BOOSTERS.find((entry) => entry.slug === decodeURIComponent(openManyMatch[1]));
    if (!def) fail('Booster introuvable', 404);
    const body = parseBody(init);
    const currency = body.currency === 'gems' ? 'gems' : 'coins';
    const count = soloAllowedCount(state, def, currency, Number(body.count ?? 1));
    const priceCoins = isFreeBooster(def) ? 0 : currency === 'coins' ? def.priceCoins : 0;
    const priceGems = isFreeBooster(def) ? 0 : currency === 'gems' ? def.priceGems : 0;
    const packs: PackBatchResult['packs'] = [];
    let xpGained = 0;
    let leveledUp = false;
    let level = 1;
    for (let index = 0; index < count; index += 1) {
      const pack = soloDrawPack(state, def, data, currency);
      xpGained += pack.xpGained;
      leveledUp = leveledUp || pack.leveledUp;
      level = pack.level;
      packs.push({
        openingId: state.packCounts[def.slug],
        cards: pack.draws,
        pity: { counter: state.pity[def.slug], threshold: PITY_THRESHOLD },
      });
    }
    saveState(state);
    const result: PackBatchResult = {
      booster: { slug: def.slug, name: def.name, art: def.art },
      packs,
      openedCount: packs.length,
      free: isFreeBooster(def),
      totalCostCoins: priceCoins * packs.length,
      totalCostGems: priceGems * packs.length,
      xpGained,
      leveledUp,
      newLevel: level,
    };
    return { handled: true, value: result };
  }

  if (pathname === '/collection/stats' && method === 'GET') {
    return { handled: true, value: collectionStats(state, data) };
  }

  if (pathname === '/collection/completions' && method === 'GET') {
    return { handled: true, value: completions(state, data) };
  }

  if (pathname === '/collection/favorite' && method === 'POST') {
    const cardId = Number(parseBody(init).cardId);
    toggleFavorite(state, cardId);
    return { handled: true, value: { ok: true } };
  }

  const favoriteCardMatch = pathname.match(/^\/collection\/favorite-card\/(\d+)$/);
  if (favoriteCardMatch && method === 'POST') {
    toggleFavorite(state, Number(favoriteCardMatch[1]));
    return { handled: true, value: { ok: true } };
  }

  const favoriteCopyMatch = pathname.match(/^\/collection\/copy\/(\d+)\/favorite$/);
  if (favoriteCopyMatch && method === 'POST') {
    const copy = state.copies.find((entry) => entry.userCardId === Number(favoriteCopyMatch[1]));
    if (!copy) fail('Exemplaire introuvable', 404);
    copy.favorite = !copy.favorite;
    saveState(state);
    return { handled: true, value: { ok: true } };
  }

  const claimMatch = pathname.match(/^\/collection\/claim\/(\d+)$/);
  if (claimMatch && method === 'POST') {
    const workId = Number(claimMatch[1]);
    const row = completions(state, data).find((work) => work.id === workId);
    if (!row) fail('Collection introuvable', 404);
    if (row.percent < 100) fail('Cette collection n’est pas complète.');
    if (row.claimed) fail('Récompense déjà réclamée.');
    state.claims.push(workId);
    state.gems += row.rewardGems;
    state.coins += row.rewardCoins;
    addXp(state, 250);
    saveState(state);
    return { handled: true, value: { gems: row.rewardGems, coins: row.rewardCoins } };
  }

  if (pathname === '/collection' && method === 'GET') {
    return { handled: true, value: collectionList(state, data, search) };
  }

  if (pathname === '/inventory' && method === 'GET') {
    return { handled: true, value: inventoryList(state, data, search) };
  }

  if (pathname === '/market' && method === 'GET') {
    seedMarket(state, data);
    settleAuctions(state, data);
    return { handled: true, value: marketList(state, data, search) };
  }

  if (pathname === '/market/mine' && method === 'GET') {
    seedMarket(state, data);
    settleAuctions(state, data);
    return { handled: true, value: marketMine(state, data) };
  }

  if (pathname === '/market/history' && method === 'GET') {
    const page = Math.max(1, Number(search.get('page') ?? 1) || 1);
    const perPage = 20;
    const sales = [...state.transactions].reverse().map((transaction) => {
      const card = cardsById.get(transaction.cardId);
      return {
        id: transaction.id,
        price: transaction.price,
        fee: transaction.fee,
        createdAt: transaction.createdAt,
        buyer: transaction.buyer,
        seller: transaction.seller,
        card: card ? { id: card.id, name: card.name, rarity: card.rarity, variant: card.variant, workName: card.workName } : null,
      };
    });
    return { handled: true, value: { sales: sales.slice((page - 1) * perPage, page * perPage), total: sales.length, pages: Math.max(1, Math.ceil(sales.length / perPage)) } };
  }

  if (pathname === '/market/list' && method === 'POST') {
    const body = parseBody(init);
    const copy = state.copies.find((entry) => entry.userCardId === Number(body.userCardId));
    if (!copy) fail('Carte introuvable dans ton inventaire', 404);
    if (state.listings.some((listing) => listing.status === 'active' && listing.userCardId === copy.userCardId)) fail('Cette carte est déjà en vente.', 409);
    const kind = body.kind === 'auction' ? 'auction' : 'fixed';
    const price = Math.floor(Number(body.price));
    if (!Number.isFinite(price) || price < 1) fail('Prix invalide.');
    const hours = Math.min(168, Math.max(1, Math.floor(Number(body.hours) || 24)));
    const listing: SoloListing = {
      id: state.nextListingId++,
      kind,
      price,
      highestBid: null,
      highestBidder: null,
      endsAt: kind === 'auction' ? new Date(Date.now() + hours * 3600000).toISOString() : null,
      createdAt: nowIso(),
      status: 'active',
      cardId: copy.cardId,
      userCardId: copy.userCardId,
      seller: 'you',
      sellerAvatar: '◈',
      sellerColor: '#d4af37',
      bids: [],
    };
    state.listings.push(listing);
    bumpCounter(state, 'market_list', 1);
    saveState(state);
    return { handled: true, value: { id: listing.id } };
  }

  const listingMatch = pathname.match(/^\/market\/listings\/(\d+)$/);
  if (listingMatch && method === 'GET') {
    seedMarket(state, data);
    settleAuctions(state, data);
    const listing = allListings(state).find((entry) => entry.id === Number(listingMatch[1]));
    if (!listing) fail('Annonce introuvable', 404);
    const view = listingView(state, listing, cardsById);
    const bids = listing.bids.map((bid, index) => ({
      id: index + 1,
      bidder: 'Aether',
      avatar: '◈',
      avatarColor: '#d4af37',
      amount: bid.amount,
      status: listing.status === 'sold' ? 'won' : 'active',
      createdAt: bid.createdAt,
    }));
    const sellerSales = state.transactions.filter((transaction) => transaction.seller === view.seller.username);
    return {
      handled: true,
      value: {
        listing: view,
        bids,
        offers: [],
        sellerStats: { sales: sellerSales.length, revenue: sellerSales.reduce((sum, transaction) => sum + transaction.price, 0) },
      },
    };
  }

  if (listingMatch && method === 'DELETE') {
    const listing = state.listings.find((entry) => entry.id === Number(listingMatch[1]) && entry.seller === 'you');
    if (!listing) fail('Annonce introuvable', 404);
    if (listing.status !== 'active') fail('Annonce déjà clôturée.');
    if (listing.kind === 'auction' && listing.highestBidder) fail('Des enchères sont en cours. Attends la fin de l’enchère.');
    listing.status = 'cancelled';
    saveState(state);
    return { handled: true, value: { ok: true } };
  }

  const buyMatch = pathname.match(/^\/market\/listings\/(\d+)\/buy$/);
  if (buyMatch && method === 'POST') {
    seedMarket(state, data);
    settleAuctions(state, data);
    const listing = allListings(state).find((entry) => entry.id === Number(buyMatch[1]));
    if (!listing || listing.status !== 'active') fail('Annonce introuvable ou clôturée', 404);
    if (listing.seller === 'you') fail('Tu ne peux pas acheter ta propre carte.');
    if (listing.kind === 'auction') fail('Cette annonce est une enchère. Place une offre d’enchère.');
    if (state.coins < listing.price) fail('Coins insuffisants.');
    const card = cardsById.get(listing.cardId);
    if (!card) fail('Carte introuvable', 404);
    state.coins -= listing.price;
    listing.status = 'sold';
    addCopy(state, listing.cardId, 'market', null);
    bumpCounter(state, 'market_buy', 1);
    state.transactions.push({
      id: state.nextTxId++,
      kind: 'sale',
      price: listing.price,
      fee: feeFor(listing.price),
      buyer: 'Aether',
      seller: listing.seller,
      cardId: listing.cardId,
      createdAt: nowIso(),
    });
    addXp(state, 20);
    saveState(state);
    return { handled: true, value: { ok: true, price: listing.price } };
  }

  const bidMatch = pathname.match(/^\/market\/listings\/(\d+)\/bids$/);
  if (bidMatch && method === 'POST') {
    seedMarket(state, data);
    settleAuctions(state, data);
    const listing = allListings(state).find((entry) => entry.id === Number(bidMatch[1]));
    if (!listing || listing.status !== 'active' || listing.kind !== 'auction') fail('Enchère introuvable', 404);
    if (listing.seller === 'you') fail('Tu ne peux pas enchérir sur ta propre carte.');
    if (listing.endsAt && new Date(listing.endsAt).getTime() <= Date.now()) fail('Enchère terminée.');
    const amount = Math.floor(Number(parseBody(init).amount));
    const minimum = listing.highestBid ? listing.highestBid + Math.max(1, Math.round(listing.price * 0.05)) : listing.price;
    if (!Number.isFinite(amount) || amount < minimum) fail(`Enchère minimale : ${minimum.toLocaleString('fr-FR')} coins`);
    if (state.coins < amount) fail('Coins insuffisants.');
    if (listing.highestBidder === 'you' && listing.highestBid) state.coins += listing.highestBid;
    state.coins -= amount;
    listing.highestBid = amount;
    listing.highestBidder = 'you';
    listing.bids.push({ id: listing.bids.length + 1, amount, createdAt: nowIso() });
    saveState(state);
    return { handled: true, value: { ok: true } };
  }

  if (pathname === '/market/watch' && method === 'POST') {
    const body = parseBody(init);
    if (body.targetType !== 'listing') return { handled: true, value: { watched: false } };
    const id = Number(body.targetId);
    const index = state.watch.indexOf(id);
    if (index >= 0) state.watch.splice(index, 1);
    else state.watch.push(id);
    saveState(state);
    return { handled: true, value: { watched: index < 0 } };
  }

  if (pathname === '/trades' && method === 'GET') {
    return { handled: true, value: [] };
  }

  if (pathname === '/missions' && method === 'GET') {
    return { handled: true, value: missionList(state, data) };
  }

  const missionClaimMatch = pathname.match(/^\/missions\/(\d+)\/claim$/);
  if (missionClaimMatch && method === 'POST') {
    const def = MISSIONS.find((mission) => mission.id === Number(missionClaimMatch[1]));
    if (!def) fail('Mission introuvable', 404);
    const key = `${missionPeriod(def.scope)}:${def.id}`;
    if (state.missionClaims[key]) fail('Récompense déjà réclamée.');
    if (missionProgress(state, data, def) < def.target) fail('Mission non terminée.');
    state.missionClaims[key] = true;
    state.coins += def.coins;
    state.gems += def.gems;
    const progression = addXp(state, def.xp);
    saveState(state);
    return { handled: true, value: { coins: def.coins, gems: def.gems, xp: progression.gained } };
  }

  if (pathname === '/achievements' && method === 'GET') {
    const value = achievementList(state, data);
    saveState(state);
    return { handled: true, value };
  }

  const achievementClaimMatch = pathname.match(/^\/achievements\/(\d+)\/claim$/);
  if (achievementClaimMatch && method === 'POST') {
    const def = ACHIEVEMENTS.find((achievement) => achievement.id === Number(achievementClaimMatch[1]));
    if (!def) fail('Succès introuvable', 404);
    if (state.achievementClaims[def.code]) fail('Récompense déjà réclamée.');
    if (soloMetric(state, data, def.metric) < def.target) fail('Succès non débloqué.');
    state.achievementClaims[def.code] = true;
    if (!state.unlockedAchievements[def.code]) state.unlockedAchievements[def.code] = nowIso();
    state.coins += def.coins;
    state.gems += def.gems;
    const progression = addXp(state, def.xp);
    saveState(state);
    return { handled: true, value: { coins: def.coins, gems: def.gems, xp: progression.gained } };
  }

  return { handled: false };
}

function toggleFavorite(state: SoloState, cardId: number): void {
  if (!Number.isFinite(cardId)) fail('Carte invalide');
  const index = state.favorites.indexOf(cardId);
  if (index >= 0) state.favorites.splice(index, 1);
  else state.favorites.push(cardId);
  saveState(state);
}

function collectionList(state: SoloState, data: StaticData, search: URLSearchParams) {
  const mode = search.get('mode') ?? 'owned';
  const rarity = search.get('rarity') ?? '';
  const variant = search.get('variant') ?? '';
  const kind = search.get('kind') ?? '';
  const work = search.get('work') ?? '';
  const q = (search.get('q') ?? '').trim().toLowerCase();
  const sort = search.get('sort') ?? 'recent';
  const page = Math.max(1, Number(search.get('page') ?? 1) || 1);
  const limit = 36;
  const counts = new Map<number, number>();
  const lastSeen = new Map<number, string>();
  for (const copy of state.copies) {
    counts.set(copy.cardId, (counts.get(copy.cardId) ?? 0) + 1);
    if (!lastSeen.has(copy.cardId) || copy.obtainedAt > (lastSeen.get(copy.cardId) ?? '')) lastSeen.set(copy.cardId, copy.obtainedAt);
  }
  const favorites = new Set(state.favorites);
  for (const copy of state.copies) if (copy.favorite) favorites.add(copy.cardId);
  let cards = data.cards.filter((card) => {
    const owned = counts.get(card.id) ?? 0;
    if (mode === 'missing' && !baseCard(card)) return false;
    if (mode === 'owned' && owned === 0) return false;
    if (mode === 'duplicates' && owned < 2) return false;
    if (mode === 'favorites' && !favorites.has(card.id)) return false;
    if (mode === 'missing' && owned > 0) return false;
    if (rarity && card.rarity !== rarity) return false;
    if (variant && card.variant !== variant) return false;
    if (kind && card.workKind !== kind) return false;
    if (work && card.workSlug !== work) return false;
    if (q && !`${card.name} ${card.workName} ${card.characterName ?? ''}`.toLowerCase().includes(q)) return false;
    return true;
  });
  cards = [...cards].sort((a, b) => {
    if (sort === 'value') return b.value - a.value;
    if (sort === 'rarity') return rank(b.rarity) - rank(a.rarity);
    if (sort === 'name') return a.name.localeCompare(b.name, 'fr');
    return (lastSeen.get(b.id) ?? '').localeCompare(lastSeen.get(a.id) ?? '');
  });
  const total = cards.length;
  const pages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, pages);
  const items = cards.slice((safePage - 1) * limit, safePage * limit).map((card) => ({
    ...card,
    owned: counts.get(card.id) ?? 0,
    copies: counts.get(card.id) ?? 0,
    favorite: favorites.has(card.id),
  }));
  return { items, total, page: safePage, pages };
}

function inventoryList(state: SoloState, data: StaticData, search: URLSearchParams) {
  const q = (search.get('q') ?? '').trim().toLowerCase();
  const rarity = search.get('rarity') ?? '';
  const filter = search.get('state') ?? '';
  const page = Math.max(1, Number(search.get('page') ?? 1) || 1);
  const limit = 24;
  const cardsById = new Map(data.cards.map((card) => [card.id, card]));
  const activeListing = new Map<number, SoloListing>();
  for (const listing of state.listings) {
    if (listing.status === 'active' && listing.userCardId) activeListing.set(listing.userCardId, listing);
  }
  let rows = [...state.copies].sort((a, b) => b.obtainedAt.localeCompare(a.obtainedAt)).filter((copy) => {
    const card = cardsById.get(copy.cardId);
    if (!card) return false;
    if (rarity && card.rarity !== rarity) return false;
    if (filter === 'free' && activeListing.has(copy.userCardId)) return false;
    if (filter === 'listed' && !activeListing.has(copy.userCardId)) return false;
    if (q && !`${card.name} ${card.workName} ${card.characterName ?? ''}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const total = rows.length;
  const pages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, pages);
  rows = rows.slice((safePage - 1) * limit, safePage * limit);
  const items = rows.map((copy) => {
    const card = cardsById.get(copy.cardId)!;
    const listing = activeListing.get(copy.userCardId);
    return {
      ...card,
      userCardId: copy.userCardId,
      serial: copy.serial,
      obtainedAt: copy.obtainedAt,
      favorite: copy.favorite || state.favorites.includes(copy.cardId),
      source: copy.source,
      listing: listing ? { id: listing.id, price: listing.price, kind: listing.kind, endsAt: listing.endsAt } : null,
    };
  });
  return { items, total, page: safePage, pages };
}

function marketList(state: SoloState, data: StaticData, search: URLSearchParams) {
  const cardsById = new Map(data.cards.map((card) => [card.id, card]));
  const q = (search.get('q') ?? '').trim().toLowerCase();
  const rarity = search.get('rarity') ?? '';
  const variant = search.get('variant') ?? '';
  const kind = search.get('kind') ?? '';
  const work = search.get('work') ?? '';
  const listingKind = search.get('listingKind') ?? '';
  const sort = search.get('sort') ?? 'recent';
  const page = Math.max(1, Number(search.get('page') ?? 1) || 1);
  const limit = Math.min(48, Math.max(6, Number(search.get('limit') ?? 24) || 24));
  let listings = allListings(state).filter((listing) => listing.status === 'active');
  listings = listings.filter((listing) => {
    const card = cardsById.get(listing.cardId);
    if (!card) return false;
    if (q && !`${card.name} ${card.workName} ${card.characterName ?? ''} ${listing.seller}`.toLowerCase().includes(q)) return false;
    if (rarity && card.rarity !== rarity) return false;
    if (variant && card.variant !== variant) return false;
    if (kind && card.workKind !== kind) return false;
    if (work && card.workSlug !== work) return false;
    if (listingKind === 'auction' && listing.kind !== 'auction') return false;
    if (listingKind === 'fixed' && listing.kind !== 'fixed') return false;
    return true;
  });
  listings = [...listings].sort((a, b) => {
    if (sort === 'price_asc') return a.price - b.price;
    if (sort === 'price_desc') return b.price - a.price;
    if (sort === 'value') return (cardsById.get(b.cardId)?.value ?? 0) - (cardsById.get(a.cardId)?.value ?? 0);
    if (sort === 'ending') return (a.endsAt ? new Date(a.endsAt).getTime() : Infinity) - (b.endsAt ? new Date(b.endsAt).getTime() : Infinity);
    return b.id - a.id;
  });
  const total = listings.length;
  const pages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, pages);
  const items = listings.slice((safePage - 1) * limit, safePage * limit).map((listing) => listingView(state, listing, cardsById));
  return { listings: items, total, page: safePage, limit, pages };
}

function marketMine(state: SoloState, data: StaticData) {
  const cardsById = new Map(data.cards.map((card) => [card.id, card]));
  const own = state.listings.filter((listing) => listing.seller === 'you');
  const listings = own.filter((listing) => listing.status === 'active').map((listing) => listingView(state, listing, cardsById));
  const sold = own.filter((listing) => listing.status === 'sold').slice(0, 10).map((listing) => listingView(state, listing, cardsById));
  const myBids = allListings(state)
    .filter((listing) => listing.kind === 'auction' && listing.status === 'active' && listing.highestBidder === 'you')
    .map((listing) => {
      const card = cardsById.get(listing.cardId);
      return {
        amount: listing.highestBid ?? 0,
        status: 'active',
        created_at: listing.bids[listing.bids.length - 1]?.createdAt ?? listing.createdAt,
        listing_id: listing.id,
        kind: listing.kind,
        ends_at: listing.endsAt,
        card_name: card?.name ?? 'Carte',
        rarity: card?.rarity ?? 'common',
        variant: card?.variant ?? 'standard',
        value: card?.value ?? 0,
        work_slug: card?.workSlug ?? '',
        work_name: card?.workName ?? '',
        card_id: card?.id ?? 0,
        character_name: card?.characterName ?? null,
        seller: listing.seller,
      };
    });
  return { listings, sold, offers: [], bids: [], myBids, offersSent: [] };
}

import { all, get } from './db';
import type { Card, Listing, Rarity, UserStats, Variant, WorkKind } from '../shared/types';
import { RARITIES, VARIANTS } from '../shared/config';

export const CARD_COLUMNS = `
  c.id, c.name, c.description, c.rarity, c.variant, c.edition, c.serial_max, c.value, c.art_seed,
  c.character_id, c.work_id, c.event_id, c.image_url, c.image_credit, c.image_source, c.template,
  ch.name AS character_name, ch.slug AS character_slug,
  COALESCE(ch.palette_primary, w.palette_primary) AS palette_primary,
  COALESCE(ch.palette_secondary, w.palette_secondary) AS palette_secondary,
  COALESCE(ch.palette_accent, w.palette_accent) AS palette_accent,
  COALESCE(ch.glyph, w.glyph) AS glyph,
  w.name AS work_name, w.slug AS work_slug, w.kind AS work_kind
`;

export const CARD_FROM = `
  FROM cards c
  LEFT JOIN characters ch ON ch.id = c.character_id
  JOIN works w ON w.id = c.work_id
`;

export function mapCard(row: any): Card {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    rarity: row.rarity as Rarity,
    variant: row.variant as Variant,
    edition: row.edition,
    value: row.value,
    serialMax: row.serial_max,
    artSeed: row.art_seed,
    palette: {
      primary: row.palette_primary,
      secondary: row.palette_secondary,
      accent: row.palette_accent,
    },
    glyph: row.glyph,
    characterId: row.character_id,
    characterName: row.character_name ?? null,
    characterSlug: row.character_slug ?? null,
    workId: row.work_id,
    workName: row.work_name,
    workSlug: row.work_slug,
    workKind: row.work_kind as WorkKind,
    imageUrl: row.image_url ?? null,
    imageCredit: row.image_credit ?? null,
    imageSource: row.image_source ?? null,
    ...(row.owned !== undefined ? { owned: Number(row.owned) } : {}),
    ...(row.favorite !== undefined ? { favorite: row.favorite === 1 } : {}),
    ...(row.user_card_id ? { userCardId: row.user_card_id } : {}),
    ...(row.serial !== undefined ? { serial: row.serial } : {}),
    ...(row.obtained_at ? { obtainedAt: row.obtained_at } : {}),
  };
}

export function getCard(cardId: number): Card | null {
  const row = get<any>(`SELECT ${CARD_COLUMNS} ${CARD_FROM} WHERE c.id = ?`, cardId);
  return row ? mapCard(row) : null;
}

export function cardsByIds(ids: number[]): Card[] {
  if (!ids.length) return [];
  const rows = all<any>(`SELECT ${CARD_COLUMNS} ${CARD_FROM} WHERE c.id IN (${ids.map(() => '?').join(',')})`, ...ids);
  const map = new Map(rows.map((row) => [row.id, mapCard(row)]));
  return ids.map((id) => map.get(id)).filter(Boolean) as Card[];
}

export function attachOwned(cards: Card[], userId?: number): Card[] {
  if (!userId || cards.length === 0) return cards;
  const rows = all<{ card_id: number; n: number }>(
    `SELECT card_id, COUNT(*) AS n FROM user_cards WHERE user_id = ? AND card_id IN (${cards.map(() => '?').join(',')}) GROUP BY card_id`,
    userId, ...cards.map((c) => c.id),
  );
  const counts = new Map(rows.map((r) => [r.card_id, r.n]));
  return cards.map((card) => ({ ...card, owned: counts.get(card.id) ?? 0 }));
}

interface StatsRow {
  cards_owned: number;
  unique_cards: number;
  total_value: number;
  divine_count: number;
  secret_count: number;
  mythic_count: number;
  works_completed: number;
  packs: number;
  sales: number;
  purchases: number;
  friends: number;
  achievements: number;
  discovered_works: number;
  discovered_characters: number;
  favorites: number;
  duplicates: number;
}

export function getUserStats(userId: number): UserStats {
  const row = get<StatsRow>(
    `SELECT
      (SELECT COUNT(*) FROM user_cards WHERE user_id = ?) AS cards_owned,
      (SELECT COUNT(DISTINCT card_id) FROM user_cards WHERE user_id = ?) AS unique_cards,
      (SELECT COALESCE(SUM(c.value),0) FROM user_cards uc JOIN cards c ON c.id = uc.card_id WHERE uc.user_id = ?) AS total_value,
      (SELECT COUNT(*) FROM user_cards uc JOIN cards c ON c.id = uc.card_id WHERE uc.user_id = ? AND c.rarity IN ('divine','secret')) AS divine_count,
      (SELECT COUNT(*) FROM user_cards uc JOIN cards c ON c.id = uc.card_id WHERE uc.user_id = ? AND c.rarity = 'secret') AS secret_count,
      (SELECT COUNT(*) FROM user_cards uc JOIN cards c ON c.id = uc.card_id WHERE uc.user_id = ? AND c.rarity IN ('mythic','ancient','divine','secret')) AS mythic_count,
      (SELECT COUNT(*) FROM work_completions WHERE user_id = ?) AS works_completed,
      (SELECT COUNT(*) FROM booster_opens WHERE user_id = ?) AS packs,
      (SELECT COUNT(*) FROM transactions WHERE seller_id = ?) AS sales,
      (SELECT COUNT(*) FROM transactions WHERE buyer_id = ?) AS purchases,
      (SELECT COUNT(*) FROM friends WHERE status = 'accepted' AND (requester_id = ? OR addressee_id = ?)) AS friends,
      (SELECT COUNT(*) FROM user_achievements WHERE user_id = ?) AS achievements,
      (SELECT COUNT(DISTINCT c.work_id) FROM user_cards uc JOIN cards c ON c.id = uc.card_id WHERE uc.user_id = ?) AS discovered_works,
      (SELECT COUNT(DISTINCT c.character_id) FROM user_cards uc JOIN cards c ON c.id = uc.card_id WHERE uc.user_id = ? AND c.character_id IS NOT NULL) AS discovered_characters,
      (SELECT COUNT(*) FROM user_cards WHERE user_id = ? AND favorite = 1) AS favorites,
      (SELECT COALESCE(SUM(n - 1), 0) FROM (SELECT COUNT(*) AS n FROM user_cards WHERE user_id = ? GROUP BY card_id)) AS duplicates`,
    userId, userId, userId, userId, userId, userId, userId, userId, userId, userId, userId, userId, userId, userId, userId, userId,
  )!;
  const catalog = get<{ total: number }>('SELECT COUNT(*) AS total FROM cards WHERE serial_max IS NULL AND event_id IS NULL')?.total ?? 0;
  const totalCharacters = get<{ n: number }>('SELECT COUNT(*) AS n FROM characters')?.n ?? 0;
  const totalWorks = get<{ n: number }>('SELECT COUNT(*) AS n FROM works')?.n ?? 0;
  const user = get<{ created_at: string }>('SELECT created_at FROM users WHERE id = ?', userId);
  return {
    cardsOwned: Number(row.cards_owned),
    uniqueCards: Number(row.unique_cards),
    totalValue: Number(row.total_value),
    completion: catalog > 0 ? Math.round((Number(row.unique_cards) / catalog) * 1000) / 10 : 0,
    divineCount: Number(row.divine_count),
    secretCount: Number(row.secret_count),
    mythicCount: Number(row.mythic_count),
    worksCompleted: Number(row.works_completed),
    boosterOpens: Number(row.packs),
    marketSales: Number(row.sales),
    marketPurchases: Number(row.purchases),
    friends: Number(row.friends),
    achievements: Number(row.achievements),
    discoveredCharacters: Number(row.discovered_characters),
    discoveredWorks: Number(row.discovered_works),
    joinedAt: user?.created_at ?? new Date().toISOString(),
  };
}

export function getShowcase(userId: number, userCardIds: number[]): Card[] {
  if (!userCardIds.length) return [];
  const rows = all<any>(
    `SELECT uc.id AS user_card_id, uc.serial, uc.obtained_at, uc.favorite,
      ${CARD_COLUMNS} ${CARD_FROM}
     JOIN user_cards uc ON uc.card_id = c.id
     WHERE uc.user_id = ? AND uc.id IN (${userCardIds.map(() => '?').join(',')})`,
    userId, ...userCardIds,
  );
  const map = new Map(rows.map((r) => [r.user_card_id, mapCard(r)]));
  return userCardIds.map((id) => map.get(id)).filter(Boolean) as Card[];
}

export function mapListing(row: any, viewerId?: number): Listing {
  return {
    id: row.listing_id ?? row.id,
    kind: row.kind,
    price: row.price,
    buyout: row.buyout,
    highestBid: row.highest_bid,
    bidsCount: Number(row.bids_count ?? 0),
    offersCount: Number(row.offers_count ?? 0),
    endsAt: row.ends_at,
    createdAt: row.created_at,
    status: row.status,
    seller: {
      id: row.seller_id,
      username: row.seller_username,
      avatar: row.seller_avatar,
      avatarColor: row.seller_color,
      level: row.seller_level,
    },
    card: mapCard(row),
    userCardId: row.user_card_id,
    watched: row.watched === 1,
    mine: viewerId === row.seller_id,
  };
}

export const LISTING_SELECT = `
  SELECT l.*, l.id AS listing_id, u.username AS seller_username, u.avatar AS seller_avatar, u.avatar_color AS seller_color, u.level AS seller_level,
    uc.id AS user_card_id, uc.serial, uc.obtained_at, uc.favorite,
    (SELECT COUNT(*) FROM bids b WHERE b.listing_id = l.id AND b.status IN ('active','outbid')) AS bids_count,
    (SELECT COUNT(*) FROM offers o WHERE o.listing_id = l.id AND o.status = 'pending') AS offers_count,
    ${CARD_COLUMNS}
  FROM market_listings l
  JOIN users u ON u.id = l.seller_id
  JOIN user_cards uc ON uc.id = l.user_card_id
  JOIN cards c ON c.id = uc.card_id
  LEFT JOIN characters ch ON ch.id = c.character_id
  JOIN works w ON w.id = c.work_id
`;

export function collectionStats(userId: number) {
  const byRarity = Object.fromEntries(RARITIES.map((r) => [r, 0])) as Record<Rarity, number>;
  for (const row of all<{ rarity: Rarity; n: number }>(
    'SELECT c.rarity, COUNT(*) AS n FROM user_cards uc JOIN cards c ON c.id = uc.card_id WHERE uc.user_id = ? GROUP BY c.rarity', userId,
  )) byRarity[row.rarity] = Number(row.n);
  const byVariant = Object.fromEntries(VARIANTS.map((v) => [v, 0])) as Record<Variant, number>;
  for (const row of all<{ variant: Variant; n: number }>(
    'SELECT c.variant, COUNT(*) AS n FROM user_cards uc JOIN cards c ON c.id = uc.card_id WHERE uc.user_id = ? GROUP BY c.variant', userId,
  )) byVariant[row.variant] = Number(row.n);
  const byKind = { anime: 0, manga: 0, game: 0 } as Record<WorkKind, number>;
  for (const row of all<{ kind: WorkKind; n: number }>(
    'SELECT w.kind, COUNT(*) AS n FROM user_cards uc JOIN cards c ON c.id = uc.card_id JOIN works w ON w.id = c.work_id WHERE uc.user_id = ? GROUP BY w.kind', userId,
  )) byKind[row.kind] = Number(row.n);
  const stats = getUserStats(userId);
  return {
    ...stats,
    catalogSize: get<{ n: number }>('SELECT COUNT(*) AS n FROM cards WHERE serial_max IS NULL AND event_id IS NULL')?.n ?? 0,
    byRarity,
    byVariant,
    byKind,
    favorites: get<{ n: number }>('SELECT COUNT(*) AS n FROM user_cards WHERE user_id = ? AND favorite = 1', userId)?.n ?? 0,
    totalCharacters: get<{ n: number }>('SELECT COUNT(*) AS n FROM characters')?.n ?? 0,
    totalWorks: get<{ n: number }>('SELECT COUNT(*) AS n FROM works')?.n ?? 0,
  };
}

import { Router } from 'express';
import { all, get, now, run } from '../db';
import { CARD_COLUMNS, CARD_FROM, mapCard } from '../queries';
import { bumpMissions, freeClaimState, workProgress } from '../economy';
import { requireAuth } from '../auth';
import { RARITIES } from '../../shared/config';
import type { Work, Character } from '../../shared/types';

export const catalogRouter = Router();

function mapWork(row: any): Work {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    kind: row.kind,
    franchise: row.franchise,
    description: row.description,
    year: row.year,
    genre: row.genre,
    popularity: row.popularity,
    palette: { primary: row.palette_primary, secondary: row.palette_secondary, accent: row.palette_accent },
    glyph: row.glyph,
    imageUrl: row.image_url,
    imageCredit: row.image_credit ?? null,
    imageSource: row.image_source ?? null,
    totalCards: Number(row.total_cards ?? 0),
    ownedCards: Number(row.owned_cards ?? 0),
    characterCount: Number(row.character_count ?? 0),
  };
}

function workSelect(userId: number): string {
  return `
    SELECT w.*,
      (SELECT COUNT(*) FROM cards c WHERE c.work_id = w.id AND c.serial_max IS NULL AND c.event_id IS NULL) AS total_cards,
      (SELECT COUNT(*) FROM characters ch WHERE ch.work_id = w.id) AS character_count,
      (SELECT COUNT(DISTINCT uc.card_id) FROM user_cards uc JOIN cards c ON c.id = uc.card_id
        WHERE uc.user_id = ${userId} AND c.work_id = w.id AND c.serial_max IS NULL AND c.event_id IS NULL) AS owned_cards
    FROM works w
  `;
}

catalogRouter.get('/catalog/summary', (req, res) => {
  const userId = req.user?.id ?? 0;
  const counts = get<any>(`SELECT
    (SELECT COUNT(*) FROM works) AS works,
    (SELECT COUNT(*) FROM characters) AS characters,
    (SELECT COUNT(*) FROM cards) AS cards,
    (SELECT COUNT(*) FROM cards WHERE serial_max IS NULL AND event_id IS NULL) AS base_cards,
    (SELECT COUNT(*) FROM works WHERE kind = 'anime') AS anime,
    (SELECT COUNT(*) FROM works WHERE kind = 'manga') AS manga,
    (SELECT COUNT(*) FROM works WHERE kind = 'game') AS games,
    (SELECT COUNT(*) FROM cards WHERE event_id IS NOT NULL) AS event_cards
  `);
  const featured = all<any>(`${workSelect(userId)} ORDER BY w.popularity DESC LIMIT 8`).map(mapWork);
  const recent = all<any>(`${workSelect(userId)} ORDER BY w.id DESC LIMIT 6`).map(mapWork);
  res.json({
    counts: {
      works: counts.works, characters: counts.characters, cards: counts.cards, baseCards: counts.base_cards,
      anime: counts.anime, manga: counts.manga, games: counts.games, eventCards: counts.event_cards,
    },
    featured,
    recent,
  });
});

catalogRouter.get('/works', (req, res) => {
  const userId = req.user?.id ?? 0;
  const kind = String(req.query.kind ?? '').trim();
  const q = String(req.query.q ?? '').trim();
  const sort = String(req.query.sort ?? 'popularity');
  const page = Math.max(1, Number(req.query.page ?? 1) || 1);
  const limit = Math.min(250, Math.max(6, Number(req.query.limit ?? 24) || 24));
  const where: string[] = [];
  const params: unknown[] = [];
  if (kind && ['anime', 'manga', 'game'].includes(kind)) { where.push('w.kind = ?'); params.push(kind); }
  if (q) { where.push('(w.name LIKE ? OR w.description LIKE ? OR w.genre LIKE ?)'); params.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  const order = sort === 'name' ? 'w.name ASC'
    : sort === 'year' ? 'w.year DESC'
    : sort === 'cards' ? 'total_cards DESC'
    : sort === 'new' ? 'w.id DESC'
    : 'w.popularity DESC, w.name ASC';
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = get<{ n: number }>(`SELECT COUNT(*) AS n FROM works w ${whereSql}`, ...params)?.n ?? 0;
  const rows = all<any>(
    `${workSelect(userId)} ${whereSql} ORDER BY ${order} LIMIT ? OFFSET ?`,
    ...params, limit, (page - 1) * limit,
  );
  const favorite = req.user
    ? get<{ favorite_work_id: number }>('SELECT favorite_work_id FROM users WHERE id = ?', req.user.id)?.favorite_work_id
    : null;
  res.json({
    works: rows.map((r) => ({ ...mapWork(r), favorite: r.id === favorite })),
    total, page, limit, pages: Math.max(1, Math.ceil(total / limit)),
  });
});

catalogRouter.get('/works/:slug', (req, res) => {
  const userId = req.user?.id ?? 0;
  const row = get<any>(`${workSelect(userId)} WHERE w.slug = ?`, req.params.slug);
  if (!row) {
    res.status(404).json({ error: 'Œuvre introuvable' });
    return;
  }
  const work = mapWork(row);
  const characters = all<any>(
    `SELECT ch.*,
      (SELECT COUNT(*) FROM cards c WHERE c.character_id = ch.id) AS card_count,
      (SELECT COUNT(DISTINCT uc.card_id) FROM user_cards uc JOIN cards c ON c.id = uc.card_id WHERE uc.user_id = ? AND c.character_id = ch.id) AS owned_cards
     FROM characters ch WHERE ch.work_id = ? ORDER BY ch.popularity DESC, ch.sort_order`,
    userId, work.id,
  ).map(mapCharacterRow);
  const cards = all<any>(
    `SELECT ${CARD_COLUMNS}, (SELECT COUNT(*) FROM user_cards uc WHERE uc.card_id = c.id AND uc.user_id = ?) AS owned
     ${CARD_FROM} WHERE c.work_id = ? AND c.event_id IS NULL ORDER BY c.character_id IS NULL DESC,
      CASE c.rarity WHEN 'secret' THEN 9 WHEN 'divine' THEN 8 WHEN 'ancient' THEN 7 WHEN 'mythic' THEN 6
        WHEN 'legendary' THEN 5 WHEN 'epic' THEN 4 WHEN 'rare' THEN 3 WHEN 'uncommon' THEN 2 ELSE 1 END DESC, c.id
     LIMIT 120`,
    userId, work.id,
  ).map(mapCard);
  const progress = workProgress(userId, work.id);
  const rarityBreakdown = all<{ rarity: string; n: number }>(
    `SELECT c.rarity, COUNT(*) AS n FROM cards c WHERE c.work_id = ? AND c.serial_max IS NULL AND c.event_id IS NULL GROUP BY c.rarity`,
    work.id,
  );
  const completion = req.user
    ? get<any>('SELECT claimed_at FROM work_completions WHERE user_id = ? AND work_id = ?', req.user.id, work.id)
    : null;
  const reward = get<{ name: string }>('SELECT name FROM works WHERE id = ?', work.id);
  res.json({
    work: { ...work, ownedCards: progress.owned, totalCards: progress.total },
    characters,
    cards,
    completion: {
      owned: progress.owned,
      total: progress.total,
      percent: progress.total ? Math.round((progress.owned / progress.total) * 1000) / 10 : 0,
      claimed: Boolean(completion),
      rewardGems: 15 + Math.round(work.popularity / 4),
      rewardCoins: 400 + work.popularity * 12,
      rewardTitle: `${reward?.name ?? work.name} — Sceau complet`,
    },
    rarityBreakdown,
  });
});

function mapCharacterRow(row: any): Character {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    role: row.role,
    description: row.description,
    popularity: row.popularity,
    palette: { primary: row.palette_primary, secondary: row.palette_secondary, accent: row.palette_accent },
    glyph: row.glyph,
    imageUrl: row.image_url,
    imageCredit: row.image_credit ?? null,
    imageSource: row.image_source ?? null,
    work: { id: row.work_id, slug: row.work_slug, name: row.work_name, kind: row.work_kind },
    cardCount: Number(row.card_count ?? 0),
    ownedCards: Number(row.owned_cards ?? 0),
  };
}

catalogRouter.get('/characters', (req, res) => {
  const userId = req.user?.id ?? 0;
  const category = String(req.query.category ?? '').trim();
  const workSlug = String(req.query.work ?? '').trim();
  const q = String(req.query.q ?? '').trim();
  const sort = String(req.query.sort ?? 'popularity');
  const page = Math.max(1, Number(req.query.page ?? 1) || 1);
  const limit = Math.min(60, Math.max(6, Number(req.query.limit ?? 30) || 30));
  const where: string[] = [];
  const params: unknown[] = [];
  if (category === 'anime') where.push("w.kind IN ('anime','manga')");
  if (category === 'game') where.push("w.kind = 'game'");
  if (workSlug) { where.push('w.slug = ?'); params.push(workSlug); }
  if (q) { where.push('(ch.name LIKE ? OR w.name LIKE ?)'); params.push(`%${q}%`, `%${q}%`); }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const order = sort === 'name' ? 'ch.name ASC'
    : sort === 'cards' ? 'card_count DESC'
    : sort === 'rarity' ? 'max_rarity DESC'
    : 'ch.popularity DESC';
  const total = get<{ n: number }>(
    `SELECT COUNT(*) AS n FROM characters ch JOIN works w ON w.id = ch.work_id ${whereSql}`, ...params,
  )?.n ?? 0;
  const rows = all<any>(
    `SELECT ch.*, w.slug AS work_slug, w.name AS work_name, w.kind AS work_kind,
      (SELECT COUNT(*) FROM cards c WHERE c.character_id = ch.id) AS card_count,
      (SELECT COUNT(DISTINCT uc.card_id) FROM user_cards uc JOIN cards c ON c.id = uc.card_id WHERE uc.user_id = ? AND c.character_id = ch.id) AS owned_cards,
      (SELECT MAX(CASE c.rarity WHEN 'secret' THEN 9 WHEN 'divine' THEN 8 WHEN 'ancient' THEN 7 WHEN 'mythic' THEN 6
        WHEN 'legendary' THEN 5 WHEN 'epic' THEN 4 WHEN 'rare' THEN 3 WHEN 'uncommon' THEN 2 ELSE 1 END)
        FROM cards c WHERE c.character_id = ch.id) AS max_rarity
     FROM characters ch JOIN works w ON w.id = ch.work_id ${whereSql}
     ORDER BY ${order} LIMIT ? OFFSET ?`,
    userId, ...params, limit, (page - 1) * limit,
  );
  res.json({ characters: rows.map(mapCharacterRow), total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) });
});

catalogRouter.get('/characters/:slug', (req, res) => {
  const userId = req.user?.id ?? 0;
  const row = get<any>(
    `SELECT ch.*, w.slug AS work_slug, w.name AS work_name, w.kind AS work_kind,
      (SELECT COUNT(*) FROM cards c WHERE c.character_id = ch.id) AS card_count,
      (SELECT COUNT(DISTINCT uc.card_id) FROM user_cards uc JOIN cards c ON c.id = uc.card_id WHERE uc.user_id = ? AND c.character_id = ch.id) AS owned_cards
     FROM characters ch JOIN works w ON w.id = ch.work_id WHERE ch.slug = ?`,
    userId, req.params.slug,
  );
  if (!row) {
    res.status(404).json({ error: 'Personnage introuvable' });
    return;
  }
  const cards = all<any>(
    `SELECT ${CARD_COLUMNS}, (SELECT COUNT(*) FROM user_cards uc WHERE uc.card_id = c.id AND uc.user_id = ?) AS owned
     ${CARD_FROM} WHERE c.character_id = ? ORDER BY c.serial_max IS NOT NULL, c.value DESC`,
    userId, row.id,
  ).map(mapCard);
  res.json({ character: mapCharacterRow(row), cards });
});

catalogRouter.get('/cards/:id', (req, res) => {
  const cardId = Number(req.params.id);
  if (!Number.isFinite(cardId)) {
    res.status(400).json({ error: 'Identifiant invalide' });
    return;
  }
  const userId = req.user?.id ?? 0;
  const row = get<any>(
    `SELECT ${CARD_COLUMNS}, (SELECT COUNT(*) FROM user_cards uc WHERE uc.card_id = c.id AND uc.user_id = ?) AS owned
     ${CARD_FROM} WHERE c.id = ?`,
    userId, cardId,
  );
  if (!row) {
    res.status(404).json({ error: 'Carte introuvable' });
    return;
  }
  const card = mapCard(row);
  const copies = req.user ? all<any>(
    `SELECT uc.id AS user_card_id, uc.serial, uc.obtained_at, uc.favorite, uc.source,
      l.id AS listing_id, l.price AS listing_price, l.kind AS listing_kind, l.ends_at AS listing_ends
     FROM user_cards uc
     LEFT JOIN market_listings l ON l.user_card_id = uc.id AND l.status = 'active'
     WHERE uc.user_id = ? AND uc.card_id = ? ORDER BY uc.id DESC`,
    req.user.id, cardId,
  ).map((c) => ({
    userCardId: c.user_card_id, serial: c.serial, obtainedAt: c.obtained_at, favorite: c.favorite === 1, source: c.source,
    listing: c.listing_id ? { id: c.listing_id, price: c.listing_price, kind: c.listing_kind, endsAt: c.listing_ends } : null,
  })) : [];
  const watched = req.user
    ? Boolean(get('SELECT 1 AS x FROM watchlist WHERE user_id = ? AND target_type = ? AND target_id = ?', req.user.id, 'card', cardId))
    : false;
  const owners = get<{ n: number }>('SELECT COUNT(DISTINCT user_id) AS n FROM user_cards WHERE card_id = ?', cardId)?.n ?? 0;
  const issued = get<{ n: number }>('SELECT COUNT(*) AS n FROM user_cards WHERE card_id = ?', cardId)?.n ?? 0;
  const history = all<any>('SELECT price, kind, created_at FROM price_history WHERE card_id = ? ORDER BY id DESC LIMIT 24', cardId)
    .map((h) => ({ price: h.price, kind: h.kind, createdAt: h.created_at }));
  const listings = all<any>(
    `SELECT l.id, l.price, l.kind, l.ends_at, u.username AS seller
     FROM market_listings l JOIN users u ON u.id = l.seller_id JOIN user_cards uc ON uc.id = l.user_card_id
     WHERE uc.card_id = ? AND l.status = 'active' ORDER BY l.price ASC LIMIT 5`, cardId,
  );
  res.json({
    card,
    owners: Number(owners),
    copies,
    issued,
    priceHistory: history.length ? history : [{ price: card.value, kind: 'estimation', createdAt: now() }],
    listings,
    watched,
  });
});

catalogRouter.post('/works/:slug/view', (req, res) => {
  const work = get<{ id: number }>('SELECT id FROM works WHERE slug = ?', req.params.slug);
  if (!work) {
    res.status(404).json({ error: 'Œuvre introuvable' });
    return;
  }
  if (req.user) {
    const existing = get('SELECT 1 AS x FROM work_views WHERE user_id = ? AND work_id = ?', req.user.id, work.id);
    if (!existing) {
      run('INSERT INTO work_views (user_id, work_id, viewed_at) VALUES (?,?,?)', req.user.id, work.id, now());
      bumpMissions(req.user.id, 'explore_work', 1, String(work.id));
    }
  }
  res.json({ ok: true });
});

catalogRouter.get('/encyclopedia/stats', (req, res) => {
  const userId = req.user?.id ?? 0;
  const totals = get<any>(`SELECT
    (SELECT COUNT(*) FROM works) AS works,
    (SELECT COUNT(*) FROM characters) AS characters,
    (SELECT COUNT(*) FROM cards WHERE event_id IS NULL) AS cards
  `);
  const discovered = req.user ? get<any>(`SELECT
    (SELECT COUNT(DISTINCT c.work_id) FROM user_cards uc JOIN cards c ON c.id = uc.card_id WHERE uc.user_id = ?) AS works,
    (SELECT COUNT(DISTINCT c.character_id) FROM user_cards uc JOIN cards c ON c.id = uc.card_id WHERE uc.user_id = ? AND c.character_id IS NOT NULL) AS characters,
    (SELECT COUNT(DISTINCT card_id) FROM user_cards WHERE user_id = ?) AS cards
  `, userId, userId, userId) : { works: 0, characters: 0, cards: 0 };
  res.json({ totals, discovered });
});

catalogRouter.get('/search', (req, res) => {
  const q = String(req.query.q ?? '').trim();
  if (q.length < 2) {
    res.json({ works: [], characters: [], cards: [] });
    return;
  }
  const like = `%${q}%`;
  const works = all<any>(`${workSelect(req.user?.id ?? 0)} WHERE w.name LIKE ? ORDER BY w.popularity DESC LIMIT 6`, like).map(mapWork);
  const characters = all<any>(
    `SELECT ch.*, w.slug AS work_slug, w.name AS work_name, w.kind AS work_kind,
      (SELECT COUNT(*) FROM cards c WHERE c.character_id = ch.id) AS card_count,
      (SELECT COUNT(DISTINCT uc.card_id) FROM user_cards uc JOIN cards c ON c.id = uc.card_id WHERE uc.user_id = ? AND c.character_id = ch.id) AS owned_cards
     FROM characters ch JOIN works w ON w.id = ch.work_id WHERE ch.name LIKE ? ORDER BY ch.popularity DESC LIMIT 8`,
    req.user?.id ?? 0, like,
  ).map(mapCharacterRow);
  const cards = all<any>(
    `SELECT ${CARD_COLUMNS} ${CARD_FROM} WHERE c.name LIKE ? ORDER BY c.value DESC LIMIT 6`, like,
  ).map(mapCard);
  res.json({ works, characters, cards });
});

catalogRouter.get('/boosters', (req, res) => {
  const rows = all<any>(
    `SELECT b.*, (SELECT COUNT(*) FROM booster_opens bo WHERE bo.booster_id = b.id) AS pack_count,
      w.slug AS featured_slug, w.name AS featured_name
     FROM boosters b LEFT JOIN works w ON w.id = b.featured_work_id
     WHERE b.active = 1 ORDER BY b.sort_order`,
  );

  res.json(rows.map((b) => {
    const free = req.user
      ? freeClaimState(req.user.id, b.id, Number(b.free_per_day ?? 0), Number(b.free_cooldown_min ?? 0))
      : { available: true, nextAt: null, charges: 1, maxCharges: 10 };
    return {
      id: b.id,
      slug: b.slug,
      name: b.name,
      category: b.category,
      description: b.description,
      priceCoins: b.price_coins,
      priceGems: b.price_gems,
      cardsPerPack: b.cards_per_pack,
      odds: JSON.parse(b.odds_json),
      art: b.art,
      active: b.active === 1,
      limitedUntil: b.limited_until,
      packCount: Number(b.pack_count ?? 0),
      freePerDay: Number(b.free_per_day ?? 0),
      freeCooldownMin: Number(b.free_cooldown_min ?? 0),
      freeAvailable: free.available,
      freeNextAt: free.nextAt,
      freeCharges: free.charges ?? 0,
      freeMaxCharges: free.maxCharges ?? 0,
      featuredWork: b.featured_slug ? { slug: b.featured_slug, name: b.featured_name } : null,
      eventId: b.event_id,
    };
  }));
});

catalogRouter.get('/rarities', (_req, res) => {
  res.json(RARITIES);
});

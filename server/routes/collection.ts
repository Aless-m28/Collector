import { Router } from 'express';
import { all, get, now, run, tx } from '../db';
import { requireAuth } from '../auth';
import { collectionStats, CARD_COLUMNS, CARD_FROM, mapCard } from '../queries';
import { addXp, bumpMissions, checkAchievements, credit, logActivity, notify, tryCompleteWork } from '../economy';

export const collectionRouter = Router();

const RARITY_CASE = `CASE c.rarity WHEN 'secret' THEN 9 WHEN 'divine' THEN 8 WHEN 'ancient' THEN 7 WHEN 'mythic' THEN 6
  WHEN 'legendary' THEN 5 WHEN 'epic' THEN 4 WHEN 'rare' THEN 3 WHEN 'uncommon' THEN 2 ELSE 1 END`;

collectionRouter.get('/collection', requireAuth, (req, res) => {
  const userId = req.user!.id;
  const mode = String(req.query.mode ?? 'owned');
  const rarity = String(req.query.rarity ?? '');
  const variant = String(req.query.variant ?? '');
  const kind = String(req.query.kind ?? '');
  const work = String(req.query.work ?? '');
  const q = String(req.query.q ?? '').trim();
  const sort = String(req.query.sort ?? 'recent');
  const page = Math.max(1, Number(req.query.page ?? 1) || 1);
  const limit = Math.min(72, Math.max(12, Number(req.query.limit ?? 36) || 36));

  const filters: string[] = [];
  const params: unknown[] = [];
  if (rarity) { filters.push('c.rarity = ?'); params.push(rarity); }
  if (variant) { filters.push('c.variant = ?'); params.push(variant); }
  if (kind) { filters.push('w.kind = ?'); params.push(kind); }
  if (work) { filters.push('w.slug = ?'); params.push(work); }
  if (q) { filters.push('(c.name LIKE ? OR w.name LIKE ? OR ch.name LIKE ?)'); params.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  const filterSql = filters.length ? `AND ${filters.join(' AND ')}` : '';

  let select = '';
  let from = '';
  let where = '';
  let group = '';
  let order = '';

  if (mode === 'missing') {
    select = `${CARD_COLUMNS}, 0 AS copies, 0 AS favorite, NULL AS user_card_id`;
    from = `${CARD_FROM}`;
    where = `WHERE c.serial_max IS NULL AND c.event_id IS NULL
      AND c.id NOT IN (SELECT card_id FROM user_cards WHERE user_id = ?) ${filterSql}`;
    order = sort === 'value' ? 'c.value DESC'
      : sort === 'rarity' ? `${RARITY_CASE} DESC`
      : 'c.work_id ASC, c.value DESC';
  } else {
    select = `${CARD_COLUMNS}, COUNT(*) AS copies, MAX(uc.favorite) AS favorite,
      MAX(uc.obtained_at) AS obtained_at, MIN(uc.id) AS user_card_id, MAX(uc.serial) AS serial`;
    from = `FROM user_cards uc JOIN cards c ON c.id = uc.card_id
      LEFT JOIN characters ch ON ch.id = c.character_id JOIN works w ON w.id = c.work_id`;
    const modeFilter = mode === 'favorites' ? 'AND uc.favorite = 1' : '';
    where = `WHERE uc.user_id = ? ${modeFilter} ${filterSql}`;
    group = 'GROUP BY c.id';
    if (mode === 'duplicates') group += ' HAVING COUNT(*) > 1';
    order = sort === 'value' ? 'c.value DESC'
      : sort === 'rarity' ? `${RARITY_CASE} DESC`
      : sort === 'name' ? 'c.name ASC'
      : sort === 'date' ? 'MIN(uc.obtained_at) DESC'
      : 'MAX(uc.obtained_at) DESC, c.value DESC';
  }

  const userParam = mode === 'missing' ? [] : [userId];
  const countRow = get<{ n: number }>(
    mode === 'missing'
      ? `SELECT COUNT(*) AS n FROM cards c LEFT JOIN characters ch ON ch.id = c.character_id JOIN works w ON w.id = c.work_id
         WHERE c.serial_max IS NULL AND c.event_id IS NULL
         AND c.id NOT IN (SELECT card_id FROM user_cards WHERE user_id = ?) ${filterSql}`
      : `SELECT COUNT(*) AS n FROM (SELECT c.id ${from} ${where} ${group})`,
    ...(mode === 'missing' ? [userId, ...params] : [userId, ...params]),
  );
  const total = Number(countRow?.n ?? 0);
  const rows = all<any>(
    `SELECT ${select} ${from} ${where} ${group} ORDER BY ${order} LIMIT ? OFFSET ?`,
    ...userParam, ...params, limit, (page - 1) * limit,
  );
  res.json({
    items: rows.map((row) => ({
      ...mapCard(row),
      copies: row.copies,
      favorite: row.favorite === 1,
      userCardId: row.user_card_id ?? undefined,
      serial: row.serial ?? null,
      obtainedAt: row.obtained_at ?? undefined,
    })),
    total, page, limit, pages: Math.max(1, Math.ceil(total / limit)),
  });
});

collectionRouter.get('/collection/stats', requireAuth, (req, res) => {
  res.json(collectionStats(req.user!.id));
});

collectionRouter.get('/collection/completions', requireAuth, (req, res) => {
  const userId = req.user!.id;
  const rows = all<any>(
    `SELECT w.id, w.slug, w.name, w.kind, w.palette_primary, w.palette_secondary, w.palette_accent, w.glyph,
      (SELECT COUNT(*) FROM cards c WHERE c.work_id = w.id AND c.serial_max IS NULL AND c.event_id IS NULL) AS total,
      (SELECT COUNT(DISTINCT uc.card_id) FROM user_cards uc JOIN cards c ON c.id = uc.card_id
        WHERE uc.user_id = ? AND c.work_id = w.id AND c.serial_max IS NULL AND c.event_id IS NULL) AS owned,
      (SELECT COUNT(*) FROM work_completions wc WHERE wc.user_id = ? AND wc.work_id = w.id) AS claimed
     FROM works w
     ORDER BY (CAST(owned AS REAL) / CASE WHEN total = 0 THEN 1 ELSE total END) DESC, w.popularity DESC`,
    userId, userId,
  );
  res.json(rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    kind: r.kind,
    palette: { primary: r.palette_primary, secondary: r.palette_secondary, accent: r.palette_accent },
    glyph: r.glyph,
    owned: Number(r.owned),
    total: Number(r.total),
    percent: r.total ? Math.round((r.owned / r.total) * 1000) / 10 : 0,
    claimed: Boolean(r.claimed),
    rewardGems: 15 + Math.round(0 / 4) + 0,
    rewardCoins: 0,
    rewardTitle: `${r.name} — Sceau complet`,
  })).map((r) => ({ ...r, rewardGems: 15, rewardCoins: 400 })));
});

collectionRouter.post('/collection/claim/:workId', requireAuth, (req, res) => {
  const workId = Number(req.params.workId);
  if (!Number.isFinite(workId)) {
    res.status(400).json({ error: 'Identifiant invalide' });
    return;
  }
  const result = tryCompleteWork(req.user!.id, workId);
  if (!result.completed) {
    res.status(400).json({ error: 'Collection incomplète ou récompense déjà réclamée.' });
    return;
  }
  res.json({ ok: true, gems: result.rewardGems });
});

collectionRouter.post('/collection/copy/:userCardId/favorite', requireAuth, (req, res) => {
  const row = get<{ favorite: number }>('SELECT favorite FROM user_cards WHERE id = ? AND user_id = ?', Number(req.params.userCardId), req.user!.id);
  if (!row) {
    res.status(404).json({ error: 'Carte introuvable dans ta collection' });
    return;
  }
  const next = row.favorite ? 0 : 1;
  run('UPDATE user_cards SET favorite = ? WHERE id = ? AND user_id = ?', next, Number(req.params.userCardId), req.user!.id);
  if (next) bumpMissions(req.user!.id, 'favorite', 1);
  res.json({ favorite: next === 1 });
});

collectionRouter.post('/collection/favorite-card/:cardId', requireAuth, (req, res) => {
  const cardId = Number(req.params.cardId);
  const rows = all<{ id: number; favorite: number }>(
    'SELECT id, favorite FROM user_cards WHERE user_id = ? AND card_id = ?', req.user!.id, cardId,
  );
  if (!rows.length) {
    res.status(404).json({ error: 'Carte non possédée' });
    return;
  }
  const next = rows.some((r) => r.favorite) ? 0 : 1;
  run('UPDATE user_cards SET favorite = ? WHERE user_id = ? AND card_id = ?', next, req.user!.id, cardId);
  if (next) bumpMissions(req.user!.id, 'favorite', 1);
  res.json({ favorite: next === 1 });
});

collectionRouter.get('/inventory', requireAuth, (req, res) => {
  const userId = req.user!.id;
  const q = String(req.query.q ?? '').trim();
  const rarity = String(req.query.rarity ?? '');
  const state = String(req.query.state ?? '');
  const page = Math.max(1, Number(req.query.page ?? 1) || 1);
  const limit = Math.min(72, Math.max(12, Number(req.query.limit ?? 36) || 36));
  const where: string[] = ['uc.user_id = ?'];
  const params: unknown[] = [userId];
  if (q) { where.push('(c.name LIKE ? OR w.name LIKE ? OR ch.name LIKE ?)'); params.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  if (rarity) { where.push('c.rarity = ?'); params.push(rarity); }
  if (state === 'listed') where.push('l.id IS NOT NULL');
  if (state === 'free') where.push('l.id IS NULL');
  const from = `FROM user_cards uc JOIN cards c ON c.id = uc.card_id
    LEFT JOIN characters ch ON ch.id = c.character_id JOIN works w ON w.id = c.work_id
    LEFT JOIN market_listings l ON l.user_card_id = uc.id AND l.status = 'active'
    WHERE ${where.join(' AND ')}`;
  const total = get<{ n: number }>(`SELECT COUNT(*) AS n ${from}`, ...params)?.n ?? 0;
  const rows = all<any>(
    `SELECT ${CARD_COLUMNS}, uc.id AS user_card_id, uc.serial, uc.obtained_at, uc.favorite, uc.source,
      l.id AS listing_id, l.price AS listing_price, l.kind AS listing_kind, l.ends_at AS listing_ends
     ${from} ORDER BY uc.obtained_at DESC, uc.id DESC LIMIT ? OFFSET ?`,
    ...params, limit, (page - 1) * limit,
  );
  res.json({
    items: rows.map((r) => ({
      ...mapCard(r),
      userCardId: r.user_card_id,
      serial: r.serial,
      obtainedAt: r.obtained_at,
      favorite: r.favorite === 1,
      source: r.source,
      listing: r.listing_id ? { id: r.listing_id, price: r.listing_price, kind: r.listing_kind, endsAt: r.listing_ends } : null,
    })),
    total, page, limit, pages: Math.max(1, Math.ceil(total / limit)),
  });
});

/* ---------------- La Résistance ---------------- */

type PurgeMode = 'duplicates' | 'purge';

interface PurgeRow {
  user_card_id: number;
  card_id: number;
  rarity: string;
  value: number;
  favorite: number;
  listing_id: number | null;
}

/**
 * Cards below Legendary are candidates. Favorites and cards on sale are always kept.
 * "duplicates" keeps one copy of each card, "purge" discards every copy below Legendary.
 */
function resistancePlan(userId: number, mode: PurgeMode) {
  const rows = all<PurgeRow>(
    `SELECT uc.id AS user_card_id, uc.card_id, uc.favorite, c.rarity, c.value, l.id AS listing_id
     FROM user_cards uc JOIN cards c ON c.id = uc.card_id
     LEFT JOIN market_listings l ON l.user_card_id = uc.id AND l.status = 'active'
     WHERE uc.user_id = ? AND c.rarity NOT IN ('legendary','mythic','ancient','divine','secret')
     ORDER BY uc.id`,
    userId,
  );
  const free = rows.filter((row) => !row.favorite && !row.listing_id);
  const groups = new Map<number, PurgeRow[]>();
  for (const row of free) {
    const list = groups.get(row.card_id) ?? [];
    list.push(row);
    groups.set(row.card_id, list);
  }
  const discard: PurgeRow[] = [];
  for (const list of groups.values()) {
    if (mode === 'purge') discard.push(...list);
    else if (list.length > 1) discard.push(...list.slice(1));
  }
  const ratio = mode === 'purge' ? 0.5 : 0.35;
  const payout = (value: number) => Math.max(5, Math.round((value * ratio) / 5) * 5);
  return {
    mode,
    copies: discard.length,
    cards: new Set(discard.map((row) => row.card_id)).size,
    coins: discard.reduce((sum, row) => sum + payout(row.value), 0),
    protectedCount: rows.filter((row) => row.favorite || row.listing_id).length,
    remaining: rows.length - discard.length,
    ids: discard.map((row) => row.user_card_id),
  };
}

function resistanceSummary(plan: ReturnType<typeof resistancePlan>) {
  return {
    mode: plan.mode,
    copies: plan.copies,
    cards: plan.cards,
    coins: plan.coins,
    protectedCount: plan.protectedCount,
    remaining: plan.remaining,
  };
}

collectionRouter.get('/resistance/preview', requireAuth, (req, res) => {
  const userId = req.user!.id;
  const duplicates = resistancePlan(userId, 'duplicates');
  const purge = resistancePlan(userId, 'purge');
  res.json({
    duplicates: resistanceSummary(duplicates),
    purge: resistanceSummary(purge),
    totalBelowLegendary: duplicates.remaining + duplicates.copies,
  });
});

collectionRouter.post('/resistance/apply', requireAuth, (req, res) => {
  const mode: PurgeMode = req.body?.mode === 'purge' ? 'purge' : 'duplicates';
  if (mode === 'purge' && req.body?.confirm !== 'RESISTANCE') {
    res.status(400).json({ error: 'Confirmation requise pour la purge totale.' });
    return;
  }
  const userId = req.user!.id;
  const plan = resistancePlan(userId, mode);
  if (plan.copies === 0) {
    res.status(400).json({ error: mode === 'purge' ? 'Aucune carte sous Légendaire à défausser.' : 'Aucun doublon sous Légendaire à défausser.' });
    return;
  }
  tx(() => {
    for (let index = 0; index < plan.ids.length; index += 400) {
      const chunk = plan.ids.slice(index, index + 400);
      run(
        `DELETE FROM user_cards WHERE user_id = ? AND id IN (${chunk.map(() => '?').join(',')})`,
        userId, ...chunk,
      );
    }
    run(
      'INSERT INTO resistance_purges (user_id, copies, coins, created_at) VALUES (?,?,?,?)',
      userId, plan.copies, plan.coins, now(),
    );
    credit(
      userId, plan.coins, 0, 'resistance',
      mode === 'purge'
        ? `Résistance totale — ${plan.copies} cartes défaussées`
        : `Doublons défaussés — ${plan.copies} cartes`,
    );
  });
  addXp(userId, Math.min(500, 20 + plan.copies * 2));
  bumpMissions(userId, 'purge_cards', plan.copies);
  bumpMissions(userId, 'resistance_runs', 1);
  checkAchievements(userId);
  notify(userId, 'resistance', `La Résistance a défaussé ${plan.copies} cartes. +${plan.coins} coins.`);
  logActivity(userId, 'resistance', `a défaussé ${plan.copies} cartes via la Résistance`, { mode, coins: plan.coins });
  res.json({ mode, copies: plan.copies, coins: plan.coins, remaining: plan.remaining, protectedCount: plan.protectedCount });
});

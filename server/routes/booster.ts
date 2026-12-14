import { Router } from 'express';
import { all, get, now, run, tx } from '../db';
import { requireAuth, rateLimit } from '../auth';
import { addXp, bumpEvent, bumpMissions, checkAchievements, consumeFreeCharge, credit, dateKey, debit, freeClaimState, logActivity } from '../economy';
import { CARD_COLUMNS, CARD_FROM, mapCard } from '../queries';
import type { PackCardResult, Rarity } from '../../shared/types';

export const boosterRouter = Router();

const RARITY_ORDER: Rarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic', 'ancient', 'divine', 'secret'];
const PITY_THRESHOLD = 30;

interface PoolCard {
  id: number;
  rarity: Rarity;
  serial_max: number | null;
  issued: number;
}

function poolFor(booster: any): PoolCard[] {
  let filter = 'c.event_id IS NULL';
  const params: unknown[] = [];
  if (booster.event_id) {
    filter = 'c.event_id = ?';
    params.push(booster.event_id);
  } else if (booster.category === 'anime') {
    filter += " AND w.kind = 'anime'";
  } else if (booster.category === 'manga') {
    filter += " AND w.kind = 'manga'";
  } else if (booster.category === 'gaming') {
    filter += " AND w.kind = 'game'";
  } else if (booster.category === 'characters') {
    filter += ' AND c.character_id IS NOT NULL';
  } else if (booster.category === 'premium') {
    filter += " AND c.rarity NOT IN ('common','uncommon')";
  }
  return all<PoolCard>(
    `SELECT c.id, c.rarity, c.serial_max, COALESCE(sc.issued, 0) AS issued
     FROM cards c JOIN works w ON w.id = c.work_id
     LEFT JOIN serial_counters sc ON sc.card_id = c.id
     WHERE ${filter}`,
    ...params,
  );
}

function pickWeighted(odds: Record<string, number>, pool: Map<string, PoolCard[]>): Rarity {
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

function randomFrom(list: PoolCard[]): PoolCard {
  return list[Math.floor(Math.random() * list.length)];
}

boosterRouter.get('/boosters/pity', requireAuth, (req, res) => {
  const rows = all<any>(
    `SELECT b.slug, COALESCE(p.counter, 0) AS counter FROM boosters b
     LEFT JOIN pity p ON p.booster_id = b.id AND p.user_id = ? WHERE b.active = 1`, req.user!.id,
  );
  res.json({ threshold: PITY_THRESHOLD, counters: Object.fromEntries(rows.map((r) => [r.slug, r.counter])) });
});

boosterRouter.post('/boosters/:slug/open', requireAuth, rateLimit('booster', 30, 60000), (req, res) => {
  const userId = req.user!.id;
  const booster = get<any>('SELECT * FROM boosters WHERE slug = ? AND active = 1', req.params.slug);
  if (!booster) {
    res.status(404).json({ error: 'Booster introuvable' });
    return;
  }
  if (booster.limited_until && new Date(booster.limited_until).getTime() < Date.now()) {
    res.status(400).json({ error: 'Ce booster limité est terminé.' });
    return;
  }
  // A free booster carries no price: it opens on a cooldown (or once per day), for every player.
  const freeState = freeClaimState(
    userId, booster.id, Number(booster.free_per_day ?? 0), Number(booster.free_cooldown_min ?? 0),
  );
  const isFree = freeState.free;
  const currency = req.body?.currency === 'gems' ? 'gems' : 'coins';
  const costCoins = isFree ? 0 : currency === 'coins' ? booster.price_coins : 0;
  const costGems = isFree ? 0 : currency === 'gems' ? booster.price_gems : 0;
  if (!isFree && currency === 'gems' && booster.price_gems <= 0) {
    res.status(400).json({ error: 'Ce booster ne s’achète pas en gems.' });
    return;
  }
  if (!isFree && costCoins === 0 && costGems === 0) {
    res.status(400).json({ error: 'Ce booster n’a pas de prix configuré.' });
    return;
  }
  if (isFree && !freeState.available) {
    const minutes = freeState.nextAt
      ? Math.max(1, Math.ceil((new Date(freeState.nextAt).getTime() - Date.now()) / 60_000))
      : 0;
    res.status(400).json({
      error: freeState.cooldownMinutes > 0
        ? `Aucun sceau gratuit en réserve. Le prochain arrive dans ${minutes} min.`
        : 'Sceau gratuit déjà ouvert aujourd’hui. Reviens demain.',
    });
    return;
  }
  const pool = poolFor(booster);
  if (pool.length === 0) {
    res.status(400).json({ error: 'Ce booster est momentanément vide.' });
    return;
  }
  const byRarity = new Map<string, PoolCard[]>();
  for (const card of pool) {
    if (card.serial_max !== null && card.issued >= card.serial_max) continue;
    const list = byRarity.get(card.rarity) ?? [];
    list.push(card);
    byRarity.set(card.rarity, list);
  }
  const odds = JSON.parse(booster.odds_json) as Record<string, number>;
  const pityRow = get<{ counter: number }>('SELECT counter FROM pity WHERE user_id = ? AND booster_id = ?', userId, booster.id);
  let counter = pityRow?.counter ?? 0;
  const pityForced = counter + 1 >= PITY_THRESHOLD;

  const balance = get<{ coins: number; gems: number }>('SELECT coins, gems FROM users WHERE id = ?', userId);
  // Only the currency being charged must be covered.
  if (!balance || (costCoins > 0 && balance.coins < costCoins) || (costGems > 0 && balance.gems < costGems)) {
    res.status(400).json({ error: currency === 'gems' ? 'Gems insuffisants.' : 'Coins insuffisants.' });
    return;
  }

  // All draws are computed server-side inside one transaction; the client only receives the result.
  const result = tx(() => {
    if (isFree) {
      const check = freeClaimState(
        userId, booster.id, Number(booster.free_per_day ?? 0), Number(booster.free_cooldown_min ?? 0),
      );
      if (!check.available) throw Object.assign(new Error('Sceau gratuit pas encore disponible.'), { status: 400 });
      if (!consumeFreeCharge(userId, booster.id, Number(booster.free_cooldown_min ?? 0))) {
        throw Object.assign(new Error('Sceau gratuit pas encore disponible.'), { status: 400 });
      }
      const claimedAt = now();
      const slot = `${dateKey()}#${claimedAt}#${Math.random().toString(36).slice(2, 8)}`;
      run(
        'INSERT INTO free_claims (user_id, booster_id, day_key, claimed_at) VALUES (?,?,?,?)',
        userId, booster.id, slot, claimedAt,
      );
    } else if (!debit(userId, costCoins, costGems, 'booster', `Ouverture ${booster.name}`)) {
      throw Object.assign(new Error('Paiement refusé'), { status: 400 });
    }
    const draws: { card: PoolCard; isNew: boolean; serial: number | null; userCardId: number }[] = [];
    const minimumIndex = booster.category === 'premium' ? 2 : 2; // at least Rare for the final card
    for (let i = 0; i < booster.cards_per_pack; i++) {
      let rarity = pickWeighted(odds, byRarity);
      if (i === booster.cards_per_pack - 1) {
        const finalIndex = RARITY_ORDER.indexOf(rarity);
        if (finalIndex < minimumIndex) rarity = 'rare';
      }
      if (pityForced && i === booster.cards_per_pack - 1) rarity = 'mythic';
      let candidates = byRarity.get(rarity) ?? [];
      let fallbackIndex = RARITY_ORDER.indexOf(rarity);
      while (candidates.length === 0 && fallbackIndex > 0) {
        fallbackIndex -= 1;
        candidates = byRarity.get(RARITY_ORDER[fallbackIndex]) ?? [];
      }
      if (candidates.length === 0) continue;
      const card = randomFrom(candidates);
      const ownedBefore = get('SELECT 1 AS x FROM user_cards WHERE user_id = ? AND card_id = ?', userId, card.id);
      let serial: number | null = null;
      if (card.serial_max !== null) {
        const issued = get<{ issued: number }>('SELECT issued FROM serial_counters WHERE card_id = ?', card.id);
        const nextSerial = (issued?.issued ?? 0) + 1;
        if (nextSerial > card.serial_max) continue;
        serial = nextSerial;
        if (issued) run('UPDATE serial_counters SET issued = issued + 1 WHERE card_id = ?', card.id);
        else run('INSERT INTO serial_counters (card_id, issued) VALUES (?, 1)', card.id);
      }
      const insert = run(
        'INSERT INTO user_cards (user_id, card_id, serial, obtained_at, source) VALUES (?,?,?,?,?)',
        userId, card.id, serial, now(), 'booster',
      );
      draws.push({ card, isNew: !ownedBefore, serial, userCardId: insert.lastId });
      byRarity.set(card.rarity, candidates.filter((c) => c.id !== card.id).length ? candidates : candidates);
    }
    const ranking = draws.map((d) => RARITY_ORDER.indexOf(d.card.rarity));
    const best = Math.max(0, ...ranking, 0);
    const gotLegendaryPlus = best >= 4;
    counter = gotLegendaryPlus ? 0 : counter + 1;
    if (pityRow) run('UPDATE pity SET counter = ? WHERE user_id = ? AND booster_id = ?', counter, userId, booster.id);
    else run('INSERT INTO pity (user_id, booster_id, counter) VALUES (?,?,?)', userId, booster.id, counter);

    const openingId = run(
      `INSERT INTO booster_opens (user_id, booster_id, result_json, cost_coins, cost_gems, created_at)
       VALUES (?,?,?,?,?,?)`,
      userId, booster.id, JSON.stringify(draws.map((d) => ({ cardId: d.card.id, rarity: d.card.rarity, serial: d.serial }))),
      costCoins, costGems, now(),
    ).lastId;
    return { draws, openingId, counter };
  }).valueOf() as { draws: { card: PoolCard; isNew: boolean; serial: number | null; userCardId: number }[]; openingId: number; counter: number };

  // Post-transaction progression, notifications and telemetry.
  const cards: PackCardResult[] = result.draws.map((draw) => {
    const row = get<any>(`SELECT ${CARD_COLUMNS} ${CARD_FROM} WHERE c.id = ?`, draw.card.id);
    return { userCardId: draw.userCardId, serial: draw.serial, isNew: draw.isNew, card: mapCard(row) };
  });
  const xpGained = cards.reduce((sum, card) => sum + 8 + RARITY_ORDER.indexOf(card.card.rarity) * 5, 0);
  const xpResult = addXp(userId, xpGained);
  bumpMissions(userId, 'open_pack', 1);
  if (isFree) bumpMissions(userId, 'free_pack', 1);
  if (booster.event_id) bumpMissions(userId, 'event_pack', 1);
  const epicPlus = cards.filter((card) => RARITY_ORDER.indexOf(card.card.rarity) >= 3).length;
  if (epicPlus > 0) bumpMissions(userId, 'epic_pull', epicPlus);
  const newCards = cards.filter((card) => card.isNew).length;
  if (newCards > 0) bumpMissions(userId, 'new_card', newCards);
  if (booster.event_id) {
    bumpEvent(userId, booster.event_id, 10 + cards.reduce((sum, card) => sum + Math.max(0, RARITY_ORDER.indexOf(card.card.rarity) - 2) * 4, 0), 1, cards.length);
  }
  checkAchievements(userId);
  const best = cards.reduce((max, card) => Math.max(max, RARITY_ORDER.indexOf(card.card.rarity)), 0);
  if (best >= 5) {
    const top = cards.find((card) => RARITY_ORDER.indexOf(card.card.rarity) === best)!;
    logActivity(userId, 'pull', `a obtenu ${top.card.name} (${top.card.rarity})`, { cardId: top.card.id });
  }
  res.json({
    openingId: result.openingId,
    booster: { slug: booster.slug, name: booster.name, art: booster.art },
    cards,
    pity: { counter: result.counter, threshold: PITY_THRESHOLD },
    free: isFree,
    xpGained,
    leveledUp: xpResult.leveledUp,
    newLevel: xpResult.level,
  });
});

boosterRouter.get('/boosters/history', requireAuth, (req, res) => {
  const rows = all<any>(
    `SELECT bo.id, bo.result_json, bo.cost_coins, bo.cost_gems, bo.created_at, b.name, b.slug, b.art
     FROM booster_opens bo JOIN boosters b ON b.id = bo.booster_id
     WHERE bo.user_id = ? ORDER BY bo.id DESC LIMIT 20`, req.user!.id,
  );
  res.json(rows.map((r) => ({
    id: r.id,
    booster: { name: r.name, slug: r.slug, art: r.art },
    cards: JSON.parse(r.result_json),
    costCoins: r.cost_coins,
    costGems: r.cost_gems,
    createdAt: r.created_at,
  })));
});

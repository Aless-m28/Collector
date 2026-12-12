import { Router } from 'express';
import { all, get, now, run } from '../db';
import { requireAuth } from '../auth';
import {
  addXp, bumpMissions, checkAchievements, credit, dateKey, logActivity, notify,
  periodFor, weekKey,
} from '../economy';
import { collectionStats, getUserStats } from '../queries';
import { levelFromXp } from '../../shared/config';

export const economyRouter = Router();

economyRouter.get('/economy/overview', requireAuth, (req, res) => {
  const userId = req.user!.id;
  const user = get<any>('SELECT coins, gems, xp, level, last_daily, daily_streak, title FROM users WHERE id = ?', userId)!;
  const today = dateKey();
  const last = user.last_daily ? new Date(user.last_daily) : null;
  const lastKey = last ? dateKey(last) : null;
  const dailyAvailable = lastKey !== today;
  const daily = all<any>('SELECT COUNT(*) AS n, COALESCE(SUM(claimed), 0) AS claimed FROM user_missions WHERE user_id = ? AND period_key IN (?,?)', userId, dateKey(), weekKey())[0];
  const progress = levelFromXp(user.xp);
  res.json({
    coins: user.coins,
    gems: user.gems,
    xp: user.xp,
    level: progress.level,
    xpIntoLevel: progress.into,
    xpForNext: progress.next,
    title: user.title,
    daily: {
      available: dailyAvailable,
      streak: user.daily_streak,
      rewardCoins: 120 + Math.min(7, user.daily_streak + (dailyAvailable ? 1 : 0)) * 40,
      rewardGems: (user.daily_streak + 1) % 7 === 0 ? 10 : 0,
      lastClaimed: user.last_daily,
    },
    missions: { total: Number(daily.n), claimed: Number(daily.claimed) },
  });
});

economyRouter.post('/economy/daily', requireAuth, (req, res) => {
  const userId = req.user!.id;
  const user = get<any>('SELECT last_daily, daily_streak FROM users WHERE id = ?', userId)!;
  const today = dateKey();
  const lastKey = user.last_daily ? dateKey(new Date(user.last_daily)) : null;
  if (lastKey === today) {
    res.status(400).json({ error: 'Récompense déjà récupérée aujourd’hui.' });
    return;
  }
  const yesterday = dateKey(new Date(Date.now() - 86400000));
  const streak = lastKey === yesterday ? user.daily_streak + 1 : 1;
  const coins = 120 + Math.min(7, streak) * 40;
  const gems = streak % 7 === 0 ? 10 : 0;
  const nowIso = now();
  run('UPDATE users SET last_daily = ?, daily_streak = ?, updated_at = ? WHERE id = ?', nowIso, streak, nowIso, userId);
  credit(userId, coins, gems, 'daily', `Récompense journalière — série ${streak}`);
  addXp(userId, 30);
  bumpMissions(userId, 'daily_claim', 1);
  checkAchievements(userId);
  logActivity(userId, 'daily', `a récupéré sa récompense journalière (${streak} jours)`, { streak, coins, gems });
  res.json({ coins, gems, streak, nextAvailable: new Date(Date.now() + 86400000).toISOString() });
});

economyRouter.get('/missions', requireAuth, (req, res) => {
  const userId = req.user!.id;
  const rows = all<any>('SELECT * FROM missions WHERE active = 1 ORDER BY scope, sort_order');
  const missions = rows.map((mission) => {
    const period = periodFor(mission.scope);
    const progress = get<any>('SELECT progress, claimed FROM user_missions WHERE user_id = ? AND mission_id = ? AND period_key = ?', userId, mission.id, period);
    const done = (progress?.progress ?? 0) >= mission.target;
    const periodEnd = mission.scope === 'daily'
      ? new Date(new Date().setHours(24, 0, 0, 0)).toISOString()
      : (() => { const d = new Date(); const day = d.getDay() || 7; d.setDate(d.getDate() + (8 - day)); d.setHours(0, 0, 0, 0); return d.toISOString(); })();
    return {
      id: mission.id,
      code: mission.code,
      title: mission.title,
      description: mission.description,
      scope: mission.scope,
      target: mission.target,
      progress: Math.min(progress?.progress ?? 0, mission.target),
      rewardCoins: mission.reward_coins,
      rewardGems: mission.reward_gems,
      rewardXp: mission.reward_xp,
      claimed: progress?.claimed === 1,
      completesAt: periodEnd,
      readyToClaim: done && progress?.claimed !== 1,
    };
  });
  res.json(missions);
});

economyRouter.post('/missions/:id/claim', requireAuth, (req, res) => {
  const userId = req.user!.id;
  const missionId = Number(req.params.id);
  const mission = get<any>('SELECT * FROM missions WHERE id = ? AND active = 1', missionId);
  if (!mission) {
    res.status(404).json({ error: 'Mission introuvable' });
    return;
  }
  const period = periodFor(mission.scope);
  const progress = get<any>('SELECT progress, claimed FROM user_missions WHERE user_id = ? AND mission_id = ? AND period_key = ?', userId, missionId, period);
  if (!progress || progress.progress < mission.target) {
    res.status(400).json({ error: 'Mission non terminée' });
    return;
  }
  if (progress.claimed) {
    res.status(400).json({ error: 'Récompense déjà réclamée' });
    return;
  }
  run('UPDATE user_missions SET claimed = 1 WHERE user_id = ? AND mission_id = ? AND period_key = ?', userId, missionId, period);
  credit(userId, mission.reward_coins, mission.reward_gems, 'mission', mission.title);
  addXp(userId, mission.reward_xp);
  notify(userId, 'mission', `Mission accomplie : ${mission.title}`);
  logActivity(userId, 'mission', `a accompli la mission « ${mission.title} »`);
  res.json({ coins: mission.reward_coins, gems: mission.reward_gems, xp: mission.reward_xp });
});

economyRouter.get('/achievements', requireAuth, (req, res) => {
  const userId = req.user!.id;
  checkAchievements(userId);
  const rows = all<any>(
    `SELECT a.*, ua.unlocked_at, ua.claimed,
      CASE a.metric
        WHEN 'cards_owned' THEN (SELECT COUNT(*) FROM user_cards WHERE user_id = ?)
        WHEN 'unique_cards' THEN (SELECT COUNT(DISTINCT card_id) FROM user_cards WHERE user_id = ?)
        WHEN 'total_value' THEN (SELECT COALESCE(SUM(c.value),0) FROM user_cards uc JOIN cards c ON c.id = uc.card_id WHERE uc.user_id = ?)
        WHEN 'packs_opened' THEN (SELECT COUNT(*) FROM booster_opens WHERE user_id = ?)
        WHEN 'market_sales' THEN (SELECT COUNT(*) FROM transactions WHERE seller_id = ?)
        WHEN 'market_purchases' THEN (SELECT COUNT(*) FROM transactions WHERE buyer_id = ?)
        WHEN 'divine_count' THEN (SELECT COUNT(*) FROM user_cards uc JOIN cards c ON c.id = uc.card_id WHERE uc.user_id = ? AND c.rarity IN ('divine','secret'))
        WHEN 'secret_count' THEN (SELECT COUNT(*) FROM user_cards uc JOIN cards c ON c.id = uc.card_id WHERE uc.user_id = ? AND c.rarity = 'secret')
        WHEN 'mythic_count' THEN (SELECT COUNT(*) FROM user_cards uc JOIN cards c ON c.id = uc.card_id WHERE uc.user_id = ? AND c.rarity IN ('mythic','ancient','divine','secret'))
        WHEN 'works_completed' THEN (SELECT COUNT(*) FROM work_completions WHERE user_id = ?)
        WHEN 'level' THEN (SELECT level FROM users WHERE id = ?)
        WHEN 'friends' THEN (SELECT COUNT(*) FROM friends WHERE status = 'accepted' AND (requester_id = ? OR addressee_id = ?))
        WHEN 'unique_works' THEN (SELECT COUNT(DISTINCT c.work_id) FROM user_cards uc JOIN cards c ON c.id = uc.card_id WHERE uc.user_id = ?)
        WHEN 'market_volume' THEN (SELECT COALESCE(SUM(price),0) FROM transactions WHERE seller_id = ?)
        WHEN 'daily_streak' THEN (SELECT daily_streak FROM users WHERE id = ?)
        WHEN 'bids_placed' THEN (SELECT COUNT(*) FROM bids WHERE bidder_id = ?)
        WHEN 'offers_made' THEN (SELECT COUNT(*) FROM offers WHERE buyer_id = ?)
        ELSE 0 END AS progress_value
     FROM achievements a LEFT JOIN user_achievements ua ON ua.achievement_id = a.id AND ua.user_id = ?
     ORDER BY a.sort_order`,
    userId, userId, userId, userId, userId, userId, userId, userId, userId, userId, userId, userId, userId, userId, userId, userId, userId, userId, userId,
  );
  res.json(rows.map((r) => ({
    id: r.id,
    code: r.code,
    title: r.title,
    description: r.description,
    metric: r.metric,
    target: r.target,
    progress: Math.min(Number(r.progress_value ?? 0), r.target),
    rewardCoins: r.reward_coins,
    rewardGems: r.reward_gems,
    rewardXp: r.reward_xp,
    unlockedAt: r.unlocked_at ?? null,
    claimed: r.claimed === 1,
    hidden: r.hidden === 1,
    rarity: r.rarity,
  })));
});

economyRouter.post('/achievements/:id/claim', requireAuth, (req, res) => {
  const userId = req.user!.id;
  const id = Number(req.params.id);
  const row = get<any>(
    `SELECT a.*, ua.unlocked_at, ua.claimed FROM achievements a
     LEFT JOIN user_achievements ua ON ua.achievement_id = a.id AND ua.user_id = ?
     WHERE a.id = ?`, userId, id,
  );
  if (!row || !row.unlocked_at) {
    res.status(400).json({ error: 'Succès non débloqué' });
    return;
  }
  if (row.claimed) {
    res.status(400).json({ error: 'Récompense déjà réclamée' });
    return;
  }
  run('UPDATE user_achievements SET claimed = 1 WHERE user_id = ? AND achievement_id = ?', userId, id);
  credit(userId, row.reward_coins, row.reward_gems, 'achievement', row.title);
  addXp(userId, row.reward_xp);
  res.json({ coins: row.reward_coins, gems: row.reward_gems, xp: row.reward_xp });
});

economyRouter.get('/events', (req, res) => {
  const userId = req.user?.id ?? 0;
  const rows = all<any>('SELECT * FROM events WHERE active = 1 ORDER BY starts_at DESC');
  res.json(rows.map((event) => mapEvent(event, userId)));
});

function eventEpicCount(userId: number, eventId: number): number {
  if (!userId) return 0;
  const opens = all<any>(
    'SELECT result_json FROM booster_opens WHERE user_id = ? AND booster_id IN (SELECT id FROM boosters WHERE event_id = ?)', userId, eventId,
  );
  const rank = ['rare', 'epic', 'legendary', 'mythic', 'ancient', 'divine', 'secret'];
  let count = 0;
  for (const open of opens) {
    try {
      const cards = JSON.parse(open.result_json) as any[];
      count += cards.filter((c) => rank.indexOf(c.rarity) >= 1).length;
    } catch { /* ignore malformed opening records */ }
  }
  return count;
}

function mapEvent(event: any, userId: number) {
  const progress = userId
    ? get<any>('SELECT * FROM event_progress WHERE user_id = ? AND event_id = ?', userId, event.id)
    : null;
  const epicCount = userId ? eventEpicCount(userId, event.id) : 0;
  const objectives = JSON.parse(event.objectives_json || '[]').map((objective: any) => {
    const value = objective.id === 'open5' ? (progress?.packs_opened ?? 0)
      : objective.id === 'find8' ? (progress?.cards_found ?? 0)
      : objective.id === 'epic2' ? epicCount : 0;
    return {
      ...objective,
      progress: Math.min(value, objective.target),
      claimed: progress ? (JSON.parse(progress.claimed_json || '[]') as string[]).includes(objective.id) : false,
    };
  });
  const ranking = all<any>(
    `SELECT u.username, u.avatar, u.avatar_color, ep.points FROM event_progress ep
     JOIN users u ON u.id = ep.user_id WHERE ep.event_id = ? ORDER BY ep.points DESC LIMIT 10`, event.id,
  ).map((r) => ({ username: r.username, avatar: r.avatar, avatarColor: r.avatar_color, points: r.points }));
  const boosters = all<any>(
    `SELECT slug, name, art, price_coins, price_gems, limited_until FROM boosters WHERE event_id = ? AND active = 1`, event.id,
  ).map((b) => ({ slug: b.slug, name: b.name, art: b.art, priceCoins: b.price_coins, priceGems: b.price_gems, limitedUntil: b.limited_until }));
  const active = new Date(event.ends_at).getTime() > Date.now() && new Date(event.starts_at).getTime() <= Date.now();
  return {
    id: event.id,
    slug: event.slug,
    name: event.name,
    description: event.description,
    startsAt: event.starts_at,
    endsAt: event.ends_at,
    banner: event.banner,
    theme: event.theme,
    rewardTitle: event.reward_title,
    objectives,
    active,
    points: progress?.points ?? 0,
    packsOpened: progress?.packs_opened ?? 0,
    cardsFound: progress?.cards_found ?? 0,
    ranking,
    boosters,
  };
}

economyRouter.get('/events/:slug', (req, res) => {
  const event = get<any>('SELECT * FROM events WHERE slug = ?', req.params.slug);
  if (!event) {
    res.status(404).json({ error: 'Événement introuvable' });
    return;
  }
  const userId = req.user?.id ?? 0;
  const detail = mapEvent(event, userId);
  const cards = all<any>(
    `SELECT c.id, c.name, c.rarity, c.variant, c.value, c.serial_max,
      ch.name AS character_name, w.name AS work_name,
      (SELECT COUNT(*) FROM user_cards uc WHERE uc.user_id = ? AND uc.card_id = c.id) AS owned
     FROM cards c LEFT JOIN characters ch ON ch.id = c.character_id JOIN works w ON w.id = c.work_id
     WHERE c.event_id = ? ORDER BY c.value DESC`, userId, event.id,
  );
  res.json({ event: detail, cards });
});

economyRouter.post('/events/:slug/claim', requireAuth, (req, res) => {
  const event = get<any>('SELECT * FROM events WHERE slug = ?', req.params.slug);
  if (!event) {
    res.status(404).json({ error: 'Événement introuvable' });
    return;
  }
  const objectiveId = String(req.body?.objectiveId ?? '');
  const objective = (JSON.parse(event.objectives_json || '[]') as any[]).find((o) => o.id === objectiveId);
  if (!objective) {
    res.status(400).json({ error: 'Objectif inconnu' });
    return;
  }
  const userId = req.user!.id;
  const progress = get<any>('SELECT * FROM event_progress WHERE user_id = ? AND event_id = ?', userId, event.id);
  const claimed: string[] = progress ? JSON.parse(progress.claimed_json || '[]') : [];
  if (claimed.includes(objectiveId)) {
    res.status(400).json({ error: 'Récompense déjà réclamée' });
    return;
  }
  const packs = progress?.packs_opened ?? 0;
  const found = progress?.cards_found ?? 0;
  let value = 0;
  if (objectiveId === 'open5') value = packs;
  else if (objectiveId === 'find8') value = found;
  else if (objectiveId === 'epic2') {
    const opens = all<any>('SELECT result_json FROM booster_opens WHERE user_id = ? AND booster_id IN (SELECT id FROM boosters WHERE event_id = ?)', userId, event.id);
    const rank = ['rare', 'epic', 'legendary', 'mythic', 'ancient', 'divine', 'secret'];
    let epicCount = 0;
    for (const open of opens) {
      try {
        const cards = JSON.parse(open.result_json) as any[];
        epicCount += cards.filter((c) => rank.indexOf(c.rarity) >= 1).length;
      } catch { /* ignore malformed */ }
    }
    value = epicCount;
  }
  if (value < objective.target) {
    res.status(400).json({ error: 'Objectif non atteint' });
    return;
  }
  claimed.push(objectiveId);
  run('UPDATE event_progress SET claimed_json = ? WHERE user_id = ? AND event_id = ?', JSON.stringify(claimed), userId, event.id);
  credit(userId, 0, objective.rewardGems, 'event', `${event.name} — ${objective.label}`);
  addXp(userId, 100);
  const allObjectives = JSON.parse(event.objectives_json || '[]') as any[];
  const allClaimed = allObjectives.every((o) => claimed.includes(o.id));
  if (allClaimed) {
    run('UPDATE users SET title = ? WHERE id = ?', event.reward_title, userId);
    notify(userId, 'event', `Titre exclusif obtenu : ${event.reward_title}`);
    addXp(userId, 200);
  }
  res.json({ gems: objective.rewardGems, titleUnlocked: allClaimed ? event.reward_title : null });
});

economyRouter.get('/leaderboards', (req, res) => {
  const type = String(req.query.type ?? 'value');
  const userId = req.user?.id ?? 0;
  let sql = '';
  let labelSql = '';
  switch (type) {
    case 'cards':
      sql = 'SELECT u.username, u.avatar, u.avatar_color, u.level, COUNT(uc.id) AS value FROM users u JOIN user_cards uc ON uc.user_id = u.id GROUP BY u.id';
      break;
    case 'divine':
      sql = `SELECT u.username, u.avatar, u.avatar_color, u.level, COUNT(uc.id) AS value FROM users u
        JOIN user_cards uc ON uc.user_id = u.id JOIN cards c ON c.id = uc.card_id
        WHERE c.rarity IN ('divine','secret') GROUP BY u.id`;
      break;
    case 'completed':
      sql = 'SELECT u.username, u.avatar, u.avatar_color, u.level, COUNT(wc.work_id) AS value FROM users u JOIN work_completions wc ON wc.user_id = u.id GROUP BY u.id';
      break;
    case 'level':
      sql = 'SELECT u.username, u.avatar, u.avatar_color, u.level, u.xp AS value FROM users u';
      break;
    case 'market':
      sql = `SELECT u.username, u.avatar, u.avatar_color, u.level, COALESCE(SUM(t.price),0) AS value
        FROM users u JOIN transactions t ON t.seller_id = u.id GROUP BY u.id`;
      break;
    case 'anime':
      sql = `SELECT u.username, u.avatar, u.avatar_color, u.level, COALESCE(SUM(c.value),0) AS value
        FROM users u JOIN user_cards uc ON uc.user_id = u.id JOIN cards c ON c.id = uc.card_id JOIN works w ON w.id = c.work_id
        WHERE w.kind IN ('anime','manga') GROUP BY u.id`;
      break;
    case 'gaming':
      sql = `SELECT u.username, u.avatar, u.avatar_color, u.level, COALESCE(SUM(c.value),0) AS value
        FROM users u JOIN user_cards uc ON uc.user_id = u.id JOIN cards c ON c.id = uc.card_id JOIN works w ON w.id = c.work_id
        WHERE w.kind = 'game' GROUP BY u.id`;
      break;
    case 'progression':
      sql = 'SELECT u.username, u.avatar, u.avatar_color, u.level, u.xp AS value FROM users u';
      break;
    default:
      sql = `SELECT u.username, u.avatar, u.avatar_color, u.level, COALESCE(SUM(c.value),0) AS value
        FROM users u JOIN user_cards uc ON uc.user_id = u.id JOIN cards c ON c.id = uc.card_id GROUP BY u.id`;
  }
  const rows = all<any>(`${sql} ORDER BY value DESC LIMIT 50`);
  const mapped = rows.map((row, index) => ({
    rank: index + 1,
    username: row.username,
    avatar: row.avatar,
    avatarColor: row.avatar_color,
    level: row.level,
    value: Number(row.value),
    label: type === 'cards' ? `${Number(row.value)} cartes`
      : type === 'divine' ? `${Number(row.value)} Divine+`
      : type === 'completed' ? `${Number(row.value)} collections`
      : type === 'level' || type === 'progression' ? `Niveau ${row.level}`
      : type === 'market' ? `${Number(row.value).toLocaleString('fr-FR')} coins`
      : `${Number(row.value).toLocaleString('fr-FR')} coins`,
    isMe: row.username === req.user?.username,
  }));
  const me = req.user ? mapped.find((row) => row.isMe) : undefined;
  res.json({ type, rows: mapped, me: me ?? null });
});

economyRouter.get('/notifications', requireAuth, (req, res) => {
  const rows = all<any>(
    'SELECT id, kind, message, read, created_at FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 40', req.user!.id,
  );
  res.json(rows.map((r) => ({ id: r.id, kind: r.kind, message: r.message, read: r.read === 1, createdAt: r.created_at })));
});

economyRouter.post('/notifications/read', requireAuth, (req, res) => {
  const ids: number[] = Array.isArray(req.body?.ids) ? req.body.ids.map(Number).filter(Number.isFinite) : [];
  if (ids.length) {
    run(`UPDATE notifications SET read = 1 WHERE user_id = ? AND id IN (${ids.map(() => '?').join(',')})`, req.user!.id, ...ids);
  } else {
    run('UPDATE notifications SET read = 1 WHERE user_id = ?', req.user!.id);
  }
  res.json({ ok: true });
});

economyRouter.get('/profile/dashboard', requireAuth, (req, res) => {
  const userId = req.user!.id;
  const stats = getUserStats(userId);
  const recent = all<any>(`SELECT c.id, c.name, c.rarity, c.value, uc.obtained_at
    FROM user_cards uc JOIN cards c ON c.id = uc.card_id WHERE uc.user_id = ? ORDER BY uc.id DESC LIMIT 6`, userId);
  const daily = all<any>('SELECT last_daily FROM users WHERE id = ?', userId)[0];
  const activeEvents = all<any>('SELECT slug, name, banner, ends_at, theme FROM events WHERE active = 1 AND ends_at > ? ORDER BY ends_at ASC LIMIT 3', now());
  const collection = collectionStats(userId);
  res.json({
    stats,
    collection,
    recent,
    daily: { available: (daily?.last_daily ? dateKey(new Date(daily.last_daily)) : null) !== dateKey() },
    activeEvents,
  });
});

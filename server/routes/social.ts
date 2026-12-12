import { Router } from 'express';
import { all, get, now, run } from '../db';
import { requireAuth } from '../auth';
import { addXp, bumpMissions, checkAchievements, notify } from '../economy';
import { getUserStats } from '../queries';

export const socialRouter = Router();

function relation(a: number, b: number) {
  return get<any>(
    'SELECT * FROM friends WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)',
    a, b, b, a,
  );
}

socialRouter.get('/friends', requireAuth, (req, res) => {
  const userId = req.user!.id;
  const rows = all<any>(
    `SELECT f.*, u.id AS other_id, u.username, u.avatar, u.avatar_color, u.level,
      (SELECT COALESCE(SUM(c.value),0) FROM user_cards uc JOIN cards c ON c.id = uc.card_id WHERE uc.user_id = u.id) AS total_value,
      (SELECT COUNT(DISTINCT card_id) FROM user_cards WHERE user_id = u.id) AS unique_cards
     FROM friends f
     JOIN users u ON u.id = CASE WHEN f.requester_id = ? THEN f.addressee_id ELSE f.requester_id END
     WHERE f.requester_id = ? OR f.addressee_id = ?
     ORDER BY f.status DESC, u.username`,
    userId, userId, userId,
  );
  res.json(rows.map((row) => ({
    id: row.id,
    otherId: row.other_id,
    username: row.username,
    avatar: row.avatar,
    avatarColor: row.avatar_color,
    level: row.level,
    totalValue: Number(row.total_value),
    uniqueCards: Number(row.unique_cards),
    status: row.status === 'accepted' ? 'accepted' : row.requester_id === userId ? 'pending_out' : 'pending_in',
  })));
});

socialRouter.post('/friends/:username', requireAuth, (req, res) => {
  const userId = req.user!.id;
  const target = get<any>('SELECT id, username FROM users WHERE username = ? COLLATE NOCASE', req.params.username);
  if (!target) {
    res.status(404).json({ error: 'Utilisateur introuvable' });
    return;
  }
  if (target.id === userId) {
    res.status(400).json({ error: 'Impossible de s’ajouter soi-même' });
    return;
  }
  const existing = relation(userId, target.id);
  if (existing) {
    if (existing.status === 'pending' && existing.addressee_id === userId) {
      run("UPDATE friends SET status = 'accepted' WHERE id = ?", existing.id);
      notify(target.id, 'friend', `${req.user!.username} a accepté ta demande d’ami.`);
      res.json({ status: 'accepted' });
      return;
    }
    res.status(409).json({ error: existing.status === 'accepted' ? 'Déjà amis' : 'Demande déjà envoyée' });
    return;
  }
  run("INSERT INTO friends (requester_id, addressee_id, status, created_at) VALUES (?,?, 'pending', ?)", userId, target.id, now());
  notify(target.id, 'friend', `${req.user!.username} te demande en ami.`);
  bumpMissions(userId, 'friend', 1);
  res.status(201).json({ status: 'pending_out' });
});

socialRouter.post('/friends/:id/accept', requireAuth, (req, res) => {
  const userId = req.user!.id;
  const friendship = get<any>(
    "SELECT * FROM friends WHERE id = ? AND status = 'pending' AND addressee_id = ?", Number(req.params.id), userId,
  );
  if (!friendship) {
    res.status(404).json({ error: 'Demande introuvable' });
    return;
  }
  run("UPDATE friends SET status = 'accepted' WHERE id = ?", friendship.id);
  notify(friendship.requester_id, 'friend', `${req.user!.username} a accepté ta demande d’ami.`);
  bumpMissions(userId, 'friend', 1);
  bumpMissions(friendship.requester_id, 'friend', 1);
  checkAchievements(userId);
  checkAchievements(friendship.requester_id);
  res.json({ ok: true });
});

socialRouter.delete('/friends/:id', requireAuth, (req, res) => {
  const userId = req.user!.id;
  const friendship = get<any>(
    'SELECT * FROM friends WHERE id = ? AND (requester_id = ? OR addressee_id = ?)',
    Number(req.params.id), userId, userId,
  );
  if (!friendship) {
    res.status(404).json({ error: 'Relation introuvable' });
    return;
  }
  run('DELETE FROM friends WHERE id = ?', friendship.id);
  res.json({ ok: true });
});

socialRouter.get('/social/compare/:username', requireAuth, (req, res) => {
  const target = get<any>('SELECT id, username, avatar, avatar_color, level, title, created_at FROM users WHERE username = ? COLLATE NOCASE', req.params.username);
  if (!target) {
    res.status(404).json({ error: 'Utilisateur introuvable' });
    return;
  }
  const me = get<any>('SELECT id, username, avatar, avatar_color, level, title, created_at FROM users WHERE id = ?', req.user!.id);
  const rarityRow = (id: number) => {
    const map: Record<string, number> = {};
    for (const row of all<{ rarity: string; n: number }>(
      'SELECT c.rarity, COUNT(*) AS n FROM user_cards uc JOIN cards c ON c.id = uc.card_id WHERE uc.user_id = ? GROUP BY c.rarity', id,
    )) map[row.rarity] = Number(row.n);
    return map;
  };
  const topCards = (id: number) => all<any>(
    `SELECT c.id, c.name, c.rarity, c.variant, c.value FROM user_cards uc JOIN cards c ON c.id = uc.card_id
     WHERE uc.user_id = ? ORDER BY c.value DESC LIMIT 5`, id,
  );
  res.json({
    me: { username: me.username, avatar: me.avatar, avatarColor: me.avatar_color, level: me.level, title: me.title, stats: getUserStats(me.id), rarities: rarityRow(me.id), topCards: topCards(me.id) },
    other: { username: target.username, avatar: target.avatar, avatarColor: target.avatar_color, level: target.level, title: target.title, stats: getUserStats(target.id), rarities: rarityRow(target.id), topCards: topCards(target.id) },
  });
});

socialRouter.get('/feed', (req, res) => {
  const rows = all<any>(
    `SELECT a.id, a.kind, a.message, a.created_at, u.username, u.avatar, u.avatar_color
     FROM activity a JOIN users u ON u.id = a.user_id
     WHERE a.kind IN ('pull','collection_complete','achievement','market_sell','market_buy','market_win','level','trade')
     ORDER BY a.id DESC LIMIT 24`,
  );
  res.json(rows.map((r) => ({
    id: r.id, kind: r.kind, message: r.message, createdAt: r.created_at,
    user: { username: r.username, avatar: r.avatar, avatarColor: r.avatar_color },
  })));
});

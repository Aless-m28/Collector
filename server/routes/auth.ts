import { Router } from 'express';
import { z } from 'zod';
import { all, get, now, run, tx } from '../db';
import {
  assertNoExistingUsername, createSession, destroySession, hashPassword, mapUser, rateLimit,
  requireAuth, SESSION_COOKIE, verifyPassword,
} from '../auth';
import { getShowcase, getUserStats } from '../queries';
import { credit, logActivity, notify } from '../economy';

export const authRouter = Router();

const registerSchema = z.object({
  username: z.string().trim().min(3, 'Pseudonyme trop court').max(24, 'Pseudonyme trop long')
    .regex(/^[a-zA-Z0-9_\-À-ÿ]+$/, 'Pseudonyme invalide'),
  email: z.string().trim().email('Adresse e-mail invalide').max(200),
  password: z.string().min(8, 'Mot de passe : 8 caractères minimum').max(128),
});

authRouter.post('/auth/register', rateLimit('register', 8, 60000), (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Données invalides' });
    return;
  }
  const { username, email, password } = parsed.data;
  const problem = assertNoExistingUsername(username, email);
  if (problem) {
    res.status(409).json({ error: problem });
    return;
  }
  const { hash, salt } = hashPassword(password);
  const nowIso = now();
  const userId = tx(() => {
    const id = run(
      `INSERT INTO users (username, email, password_hash, password_salt, avatar, avatar_color, banner, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      username, email, hash, salt, username.slice(0, 1).toUpperCase(), '#d4af37', 'aurora', nowIso, nowIso,
    ).lastId;
    credit(id, 1200, 30, 'welcome', 'Dotation de bienvenue');
    logActivity(id, 'join', 'a rejoint le multivers COLLECTOR');
    notify(id, 'welcome', 'Bienvenue dans COLLECTOR. 1 200 coins et 30 gems ont été crédités.');
    return id;
  });
  const token = createSession(userId, req.headers['user-agent'] ?? '');
  res.cookie(SESSION_COOKIE, token, { httpOnly: true, sameSite: 'lax', maxAge: 30 * 86400000, path: '/' });
  res.status(201).json({ user: mapUser(get<any>('SELECT * FROM users WHERE id = ?', userId)) });
});

const loginSchema = z.object({
  login: z.string().trim().min(1),
  password: z.string().min(1),
});

authRouter.post('/auth/login', rateLimit('login', 12, 60000), (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Identifiants requis' });
    return;
  }
  const row = get<any>('SELECT * FROM users WHERE email = ? COLLATE NOCASE OR username = ? COLLATE NOCASE', parsed.data.login, parsed.data.login);
  if (!row || !verifyPassword(parsed.data.password, row.password_salt, row.password_hash)) {
    res.status(401).json({ error: 'Identifiants incorrects' });
    return;
  }
  if (row.banned) {
    res.status(403).json({ error: 'Ce compte est suspendu.' });
    return;
  }
  const token = createSession(row.id, req.headers['user-agent'] ?? '');
  res.cookie(SESSION_COOKIE, token, { httpOnly: true, sameSite: 'lax', maxAge: 30 * 86400000, path: '/' });
  logActivity(row.id, 'login', 's’est connecté au multivers');
  res.json({ user: mapUser(row) });
});

authRouter.post('/auth/logout', (req, res) => {
  const token = req.cookies?.[SESSION_COOKIE];
  if (token) destroySession(token);
  res.clearCookie(SESSION_COOKIE, { path: '/' });
  res.json({ ok: true });
});

authRouter.get('/me', (req, res) => {
  if (!req.user) {
    res.json({ user: null });
    return;
  }
  const row = get<any>('SELECT * FROM users WHERE id = ?', req.user.id);
  if (!row) {
    res.json({ user: null });
    return;
  }
  const settings = JSON.parse(row.settings_json || '{}');
  const showcaseIds: number[] = JSON.parse(row.showcase_json || '[]');
  const favoriteWork = row.favorite_work_id
    ? get<{ slug: string; name: string }>('SELECT slug, name FROM works WHERE id = ?', row.favorite_work_id)
    : null;
  res.json({
    user: {
      ...mapUser(row),
      favoriteWork,
      showcase: getShowcase(row.id, showcaseIds),
      stats: getUserStats(row.id),
      settings,
    },
  });
});

const profileSchema = z.object({
  bio: z.string().max(240).optional(),
  title: z.string().max(40).optional(),
  avatar: z.string().max(4).optional(),
  avatarColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  banner: z.string().max(20).optional(),
  favoriteWorkSlug: z.string().max(90).nullable().optional(),
  showcase: z.array(z.number().int()).max(6).optional(),
  theme: z.enum(['obsidian', 'aurora', 'ember', 'violet', 'void']).optional(),
  settings: z.object({
    reducedMotion: z.boolean().optional(),
    sound: z.boolean().optional(),
    compact: z.boolean().optional(),
  }).optional(),
});

authRouter.patch('/me', requireAuth, (req, res) => {
  const parsed = profileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Profil invalide' });
    return;
  }
  const userId = req.user!.id;
  const data = parsed.data;
  const fields: string[] = [];
  const values: unknown[] = [];
  if (data.bio !== undefined) { fields.push('bio = ?'); values.push(data.bio); }
  if (data.title !== undefined) { fields.push('title = ?'); values.push(data.title); }
  if (data.avatar !== undefined) { fields.push('avatar = ?'); values.push(data.avatar); }
  if (data.avatarColor !== undefined) { fields.push('avatar_color = ?'); values.push(data.avatarColor); }
  if (data.banner !== undefined) { fields.push('banner = ?'); values.push(data.banner); }
  if (data.theme !== undefined) { fields.push('theme = ?'); values.push(data.theme); }
  if (data.favoriteWorkSlug !== undefined) {
    const work = data.favoriteWorkSlug
      ? get<{ id: number }>('SELECT id FROM works WHERE slug = ?', data.favoriteWorkSlug)
      : null;
    fields.push('favorite_work_id = ?');
    values.push(work?.id ?? null);
  }
  if (data.showcase !== undefined) {
    const owned = all<{ id: number }>(
      `SELECT id FROM user_cards WHERE user_id = ? AND id IN (${data.showcase.map(() => '?').join(',') || 'NULL'})`,
      userId, ...data.showcase,
    );
    fields.push('showcase_json = ?');
    values.push(JSON.stringify(owned.map((o) => o.id)));
  }
  if (data.settings !== undefined) {
    const current = JSON.parse(get<{ settings_json: string }>('SELECT settings_json FROM users WHERE id = ?', userId)?.settings_json || '{}');
    fields.push('settings_json = ?');
    values.push(JSON.stringify({ ...current, ...data.settings }));
  }
  if (fields.length) {
    fields.push('updated_at = ?');
    values.push(now(), userId);
    run(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`, ...values);
  }
  res.json({ ok: true });
});

authRouter.get('/users/:username', (req, res) => {
  const row = get<any>('SELECT * FROM users WHERE username = ? COLLATE NOCASE', req.params.username);
  if (!row) {
    res.status(404).json({ error: 'Utilisateur introuvable' });
    return;
  }
  const showcaseIds: number[] = JSON.parse(row.showcase_json || '[]');
  const favoriteWork = row.favorite_work_id
    ? get<{ slug: string; name: string }>('SELECT slug, name FROM works WHERE id = ?', row.favorite_work_id)
    : null;
  const activity = all<any>(
    'SELECT id, kind, message, created_at FROM activity WHERE user_id = ? ORDER BY id DESC LIMIT 12', row.id,
  ).map((a) => ({ id: a.id, kind: a.kind, message: a.message, createdAt: a.created_at }));
  const friendship = req.user
    ? get<any>('SELECT * FROM friends WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)',
        req.user.id, row.id, row.id, req.user.id)
    : null;
  res.json({
    user: {
      ...mapUser(row),
      email: undefined,
      favoriteWork,
      showcase: getShowcase(row.id, showcaseIds),
      stats: getUserStats(row.id),
    },
    activity,
    friendStatus: friendship?.status ?? null,
    friendRequestFromMe: friendship ? friendship.requester_id === req.user?.id : false,
  });
});

authRouter.get('/activity', requireAuth, (req, res) => {
  const rows = all<any>(
    'SELECT id, kind, message, meta_json, created_at FROM activity WHERE user_id = ? ORDER BY id DESC LIMIT 30', req.user!.id,
  );
  res.json(rows.map((r) => ({ id: r.id, kind: r.kind, message: r.message, createdAt: r.created_at, meta: r.meta_json ? JSON.parse(r.meta_json) : null })));
});

authRouter.get('/ledger', requireAuth, (req, res) => {
  const rows = all<any>(
    'SELECT id, kind, coins, gems, note, created_at FROM ledger WHERE user_id = ? ORDER BY id DESC LIMIT 50', req.user!.id,
  );
  res.json(rows.map((r) => ({ id: r.id, kind: r.kind, coins: r.coins, gems: r.gems, note: r.note, createdAt: r.created_at })));
});

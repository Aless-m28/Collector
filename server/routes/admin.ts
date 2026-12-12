import { Router } from 'express';
import { z } from 'zod';
import { all, get, now, run } from '../db';
import { hashPassword, requireAdmin } from '../auth';
import { cardsForCharacter, cardsForWork, glyphFor, paletteFor, slugify, valueFor } from '../catalog';
import { credit, notify } from '../economy';
import { CARD_COLUMNS, CARD_FROM, mapCard } from '../queries';

export const adminRouter = Router();
adminRouter.use(requireAdmin);

adminRouter.get('/admin/stats', (_req, res) => {
  const counts = get<any>(`SELECT
    (SELECT COUNT(*) FROM users) AS users,
    (SELECT COUNT(*) FROM cards) AS cards,
    (SELECT COUNT(*) FROM works) AS works,
    (SELECT COUNT(*) FROM characters) AS characters,
    (SELECT COUNT(*) FROM market_listings WHERE status = 'active') AS listings,
    (SELECT COUNT(*) FROM transactions) AS transactions,
    (SELECT COALESCE(SUM(price),0) FROM transactions WHERE created_at > ?) AS volume24h,
    (SELECT COUNT(*) FROM events WHERE active = 1) AS events,
    (SELECT COUNT(*) FROM booster_opens WHERE created_at > ?) AS opens24h,
    (SELECT COUNT(*) FROM users WHERE created_at > ?) AS newUsers7d,
    (SELECT COALESCE(SUM(coins),0) FROM users) AS coins,
    (SELECT COALESCE(SUM(gems),0) FROM users) AS gems
  `, new Date(Date.now() - 86400000).toISOString(), new Date(Date.now() - 86400000).toISOString(), new Date(Date.now() - 7 * 86400000).toISOString())!;
  const missingCharacters = all<any>('SELECT id, name FROM characters WHERE image_url IS NULL OR image_url = \'\' LIMIT 20');
  const missingCards = all<any>('SELECT id, name FROM cards WHERE image_url IS NULL OR image_url = \'\' LIMIT 20');
  const missingWorks = all<any>('SELECT id, name FROM works WHERE image_url IS NULL OR image_url = \'\' LIMIT 20');
  const characters = get<{ n: number }>('SELECT COUNT(*) AS n FROM characters')!.n;
  const withImage = get<{ n: number }>('SELECT COUNT(*) AS n FROM characters WHERE image_url IS NOT NULL AND image_url != \'\'')!.n;
  const recentTransactions = all<any>(
    `SELECT t.*, b.username AS buyer, s.username AS seller, c.name AS card_name, c.rarity, c.variant, w.name AS work_name
     FROM transactions t LEFT JOIN users b ON b.id = t.buyer_id LEFT JOIN users s ON s.id = t.seller_id
     LEFT JOIN cards c ON c.id = t.card_id LEFT JOIN works w ON w.id = c.work_id ORDER BY t.id DESC LIMIT 10`,
  );
  res.json({
    users: counts.users, cards: counts.cards, works: counts.works, characters: counts.characters,
    listings: counts.listings, transactions: counts.transactions, volume24h: counts.volume24h,
    activeEvents: counts.events, opensToday: counts.opens24h, newUsers7d: counts.newUsers7d,
    coinsInCirculation: counts.coins, gemsInCirculation: counts.gems,
    imageCoverage: characters > 0 ? Math.round((withImage / characters) * 100) : 100,
    proceduralCoverage: 100,
    missingImages: [
      ...missingCharacters.map((c) => ({ id: c.id, name: c.name, kind: 'character' })),
      ...missingCards.map((c) => ({ id: c.id, name: c.name, kind: 'card' })),
      ...missingWorks.map((c) => ({ id: c.id, name: c.name, kind: 'work' })),
    ],
    recentTransactions: recentTransactions.map((r) => ({
      id: r.id, price: r.price, fee: r.fee, createdAt: r.created_at, buyer: r.buyer ?? '—', seller: r.seller ?? '—',
      card: r.card_name ? { id: 0, name: r.card_name, rarity: r.rarity, variant: r.variant, workName: r.work_name } : null,
    })),
  });
});

adminRouter.get('/admin/users', (req, res) => {
  const q = String(req.query.q ?? '').trim();
  const rows = all<any>(
    `SELECT id, username, email, coins, gems, xp, level, is_admin, banned, created_at FROM users
     ${q ? 'WHERE username LIKE ? OR email LIKE ?' : ''} ORDER BY id DESC LIMIT 100`,
    ...(q ? [`%${q}%`, `%${q}%`] : []),
  );
  res.json(rows.map((r) => ({
    id: r.id, username: r.username, email: r.email, coins: r.coins, gems: r.gems, xp: r.xp, level: r.level,
    isAdmin: r.is_admin === 1, banned: r.banned === 1, createdAt: r.created_at,
  })));
});

adminRouter.patch('/admin/users/:id', (req, res) => {
  const id = Number(req.params.id);
  const user = get<any>('SELECT * FROM users WHERE id = ?', id);
  if (!user) {
    res.status(404).json({ error: 'Utilisateur introuvable' });
    return;
  }
  if (id === req.user!.id && req.body?.banned) {
    res.status(400).json({ error: 'Impossible de suspendre son propre compte' });
    return;
  }
  const coins = Math.max(-1_000_000, Math.min(1_000_000, Number(req.body?.coinsDelta ?? 0) || 0));
  const gems = Math.max(-100_000, Math.min(100_000, Number(req.body?.gemsDelta ?? 0) || 0));
  if (coins !== 0 || gems !== 0) {
    credit(id, coins, gems, 'admin_adjust', `Ajustement administrateur par ${req.user!.username}`);
    notify(id, 'admin', 'Un ajustement de solde a été appliqué à ton compte.');
  }
  if (typeof req.body?.banned === 'boolean') run('UPDATE users SET banned = ? WHERE id = ?', req.body.banned ? 1 : 0, id);
  if (typeof req.body?.title === 'string' && req.body.title.length <= 60) run('UPDATE users SET title = ? WHERE id = ?', req.body.title, id);
  res.json({ ok: true });
});

adminRouter.get('/admin/transactions', (_req, res) => {
  const rows = all<any>(
    `SELECT t.*, b.username AS buyer, s.username AS seller, c.name AS card_name, c.rarity, c.variant, c.serial_max
     FROM transactions t LEFT JOIN users b ON b.id = t.buyer_id LEFT JOIN users s ON s.id = t.seller_id
     LEFT JOIN cards c ON c.id = t.card_id ORDER BY t.id DESC LIMIT 100`,
  );
  res.json(rows.map((r) => ({
    id: r.id, kind: r.kind, price: r.price, fee: r.fee, createdAt: r.created_at,
    buyer: r.buyer ?? '—', seller: r.seller ?? '—', cardName: r.card_name ?? '—', rarity: r.rarity, variant: r.variant,
  })));
});

adminRouter.get('/admin/works', (_req, res) => {
  const rows = all<any>(
    `SELECT w.*,
      (SELECT COUNT(*) FROM cards c WHERE c.work_id = w.id) AS card_count,
      (SELECT COUNT(*) FROM characters ch WHERE ch.work_id = w.id) AS character_count
     FROM works w ORDER BY w.popularity DESC`,
  );
  res.json(rows.map((w) => ({
    id: w.id, slug: w.slug, name: w.name, kind: w.kind, description: w.description, year: w.year,
    genre: w.genre, popularity: w.popularity, glyph: w.glyph, imageUrl: w.image_url,
    palette: { primary: w.palette_primary, secondary: w.palette_secondary, accent: w.palette_accent },
    cardCount: Number(w.card_count), characterCount: Number(w.character_count), createdAt: w.created_at,
  })));
});

adminRouter.get('/admin/characters', (req, res) => {
  const q = String(req.query.q ?? '').trim();
  const rows = all<any>(
    `SELECT ch.*, w.name AS work_name, w.slug AS work_slug,
      (SELECT COUNT(*) FROM cards c WHERE c.character_id = ch.id) AS card_count
     FROM characters ch JOIN works w ON w.id = ch.work_id
     ${q ? 'WHERE ch.name LIKE ? OR w.name LIKE ?' : ''}
     ORDER BY ch.popularity DESC LIMIT 300`,
    ...(q ? [`%${q}%`, `%${q}%`] : []),
  );
  res.json(rows.map((c) => ({
    id: c.id, slug: c.slug, name: c.name, role: c.role, description: c.description, popularity: c.popularity,
    workId: c.work_id, workName: c.work_name, glyph: c.glyph, imageUrl: c.image_url, cardCount: Number(c.card_count),
  })));
});

adminRouter.get('/admin/cards', (req, res) => {
  const q = String(req.query.q ?? '').trim();
  const rows = all<any>(
    `SELECT ${CARD_COLUMNS} ${CARD_FROM} ${q ? 'WHERE c.name LIKE ? OR w.name LIKE ?' : ''} ORDER BY c.id DESC LIMIT 60`,
    ...(q ? [`%${q}%`, `%${q}%`] : []),
  );
  res.json(rows.map(mapCard));
});

const workSchema = z.object({
  name: z.string().trim().min(2).max(120),
  kind: z.enum(['anime', 'manga', 'game']),
  description: z.string().max(600).default(''),
  year: z.number().int().min(1900).max(2100).nullable().optional(),
  genre: z.string().max(80).optional(),
  franchise: z.string().max(120).optional(),
  popularity: z.number().int().min(1).max(100).default(50),
  glyph: z.string().max(4).optional(),
  palette: z.array(z.string().regex(/^#[0-9a-fA-F]{6}$/)).length(3).optional(),
  imageUrl: z.string().url().max(500).nullable().optional(),
});

adminRouter.post('/admin/works', (req, res) => {
  const parsed = workSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Données invalides' });
    return;
  }
  const data = parsed.data;
  let slug = slugify(data.name);
  if (get('SELECT 1 AS x FROM works WHERE slug = ?', slug)) slug = `${slug}-${Date.now().toString(36)}`;
  const palette = paletteFor(slug, data.palette as [string, string, string] | undefined);
  const workId = run(
    `INSERT INTO works (slug, name, kind, franchise, description, year, genre, popularity,
      palette_primary, palette_secondary, palette_accent, glyph, image_url, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    slug, data.name, data.kind, data.franchise ?? null, data.description, data.year ?? null, data.genre ?? null,
    data.popularity, palette.primary, palette.secondary, palette.accent, glyphFor(data.name, data.glyph),
    data.imageUrl ?? null, now(),
  ).lastId;
  const seedWork = {
    slug, name: data.name, kind: data.kind, description: data.description, genre: data.genre ?? '',
    popularity: data.popularity, characters: [],
  };
  for (const card of cardsForWork({ ...seedWork, characters: [] })) {
    run(
      `INSERT INTO cards (work_id, character_id, name, description, rarity, variant, edition, serial_max, base_value, value, art_seed, template, created_at)
       VALUES (?,NULL,?,?,?,?,?,?,?,?,?,?,?)`,
      workId, card.name, card.description, card.rarity, card.variant, card.edition, card.serialMax,
      card.baseValue, card.value, card.artSeed, card.template, now(),
    );
  }
  res.status(201).json({ id: workId, slug });
});

adminRouter.patch('/admin/works/:id', (req, res) => {
  const id = Number(req.params.id);
  const work = get<any>('SELECT * FROM works WHERE id = ?', id);
  if (!work) {
    res.status(404).json({ error: 'Œuvre introuvable' });
    return;
  }
  const fields: string[] = [];
  const values: unknown[] = [];
  if (typeof req.body?.name === 'string' && req.body.name.length <= 120) { fields.push('name = ?'); values.push(req.body.name); }
  if (typeof req.body?.description === 'string') { fields.push('description = ?'); values.push(req.body.description.slice(0, 800)); }
  if (typeof req.body?.genre === 'string') { fields.push('genre = ?'); values.push(req.body.genre.slice(0, 80)); }
  if (typeof req.body?.popularity === 'number') { fields.push('popularity = ?'); values.push(Math.max(1, Math.min(100, Math.round(req.body.popularity)))); }
  if (typeof req.body?.imageUrl === 'string' || req.body?.imageUrl === null) { fields.push('image_url = ?'); values.push(req.body.imageUrl); }
  if (Array.isArray(req.body?.palette) && req.body.palette.length === 3) {
    fields.push('palette_primary = ?', 'palette_secondary = ?', 'palette_accent = ?');
    values.push(...req.body.palette.map((c: string) => String(c).slice(0, 7)));
  }
  if (!fields.length) {
    res.status(400).json({ error: 'Aucun champ à modifier' });
    return;
  }
  values.push(id);
  run(`UPDATE works SET ${fields.join(', ')} WHERE id = ?`, ...values);
  res.json({ ok: true });
});

const characterSchema = z.object({
  workId: z.number().int().positive(),
  name: z.string().trim().min(2).max(120),
  role: z.enum(['main', 'secondary', 'antagonist', 'boss', 'playable']).default('main'),
  description: z.string().max(600).default(''),
  popularity: z.number().int().min(1).max(100).default(50),
  forms: z.array(z.string().max(60)).max(6).optional(),
  imageUrl: z.string().url().max(500).nullable().optional(),
});

adminRouter.post('/admin/characters', (req, res) => {
  const parsed = characterSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Données invalides' });
    return;
  }
  const data = parsed.data;
  const work = get<any>('SELECT * FROM works WHERE id = ?', data.workId);
  if (!work) {
    res.status(404).json({ error: 'Œuvre introuvable' });
    return;
  }
  let slug = slugify(`${work.slug}-${data.name}`);
  if (get('SELECT 1 AS x FROM characters WHERE slug = ?', slug)) slug = `${slug}-${Date.now().toString(36)}`;
  const palette = paletteFor(slug);
  const characterId = run(
    `INSERT INTO characters (slug, name, work_id, role, description, popularity, palette_primary, palette_secondary, palette_accent, glyph, image_url, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    slug, data.name, work.id, data.role, data.description, data.popularity,
    palette.primary, palette.secondary, palette.accent, glyphFor(data.name), data.imageUrl ?? null, now(),
  ).lastId;
  const seedWork = {
    slug: work.slug, name: work.name, kind: work.kind, description: work.description, genre: work.genre ?? '',
    popularity: work.popularity, characters: [],
  };
  for (const card of cardsForCharacter(seedWork, {
    name: data.name, role: data.role, popularity: data.popularity, description: data.description, forms: data.forms,
  })) {
    run(
      `INSERT INTO cards (work_id, character_id, name, description, rarity, variant, edition, serial_max, base_value, value, art_seed, template, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      work.id, characterId, card.name, card.description, card.rarity, card.variant, card.edition, card.serialMax,
      card.baseValue, card.value, card.artSeed, card.template, now(),
    );
  }
  res.status(201).json({ id: characterId, slug });
});

const cardSchema = z.object({
  workId: z.number().int().positive(),
  characterId: z.number().int().positive().nullable().optional(),
  name: z.string().trim().min(2).max(160),
  description: z.string().max(800).default(''),
  rarity: z.enum(['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic', 'ancient', 'divine', 'secret']),
  variant: z.enum(['standard', 'holo', 'fullart', 'gold', 'rainbow', 'limited', 'special', 'animated']),
  edition: z.string().max(60).default('Core Set'),
  value: z.number().int().min(1).max(100_000_000),
  serialMax: z.number().int().min(1).max(100_000).nullable().optional(),
  imageUrl: z.string().url().max(500).nullable().optional(),
});

adminRouter.post('/admin/cards', (req, res) => {
  const parsed = cardSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Données invalides' });
    return;
  }
  const data = parsed.data;
  const work = get<any>('SELECT * FROM works WHERE id = ?', data.workId);
  if (!work) {
    res.status(404).json({ error: 'Œuvre introuvable' });
    return;
  }
  const character = data.characterId ? get<any>('SELECT * FROM characters WHERE id = ? AND work_id = ?', data.characterId, work.id) : null;
  const artSeed = `admin:${work.slug}:${data.name}`;
  const cardId = run(
    `INSERT INTO cards (work_id, character_id, name, description, rarity, variant, edition, serial_max, base_value, value, art_seed, template, image_url, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    work.id, character?.id ?? null, data.name, data.description, data.rarity, data.variant, data.edition,
    data.serialMax ?? null, data.value, data.value, artSeed, 'admin', data.imageUrl ?? null, now(),
  ).lastId;
  res.status(201).json({ id: cardId });
});

adminRouter.patch('/admin/cards/:id', (req, res) => {
  const id = Number(req.params.id);
  const card = get<any>('SELECT * FROM cards WHERE id = ?', id);
  if (!card) {
    res.status(404).json({ error: 'Carte introuvable' });
    return;
  }
  const fields: string[] = [];
  const values: unknown[] = [];
  if (typeof req.body?.name === 'string' && req.body.name.length <= 160) { fields.push('name = ?'); values.push(req.body.name); }
  if (typeof req.body?.description === 'string') { fields.push('description = ?'); values.push(req.body.description.slice(0, 800)); }
  if (typeof req.body?.value === 'number') { fields.push('value = ?', 'base_value = ?'); values.push(Math.max(1, Math.round(req.body.value)), Math.max(1, Math.round(req.body.value))); }
  if (typeof req.body?.imageUrl === 'string' || req.body?.imageUrl === null) { fields.push('image_url = ?'); values.push(req.body.imageUrl); }
  if (req.body?.serialMax === null || typeof req.body?.serialMax === 'number') {
    fields.push('serial_max = ?');
    values.push(req.body.serialMax === null ? null : Math.max(1, Math.round(req.body.serialMax)));
  }
  if (!fields.length) {
    res.status(400).json({ error: 'Aucun champ à modifier' });
    return;
  }
  values.push(id);
  run(`UPDATE cards SET ${fields.join(', ')} WHERE id = ?`, ...values);
  res.json({ ok: true });
});

adminRouter.patch('/admin/characters/:id', (req, res) => {
  const id = Number(req.params.id);
  const character = get<any>('SELECT * FROM characters WHERE id = ?', id);
  if (!character) {
    res.status(404).json({ error: 'Personnage introuvable' });
    return;
  }
  const fields: string[] = [];
  const values: unknown[] = [];
  if (typeof req.body?.name === 'string') { fields.push('name = ?'); values.push(req.body.name.slice(0, 120)); }
  if (typeof req.body?.description === 'string') { fields.push('description = ?'); values.push(req.body.description.slice(0, 800)); }
  if (typeof req.body?.imageUrl === 'string' || req.body?.imageUrl === null) { fields.push('image_url = ?'); values.push(req.body.imageUrl); }
  if (typeof req.body?.role === 'string' && ['main', 'secondary', 'antagonist', 'boss', 'playable'].includes(req.body.role)) {
    fields.push('role = ?'); values.push(req.body.role);
  }
  if (!fields.length) {
    res.status(400).json({ error: 'Aucun champ à modifier' });
    return;
  }
  values.push(id);
  run(`UPDATE characters SET ${fields.join(', ')} WHERE id = ?`, ...values);
  res.json({ ok: true });
});

adminRouter.post('/admin/validate-image', async (req, res) => {
  const url = String(req.body?.url ?? '');
  try {
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('protocol');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    const response = await fetch(url, { method: 'HEAD', signal: controller.signal, redirect: 'follow' });
    clearTimeout(timeout);
    const type = response.headers.get('content-type') ?? '';
    res.json({ ok: response.ok && type.startsWith('image/'), status: response.status, contentType: type });
  } catch {
    res.json({ ok: false, status: 0, contentType: '' });
  }
});

adminRouter.patch('/admin/boosters/:id', (req, res) => {
  const id = Number(req.params.id);
  const booster = get<any>('SELECT * FROM boosters WHERE id = ?', id);
  if (!booster) {
    res.status(404).json({ error: 'Booster introuvable' });
    return;
  }
  const fields: string[] = [];
  const values: unknown[] = [];
  if (typeof req.body?.priceCoins === 'number') { fields.push('price_coins = ?'); values.push(Math.max(0, Math.round(req.body.priceCoins))); }
  if (typeof req.body?.priceGems === 'number') { fields.push('price_gems = ?'); values.push(Math.max(0, Math.round(req.body.priceGems))); }
  if (typeof req.body?.active === 'boolean') { fields.push('active = ?'); values.push(req.body.active ? 1 : 0); }
  if (req.body?.odds && typeof req.body.odds === 'object') {
    const clean: Record<string, number> = {};
    for (const rarity of ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic', 'ancient', 'divine', 'secret']) {
      clean[rarity] = Math.max(0, Number(req.body.odds[rarity] ?? 0) || 0);
    }
    fields.push('odds_json = ?'); values.push(JSON.stringify(clean));
  }
  if (!fields.length) {
    res.status(400).json({ error: 'Aucun champ à modifier' });
    return;
  }
  values.push(id);
  run(`UPDATE boosters SET ${fields.join(', ')} WHERE id = ?`, ...values);
  res.json({ ok: true });
});

adminRouter.get('/admin/boosters', (_req, res) => {
  res.json(all<any>('SELECT * FROM boosters ORDER BY sort_order').map((b) => ({
    id: b.id, slug: b.slug, name: b.name, category: b.category, priceCoins: b.price_coins,
    priceGems: b.price_gems, cardsPerPack: b.cards_per_pack, odds: JSON.parse(b.odds_json), active: b.active === 1,
    art: b.art, packCount: get<{ n: number }>('SELECT COUNT(*) AS n FROM booster_opens WHERE booster_id = ?', b.id)?.n ?? 0,
  })));
});

adminRouter.post('/admin/events', (req, res) => {
  const name = String(req.body?.name ?? '').trim();
  const days = Math.max(1, Math.min(60, Number(req.body?.days ?? 7)));
  if (name.length < 3) {
    res.status(400).json({ error: 'Nom d’événement invalide' });
    return;
  }
  let slug = slugify(name);
  if (get('SELECT 1 AS x FROM events WHERE slug = ?', slug)) slug = `${slug}-${Date.now().toString(36)}`;
  const id = run(
    `INSERT INTO events (slug, name, description, starts_at, ends_at, banner, theme, reward_title, objectives_json, active)
     VALUES (?,?,?,?,?,?,?,?,?,1)`,
    slug, name, String(req.body?.description ?? '').slice(0, 800), now(),
    new Date(Date.now() + days * 86400000).toISOString(), String(req.body?.banner ?? 'eclipse'),
    String(req.body?.theme ?? '#7c5cff'), String(req.body?.rewardTitle ?? 'Élu du Multivers'),
    JSON.stringify([
      { id: 'open5', label: 'Ouvrir 5 boosters de l’événement', target: 5, rewardGems: 12 },
      { id: 'find8', label: 'Trouver 8 cartes de l’événement', target: 8, rewardGems: 20 },
      { id: 'epic2', label: 'Trouver 2 cartes Epic+', target: 2, rewardGems: 25 },
    ]),
  ).lastId;
  res.status(201).json({ id, slug });
});

adminRouter.post('/admin/announce', (req, res) => {
  const message = String(req.body?.message ?? '').trim();
  if (message.length < 3 || message.length > 300) {
    res.status(400).json({ error: 'Message invalide' });
    return;
  }
  const users = all<{ id: number }>('SELECT id FROM users');
  for (const user of users) notify(user.id, 'announcement', message);
  res.json({ sent: users.length });
});

adminRouter.post('/admin/users', (req, res) => {
  const username = String(req.body?.username ?? '').trim();
  const email = String(req.body?.email ?? '').trim();
  const password = String(req.body?.password ?? '');
  if (username.length < 3 || !email.includes('@') || password.length < 8) {
    res.status(400).json({ error: 'Données invalides (mot de passe 8 caractères minimum)' });
    return;
  }
  if (get('SELECT 1 AS x FROM users WHERE username = ? COLLATE NOCASE OR email = ? COLLATE NOCASE', username, email)) {
    res.status(409).json({ error: 'Compte déjà existant' });
    return;
  }
  const { hash, salt } = hashPassword(password);
  const id = run(
    `INSERT INTO users (username, email, password_hash, password_salt, avatar, avatar_color, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?)`,
    username, email, hash, salt, '◈', '#d4af37', now(), now(),
  ).lastId;
  res.status(201).json({ id });
});

adminRouter.get('/admin/participants', (_req, res) => {
  res.json(all<any>(`SELECT u.username, u.avatar, u.avatar_color, ep.points, ep.packs_opened, ep.cards_found, e.name AS event
    FROM event_progress ep JOIN users u ON u.id = ep.user_id JOIN events e ON e.id = ep.event_id
    ORDER BY ep.points DESC LIMIT 40`));
});

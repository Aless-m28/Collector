import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_PATH = process.env.COLLECTOR_DB || path.join(DATA_DIR, 'collector.db');

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA busy_timeout = 5000;');

export type Row = Record<string, any>;

export function all<T = Row>(sql: string, ...params: any[]): T[] {
  return db.prepare(sql).all(...(params as any[])) as T[];
}

export function get<T = Row>(sql: string, ...params: any[]): T | undefined {
  return db.prepare(sql).get(...(params as any[])) as T | undefined;
}

export function run(sql: string, ...params: any[]): { changes: number; lastId: number } {
  const result = db.prepare(sql).run(...(params as any[]));
  return { changes: Number(result.changes), lastId: Number(result.lastInsertRowid) };
}

/** Run a callback inside a serialized, atomic SQLite transaction. */
export function tx<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      /* transaction already closed */
    }
    throw error;
  }
}

export const now = () => new Date().toISOString();

export function initSchema(): void {
  db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    avatar TEXT NOT NULL DEFAULT '◈',
    avatar_color TEXT NOT NULL DEFAULT '#d4af37',
    banner TEXT NOT NULL DEFAULT 'aurora',
    bio TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL DEFAULT 'Collectionneur',
    coins INTEGER NOT NULL DEFAULT 1200,
    gems INTEGER NOT NULL DEFAULT 30,
    xp INTEGER NOT NULL DEFAULT 0,
    level INTEGER NOT NULL DEFAULT 1,
    is_admin INTEGER NOT NULL DEFAULT 0,
    banned INTEGER NOT NULL DEFAULT 0,
    last_daily TEXT,
    daily_streak INTEGER NOT NULL DEFAULT 0,
    favorite_work_id INTEGER REFERENCES works(id) ON DELETE SET NULL,
    theme TEXT NOT NULL DEFAULT 'obsidian',
    settings_json TEXT NOT NULL DEFAULT '{}',
    showcase_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    user_agent TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

  CREATE TABLE IF NOT EXISTS works (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('anime','manga','game')),
    franchise TEXT,
    description TEXT NOT NULL DEFAULT '',
    year INTEGER,
    genre TEXT,
    popularity INTEGER NOT NULL DEFAULT 50,
    palette_primary TEXT NOT NULL DEFAULT '#d4af37',
    palette_secondary TEXT NOT NULL DEFAULT '#7c5cff',
    palette_accent TEXT NOT NULL DEFAULT '#3aa0ff',
    glyph TEXT NOT NULL DEFAULT '◈',
    image_url TEXT,
    source_url TEXT,
    image_credit TEXT,
    image_source TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_works_kind ON works(kind);

  CREATE TABLE IF NOT EXISTS characters (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    work_id INTEGER NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    role TEXT NOT NULL DEFAULT 'main',
    description TEXT NOT NULL DEFAULT '',
    popularity INTEGER NOT NULL DEFAULT 50,
    palette_primary TEXT NOT NULL DEFAULT '#d4af37',
    palette_secondary TEXT NOT NULL DEFAULT '#7c5cff',
    palette_accent TEXT NOT NULL DEFAULT '#3aa0ff',
    glyph TEXT NOT NULL DEFAULT '◈',
    image_url TEXT,
    image_credit TEXT,
    image_source TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_characters_work ON characters(work_id);

  CREATE TABLE IF NOT EXISTS cards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    work_id INTEGER NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    character_id INTEGER REFERENCES characters(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    rarity TEXT NOT NULL,
    variant TEXT NOT NULL DEFAULT 'standard',
    edition TEXT NOT NULL DEFAULT 'Core',
    serial_max INTEGER,
    base_value INTEGER NOT NULL DEFAULT 100,
    value INTEGER NOT NULL DEFAULT 100,
    art_seed TEXT NOT NULL,
    template TEXT NOT NULL DEFAULT 'origin',
    image_url TEXT,
    image_credit TEXT,
    image_source TEXT,
    event_id INTEGER,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_cards_work ON cards(work_id);
  CREATE INDEX IF NOT EXISTS idx_cards_character ON cards(character_id);
  CREATE INDEX IF NOT EXISTS idx_cards_rarity ON cards(rarity);

  CREATE TABLE IF NOT EXISTS user_cards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    card_id INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
    serial INTEGER,
    obtained_at TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'booster',
    favorite INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_user_cards_user ON user_cards(user_id);
  CREATE INDEX IF NOT EXISTS idx_user_cards_card ON user_cards(card_id);

  CREATE TABLE IF NOT EXISTS serial_counters (
    card_id INTEGER PRIMARY KEY REFERENCES cards(id) ON DELETE CASCADE,
    issued INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS boosters (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    price_coins INTEGER NOT NULL,
    price_gems INTEGER NOT NULL DEFAULT 0,
    cards_per_pack INTEGER NOT NULL DEFAULT 5,
    odds_json TEXT NOT NULL,
    art TEXT NOT NULL DEFAULT 'multiverse',
    active INTEGER NOT NULL DEFAULT 1,
    limited_until TEXT,
    featured_work_id INTEGER REFERENCES works(id) ON DELETE SET NULL,
    event_id INTEGER,
    sort_order INTEGER NOT NULL DEFAULT 0,
    free_per_day INTEGER NOT NULL DEFAULT 0,
    free_cooldown_min INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS booster_opens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    booster_id INTEGER NOT NULL REFERENCES boosters(id) ON DELETE CASCADE,
    result_json TEXT NOT NULL,
    cost_coins INTEGER NOT NULL DEFAULT 0,
    cost_gems INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_opens_user ON booster_opens(user_id);

  CREATE TABLE IF NOT EXISTS pity (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    booster_id INTEGER NOT NULL REFERENCES boosters(id) ON DELETE CASCADE,
    counter INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, booster_id)
  );

  CREATE TABLE IF NOT EXISTS market_listings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    seller_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    user_card_id INTEGER NOT NULL REFERENCES user_cards(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('fixed','auction')),
    price INTEGER NOT NULL,
    buyout INTEGER,
    min_increment INTEGER NOT NULL DEFAULT 10,
    highest_bid INTEGER,
    highest_bidder_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    ends_at TEXT,
    status TEXT NOT NULL DEFAULT 'active'
  );
  CREATE UNIQUE INDEX IF NOT EXISTS idx_active_listing ON market_listings(user_card_id) WHERE status = 'active';
  CREATE INDEX IF NOT EXISTS idx_listings_status ON market_listings(status);

  CREATE TABLE IF NOT EXISTS bids (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    listing_id INTEGER NOT NULL REFERENCES market_listings(id) ON DELETE CASCADE,
    bidder_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    amount INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS offers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    listing_id INTEGER NOT NULL REFERENCES market_listings(id) ON DELETE CASCADE,
    buyer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    amount INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL,
    buyer_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    seller_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    card_id INTEGER REFERENCES cards(id) ON DELETE SET NULL,
    listing_id INTEGER,
    price INTEGER NOT NULL,
    fee INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_tx_created ON transactions(created_at);

  CREATE TABLE IF NOT EXISTS price_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    card_id INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
    price INTEGER NOT NULL,
    kind TEXT NOT NULL DEFAULT 'sale',
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_price_card ON price_history(card_id);

  CREATE TABLE IF NOT EXISTS watchlist (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    target_type TEXT NOT NULL,
    target_id INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, target_type, target_id)
  );

  CREATE TABLE IF NOT EXISTS trades (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    from_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    to_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    offer_json TEXT NOT NULL,
    request_json TEXT NOT NULL,
    give_coins INTEGER NOT NULL DEFAULT 0,
    request_coins INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS friends (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    requester_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    addressee_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL,
    UNIQUE(requester_id, addressee_id)
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    message TEXT NOT NULL,
    read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, read);

  CREATE TABLE IF NOT EXISTS activity (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    message TEXT NOT NULL,
    meta_json TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_activity_user ON activity(user_id);

  CREATE TABLE IF NOT EXISTS mission_refs (
    user_id INTEGER NOT NULL,
    metric TEXT NOT NULL,
    ref TEXT NOT NULL,
    period_key TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, metric, ref, period_key)
  );

  CREATE TABLE IF NOT EXISTS achievements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    metric TEXT NOT NULL,
    target INTEGER NOT NULL,
    reward_coins INTEGER NOT NULL DEFAULT 0,
    reward_gems INTEGER NOT NULL DEFAULT 0,
    reward_xp INTEGER NOT NULL DEFAULT 0,
    hidden INTEGER NOT NULL DEFAULT 0,
    rarity TEXT NOT NULL DEFAULT 'rare',
    sort_order INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS user_achievements (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    achievement_id INTEGER NOT NULL REFERENCES achievements(id) ON DELETE CASCADE,
    unlocked_at TEXT NOT NULL,
    claimed INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, achievement_id)
  );

  CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    starts_at TEXT NOT NULL,
    ends_at TEXT NOT NULL,
    banner TEXT NOT NULL DEFAULT 'eclipse',
    theme TEXT NOT NULL DEFAULT '#7c5cff',
    reward_title TEXT NOT NULL DEFAULT 'Élu du Multivers',
    objectives_json TEXT NOT NULL DEFAULT '[]',
    active INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS event_progress (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    points INTEGER NOT NULL DEFAULT 0,
    packs_opened INTEGER NOT NULL DEFAULT 0,
    cards_found INTEGER NOT NULL DEFAULT 0,
    claimed_json TEXT NOT NULL DEFAULT '[]',
    PRIMARY KEY (user_id, event_id)
  );

  CREATE TABLE IF NOT EXISTS work_completions (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    work_id INTEGER NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    claimed_at TEXT NOT NULL,
    PRIMARY KEY (user_id, work_id)
  );

  CREATE TABLE IF NOT EXISTS work_views (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    work_id INTEGER NOT NULL REFERENCES works(id) ON DELETE CASCADE,
    viewed_at TEXT NOT NULL,
    PRIMARY KEY (user_id, work_id)
  );

  CREATE TABLE IF NOT EXISTS ledger (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    coins INTEGER NOT NULL DEFAULT 0,
    gems INTEGER NOT NULL DEFAULT 0,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS free_claims (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    booster_id INTEGER NOT NULL REFERENCES boosters(id) ON DELETE CASCADE,
    day_key TEXT NOT NULL,
    claimed_at TEXT NOT NULL,
    PRIMARY KEY (user_id, booster_id, day_key)
  );

  CREATE TABLE IF NOT EXISTS free_banks (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    booster_id INTEGER NOT NULL REFERENCES boosters(id) ON DELETE CASCADE,
    charges REAL NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (user_id, booster_id)
  );

  CREATE TABLE IF NOT EXISTS rebirths (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    copies INTEGER NOT NULL,
    coins INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_rebirth_user ON rebirths(user_id);
  `);

  // Missions live in their own DDL so an older table can be rebuilt with the monthly scope.
  db.exec(MISSIONS_DDL);
  migrate();
}

const MISSIONS_DDL = `
  CREATE TABLE IF NOT EXISTS missions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    scope TEXT NOT NULL CHECK (scope IN ('daily','weekly','monthly')),
    metric TEXT NOT NULL,
    target INTEGER NOT NULL,
    reward_coins INTEGER NOT NULL DEFAULT 0,
    reward_gems INTEGER NOT NULL DEFAULT 0,
    reward_xp INTEGER NOT NULL DEFAULT 0,
    difficulty INTEGER NOT NULL DEFAULT 1,
    active INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS user_missions (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    mission_id INTEGER NOT NULL REFERENCES missions(id) ON DELETE CASCADE,
    period_key TEXT NOT NULL,
    progress INTEGER NOT NULL DEFAULT 0,
    claimed INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, mission_id, period_key)
  );
`;

/** Add a column to an existing database without touching the rows. */
function ensureColumn(table: string, column: string, definition: string): void {
  const exists = all<{ name: string }>(`PRAGMA table_info(${table})`).some((row) => row.name === column);
  if (!exists) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}

/** Migrate a database built before free packs, monthly quests and the Rebirth system. */
function migrate(): void {
  ensureColumn('boosters', 'free_per_day', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('boosters', 'free_cooldown_min', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('missions', 'difficulty', 'INTEGER NOT NULL DEFAULT 1');
  for (const table of ['works', 'characters', 'cards']) {
    ensureColumn(table, 'image_credit', 'TEXT');
    ensureColumn(table, 'image_source', 'TEXT');
  }
  // Rename the old Resistance table and its mission/achievement codes once.
  try {
    if (get("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'resistance_purges'")) {
      db.exec('INSERT INTO rebirths (user_id, copies, coins, created_at) SELECT user_id, copies, coins, created_at FROM resistance_purges');
      db.exec('DROP TABLE resistance_purges');
    }
  } catch { /* the new table is empty or already renamed */ }
  const renamed: [string, string, string][] = [
    ['missions', 'w_purge', 'w_rebirth'],
    ['missions', 'm_purge', 'm_rebirth'],
    ['achievements', 'resist_1', 'rebirth_1'],
    ['achievements', 'resist_100', 'rebirth_100'],
    ['achievements', 'resist_1000', 'rebirth_1000'],
  ];
  for (const [table, from, to] of renamed) {
    try { run(`UPDATE ${table} SET code = ? WHERE code = ?`, to, from); } catch { /* table may not exist yet */ }
  }
  const sql = get<{ sql: string }>("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'missions'")?.sql ?? '';
  if (sql && !sql.includes("'monthly'")) {
    // SQLite cannot change a CHECK constraint: rebuild the two mission tables once.
    db.exec('DROP TABLE IF EXISTS user_missions;');
    db.exec('DROP TABLE IF EXISTS missions;');
    db.exec(MISSIONS_DDL);
  }
}

export { DB_PATH };

import { all, get, now, run, tx } from './db';
import { levelFromXp } from '../shared/config';
import type { Rarity } from '../shared/types';

export const LEVEL_UP_COINS = (level: number) => 150 + level * 25;
export const LEVEL_UP_GEMS = (level: number) => 2 + Math.floor(level / 3);

export function notify(userId: number, kind: string, message: string): void {
  run('INSERT INTO notifications (user_id, kind, message, read, created_at) VALUES (?,?,?,0,?)', userId, kind, message, now());
}

export function logActivity(userId: number, kind: string, message: string, meta?: unknown): void {
  run(
    'INSERT INTO activity (user_id, kind, message, meta_json, created_at) VALUES (?,?,?,?,?)',
    userId, kind, message, meta ? JSON.stringify(meta) : null, now(),
  );
}

/** Add currency with a ledger entry. Use inside a transaction for purchases. */
export function credit(userId: number, coins: number, gems: number, kind: string, note = ''): void {
  if (coins === 0 && gems === 0) return;
  run('UPDATE users SET coins = coins + ?, gems = gems + ?, updated_at = ? WHERE id = ?', coins, gems, now(), userId);
  run('INSERT INTO ledger (user_id, kind, coins, gems, note, created_at) VALUES (?,?,?,?,?,?)', userId, kind, coins, gems, note, now());
}

/** Debit currency if the balance is sufficient. Returns false without changing anything otherwise. */
export function debit(userId: number, coins: number, gems: number, kind: string, note = ''): boolean {
  const user = get<{ coins: number; gems: number }>('SELECT coins, gems FROM users WHERE id = ?', userId);
  if (!user) return false;
  // A currency with a zero cost is not checked: a negative balance must not block the other currency.
  if ((coins > 0 && user.coins < coins) || (gems > 0 && user.gems < gems)) return false;
  run('UPDATE users SET coins = coins - ?, gems = gems - ?, updated_at = ? WHERE id = ?', coins, gems, now(), userId);
  run('INSERT INTO ledger (user_id, kind, coins, gems, note, created_at) VALUES (?,?,?,?,?,?)', userId, -coins, -gems, kind, note, now());
  return true;
}

export function addXp(userId: number, amount: number): { leveledUp: boolean; level: number } {
  if (amount <= 0) return { leveledUp: false, level: levelFromXp(currentXp(userId)).level };
  return tx(() => {
    const row = get<{ xp: number }>('SELECT xp FROM users WHERE id = ?', userId);
    if (!row) return { leveledUp: false, level: 1 };
    const before = levelFromXp(row.xp).level;
    const xp = row.xp + amount;
    const after = levelFromXp(xp);
    run('UPDATE users SET xp = ?, level = ?, updated_at = ? WHERE id = ?', xp, after.level, now(), userId);
    let leveledUp = false;
    if (after.level > before) {
      leveledUp = true;
      for (let level = before + 1; level <= after.level; level++) {
        credit(userId, LEVEL_UP_COINS(level), LEVEL_UP_GEMS(level), 'level_up', `Niveau ${level}`);
      }
      notify(userId, 'level', `Niveau ${after.level} atteint. Récompense créditée.`);
      logActivity(userId, 'level', `a atteint le niveau ${after.level}`, { level: after.level });
    }
    return { leveledUp, level: after.level };
  });
}

function currentXp(userId: number): number {
  return get<{ xp: number }>('SELECT xp FROM users WHERE id = ?', userId)?.xp ?? 0;
}

export function dateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Free opens never stack above this number. */
export const FREE_BANK_MAX = 10;

export interface FreeClaimState {
  free: boolean;
  available: boolean;
  nextAt: string | null;
  cooldownMinutes: number;
  /** Whole free opens stored right now. */
  charges: number;
  maxCharges: number;
}

interface FreeBankRow {
  charges: number;
  updated_at: string;
}

/**
 * Read the stored free opens and add the opens earned since the last update.
 * One open is earned every `cooldownMinutes`, with `FREE_BANK_MAX` as the ceiling.
 */
function readFreeBank(userId: number, boosterId: number, cooldownMinutes: number): { charges: number; nextAt: string | null } {
  const intervalMs = cooldownMinutes * 60_000;
  let row = get<FreeBankRow>('SELECT charges, updated_at FROM free_banks WHERE user_id = ? AND booster_id = ?', userId, boosterId);
  if (!row) {
    // A new collector starts with one open ready.
    const createdAt = now();
    run('INSERT OR IGNORE INTO free_banks (user_id, booster_id, charges, updated_at) VALUES (?,?,?,?)', userId, boosterId, 1, createdAt);
    row = { charges: 1, updated_at: createdAt };
  }
  const elapsed = Math.max(0, Date.now() - new Date(row.updated_at).getTime());
  const stored = Math.min(FREE_BANK_MAX, Number(row.charges) + elapsed / intervalMs);
  const charges = Math.floor(stored);
  const nextAt = stored >= FREE_BANK_MAX ? null : new Date(Date.now() + (charges + 1 - stored) * intervalMs).toISOString();
  return { charges, nextAt };
}

/**
 * Free boosters stack on a recharge timer when `freeCooldownMin` is set, otherwise one open per day.
 */
export function freeClaimState(
  userId: number,
  boosterId: number,
  freePerDay: number,
  cooldownMinutes: number,
): FreeClaimState {
  if (freePerDay <= 0 && cooldownMinutes <= 0) {
    return { free: false, available: false, nextAt: null, cooldownMinutes: 0, charges: 0, maxCharges: 0 };
  }
  if (cooldownMinutes > 0) {
    const bank = readFreeBank(userId, boosterId, cooldownMinutes);
    return {
      free: true,
      available: bank.charges >= 1,
      nextAt: bank.nextAt,
      cooldownMinutes,
      charges: bank.charges,
      maxCharges: FREE_BANK_MAX,
    };
  }
  const claimed = get(
    'SELECT 1 AS x FROM free_claims WHERE user_id = ? AND booster_id = ? AND day_key = ?',
    userId, boosterId, dateKey(),
  );
  return { free: true, available: !claimed, nextAt: null, cooldownMinutes: 0, charges: claimed ? 0 : 1, maxCharges: 1 };
}

/** Use one stored free open. Call inside the opening transaction. */
export function consumeFreeCharge(userId: number, boosterId: number, cooldownMinutes: number): boolean {
  if (cooldownMinutes <= 0) return true;
  const intervalMs = cooldownMinutes * 60_000;
  const row = get<FreeBankRow>('SELECT charges, updated_at FROM free_banks WHERE user_id = ? AND booster_id = ?', userId, boosterId);
  if (!row) return false;
  const elapsed = Math.max(0, Date.now() - new Date(row.updated_at).getTime());
  const stored = Math.min(FREE_BANK_MAX, Number(row.charges) + elapsed / intervalMs);
  if (stored < 1) return false;
  run(
    'UPDATE free_banks SET charges = ?, updated_at = ? WHERE user_id = ? AND booster_id = ?',
    stored - 1, now(), userId, boosterId,
  );
  return true;
}

export function weekKey(date = new Date()): string {
  const tmp = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = tmp.getUTCDay() || 7;
  tmp.setUTCDate(tmp.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((tmp.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${tmp.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

export type MissionScope = 'daily' | 'weekly' | 'monthly';

export function monthKey(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function periodFor(scope: MissionScope): string {
  if (scope === 'monthly') return monthKey();
  return scope === 'daily' ? dateKey() : weekKey();
}

/**
 * Advance every active mission that tracks this metric.
 * `ref` makes "explore a new work" style missions idempotent.
 */
export function bumpMissions(userId: number, metric: string, amount = 1, ref?: string): number[] {
  const missions = all<{ id: number; scope: MissionScope; target: number }>(
    'SELECT id, scope, target FROM missions WHERE active = 1 AND metric = ?', metric,
  );
  const completed: number[] = [];
  for (const mission of missions) {
    const period = periodFor(mission.scope);
    if (ref) {
      const exists = get('SELECT 1 AS x FROM mission_refs WHERE user_id = ? AND metric = ? AND ref = ? AND period_key = ?', userId, metric, ref, period);
      if (exists) continue;
      run('INSERT INTO mission_refs (user_id, metric, ref, period_key, created_at) VALUES (?,?,?,?,?)', userId, metric, ref, period, now());
    }
    const before = get<{ progress: number; claimed: number }>(
      'SELECT progress, claimed FROM user_missions WHERE user_id = ? AND mission_id = ? AND period_key = ?',
      userId, mission.id, period,
    );
    if (!before) {
      run('INSERT INTO user_missions (user_id, mission_id, period_key, progress, claimed) VALUES (?,?,?,?,0)', userId, mission.id, period, Math.min(amount, mission.target));
    } else if (before.progress < mission.target) {
      const next = Math.min(mission.target, before.progress + amount);
      run('UPDATE user_missions SET progress = ? WHERE user_id = ? AND mission_id = ? AND period_key = ?', next, userId, mission.id, period);
      if (before.progress < mission.target && next >= mission.target) completed.push(mission.id);
    }
  }
  return completed;
}

export function bumpEvent(userId: number, eventId: number, points: number, packs = 0, cardsFound = 0): void {
  run(
    `INSERT INTO event_progress (user_id, event_id, points, packs_opened, cards_found, claimed_json)
     VALUES (?,?,?,?,?, '[]')
     ON CONFLICT(user_id, event_id) DO UPDATE SET
       points = points + excluded.points,
       packs_opened = packs_opened + excluded.packs_opened,
       cards_found = cards_found + excluded.cards_found`,
    userId, eventId, points, packs, cardsFound,
  );
}

export const METRIC_SQL: Record<string, string> = {
  cards_owned: 'SELECT COUNT(*) FROM user_cards WHERE user_id = ?',
  unique_cards: 'SELECT COUNT(DISTINCT card_id) FROM user_cards WHERE user_id = ?',
  total_value: 'SELECT COALESCE(SUM(c.value),0) FROM user_cards uc JOIN cards c ON c.id = uc.card_id WHERE uc.user_id = ?',
  packs_opened: 'SELECT COUNT(*) FROM booster_opens WHERE user_id = ?',
  market_sales: 'SELECT COUNT(*) FROM transactions WHERE seller_id = ? AND kind = ?',
  market_purchases: 'SELECT COUNT(*) FROM transactions WHERE buyer_id = ? AND kind = ?',
  divine_count: "SELECT COUNT(*) FROM user_cards uc JOIN cards c ON c.id = uc.card_id WHERE uc.user_id = ? AND c.rarity IN ('divine','secret')",
  secret_count: "SELECT COUNT(*) FROM user_cards uc JOIN cards c ON c.id = uc.card_id WHERE uc.user_id = ? AND c.rarity = 'secret'",
  mythic_count: "SELECT COUNT(*) FROM user_cards uc JOIN cards c ON c.id = uc.card_id WHERE uc.user_id = ? AND c.rarity IN ('mythic','ancient','divine','secret')",
  works_completed: 'SELECT COUNT(*) FROM work_completions WHERE user_id = ?',
  level: 'SELECT level FROM users WHERE id = ?',
  friends: "SELECT COUNT(*) FROM friends WHERE status = 'accepted' AND (requester_id = ? OR addressee_id = ?)",
  unique_works: 'SELECT COUNT(DISTINCT c.work_id) FROM user_cards uc JOIN cards c ON c.id = uc.card_id WHERE uc.user_id = ?',
  market_volume: 'SELECT COALESCE(SUM(price),0) FROM transactions WHERE seller_id = ?',
  daily_streak: 'SELECT daily_streak FROM users WHERE id = ?',
  achievements: 'SELECT COUNT(*) FROM user_achievements WHERE user_id = ?',
  free_packs: 'SELECT COUNT(*) FROM free_claims WHERE user_id = ?',
  cards_reborn: 'SELECT COALESCE(SUM(copies), 0) FROM rebirths WHERE user_id = ?',
  rebirth_runs: 'SELECT COUNT(*) FROM rebirths WHERE user_id = ?',
  missions_claimed: 'SELECT COUNT(*) FROM user_missions WHERE user_id = ? AND claimed = 1',
  monthly_claimed: 'SELECT COUNT(*) FROM user_missions um JOIN missions m ON m.id = um.mission_id WHERE um.user_id = ? AND um.claimed = 1 AND m.scope = \'monthly\'',
  legendary_count: "SELECT COUNT(*) FROM user_cards uc JOIN cards c ON c.id = uc.card_id WHERE uc.user_id = ? AND c.rarity IN ('legendary','mythic','ancient','divine','secret')",
  bids_placed: 'SELECT COUNT(*) FROM bids WHERE bidder_id = ?',
  offers_made: 'SELECT COUNT(*) FROM offers WHERE buyer_id = ?',
};

export function metricValue(userId: number, metric: string): number {
  const sql = METRIC_SQL[metric];
  if (!sql) return 0;
  const params = sql.includes('?') && (sql.match(/\?/g)?.length ?? 0) >= 2 ? [userId, userId] : [userId];
  if (metric === 'market_sales') return Number(get<{ v: number }>('SELECT COUNT(*) AS v FROM transactions WHERE seller_id = ? AND kind = ?', userId, 'sale')?.v ?? 0);
  if (metric === 'market_purchases') return Number(get<{ v: number }>('SELECT COUNT(*) AS v FROM transactions WHERE buyer_id = ? AND kind = ?', userId, 'sale')?.v ?? 0);
  const row = get<Record<string, unknown>>(sql, ...params);
  if (!row) return 0;
  return Number(Object.values(row)[0] ?? 0);
}

export function checkAchievements(userId: number): { unlocked: number[]; newly: { id: number; title: string }[] } {
  const defs = all<any>('SELECT * FROM achievements ORDER BY sort_order, id');
  const newly: { id: number; title: string }[] = [];
  for (const def of defs) {
    const already = get('SELECT 1 AS x FROM user_achievements WHERE user_id = ? AND achievement_id = ?', userId, def.id);
    if (already) continue;
    if (metricValue(userId, def.metric) >= def.target) {
      run('INSERT OR IGNORE INTO user_achievements (user_id, achievement_id, unlocked_at, claimed) VALUES (?,?,?,0)', userId, def.id, now());
      run('UPDATE missions SET active = active WHERE id > 0');
      notify(userId, 'achievement', `Succès débloqué : ${def.title}`);
      logActivity(userId, 'achievement', `a débloqué le succès « ${def.title} »`, { achievement: def.code });
      newly.push({ id: def.id, title: def.title });
    }
  }
  return { unlocked: newly.map((n) => n.id), newly };
}

/** Count distinct base-set cards (no serial, no event) owned for a work. */
export function workProgress(userId: number, workId: number): { owned: number; total: number } {
  const total = get<{ n: number }>(
    'SELECT COUNT(*) AS n FROM cards WHERE work_id = ? AND serial_max IS NULL AND event_id IS NULL', workId,
  )?.n ?? 0;
  const owned = get<{ n: number }>(
    `SELECT COUNT(DISTINCT uc.card_id) AS n FROM user_cards uc
     JOIN cards c ON c.id = uc.card_id
     WHERE uc.user_id = ? AND c.work_id = ? AND c.serial_max IS NULL AND c.event_id IS NULL`,
    userId, workId,
  )?.n ?? 0;
  return { owned: Number(owned), total: Number(total) };
}

export function tryCompleteWork(userId: number, workId: number): { completed: boolean; rewardGems: number; rewardTitle: string } {
  const progress = workProgress(userId, workId);
  if (progress.total === 0 || progress.owned < progress.total) return { completed: false, rewardGems: 0, rewardTitle: '' };
  const existing = get('SELECT 1 AS x FROM work_completions WHERE user_id = ? AND work_id = ?', userId, workId);
  if (existing) return { completed: false, rewardGems: 0, rewardTitle: '' };
  const work = get<{ name: string; popularity: number }>('SELECT name, popularity FROM works WHERE id = ?', workId);
  const gems = 15 + Math.round((work?.popularity ?? 50) / 4);
  const coins = 400 + (work?.popularity ?? 50) * 12;
  tx(() => {
    run('INSERT INTO work_completions (user_id, work_id, claimed_at) VALUES (?,?,?)', userId, workId, now());
    credit(userId, coins, gems, 'collection_complete', `${work?.name ?? 'Collection'} complétée`);
    notify(userId, 'collection', `Collection complétée : ${work?.name ?? 'Univers'}. +${gems} gems, +${coins} coins.`);
    logActivity(userId, 'collection_complete', `a complété la collection ${work?.name ?? ''}`, { workId });
    addXp(userId, 250);
    bumpMissions(userId, 'complete_work', 1, String(workId));
  });
  checkAchievements(userId);
  return { completed: true, rewardGems: gems, rewardTitle: `${work?.name ?? ''} complété` };
}

export function rarityRank(rarity: Rarity): number {
  return ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic', 'ancient', 'divine', 'secret'].indexOf(rarity);
}

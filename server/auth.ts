import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { all, get, now, run } from './db';
import type { User } from '../shared/types';
import { levelFromXp } from '../shared/config';

export const SESSION_COOKIE = 'collector_session';
const SESSION_DAYS = 30;

export function hashPassword(password: string, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

export function verifyPassword(password: string, salt: string, expected: string): boolean {
  const actual = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expected, 'hex');
  if (actual.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actual, expectedBuf);
}

export interface SessionUser {
  id: number;
  username: string;
  isAdmin: boolean;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: SessionUser;
    }
  }
}

export function createSession(userId: number, userAgent = ''): string {
  const token = crypto.randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString();
  run(
    'INSERT INTO sessions (token, user_id, created_at, expires_at, user_agent) VALUES (?,?,?,?,?)',
    token, userId, now(), expires, userAgent.slice(0, 300),
  );
  return token;
}

export function destroySession(token: string): void {
  run('DELETE FROM sessions WHERE token = ?', token);
}

export function attachUser(req: Request, _res: Response, next: NextFunction) {
  const token = req.cookies?.[SESSION_COOKIE];
  if (token) {
    const row = get<{ id: number; username: string; is_admin: number; banned: number }>(
      `SELECT u.id, u.username, u.is_admin, u.banned FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ? AND s.expires_at > ?`,
      token, now(),
    );
    if (row && !row.banned) {
      req.user = { id: row.id, username: row.username, isAdmin: row.is_admin === 1 };
    }
  }
  next();
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    res.status(401).json({ error: 'Authentification requise' });
    return;
  }
  next();
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.user || !req.user.isAdmin) {
    res.status(403).json({ error: 'Accès administrateur requis' });
    return;
  }
  next();
}

/** Simple in-memory sliding window rate limiter, keyed by IP + bucket. */
const buckets = new Map<string, { count: number; reset: number }>();
export function rateLimit(bucket: string, max: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${bucket}:${req.ip ?? 'unknown'}`;
    const current = buckets.get(key);
    const time = Date.now();
    if (!current || current.reset < time) {
      buckets.set(key, { count: 1, reset: time + windowMs });
      next();
      return;
    }
    if (current.count >= max) {
      res.status(429).json({ error: 'Trop de requêtes. Réessaie dans un instant.' });
      return;
    }
    current.count += 1;
    next();
  };
}

/** Origin check for state-changing requests (defence in depth on top of SameSite cookies). */
export function verifyOrigin(req: Request, res: Response, next: NextFunction) {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    next();
    return;
  }
  const origin = req.headers.origin;
  if (!origin) {
    next();
    return;
  }
  try {
    const originHost = new URL(origin).host;
    if (originHost !== req.headers.host) {
      res.status(403).json({ error: 'Origin non autorisée' });
      return;
    }
  } catch {
    res.status(403).json({ error: 'Origin invalide' });
    return;
  }
  next();
}

export function userById(id: number): User | null {
  const row = get<any>('SELECT * FROM users WHERE id = ?', id);
  if (!row) return null;
  return mapUser(row);
}

export function publicUser(username: string): User | null {
  const row = get<any>('SELECT * FROM users WHERE username = ? COLLATE NOCASE', username);
  if (!row) return null;
  return mapUser(row);
}

export function mapUser(row: any): User {
  const progress = levelFromXp(row.xp);
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    avatar: row.avatar,
    avatarColor: row.avatar_color,
    banner: row.banner,
    bio: row.bio,
    title: row.title,
    coins: row.coins,
    gems: row.gems,
    xp: row.xp,
    level: progress.level,
    xpIntoLevel: progress.into,
    xpForNext: progress.next,
    isAdmin: row.is_admin === 1,
    createdAt: row.created_at,
    theme: row.theme ?? 'obsidian',
    settings: (() => { try { return JSON.parse(row.settings_json || '{}'); } catch { return {}; } })(),
  };
}

export function sessionUser(req: Request): SessionUser {
  return req.user!;
}

export function assertNoExistingUsername(username: string, email: string): string | null {
  const found = get<{ username: string; email: string }>(
    'SELECT username, email FROM users WHERE username = ? COLLATE NOCASE OR email = ? COLLATE NOCASE',
    username, email,
  );
  if (!found) return null;
  if (found.username.toLowerCase() === username.toLowerCase()) return 'Ce pseudonyme est déjà pris.';
  return 'Cette adresse e-mail est déjà utilisée.';
}

export function deleteExpiredSessions(): void {
  all('DELETE FROM sessions WHERE expires_at <= ?', now());
}

export function makeAuthToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

import { createHash, randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import type { Sql } from './db.ts';
import type { Role } from '../shared/domain.ts';
import { nowIso } from './util.ts';

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };
export const SESSION_COOKIE = 'al_session';
export const SESSION_DAYS = 30;

function scryptAsync(password: string, salt: Buffer, keylen: number, opts: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password, salt, keylen, opts, (err, key) => (err ? reject(err) : resolve(key))),
  );
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64'), key.toString('base64')].join('$');
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, n, r, p, saltB64, keyB64] = stored.split('$');
  if (scheme !== 'scrypt' || !keyB64) return false;
  const expected = Buffer.from(keyB64, 'base64');
  const key = await scryptAsync(password, Buffer.from(saltB64, 'base64'), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
  });
  return key.length === expected.length && timingSafeEqual(key, expected);
}

/** A hash to compare against when the email is unknown, so timing does not reveal which emails exist. */
let dummyHash: Promise<string> | null = null;
export function dummyPasswordHash(): Promise<string> {
  dummyHash ??= hashPassword(randomBytes(12).toString('hex'));
  return dummyHash;
}

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

export function createSession(sql: Sql, userId: number): string {
  const token = randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000).toISOString();
  sql.run(
    `INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)`,
    sha256(token),
    userId,
    nowIso(),
    expires,
  );
  return token;
}

export function deleteSession(sql: Sql, token: string) {
  sql.run(`DELETE FROM sessions WHERE token_hash = ?`, sha256(token));
}

export function deleteUserSessions(sql: Sql, userId: number, exceptToken?: string) {
  if (exceptToken) {
    sql.run(`DELETE FROM sessions WHERE user_id = ? AND token_hash != ?`, userId, sha256(exceptToken));
  } else {
    sql.run(`DELETE FROM sessions WHERE user_id = ?`, userId);
  }
}

export interface SessionUser {
  id: number;
  company_id: number;
  email: string;
  name: string;
  role: Role;
  is_platform_admin: number;
}

export function userForToken(sql: Sql, token: string): SessionUser | null {
  const row = sql.get<SessionUser & { expires_at: string }>(
    `SELECT u.id, u.company_id, u.email, u.name, u.role, u.is_platform_admin, s.expires_at
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND u.active = 1`,
    sha256(token),
  );
  if (!row) return null;
  if (row.expires_at < nowIso()) {
    deleteSession(sql, token);
    return null;
  }
  return row;
}

/**
 * A small fixed-window limiter for login and sign-up attempts. In memory, so
 * it resets on restart and is per process — enough to blunt password
 * guessing on a single server.
 */
export class RateLimiter {
  #hits = new Map<string, { count: number; resetAt: number }>();
  readonly limit: number;
  readonly windowMs: number;

  constructor(limit: number, windowMs: number) {
    this.limit = limit;
    this.windowMs = windowMs;
  }

  /** Returns false when the key has used up its attempts. */
  take(key: string): boolean {
    const now = Date.now();
    const hit = this.#hits.get(key);
    if (!hit || hit.resetAt <= now) {
      this.#hits.set(key, { count: 1, resetAt: now + this.windowMs });
      if (this.#hits.size > 10_000) this.#sweep(now);
      return true;
    }
    hit.count++;
    return hit.count <= this.limit;
  }

  reset(key: string) {
    this.#hits.delete(key);
  }

  #sweep(now: number) {
    for (const [k, v] of this.#hits) if (v.resetAt <= now) this.#hits.delete(k);
  }
}

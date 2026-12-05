/**
 * Stands in for server/auth.ts in the demo build. Same exports, but built on
 * Web Crypto (PBKDF2) instead of Node's scrypt, since this runs in a browser.
 * The database lives only in the viewer's own browser.
 */
import type { Sql } from '../../server/db.ts';
import type { Role } from '../../shared/domain.ts';
import { nowIso } from '../../server/util.ts';

export const SESSION_COOKIE = 'al_session';
export const SESSION_DAYS = 30;

const ITERATIONS = 100_000;
const enc = new TextEncoder();

function toB64(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function derive(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
  return new Uint8Array(bits);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return ['pbkdf2', ITERATIONS, toB64(salt), toB64(await derive(password, salt, ITERATIONS))].join('$');
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, iterations, salt, hash] = stored.split('$');
  if (scheme !== 'pbkdf2' || !hash) return false;
  return toB64(await derive(password, fromB64(salt), Number(iterations))) === hash;
}

let dummy: Promise<string> | null = null;
export function dummyPasswordHash(): Promise<string> {
  dummy ??= hashPassword('not-a-real-password');
  return dummy;
}

function token(): string {
  return toB64(crypto.getRandomValues(new Uint8Array(32))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// Sessions are looked up by the token itself here: the table never leaves this browser.
export const APP_SESSION_DAYS = 90;

export interface SessionOptions {
  kind?: 'web' | 'app';
  device?: string | null;
}

export function createSession(sql: Sql, userId: number, opts: SessionOptions = {}): string {
  const kind = opts.kind ?? 'web';
  const t = token();
  const days = kind === 'app' ? APP_SESSION_DAYS : SESSION_DAYS;
  const expires = new Date(Date.now() + days * 86_400_000).toISOString();
  sql.run(
    `INSERT INTO sessions (token_hash, user_id, created_at, expires_at, kind, device, last_used_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    t,
    userId,
    nowIso(),
    expires,
    kind,
    opts.device ?? null,
    nowIso(),
  );
  return t;
}

export function deleteSession(sql: Sql, t: string) {
  sql.run(`DELETE FROM sessions WHERE token_hash = ?`, t);
}

export function deleteUserSessions(sql: Sql, userId: number, exceptToken?: string) {
  if (exceptToken) sql.run(`DELETE FROM sessions WHERE user_id = ? AND token_hash != ?`, userId, exceptToken);
  else sql.run(`DELETE FROM sessions WHERE user_id = ?`, userId);
}

export interface SessionUser {
  id: number;
  company_id: number;
  email: string;
  name: string;
  role: Role;
  is_platform_admin: number;
  /** This session's row id: names it in the list of signed-in devices. */
  session_id: number;
}

export function userForToken(sql: Sql, t: string): SessionUser | null {
  const row = sql.get<SessionUser & { expires_at: string; last_used_at: string | null }>(
    `SELECT u.id, u.company_id, u.email, u.name, u.role, u.is_platform_admin, s.rowid AS session_id, s.expires_at, s.last_used_at
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND u.active = 1`,
    t,
  );
  if (!row) return null;
  const now = nowIso();
  if (row.expires_at < now) {
    deleteSession(sql, t);
    return null;
  }
  // "Last used" for the list of signed-in devices; written at most every ten minutes.
  if (!row.last_used_at || row.last_used_at < new Date(Date.now() - 600_000).toISOString()) {
    sql.run(`UPDATE sessions SET last_used_at = ? WHERE rowid = ?`, now, row.session_id);
  }
  const { expires_at: _e, last_used_at: _l, ...user } = row;
  return user;
}

/** One person in one browser: nothing to throttle. */
export class RateLimiter {
  constructor(_limit: number, _windowMs: number) {}
  take(_key: string): boolean {
    return true;
  }
  reset(_key: string) {}
}

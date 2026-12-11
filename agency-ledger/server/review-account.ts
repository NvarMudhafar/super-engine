import type { Sql } from './db.ts';
import { deleteUserSessions } from './auth.ts';
import { seedDemo } from './demo-seed.ts';
import { deleteCompany } from './erase.ts';
import { addDays, today } from './util.ts';

/**
 * The sign-in for Apple's App Review (or anyone else trying the app): a demo
 * agency on the live server with three months of realistic books, open for a
 * year, and a new random password each time, so nothing in the code signs in
 * to it (the public demo's password is in the README; this one never is).
 * Run by `sudo folio review-account` (scripts/review-account.ts).
 */
export const REVIEW_DOMAIN = 'review.folioiraq.com';
export const REVIEW_OWNER = `demo@${REVIEW_DOMAIN}`;

/** Four groups of four from letters and digits that can't be misread. */
export function reviewPassword(): string {
  const letters = 'abcdefghjkmnpqrstuvwxyz23456789';
  const limit = 256 - (256 % letters.length);
  const chars: string[] = [];
  while (chars.length < 16) {
    for (const b of crypto.getRandomValues(new Uint8Array(32))) {
      if (b < limit && chars.length < 16) chars.push(letters[b % letters.length]);
    }
  }
  return chars.join('').replace(/(.{4})(?!$)/g, '$1-');
}

export async function reviewAccount(
  sql: Sql,
  hashPassword: (password: string) => Promise<string>,
  opts: { fresh?: boolean } = {},
): Promise<{ email: string; password: string; companyId: number; created: boolean }> {
  const password = reviewPassword();
  let existing = sql.get<{ company_id: number }>(`SELECT company_id FROM users WHERE email = ?`, REVIEW_OWNER);
  if (existing && opts.fresh) {
    deleteCompany(sql, existing.company_id);
    existing = undefined;
  }
  let companyId: number;
  if (existing) {
    // Same books, a new password for its three people; whoever had the old one is signed out.
    companyId = existing.company_id;
    const hash = await hashPassword(password);
    sql.tx(() => {
      for (const u of sql.all<{ id: number }>(`SELECT id FROM users WHERE company_id = ? AND removed_at IS NULL`, companyId)) {
        sql.run(`UPDATE users SET password_hash = ?, password_temporary = 0, active = 1 WHERE id = ?`, hash, u.id);
        deleteUserSessions(sql, u.id);
      }
    });
  } else {
    companyId = (await seedDemo(sql, hashPassword, { domain: REVIEW_DOMAIN, password })).companyId;
  }
  // Writable for a year (a review that finds it read-only fails), with every
  // feature on, and never suspended. Still a trial, so it isn't counted as paying.
  sql.run(`UPDATE companies SET trial_ends_at = ?, plan = 'pro', suspended = 0 WHERE id = ?`, addDays(today(), 365), companyId);
  return { email: REVIEW_OWNER, password, companyId, created: !existing };
}

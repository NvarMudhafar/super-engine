import type { Sql } from './db.ts';
import { deleteUserSessions } from './auth.ts';
import { nowIso } from './util.ts';

/**
 * Taking people and agencies off the platform for good.
 *
 * - `removeUser`: someone leaves an agency's team. They can no longer sign
 *   in, their email is free for a new account, and their name stays on the
 *   bookings and payments they recorded (the books must not change).
 * - `deleteCompany`: an agency is closed (the privacy policy's "deleted from
 *   the live service within 30 days of the owner asking"). Every row it owns
 *   goes, in every table, with its people, so their emails can sign up again.
 *   Backups made before still hold it until they are replaced.
 */

/** Tables holding an agency's rows by `company_id`, children before parents,
 *  so nothing is left pointing at a row that's gone. Users and the company
 *  itself come last. test/saas.test.ts fails if a table is missing here. */
export const COMPANY_TABLES = [
  'audit_log',
  'subscription_payments',
  'company_logos',
  'booking_refunds',
  'booking_items',
  'vouchers',
  'bookings',
  'journal_lines',
  'journal_entries',
  'parties',
  'accounts',
  'rates',
  'counters',
] as const;

/** The email a removed user is left with: unique, and never a real address. */
export const removedEmail = (userId: number) => `removed-${userId}@removed.invalid`;

export function removeUser(sql: Sql, userId: number) {
  sql.tx(() => {
    sql.run(`UPDATE users SET active = 0, removed_at = ?, email = ? WHERE id = ?`, nowIso(), removedEmail(userId), userId);
    // Signed out everywhere, and no more notifications on their phone.
    deleteUserSessions(sql, userId);
  });
}

export function deleteCompany(sql: Sql, companyId: number) {
  sql.tx(() => {
    for (const table of COMPANY_TABLES) sql.run(`DELETE FROM ${table} WHERE company_id = ?`, companyId);
    // Sessions and retry keys go with their users (ON DELETE CASCADE).
    sql.run(`DELETE FROM users WHERE company_id = ?`, companyId);
    sql.run(`DELETE FROM companies WHERE id = ?`, companyId);
  });
}

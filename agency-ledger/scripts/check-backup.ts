/**
 * Check a backup without changing it: is the file sound, and what does it
 * hold? Opens it read-only, so it never runs migrations or writes.
 *
 *   npm run check-backup -- backups/ledger-2026-12-05T02-30-00.db
 *
 * Exits with an error if the file is damaged or isn't a Folio database.
 */
import { existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const file = process.argv[2];
if (!file || !existsSync(file)) {
  console.error('Usage: npm run check-backup -- <backup file .db>');
  process.exit(1);
}

let db: DatabaseSync;
let integrity: string[];
try {
  db = new DatabaseSync(file, { readOnly: true });
  integrity = (db.prepare('PRAGMA integrity_check').all() as { integrity_check: string }[]).map((r) => r.integrity_check);
} catch (e) {
  console.error(`DAMAGED or not a database: ${file}\n${(e as Error).message}`);
  process.exit(2);
}
const one = <T>(q: string) => db.prepare(q).get() as T;

if (integrity.length !== 1 || integrity[0] !== 'ok') {
  console.error(`DAMAGED: ${file}\n${integrity.slice(0, 10).join('\n')}`);
  process.exit(2);
}
const tables = new Set((db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all() as { name: string }[]).map((r) => r.name));
for (const t of ['meta', 'companies', 'users', 'bookings', 'journal_entries']) {
  if (!tables.has(t)) {
    console.error(`NOT A FOLIO DATABASE (no ${t} table): ${file}`);
    process.exit(3);
  }
}

const count = (t: string) => one<{ n: number }>(`SELECT COUNT(*) AS n FROM ${t}`).n;
const version = one<{ value: string } | undefined>(`SELECT value FROM meta WHERE key = 'schema_version'`)?.value ?? '?';
const last = one<{ at: string | null }>(`SELECT MAX(created_at) AS at FROM journal_entries`).at;
// Every posted entry must balance; a backup that doesn't is no backup.
const unbalanced = one<{ n: number }>(
  `SELECT COUNT(*) AS n FROM (SELECT entry_id FROM journal_lines GROUP BY entry_id, currency HAVING SUM(amount) != 0)`,
).n;

console.log(`OK ${file}
  schema version  ${version}
  agencies        ${count('companies')}
  users           ${count('users')}
  bookings        ${count('bookings')}
  money movements ${count('vouchers')}
  ledger entries  ${count('journal_entries')}${unbalanced ? `  (${unbalanced} NOT BALANCED)` : ', all balanced'}
  last entry      ${last ?? 'none yet'}`);
db.close();
if (unbalanced) process.exit(4);

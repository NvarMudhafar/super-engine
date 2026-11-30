/**
 * Write a consistent copy of the live database (safe while the server runs).
 *
 *   npm run backup                 → backups/ledger-YYYY-MM-DDTHH-MM-SS.db
 *   npm run backup -- /path/to.db
 *
 * Schedule it (cron, systemd timer) and copy the files off the server.
 */
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { openDatabase } from '../server/db.ts';

const root = join(import.meta.dirname, '..');
const file = resolve(process.env.DATABASE_FILE || join(root, 'data', 'ledger.db'));
const stamp = new Date().toISOString().slice(0, 19).replace(/:/g, '-');
const out = resolve(process.argv[2] || join(root, 'backups', `ledger-${stamp}.db`));
mkdirSync(dirname(out), { recursive: true });
const sql = openDatabase(file);
sql.db.exec(`VACUUM INTO '${out.replace(/'/g, "''")}'`);
console.log(`Backed up ${file}\n       to ${out}`);

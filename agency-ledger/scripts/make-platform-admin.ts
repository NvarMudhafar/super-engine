/**
 * Give an existing user access to the platform admin console (all agencies,
 * recording subscription payments). Sign up normally first, then:
 *
 *   npm run make-admin -- you@example.com
 *   npm run make-admin -- you@example.com --revoke
 */
import { join, resolve } from 'node:path';
import { openDatabase } from '../server/db.ts';

const email = process.argv[2];
const revoke = process.argv.includes('--revoke');
if (!email) {
  console.error('Usage: npm run make-admin -- <email> [--revoke]');
  process.exit(1);
}
const file = resolve(process.env.DATABASE_FILE || join(import.meta.dirname, '..', 'data', 'ledger.db'));
const sql = openDatabase(file);
const { changes } = sql.run(`UPDATE users SET is_platform_admin = ? WHERE email = ?`, revoke ? 0 : 1, email);
if (!changes) {
  console.error(`No user with email ${email} in ${file}. Sign up in the app first.`);
  process.exit(1);
}
console.log(revoke ? `${email} is no longer a platform admin.` : `${email} is now a platform admin. Sign out and back in to see "Platform admin".`);

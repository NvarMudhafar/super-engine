/**
 * The sign-in for Apple's App Review: a demo agency on this server with three
 * months of realistic books, open for a year, with a new random password.
 *
 *   sudo folio review-account           # a new password (makes the agency the first time)
 *   sudo folio review-account --fresh   # its books made again, dated up to today
 *
 * Put the email and password under App Review Information → Sign-in required
 * in App Store Connect. Running it again makes the old password stop working.
 */
import { join, resolve } from 'node:path';
import { openDatabase } from '../server/db.ts';
import { hashPassword } from '../server/auth.ts';
import { REVIEW_DOMAIN, reviewAccount } from '../server/review-account.ts';

const file = resolve(process.env.DATABASE_FILE || join(import.meta.dirname, '..', 'data', 'ledger.db'));
const sql = openDatabase(file);
const fresh = process.argv.includes('--fresh');
const r = await reviewAccount(sql, hashPassword, { fresh });

console.log(r.created ? 'The App Review agency is ready, with three months of books.' : 'The App Review agency has a new password.');
console.log('');
console.log(`  Email:     ${r.email}`);
console.log(`  Password:  ${r.password}`);
console.log('');
console.log('In App Store Connect: your app → App Review Information → Sign-in required.');
console.log(`(Also accountant@${REVIEW_DOMAIN} and agent@${REVIEW_DOMAIN}, same password, to see the other roles.)`);
console.log('It stays open for a year. Run this again before each submission for a new password.');

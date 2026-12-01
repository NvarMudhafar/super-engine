/**
 * Create a demo agency with three months of realistic activity — for sales
 * demos and for trying the app.
 *
 *   npm run seed-demo
 *
 * Signs in: demo@agencyledger.test / demo-password (owner)
 *           accountant@agencyledger.test, agent@agencyledger.test (same password)
 */
import { join, resolve } from 'node:path';
import { openDatabase } from '../server/db.ts';
import { hashPassword } from '../server/auth.ts';
import { DEMO_DOMAIN, DEMO_OWNER, DEMO_PASSWORD, demoExists, seedDemo } from '../server/demo-seed.ts';

const file = resolve(process.env.DATABASE_FILE || join(import.meta.dirname, '..', 'data', 'ledger.db'));
const sql = openDatabase(file);

if (demoExists(sql)) {
  console.log(`The demo agency already exists in ${file}. Sign in as ${DEMO_OWNER} / ${DEMO_PASSWORD}.`);
  process.exit(0);
}
const result = await seedDemo(sql, hashPassword);
console.log(`Demo agency created in ${file}: ${result.bookings} bookings, ${result.vouchers} money movements.`);
console.log(`Sign in as ${DEMO_OWNER} / ${DEMO_PASSWORD} (owner), accountant@${DEMO_DOMAIN} or agent@${DEMO_DOMAIN}.`);

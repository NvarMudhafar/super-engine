import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client, m, setup, signup, testConfig } from './helpers.ts';
import { openDatabase } from '../server/db.ts';
import { createApp } from '../server/app.ts';
import { agencyPrices, periodPrice } from '../shared/domain.ts';
import { addDays, today } from '../server/util.ts';

// The December 2026 list prices.
const PRICES = { priceUsd: 20, proPriceUsd: 40 };

async function platform(app: ReturnType<typeof setup>['app'], sql: ReturnType<typeof setup>['sql']) {
  const admin = await signup(app, { company: 'Platform operator' });
  sql.run(`UPDATE users SET is_platform_admin = 1 WHERE email = ?`, admin.email);
  return admin;
}

test('a year paid ahead costs ten months; a kept price decides the month', () => {
  assert.equal(periodPrice(20, 1), 20);
  assert.equal(periodPrice(20, 3), 60);
  assert.equal(periodPrice(20, 12), 200);
  assert.equal(periodPrice(40, 12), 400);
  assert.equal(periodPrice(20, 13), 220);
  assert.equal(periodPrice(40, 24), 800);
  const list = { basic: 20, pro: 40 };
  const lock = { basic: 25, pro: 45, until: '2027-06-30' };
  assert.deepEqual(agencyPrices(list, null, '2026-12-11'), list);
  assert.deepEqual(agencyPrices(list, lock, '2026-12-11'), { basic: 25, pro: 45 });
  assert.deepEqual(agencyPrices(list, lock, '2027-06-30'), { basic: 25, pro: 45 }, 'the last day still counts');
  assert.deepEqual(agencyPrices(list, lock, '2027-07-01'), list, 'then the list price');
});

test('an agency’s own price: agreed, run out and released, wherever prices show', async () => {
  const { app, sql } = setup(PRICES);
  const admin = await platform(app, sql);
  const owner = await signup(app, { company: 'Zagros Travel' });
  const co = (await owner.ok('GET', '/api/me')).company.id;
  const seen = async () => ({
    me: (await owner.ok('GET', '/api/me')).product.prices,
    billing: await owner.ok('GET', '/api/billing'),
    admin: (await admin.ok('GET', '/api/admin/companies')).companies.find((x: any) => x.id === co),
  });

  // A new agency: the list prices everywhere.
  let s = await seen();
  assert.deepEqual(s.me, { basic: 20, pro: 40 });
  assert.deepEqual(s.billing.prices, { basic: 20, pro: 40 });
  assert.equal(s.billing.priceLock, null);
  assert.deepEqual(s.admin.prices, { basic: 20, pro: 40 });
  assert.equal((await new Client(app).ok('GET', '/api/public-config')).priceUsd, 20);

  // Only the platform admin sets a price; there is no founding price.
  const until = addDays(today(), 90);
  assert.equal((await owner.post(`/api/admin/companies/${co}/price`, { basic: 25, pro: 45, until })).status, 404);
  assert.equal((await admin.post(`/api/admin/companies/${co}/price`, { founding: true })).status, 400);

  // An agreed price and date; not one in the past, and not half of one.
  assert.equal((await admin.post(`/api/admin/companies/${co}/price`, { basic: 25, pro: 45, until: addDays(today(), -1) })).status, 400);
  assert.equal((await admin.post(`/api/admin/companies/${co}/price`, { basic: 25, until })).status, 400);
  const set = await admin.ok('POST', `/api/admin/companies/${co}/price`, { basic: 25, pro: 45, until });
  assert.deepEqual(set.priceLock, { basic: 25, pro: 45, until });
  s = await seen();
  assert.deepEqual(s.me, { basic: 25, pro: 45 });
  assert.deepEqual(s.billing.prices, { basic: 25, pro: 45 });
  assert.deepEqual(s.billing.priceLock, { basic: 25, pro: 45, until });
  assert.deepEqual(s.admin.priceLock, { basic: 25, pro: 45, until });
  // The sign-up page still shows the list price.
  assert.equal((await new Client(app).ok('GET', '/api/public-config')).priceUsd, 20);

  // When the date has passed, the list price applies by itself.
  sql.run(`UPDATE companies SET price_locked_until = ? WHERE id = ?`, addDays(today(), -1), co);
  s = await seen();
  assert.deepEqual(s.me, { basic: 20, pro: 40 });
  assert.equal(s.billing.priceLock, null);
  assert.equal(s.admin.priceLock, null);

  // Released: back to the list price, and noted in the agency's log.
  await admin.ok('POST', `/api/admin/companies/${co}/price`, { basic: 25, pro: 45, until });
  await admin.ok('POST', `/api/admin/companies/${co}/price`, { clear: true });
  s = await seen();
  assert.deepEqual(s.me, { basic: 20, pro: 40 });
  const log = sql.all<{ action: string }>(`SELECT action FROM audit_log WHERE company_id = ? AND action LIKE 'subscription.price%' ORDER BY id`, co);
  assert.deepEqual(log.map((r) => r.action), ['subscription.price_kept', 'subscription.price_kept', 'subscription.price_released']);
});

test('monthly recurring revenue counts each paying agency at its own price', async () => {
  const { app, sql } = setup(PRICES);
  const admin = await platform(app, sql);
  const pay = async (company: string, plan: 'basic' | 'pro', own?: { basic: number; pro: number }) => {
    const c = await signup(app, { company });
    const id = (await c.ok('GET', '/api/me')).company.id;
    if (own) await admin.ok('POST', `/api/admin/companies/${id}/price`, { ...own, until: addDays(today(), 30) });
    await admin.ok('POST', `/api/admin/companies/${id}/payments`, { plan, months: 1, amount: m(20), method: 'FIB' });
  };
  await pay('List Basic', 'basic'); // $20
  await pay('List Pro', 'pro'); // $40
  await pay('Agreed Pro', 'pro', { basic: 25, pro: 45 }); // $45
  await signup(app, { company: 'Still in trial' }); // not paying
  const { summary, prices } = await admin.ok('GET', '/api/admin/companies');
  assert.equal(summary.paying, 3);
  assert.equal(summary.mrrUsd, 20 + 40 + 45);
  assert.deepEqual(prices, { basic: 20, pro: 40 });
});

test('the update leaves every agency on the list price: no founding $15 / $35', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'folio-prices-'));
  try {
    const file = join(dir, 'ledger.db');
    // A live database from before the price column, with an agency that has paid.
    let sql = openDatabase(file);
    let app = createApp(sql, { ...testConfig, priceUsd: 15, proPriceUsd: 35 });
    const admin = await platform(app, sql);
    const paid = await signup(app, { company: 'Paid already' });
    const paidId = (await paid.ok('GET', '/api/me')).company.id;
    await admin.ok('POST', `/api/admin/companies/${paidId}/payments`, { plan: 'pro', months: 1, amount: m(35), method: 'FIB' });
    const agreed = await signup(app, { company: 'Agreed price' });
    const agreedId = (await agreed.ok('GET', '/api/me')).company.id;
    for (const col of ['price_basic_usd', 'price_pro_usd', 'price_locked_until']) sql.db.exec(`ALTER TABLE companies DROP COLUMN ${col}`);
    dropTripColumns(sql);
    sql.run(`UPDATE meta SET value = '10' WHERE key = 'schema_version'`);
    sql.db.close();

    // The update: the paid agency gets no lower price.
    sql = openDatabase(file);
    app = createApp(sql, { ...testConfig, ...PRICES });
    const row = (id: number) =>
      ({ ...sql.get(`SELECT price_basic_usd AS basic, price_pro_usd AS pro, price_locked_until AS until FROM companies WHERE id = ?`, id) });
    assert.deepEqual(row(paidId), { basic: null, pro: null, until: null });
    const owner = new Client(app);
    await owner.ok('POST', '/api/auth/login', { email: paid.email, password: 'correct horse battery' });
    assert.deepEqual((await owner.ok('GET', '/api/billing')).prices, { basic: 20, pro: 40 });

    // A server that already ran the first version, which kept paid agencies on
    // $15 / $35: that comes off; a price agreed by hand stays.
    const until = addDays(today(), 700);
    sql.run(`UPDATE companies SET price_basic_usd = 15, price_pro_usd = 35, price_locked_until = ? WHERE id = ?`, until, paidId);
    sql.run(`UPDATE companies SET price_basic_usd = 25, price_pro_usd = 45, price_locked_until = ? WHERE id = ?`, until, agreedId);
    dropTripColumns(sql);
    sql.run(`UPDATE meta SET value = '11' WHERE key = 'schema_version'`);
    sql.db.close();
    sql = openDatabase(file);
    assert.deepEqual(row(paidId), { basic: null, pro: null, until: null });
    assert.deepEqual(row(agreedId), { basic: 25, pro: 45, until });
    sql.db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

/** Back to before migration 13 (the trip columns on bookings). */
/** Undo the migrations after 12 (13: trip details, 14: site visits, 15: booking items), so an older schema version can run again. */
function dropTripColumns(sql: ReturnType<typeof openDatabase>) {
  for (const col of ['segments', 'tickets', 'passports', 'visa_status', 'visa_status_at']) sql.db.exec(`ALTER TABLE bookings DROP COLUMN ${col}`);
  sql.db.exec(`ALTER TABLE booking_refunds DROP COLUMN item_id`);
  for (const table of ['site_views', 'site_visitors', 'site_salts', 'booking_items']) sql.db.exec(`DROP TABLE ${table}`);
}

test('the website, the server defaults and the app agree on the prices', async () => {
  const site = await import('../scripts/site.ts');
  const { configFromEnv } = await import('../server/app.ts');
  const { YEAR_MONTHS } = await import('../shared/domain.ts');
  const defaults = configFromEnv({});
  assert.deepEqual(site.PRICES, { basic: defaults.priceUsd, pro: defaults.proPriceUsd });
  assert.deepEqual(site.PRICES, { basic: 20, pro: 40 });
  assert.equal(site.YEAR_MONTHS, YEAR_MONTHS);
});

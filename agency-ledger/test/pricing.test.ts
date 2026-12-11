import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client, m, setup, signup, testConfig } from './helpers.ts';
import { openDatabase } from '../server/db.ts';
import { createApp } from '../server/app.ts';
import { FOUNDING, agencyPrices, periodPrice } from '../shared/domain.ts';
import { addDays, addMonths, today } from '../server/util.ts';

// The December 2026 list prices.
const PRICES = { priceUsd: 20, proPriceUsd: 40 };

async function platform(app: ReturnType<typeof setup>['app'], sql: ReturnType<typeof setup>['sql']) {
  const admin = await signup(app, { company: 'Platform operator' });
  sql.run(`UPDATE users SET is_platform_admin = 1 WHERE email = ?`, admin.email);
  return admin;
}

test('a year paid ahead costs ten months; the lock decides the month', () => {
  assert.equal(periodPrice(20, 1), 20);
  assert.equal(periodPrice(20, 3), 60);
  assert.equal(periodPrice(20, 12), 200);
  assert.equal(periodPrice(40, 12), 400);
  assert.equal(periodPrice(15, 12), 150);
  assert.equal(periodPrice(35, 12), 350);
  assert.equal(periodPrice(20, 13), 220);
  assert.equal(periodPrice(15, 24), 300);
  const list = { basic: 20, pro: 40 };
  const lock = { basic: 15, pro: 35, until: '2028-12-10' };
  assert.deepEqual(agencyPrices(list, null, '2026-12-11'), list);
  assert.deepEqual(agencyPrices(list, lock, '2026-12-11'), { basic: 15, pro: 35 });
  assert.deepEqual(agencyPrices(list, lock, '2028-12-10'), { basic: 15, pro: 35 }, 'the last day still counts');
  assert.deepEqual(agencyPrices(list, lock, '2028-12-11'), list, 'then the list price');
});

test('an agency’s own price: founding, agreed, run out and released, wherever prices show', async () => {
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
  // The sign-up page shows the list price.
  assert.equal((await new Client(app).ok('GET', '/api/public-config')).priceUsd, 20);

  // Only the platform admin sets a price.
  assert.equal((await owner.post(`/api/admin/companies/${co}/price`, { founding: true })).status, 404);

  // Founding: $15 / $35 for 24 months.
  const until = addDays(addMonths(today(), FOUNDING.months), -1);
  const set = await admin.ok('POST', `/api/admin/companies/${co}/price`, { founding: true });
  assert.deepEqual(set.priceLock, { basic: 15, pro: 35, until });
  s = await seen();
  assert.deepEqual(s.me, { basic: 15, pro: 35 });
  assert.deepEqual(s.billing.prices, { basic: 15, pro: 35 });
  assert.deepEqual(s.billing.priceLock, { basic: 15, pro: 35, until });
  assert.deepEqual(s.admin.priceLock, { basic: 15, pro: 35, until });
  assert.equal((await admin.ok('GET', '/api/admin/companies')).summary.founding, 1);
  // The sign-up page still shows the list price.
  assert.equal((await new Client(app).ok('GET', '/api/public-config')).priceUsd, 20);

  // An agreed price and date; not one in the past, and not half of one.
  assert.equal((await admin.post(`/api/admin/companies/${co}/price`, { basic: 18, pro: 38, until: addDays(today(), -1) })).status, 400);
  assert.equal((await admin.post(`/api/admin/companies/${co}/price`, { basic: 18, until: addDays(today(), 30) })).status, 400);
  await admin.ok('POST', `/api/admin/companies/${co}/price`, { basic: 18, pro: 38, until: addDays(today(), 30) });
  s = await seen();
  assert.deepEqual(s.me, { basic: 18, pro: 38 });
  assert.equal((await admin.ok('GET', '/api/admin/companies')).summary.founding, 0);

  // When the date has passed, the list price applies by itself.
  sql.run(`UPDATE companies SET price_locked_until = ? WHERE id = ?`, addDays(today(), -1), co);
  s = await seen();
  assert.deepEqual(s.me, { basic: 20, pro: 40 });
  assert.equal(s.billing.priceLock, null);
  assert.equal(s.admin.priceLock, null);

  // Released: back to the list price, and noted in the agency's log.
  await admin.ok('POST', `/api/admin/companies/${co}/price`, { founding: true });
  await admin.ok('POST', `/api/admin/companies/${co}/price`, { clear: true });
  s = await seen();
  assert.deepEqual(s.me, { basic: 20, pro: 40 });
  const log = sql.all<{ action: string }>(`SELECT action FROM audit_log WHERE company_id = ? AND action LIKE 'subscription.price%' ORDER BY id`, co);
  assert.deepEqual(log.map((r) => r.action), ['subscription.price_kept', 'subscription.price_kept', 'subscription.price_kept', 'subscription.price_released']);
});

test('monthly recurring revenue counts each paying agency at its own price', async () => {
  const { app, sql } = setup(PRICES);
  const admin = await platform(app, sql);
  const pay = async (company: string, plan: 'basic' | 'pro', founding: boolean) => {
    const c = await signup(app, { company });
    const id = (await c.ok('GET', '/api/me')).company.id;
    if (founding) await admin.ok('POST', `/api/admin/companies/${id}/price`, { founding: true });
    await admin.ok('POST', `/api/admin/companies/${id}/payments`, { plan, months: 1, amount: m(founding ? (plan === 'pro' ? 35 : 15) : plan === 'pro' ? 40 : 20), method: 'FIB' });
    return id;
  };
  await pay('List Basic', 'basic', false); // $20
  await pay('List Pro', 'pro', false); // $40
  await pay('Founding Basic', 'basic', true); // $15
  await pay('Founding Pro', 'pro', true); // $35
  await signup(app, { company: 'Still in trial' }); // not paying
  const { summary, prices, founding } = await admin.ok('GET', '/api/admin/companies');
  assert.equal(summary.paying, 4);
  assert.equal(summary.mrrUsd, 20 + 40 + 15 + 35);
  assert.equal(summary.founding, 2);
  assert.deepEqual(prices, { basic: 20, pro: 40 });
  assert.deepEqual(founding, { ...FOUNDING });
});

test('the update keeps every agency that has already paid on $15 / $35 for 24 months', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'folio-prices-'));
  try {
    const file = join(dir, 'ledger.db');
    // A live database before this change, still on $15 / $35.
    let sql = openDatabase(file);
    let app = createApp(sql, { ...testConfig, priceUsd: 15, proPriceUsd: 35 });
    const admin = await platform(app, sql);
    const paid = await signup(app, { company: 'Paid already' });
    const paidId = (await paid.ok('GET', '/api/me')).company.id;
    await admin.ok('POST', `/api/admin/companies/${paidId}/payments`, { plan: 'pro', months: 1, amount: m(35), method: 'FIB' });
    const trial = await signup(app, { company: 'Only trying' });
    const trialId = (await trial.ok('GET', '/api/me')).company.id;
    for (const col of ['price_basic_usd', 'price_pro_usd', 'price_locked_until']) sql.db.exec(`ALTER TABLE companies DROP COLUMN ${col}`);
    sql.run(`UPDATE meta SET value = '10' WHERE key = 'schema_version'`);
    sql.db.close();

    // The update: the new code (and its migration) starts first, then the new prices are set.
    sql = openDatabase(file);
    app = createApp(sql, { ...testConfig, ...PRICES });
    const until = sql.get<{ d: string }>(`SELECT date('now', '+24 months', '-1 day') AS d`)!.d;
    const row = (id: number) =>
      sql.get(`SELECT price_basic_usd AS basic, price_pro_usd AS pro, price_locked_until AS until FROM companies WHERE id = ?`, id);
    assert.deepEqual({ ...row(paidId) }, { basic: 15, pro: 35, until });
    assert.deepEqual({ ...row(trialId) }, { basic: null, pro: null, until: null });
    // What each owner sees.
    const paidOwner = new Client(app);
    await paidOwner.ok('POST', '/api/auth/login', { email: paid.email, password: 'correct horse battery' });
    assert.deepEqual((await paidOwner.ok('GET', '/api/billing')).prices, { basic: 15, pro: 35 });
    const trialOwner = new Client(app);
    await trialOwner.ok('POST', '/api/auth/login', { email: trial.email, password: 'correct horse battery' });
    assert.deepEqual((await trialOwner.ok('GET', '/api/billing')).prices, { basic: 20, pro: 40 });
    sql.db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the website, the server defaults and the app agree on the prices', async () => {
  const site = await import('../scripts/site.ts');
  const { configFromEnv } = await import('../server/app.ts');
  const { YEAR_MONTHS } = await import('../shared/domain.ts');
  const defaults = configFromEnv({});
  assert.deepEqual(site.PRICES, { basic: defaults.priceUsd, pro: defaults.proPriceUsd });
  assert.deepEqual(site.PRICES, { basic: 20, pro: 40 });
  assert.equal(site.YEAR_MONTHS, YEAR_MONTHS);
});

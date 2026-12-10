import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MIGRATIONS } from '../server/db.ts';
import { accountId, assertLedgerBalanced, m, makePro, setup, signup, type Client } from './helpers.ts';

async function seed(c: Client) {
  await c.ok('PUT', '/api/rates', { rates: { IQD: 1500 } });
  const customer = (await c.ok('POST', '/api/parties', { kind: 'customer', name: 'Ahmed Karim', phone: '0750 000 0000' })).id;
  const supplier = (await c.ok('POST', '/api/parties', { kind: 'supplier', name: 'Erbil Ticketing Center', category: 'consolidator' })).id;
  const usdCash = await accountId(c, (a) => a.role === 'money' && a.currency === 'USD');
  const iqdCash = await accountId(c, (a) => a.role === 'money' && a.currency === 'IQD');
  return { customer, supplier, usdCash, iqdCash };
}

const flight = (customerId: number, supplierId: number, price: number, cost: number, extra: object = {}) => ({
  date: '2026-11-02',
  service: 'flight',
  customerId,
  supplierId,
  description: 'EBL–IST–EBL',
  passengers: 'AHMED KARIM\nSARA KARIM',
  reference: 'X7K2QP',
  price: m(price),
  priceCurrency: 'USD',
  cost: m(cost),
  costCurrency: 'USD',
  ...extra,
});

test('a booking charges the customer, owes the supplier and books the profit', async () => {
  const { app, sql } = setup();
  const c = await signup(app);
  const s = await seed(c);

  const { id } = await c.ok('POST', '/api/bookings', flight(s.customer, s.supplier, 500, 450));
  const detail = await c.ok('GET', `/api/bookings/${id}`);
  assert.equal(detail.booking.number, 1);
  assert.equal(detail.booking.profitBase, m(50));

  assert.deepEqual((await c.ok('GET', `/api/parties/${s.customer}`)).balances, { USD: m(500) });
  assert.deepEqual((await c.ok('GET', `/api/parties/${s.supplier}`)).balances, { USD: m(450) });

  const pnl = await c.ok('GET', '/api/reports/pnl?from=2026-11-01&to=2026-11-30');
  assert.equal(pnl.income.total.base, m(500));
  assert.equal(pnl.cost.total.base, m(450));
  assert.equal(pnl.grossProfit.base, m(50));
  assert.equal(pnl.netProfit, m(50));
  assertLedgerBalanced(sql);
});

test('customer pays in dinars against a dollar balance', async () => {
  const { app, sql } = setup();
  const c = await signup(app);
  await makePro(sql, c);
  const s = await seed(c);
  await c.ok('POST', '/api/bookings', flight(s.customer, s.supplier, 500, 450));

  // 600,000 IQD at the agreed 1,500 settles $400 of the debt.
  await c.ok('POST', '/api/vouchers', {
    type: 'receipt',
    date: '2026-11-03',
    moneyAccountId: s.iqdCash,
    amount: m(600_000),
    partyId: s.customer,
    appliedCurrency: 'USD',
    appliedAmount: m(400),
  });
  assert.deepEqual((await c.ok('GET', `/api/parties/${s.customer}`)).balances, { USD: m(100) });

  // The rest in dollars.
  await c.ok('POST', '/api/vouchers', {
    type: 'receipt',
    date: '2026-11-04',
    moneyAccountId: s.usdCash,
    amount: m(100),
    partyId: s.customer,
  });
  assert.deepEqual((await c.ok('GET', `/api/parties/${s.customer}`)).balances, {});

  const { accounts } = await c.ok('GET', '/api/accounts');
  assert.deepEqual(accounts.find((a: any) => a.id === s.iqdCash).balances, { IQD: m(600_000) });
  assert.deepEqual(accounts.find((a: any) => a.id === s.usdCash).balances, { USD: m(100) });

  // Agreed rate equals the day's rate, so there is no exchange gain or loss.
  const pnl = await c.ok('GET', '/api/reports/pnl?from=2026-11-01&to=2026-11-30');
  assert.equal(pnl.exchangeResult, 0);
  assertLedgerBalanced(sql);

  const tb = await c.ok('GET', '/api/reports/trial-balance?asOf=2026-11-30');
  assert.equal(tb.balanced, true);
});

test('a better-than-market dinar rate shows up as an exchange gain', async () => {
  const { app, sql } = setup();
  const c = await signup(app);
  const s = await seed(c);
  await c.ok('POST', '/api/bookings', flight(s.customer, s.supplier, 1000, 900));

  // Customer pays at 1,550 while the day's rate is 1,500: 1,550,000 IQD for $1,000.
  await c.ok('POST', '/api/vouchers', {
    type: 'receipt',
    date: '2026-11-05',
    moneyAccountId: s.iqdCash,
    amount: m(1_550_000),
    partyId: s.customer,
    appliedCurrency: 'USD',
    appliedAmount: m(1000),
  });
  const pnl = await c.ok('GET', '/api/reports/pnl?from=2026-11-01&to=2026-11-30');
  // 1,550,000 / 1,500 = 1,033.33 worth of dinars for a 1,000 debt.
  assert.equal(pnl.exchangeResult, m(33.33));
  assert.equal(pnl.netProfit, m(100) + m(33.33));
  assertLedgerBalanced(sql);
});

test('expenses, exchange between cash boxes and supplier payments', async () => {
  const { app, sql } = setup();
  const c = await signup(app);
  const s = await seed(c);

  await c.ok('POST', `/api/accounts/${s.usdCash}/opening`, { date: '2026-11-01', amount: m(2000) });
  await c.ok('POST', '/api/bookings', flight(s.customer, s.supplier, 500, 450));

  // Change $200 into dinars at 1,480.
  await c.ok('POST', '/api/vouchers', {
    type: 'transfer',
    date: '2026-11-02',
    moneyAccountId: s.usdCash,
    amount: m(200),
    toAccountId: s.iqdCash,
    toAmount: m(296_000),
  });
  // Pay the generator bill in dinars.
  const generator = await accountId(c, (a) => a.name === 'Electricity & generator');
  await c.ok('POST', '/api/vouchers', {
    type: 'expense',
    date: '2026-11-03',
    moneyAccountId: s.iqdCash,
    amount: m(150_000),
    expenseAccountId: generator,
  });
  // Pay the consolidator.
  await c.ok('POST', '/api/vouchers', {
    type: 'payment',
    date: '2026-11-04',
    moneyAccountId: s.usdCash,
    amount: m(450),
    partyId: s.supplier,
  });

  const { accounts } = await c.ok('GET', '/api/accounts');
  assert.deepEqual(accounts.find((a: any) => a.id === s.usdCash).balances, { USD: m(2000 - 200 - 450) });
  assert.deepEqual(accounts.find((a: any) => a.id === s.iqdCash).balances, { IQD: m(296_000 - 150_000) });
  assert.deepEqual((await c.ok('GET', `/api/parties/${s.supplier}`)).balances, {});

  const pnl = await c.ok('GET', '/api/reports/pnl?from=2026-11-01&to=2026-11-30');
  assert.equal(pnl.expenses.total.byCurrency.IQD, m(150_000));
  assert.equal(pnl.expenses.total.base, m(100)); // 150,000 / 1,500
  // Selling $200 for 296,000 IQD when the day's rate is 1,500 loses 4,000 IQD ≈ $2.67.
  assert.equal(pnl.exchangeResult, -m(2.67));
  assertLedgerBalanced(sql);

  // The cash book shows the opening balance and a running balance.
  const ledger = await c.ok('GET', `/api/accounts/${s.usdCash}/ledger?from=2026-11-02&to=2026-11-30`);
  assert.equal(ledger.sections[0].opening, m(2000));
  assert.equal(ledger.sections[0].closing, m(1350));
});

test('a partial refund keeps the agency margin and adjusts both balances', async () => {
  const { app, sql } = setup();
  const c = await signup(app);
  const s = await seed(c);
  const { id } = await c.ok('POST', '/api/bookings', flight(s.customer, s.supplier, 300, 280));

  // Airline refunds 240 to us (40 penalty); we refund the customer 250.
  await c.ok('POST', `/api/bookings/${id}/refunds`, {
    date: '2026-11-10',
    customerAmount: m(250),
    supplierAmount: m(240),
    note: 'Cancelled before travel',
  });
  const detail = await c.ok('GET', `/api/bookings/${id}`);
  assert.equal(detail.booking.profitBase, m(10)); // (300 − 250) − (280 − 240)
  assert.deepEqual((await c.ok('GET', `/api/parties/${s.customer}`)).balances, { USD: m(50) });
  assert.deepEqual((await c.ok('GET', `/api/parties/${s.supplier}`)).balances, { USD: m(40) });

  const over = await c.post(`/api/bookings/${id}/refunds`, { date: '2026-11-11', customerAmount: m(60), supplierAmount: 0 });
  assert.equal(over.status, 400);

  // Refunded bookings cannot be edited, only voided.
  const edit = await c.put(`/api/bookings/${id}`, flight(s.customer, s.supplier, 310, 280));
  assert.equal(edit.status, 400);
  assertLedgerBalanced(sql);
});

test('voiding a booking reverses the sale and its refunds', async () => {
  const { app, sql } = setup();
  const c = await signup(app);
  const s = await seed(c);
  const { id } = await c.ok('POST', '/api/bookings', flight(s.customer, s.supplier, 300, 280));
  await c.ok('POST', `/api/bookings/${id}/refunds`, { date: '2026-11-10', customerAmount: m(100), supplierAmount: m(90) });
  await c.ok('POST', `/api/bookings/${id}/void`, { reason: 'Entered twice' });

  assert.deepEqual((await c.ok('GET', `/api/parties/${s.customer}`)).balances, {});
  assert.deepEqual((await c.ok('GET', `/api/parties/${s.supplier}`)).balances, {});
  const pnl = await c.ok('GET', '/api/reports/pnl?from=2026-11-01&to=2026-11-30');
  assert.equal(pnl.netProfit, 0);
  assert.equal((await c.ok('GET', '/api/bookings')).count, 0);
  assert.equal((await c.ok('GET', '/api/bookings?status=void')).count, 1);

  const again = await c.post(`/api/bookings/${id}/void`, { reason: 'again' });
  assert.equal(again.status, 400);
  assertLedgerBalanced(sql);
});

test('editing a booking reposts it with the new figures', async () => {
  const { app, sql } = setup();
  const c = await signup(app);
  await makePro(sql, c);
  const s = await seed(c);
  const { id } = await c.ok('POST', '/api/bookings', flight(s.customer, s.supplier, 500, 450));
  await c.ok('PUT', `/api/bookings/${id}`, flight(s.customer, s.supplier, 520, 450, { priceCurrency: 'USD' }));
  assert.deepEqual((await c.ok('GET', `/api/parties/${s.customer}`)).balances, { USD: m(520) });
  const detail = await c.ok('GET', `/api/bookings/${id}`);
  assert.equal(detail.booking.profitBase, m(70));
  assert.equal(detail.entries.length, 3); // original, its reversal, the corrected entry
  assertLedgerBalanced(sql);
});

test('a hotel bought in euros and sold in dollars', async () => {
  const { app, sql } = setup();
  const c = await signup(app, { currencies: ['USD', 'IQD', 'EUR'] });
  const s = await seed(c);
  await c.ok('PUT', '/api/rates', { rates: { EUR: 0.8 } });
  const { id } = await c.ok(
    'POST',
    '/api/bookings',
    flight(s.customer, s.supplier, 600, 400, { service: 'hotel', costCurrency: 'EUR', description: 'Antalya, 5 nights' }),
  );
  assert.deepEqual((await c.ok('GET', `/api/parties/${s.supplier}`)).balances, { EUR: m(400) });
  const detail = await c.ok('GET', `/api/bookings/${id}`);
  assert.equal(detail.booking.profitBase, m(100)); // 600 − 400 / 0.8
  assertLedgerBalanced(sql);
});

test('statements carry opening balances and running totals', async () => {
  const { app } = setup();
  const c = await signup(app);
  const s = await seed(c);
  await c.ok('POST', `/api/parties/${s.customer}/opening`, { date: '2026-10-01', currency: 'USD', amount: m(120) });
  await c.ok('POST', '/api/bookings', flight(s.customer, s.supplier, 500, 450));
  await c.ok('POST', '/api/vouchers', {
    type: 'receipt',
    date: '2026-11-06',
    moneyAccountId: s.usdCash,
    amount: m(300),
    partyId: s.customer,
  });
  const st = await c.ok('GET', `/api/parties/${s.customer}/statement?from=2026-11-01&to=2026-11-30`);
  assert.equal(st.sections.length, 1);
  const usd = st.sections[0];
  assert.equal(usd.opening, m(120));
  assert.deepEqual(
    usd.lines.map((l: any) => [l.ref, l.increase, l.decrease, l.balance]),
    [
      ['B-1', m(500), 0, m(620)],
      ['R-1', 0, m(300), m(320)],
    ],
  );
  assert.equal(usd.closing, m(320));
});

test('manual journals must balance per currency', async () => {
  const { app, sql } = setup();
  const c = await signup(app);
  await makePro(sql, c);
  const s = await seed(c);
  const capital = await accountId(c, (a) => a.name === "Owner's capital");

  const bad = await c.post('/api/journal', {
    date: '2026-11-01',
    memo: 'Capital',
    lines: [
      { accountId: s.usdCash, currency: 'USD', debit: m(1000), credit: 0 },
      { accountId: capital, currency: 'USD', debit: 0, credit: m(900) },
    ],
  });
  assert.equal(bad.status, 400);

  const mixed = await c.post('/api/journal', {
    date: '2026-11-01',
    memo: 'Capital',
    lines: [
      { accountId: s.usdCash, currency: 'USD', debit: m(1000), credit: 0 },
      { accountId: capital, currency: 'IQD', debit: 0, credit: m(1_500_000) },
    ],
  });
  assert.equal(mixed.status, 400, 'dollars cannot balance against dinars without the exchange account');

  const { id } = await c.ok('POST', '/api/journal', {
    date: '2026-11-01',
    memo: 'Owner puts in capital',
    lines: [
      { accountId: s.usdCash, currency: 'USD', debit: m(1000), credit: 0 },
      { accountId: capital, currency: 'USD', debit: 0, credit: m(1000) },
    ],
  });
  await c.ok('POST', `/api/journal/${id}/reverse`);
  const { accounts } = await c.ok('GET', '/api/accounts');
  assert.deepEqual(accounts.find((a: any) => a.id === s.usdCash).balances, {});
  assertLedgerBalanced(sql);
});

test('validation catches the common mistakes', async () => {
  const { app } = setup();
  const c = await signup(app);
  const s = await seed(c);

  const noSupplier = await c.post('/api/bookings', flight(s.customer, s.supplier, 500, 450, { supplierId: null }));
  assert.equal(noSupplier.status, 400);
  assert.match(noSupplier.body.error, /supplier/);

  const disabled = await c.post('/api/bookings', flight(s.customer, s.supplier, 500, 450, { priceCurrency: 'EUR' }));
  assert.equal(disabled.status, 400);
  assert.match(disabled.body.error, /EUR/);

  const swapped = await c.post('/api/bookings', flight(s.supplier, s.customer, 500, 450));
  assert.equal(swapped.status, 404);

  const badDate = await c.post('/api/bookings', flight(s.customer, s.supplier, 500, 450, { date: '2026-02-30' }));
  assert.equal(badDate.status, 400);

  const wrongMoney = await c.post('/api/vouchers', {
    type: 'receipt',
    date: '2026-11-01',
    moneyAccountId: s.iqdCash,
    amount: m(100),
    partyId: s.customer,
    appliedCurrency: 'USD',
  });
  assert.equal(wrongMoney.status, 400, 'cross-currency receipts need the settled amount');

  const dup = await c.post('/api/parties', { kind: 'customer', name: 'ahmed karim' });
  assert.equal(dup.status, 400);
});

test('rounding to the base currency never unbalances an entry', async () => {
  const { app, sql } = setup();
  const c = await signup(app, { currencies: ['USD', 'IQD', 'TRY'] });
  await makePro(sql, c);
  await c.ok('PUT', '/api/rates', { rates: { IQD: 1487.3, TRY: 41.917 } });
  const { accounts } = await c.ok('GET', '/api/accounts');
  const expenses = accounts.filter((a: any) => a.role === 'expense').map((a: any) => a.id);
  const capital = accounts.find((a: any) => a.name === "Owner's capital").id;

  // Deterministic pseudo-random split of an amount across several expense lines.
  let seed = 42;
  const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  for (let i = 0; i < 40; i++) {
    const currency = ['IQD', 'TRY', 'USD'][i % 3];
    const parts = 2 + Math.floor(rand() * 5);
    const lines = Array.from({ length: parts }, () => ({
      accountId: expenses[Math.floor(rand() * expenses.length)],
      currency,
      debit: 1 + Math.floor(rand() * 999_999),
      credit: 0,
    }));
    const total = lines.reduce((s, l) => s + l.debit, 0);
    lines.push({ accountId: capital, currency, debit: 0, credit: total });
    await c.ok('POST', '/api/journal', { date: '2026-11-01', memo: `Split ${i}`, lines });
  }
  assertLedgerBalanced(sql);
  const tb = await c.ok('GET', '/api/reports/trial-balance?asOf=2026-11-30');
  assert.equal(tb.balanced, true);
  assert.equal(tb.baseDebit, tb.baseCredit);
});

test('a sale can carry its own exchange rate, and its refund uses it too', async () => {
  const { app, sql } = setup();
  const c = await signup(app);
  const s = await seed(c); // company rate: 1 USD = 1,500 IQD
  // Sold for 1,520,000 IQD at an agreed 1,520; bought for $950.
  const { id } = await c.ok(
    'POST',
    '/api/bookings',
    flight(s.customer, s.supplier, 0, 950, { price: m(1_520_000), priceCurrency: 'IQD', rates: { IQD: 1520, USD: 1 } }),
  );
  const detail = await c.ok('GET', `/api/bookings/${id}`);
  assert.deepEqual(detail.booking.rates, { IQD: 1520 });
  assert.equal(detail.booking.profitBase, m(1000 - 950)); // at 1,520, not the day's 1,500

  // Full refund on a later day, after the company rate moved: profit goes back to exactly zero.
  await c.ok('PUT', '/api/rates', { rates: { IQD: 1450 } });
  await c.ok('POST', `/api/bookings/${id}/refunds`, { date: '2026-11-05', customerAmount: m(1_520_000), supplierAmount: m(950) });
  assert.equal((await c.ok('GET', `/api/bookings/${id}`)).booking.profitBase, 0);

  // Without a rate, the day's rate (now 1,450) applies as before: 1,500,000 IQD ≈ $1,034.48.
  const plain = await c.ok('POST', '/api/bookings', flight(s.customer, s.supplier, 0, 950, { price: m(1_500_000), priceCurrency: 'IQD' }));
  const p = await c.ok('GET', `/api/bookings/${plain.id}`);
  assert.equal(p.booking.rates, null);
  assert.equal(p.booking.profitBase, m(1034.48) - m(950));

  const bad = await c.post('/api/bookings', flight(s.customer, s.supplier, 500, 450, { rates: { IQD: -3 } }));
  assert.equal(bad.status, 400);
  assertLedgerBalanced(sql);
});

test('a ticket change is its own booking type, with its own sales and cost accounts', async () => {
  const { app, sql } = setup();
  const c = await signup(app);
  const s = await seed(c);

  // Customer pays the airline's change fee and fare difference plus the agency's fee.
  const { id } = await c.ok('POST', '/api/bookings', flight(s.customer, s.supplier, 95, 75, { service: 'change', description: 'Date change, EBL → IST → EBL' }));
  const detail = await c.ok('GET', `/api/bookings/${id}`);
  assert.equal(detail.booking.service, 'change');
  assert.equal(detail.booking.profitBase, m(20));

  const accounts = sql.all<{ code: string; name: string; role: string }>(`SELECT code, name, role FROM accounts WHERE service = 'change' ORDER BY code`).map((a) => ({ ...a }));
  assert.deepEqual(accounts, [
    { code: '4009', name: 'Sales – Ticket changes', role: 'revenue' },
    { code: '5009', name: 'Cost of sales – Ticket changes', role: 'cost' },
  ]);
  const pnl = await c.ok('GET', '/api/reports/pnl?from=2026-11-01&to=2026-11-30');
  assert.equal(pnl.grossProfit.base, m(20));
  assertLedgerBalanced(sql);
});

test('companies created before ticket changes get their accounts on upgrade', async () => {
  const { app, sql } = setup();
  const c = await signup(app);
  await c.ok('GET', '/api/me');
  // A company from before migration 4: no ticket-change accounts. Running
  // that migration gives it them (and only them).
  sql.run(`DELETE FROM accounts WHERE service = 'change'`);
  const before = sql.get<{ n: number }>(`SELECT COUNT(*) AS n FROM accounts`)!.n;
  sql.db.exec(MIGRATIONS[3]);
  const codes = sql.all<{ code: string }>(`SELECT code FROM accounts WHERE service = 'change' ORDER BY code`).map((r) => r.code);
  assert.deepEqual(codes, ['4009', '5009']);
  assert.equal(sql.get<{ n: number }>(`SELECT COUNT(*) AS n FROM accounts`)!.n, before + 2);
  // Running it again adds nothing.
  sql.db.exec(MIGRATIONS[3]);
  assert.equal(sql.get<{ n: number }>(`SELECT COUNT(*) AS n FROM accounts`)!.n, before + 2);
});

test('a refund can leave money with the agency: the supplier gives back more than the customer gets', async () => {
  const { app, sql } = setup();
  const c = await signup(app);
  const s = await seed(c);
  const { id } = await c.ok('POST', '/api/bookings', flight(s.customer, s.supplier, 500, 450));

  // The airline refunds $100; the agency passes $75 on to the customer.
  await c.ok('POST', `/api/bookings/${id}/refunds`, { date: '2026-11-03', customerAmount: m(75), supplierAmount: m(100), note: 'Cancelled' });
  const detail = await c.ok('GET', `/api/bookings/${id}`);
  assert.equal(detail.booking.profitBase, m(75)); // 50 on the sale + 25 kept from the refund
  assert.deepEqual((await c.ok('GET', `/api/parties/${s.customer}`)).balances, { USD: m(425) });
  assert.deepEqual((await c.ok('GET', `/api/parties/${s.supplier}`)).balances, { USD: m(350) });

  const pnl = await c.ok('GET', '/api/reports/pnl?from=2026-11-01&to=2026-11-30');
  assert.equal(pnl.grossProfit.base, m(75));
  assert.equal(pnl.refundsKept, m(25));
  assertLedgerBalanced(sql);

  // Deleting the booking takes the refund's profit out too.
  await c.ok('POST', `/api/bookings/${id}/void`, { reason: 'entered twice' });
  const after = await c.ok('GET', '/api/reports/pnl?from=2026-11-01&to=2026-11-30');
  assert.equal(after.refundsKept, 0);
  assert.equal(after.grossProfit.base, 0);
});

test('a starting balance can be zero: nothing is posted, but it is recorded', async () => {
  const { app, sql } = setup();
  const c = await signup(app);
  const s = await seed(c);
  const before = (await c.ok('GET', '/api/dashboard')) as { cashStarted: boolean };
  assert.equal(before.cashStarted, false);

  assert.equal((await c.ok('POST', `/api/accounts/${s.usdCash}/opening`, { date: '2026-11-01', amount: 0 })).entryId, null);
  assert.equal((await c.ok('POST', `/api/parties/${s.customer}/opening`, { date: '2026-11-01', currency: 'USD', amount: 0 })).entryId, null);

  assert.equal(sql.get<{ n: number }>(`SELECT COUNT(*) AS n FROM journal_entries WHERE kind = 'opening'`)!.n, 0);
  assert.deepEqual((await c.ok('GET', `/api/parties/${s.customer}`)).balances, {});
  const actions = (await c.ok('GET', '/api/audit')).rows.map((r: { action: string; detail: string }) => `${r.action} ${r.detail}`);
  assert.ok(actions.some((a: string) => a.startsWith('account.opening ') && a.endsWith(': 0 USD')), actions.join('\n'));
  assert.ok(actions.includes('party.opening Ahmed Karim: 0 USD'), actions.join('\n'));
  // The "Enter the money you have now" setup step counts it as done.
  assert.equal(((await c.ok('GET', '/api/dashboard')) as { cashStarted: boolean }).cashStarted, true);
  assertLedgerBalanced(sql);
});

test("the home screen's customers who owe come with their phone, for WhatsApp reminders", async () => {
  const { app } = setup();
  const c = await signup(app);
  const s = await seed(c);
  await c.ok('POST', '/api/bookings', flight(s.customer, s.supplier, 500, 450));
  const d = await c.ok('GET', '/api/dashboard');
  const debtor = d.topDebtors.find((x: { id: number }) => x.id === s.customer);
  assert.equal(debtor.phone, '0750 000 0000');
  assert.deepEqual(debtor.balances, { USD: m(500) });
});

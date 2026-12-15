import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Client, accountId, assertLedgerBalanced, m, makePro, setup, signup, staffSignIn } from './helpers.ts';
import { addDays, today } from '../server/util.ts';

async function companyWithData(c: Client) {
  const customer = (await c.ok('POST', '/api/parties', { kind: 'customer', name: 'Hawre' })).id;
  const supplier = (await c.ok('POST', '/api/parties', { kind: 'supplier', name: 'Qandil Travel' })).id;
  const cash = await accountId(c, (a) => a.role === 'money' && a.currency === 'USD');
  const booking = (
    await c.ok('POST', '/api/bookings', {
      date: today(),
      service: 'visa',
      customerId: customer,
      supplierId: supplier,
      description: 'Turkey e-visa',
      price: m(120),
      priceCurrency: 'USD',
      cost: m(90),
      costCurrency: 'USD',
    })
  ).id;
  const voucher = (
    await c.ok('POST', '/api/vouchers', { type: 'receipt', date: today(), moneyAccountId: cash, amount: m(50), partyId: customer })
  ).id;
  return { customer, supplier, cash, booking, voucher };
}

test('sign-up creates an isolated company in trial with a starter chart of accounts', async () => {
  const { app } = setup();
  const c = await signup(app, { company: 'Shaqlawa Tours' });
  const me = await c.ok('GET', '/api/me');
  assert.equal(me.company.name, 'Shaqlawa Tours');
  assert.equal(me.user.role, 'owner');
  assert.equal(me.subscription.state, 'trial');
  assert.equal(me.subscription.writable, true);
  assert.deepEqual(me.company.currencies, ['USD', 'IQD']);
  const { accounts } = await c.ok('GET', '/api/accounts');
  assert.equal(accounts.filter((a: any) => a.role === 'money').length, 2);
  assert.ok(accounts.some((a: any) => a.role === 'revenue' && a.service === 'umrah_hajj'));
});

test('one company can never see or touch another company’s data', async () => {
  const { app } = setup();
  const a = await signup(app);
  const b = await signup(app);
  const d = await companyWithData(a);

  for (const path of [
    `/api/bookings/${d.booking}`,
    `/api/parties/${d.customer}`,
    `/api/parties/${d.customer}/statement`,
    `/api/vouchers/${d.voucher}`,
    `/api/accounts/${d.cash}/ledger`,
  ]) {
    const r = await b.get(path);
    assert.equal(r.status, 404, `GET ${path} must be hidden from another company`);
  }
  assert.equal((await b.ok('GET', '/api/bookings')).count, 0);
  assert.equal((await b.ok('GET', '/api/vouchers')).count, 0);
  assert.deepEqual((await b.ok('GET', '/api/parties?kind=customer')).parties, []);

  const bCash = await accountId(b, (x) => x.role === 'money' && x.currency === 'USD');
  const writes: [string, string, unknown][] = [
    ['POST', '/api/vouchers', { type: 'receipt', date: today(), moneyAccountId: bCash, amount: m(1), partyId: d.customer }],
    ['POST', '/api/vouchers', { type: 'receipt', date: today(), moneyAccountId: d.cash, amount: m(1), partyId: d.customer }],
    ['POST', `/api/bookings/${d.booking}/void`, { reason: 'x' }],
    ['POST', `/api/bookings/${d.booking}/refunds`, { date: today(), customerAmount: m(1), supplierAmount: 0 }],
    ['POST', `/api/vouchers/${d.voucher}/void`, { reason: 'x' }],
    ['PATCH', `/api/parties/${d.customer}`, { name: 'Hijacked' }],
    ['PATCH', `/api/accounts/${d.cash}`, { name: 'Hijacked' }],
    ['POST', `/api/parties/${d.customer}/opening`, { date: today(), currency: 'USD', amount: m(5) }],
    [
      'POST',
      '/api/bookings',
      { date: today(), service: 'visa', customerId: d.customer, price: m(1), priceCurrency: 'USD', cost: 0, costCurrency: 'USD' },
    ],
  ];
  for (const [method, path, body] of writes) {
    const r = await b.req(method, path, body);
    assert.equal(r.status, 404, `${method} ${path} must not reach another company → got ${r.status}`);
  }
  // A's data is untouched.
  const party = await a.ok('GET', `/api/parties/${d.customer}`);
  assert.equal(party.name, 'Hawre');
  assert.deepEqual(party.balances, { USD: m(70) });
});

test('sales agents can sell and take payments, but not see the books', async () => {
  const { app } = setup();
  const owner = await signup(app);
  await owner.ok('POST', '/api/users', { name: 'Shilan', email: 'shilan@example.com', password: 'agent password 1', role: 'agent' });
  const agent = await staffSignIn(app, 'shilan@example.com', 'agent password 1');
  const d = await companyWithData(agent);

  const me = await agent.ok('GET', '/api/me');
  assert.equal(me.user.role, 'agent');
  assert.ok(!me.permissions.includes('finance.view'));

  // Booking was attributed to the agent who entered it.
  const booking = await agent.ok('GET', `/api/bookings/${d.booking}`);
  assert.equal(booking.agent.name, 'Shilan');

  for (const [method, path, body] of [
    ['GET', '/api/reports/pnl', undefined],
    ['GET', '/api/reports/trial-balance', undefined],
    ['GET', '/api/journal', undefined],
    ['GET', `/api/accounts/${d.cash}/ledger`, undefined],
    ['POST', `/api/bookings/${d.booking}/void`, { reason: 'oops' }],
    ['POST', '/api/vouchers', { type: 'payment', date: today(), moneyAccountId: d.cash, amount: m(10), partyId: d.supplier }],
    ['POST', '/api/users', { name: 'X', email: 'x@example.com', password: 'whatever123', role: 'owner' }],
    ['PUT', '/api/rates', { rates: { IQD: 1 } }],
    ['GET', '/api/billing', undefined],
  ] as [string, string, unknown][]) {
    const r = await agent.req(method, path, body);
    assert.equal(r.status, 403, `${method} ${path} should be forbidden for agents → ${r.status}`);
  }
  // Agents see account names to pick a cash box, but no balances.
  const { accounts } = await agent.ok('GET', '/api/accounts');
  assert.equal(accounts.find((a: any) => a.id === d.cash).balances, undefined);
  // Their dashboard has no money figures.
  const dash = await agent.ok('GET', '/api/dashboard');
  assert.equal(dash.thisMonth, undefined);
  assert.equal(dash.myBookingsThisMonth, 1);

  // Costs, margins and supplier balances never leave the server for them.
  const list = await agent.ok('GET', '/api/bookings');
  assert.equal(list.rows.length, 1);
  // (The currency the supplier is paid in is shown, so agents can enter a supplier's refund.)
  for (const field of ['cost', 'refundedCost', 'profitBase']) {
    assert.ok(!(field in list.rows[0]), `list row leaks ${field}`);
    assert.ok(!(field in booking.booking), `booking detail leaks ${field}`);
  }
  assert.equal(list.profitBase, undefined);
  assert.deepEqual(list.totals, { USD: { sales: m(120) } });
  assert.deepEqual(booking.entries, []);
  const suppliers = await agent.ok('GET', '/api/parties?kind=supplier');
  assert.deepEqual(suppliers.parties[0].balances, {});
  assert.deepEqual((await agent.ok('GET', `/api/parties/${d.supplier}`)).balances, {});
  assert.equal((await agent.get(`/api/parties/${d.supplier}/statement`)).status, 403);
  // Customer balances stay visible: agents collect the money.
  assert.deepEqual((await agent.ok('GET', `/api/parties/${d.customer}`)).balances, { USD: m(70) });

  // A supplier payment linked to the booking would reveal the cost: agents don't get it.
  await owner.ok('POST', '/api/vouchers', {
    type: 'payment',
    date: today(),
    moneyAccountId: d.cash,
    amount: m(90),
    partyId: d.supplier,
    bookingId: d.booking,
  });
  await agent.ok('POST', '/api/vouchers', {
    type: 'receipt',
    date: today(),
    moneyAccountId: d.cash,
    amount: m(20),
    partyId: d.customer,
    bookingId: d.booking,
  });
  const agentView = await agent.ok('GET', `/api/bookings/${d.booking}`);
  assert.deepEqual(agentView.vouchers.map((v: any) => v.type), ['receipt']);

  // The owner still sees everything.
  const ownerView = await owner.ok('GET', `/api/bookings/${d.booking}`);
  assert.equal(ownerView.booking.profitBase, m(30));
  assert.deepEqual(ownerView.vouchers.map((v: any) => v.type).sort(), ['payment', 'receipt']);
});

test('the last owner cannot be demoted or switched off', async () => {
  const { app } = setup();
  const owner = await signup(app);
  const me = await owner.ok('GET', '/api/me');
  const demote = await owner.patch(`/api/users/${me.user.id}`, { role: 'agent' });
  assert.equal(demote.status, 400);
  const off = await owner.patch(`/api/users/${me.user.id}`, { active: false });
  assert.equal(off.status, 400);
});

test('switching a user off ends their sessions', async () => {
  const { app } = setup();
  const owner = await signup(app);
  const { id } = await owner.ok('POST', '/api/users', {
    name: 'Rebwar',
    email: 'rebwar@example.com',
    password: 'accountant pw 1',
    role: 'accountant',
  });
  const acct = new Client(app);
  await acct.ok('POST', '/api/auth/login', { email: 'rebwar@example.com', password: 'accountant pw 1' });
  assert.equal((await acct.get('/api/me')).status, 200);
  await owner.ok('PATCH', `/api/users/${id}`, { active: false });
  assert.equal((await acct.get('/api/me')).status, 401);
  const relogin = await acct.post('/api/auth/login', { email: 'rebwar@example.com', password: 'accountant pw 1' });
  assert.equal(relogin.status, 401);
});

test('an expired subscription makes the account read-only until it is paid', async () => {
  const { app, sql } = setup();
  const admin = await signup(app, { company: 'Platform operator' });
  sql.run(`UPDATE users SET is_platform_admin = 1 WHERE email = ?`, admin.email);

  const client = await signup(app, { company: 'Late Payer Travel' });
  const d = await companyWithData(client);
  const me = await client.ok('GET', '/api/me');
  sql.run(`UPDATE companies SET trial_ends_at = ? WHERE id = ?`, addDays(today(), -1), me.company.id);

  const blocked = await client.post('/api/parties', { kind: 'customer', name: 'New' });
  assert.equal(blocked.status, 402);
  assert.equal((await client.get(`/api/bookings/${d.booking}`)).status, 200, 'reading still works');
  assert.equal((await client.ok('GET', '/api/me')).subscription.state, 'expired');

  // Only the platform admin sees the admin API.
  assert.equal((await client.get('/api/admin/companies')).status, 404);
  const list = await admin.ok('GET', '/api/admin/companies');
  assert.equal(list.summary.expired, 1);

  const paid = await admin.ok('POST', `/api/admin/companies/${me.company.id}/payments`, {
    months: 3,
    amount: m(45),
    method: 'FIB',
    reference: 'FIB-883311',
  });
  assert.equal(paid.periodFrom, today());
  const sub = (await client.ok('GET', '/api/me')).subscription;
  assert.equal(sub.state, 'active');
  assert.equal(sub.paidUntil, paid.periodTo);
  assert.equal((await client.post('/api/parties', { kind: 'customer', name: 'New' })).status, 201);

  // A second payment extends from the end of the paid period, not from today.
  const next = await admin.ok('POST', `/api/admin/companies/${me.company.id}/payments`, {
    months: 1,
    amount: m(15),
    method: 'Cash',
  });
  assert.equal(next.periodFrom, addDays(paid.periodTo, 1));

  // Suspension blocks writes too, and can be lifted.
  await admin.ok('POST', `/api/admin/companies/${me.company.id}/suspend`, { suspended: true });
  assert.equal((await client.post('/api/parties', { kind: 'customer', name: 'Another' })).status, 402);
  await admin.ok('POST', `/api/admin/companies/${me.company.id}/suspend`, { suspended: false });
  assert.equal((await client.post('/api/parties', { kind: 'customer', name: 'Another' })).status, 201);
});

test('sign-in, sessions and request hygiene', async () => {
  const { app } = setup();
  const owner = await signup(app);
  const anon = new Client(app);

  assert.equal((await anon.get('/api/me')).status, 401);
  assert.equal((await anon.post('/api/auth/login', { email: owner.email, password: 'wrong password' })).status, 401);
  assert.equal((await anon.post('/api/auth/login', { email: 'nobody@example.com', password: 'whatever' })).status, 401);

  const dupe = await anon.post('/api/auth/signup', {
    companyName: 'Copycat',
    name: 'X',
    phone: '0750 123 4567',
    email: owner.email.toUpperCase(),
    password: 'long enough pw',
    baseCurrency: 'USD',
  });
  assert.equal(dupe.status, 409);

  const weak = await anon.post('/api/auth/signup', {
    companyName: 'Weak',
    name: 'X',
    phone: '0750 123 4567',
    email: 'weak@example.com',
    password: 'short',
    baseCurrency: 'USD',
  });
  assert.equal(weak.status, 400);
  assert.match(weak.body.error, /at least 8/);

  // A phone number is needed to sign up, and it must look like one.
  const noPhone = { companyName: 'Silent', name: 'X', email: 'silent@example.com', password: 'long enough pw', baseCurrency: 'USD' };
  const missing = await anon.post('/api/auth/signup', noPhone);
  assert.equal(missing.status, 400);
  assert.equal(missing.body.error, 'Phone is required');
  const wrong = await anon.post('/api/auth/signup', { ...noPhone, phone: 'call me' });
  assert.equal(wrong.status, 400);
  assert.equal(wrong.body.error, 'Phone must be a phone number, e.g. 0750 123 4567');
  for (const [i, phone] of ['0750 123 4567', '+964 750 123 4567', '07501234567', '(0750) 123-4567'].entries()) {
    const c = new Client(app);
    await c.ok('POST', '/api/auth/signup', { ...noPhone, email: `phone${i}@example.com`, phone });
    assert.equal((await c.ok('GET', '/api/me')).company.phone, phone);
  }

  // Writes must be JSON.
  const form = await app.request('/api/parties', {
    method: 'POST',
    headers: { cookie: owner.cookie, 'content-type': 'application/x-www-form-urlencoded' },
    body: 'kind=customer&name=x',
  });
  assert.equal(form.status, 415);

  await owner.ok('POST', '/api/auth/logout');
  assert.equal((await owner.get('/api/me')).status, 401);
});

test('repeated wrong passwords are throttled', async () => {
  const { app } = setup();
  const owner = await signup(app);
  const anon = new Client(app);
  let last = 0;
  for (let i = 0; i < 11; i++) {
    last = (await anon.post('/api/auth/login', { email: owner.email, password: `wrong ${i}` })).status;
  }
  assert.equal(last, 429);
});

test('changing your password keeps you signed in but ends other sessions', async () => {
  const { app } = setup();
  const owner = await signup(app);
  const other = new Client(app);
  await other.ok('POST', '/api/auth/login', { email: owner.email, password: 'correct horse battery' });
  await owner.ok('POST', '/api/me/password', { currentPassword: 'correct horse battery', newPassword: 'a brand new password' });
  assert.equal((await owner.get('/api/me')).status, 200);
  assert.equal((await other.get('/api/me')).status, 401);
});

test('base currency is locked once there are transactions', async () => {
  const { app } = setup();
  const c = await signup(app);
  await c.ok('PATCH', '/api/company', { baseCurrency: 'IQD' });
  assert.equal((await c.ok('GET', '/api/me')).company.baseCurrency, 'IQD');
  await companyWithData(c);
  const r = await c.patch('/api/company', { baseCurrency: 'USD' });
  assert.equal(r.status, 400);
  const off = await c.patch('/api/company', { currencies: ['IQD'] });
  assert.equal(off.status, 400, 'USD is in use and cannot be switched off');
});

test('Basic gets the everyday app; the accountant tools are Pro', async () => {
  const { app, sql } = setup();
  const admin = await signup(app, { company: 'Platform operator' });
  sql.run(`UPDATE users SET is_platform_admin = 1 WHERE email = ?`, admin.email);
  const owner = await signup(app);
  const d = await companyWithData(owner);
  const me = await owner.ok('GET', '/api/me');
  assert.equal(me.company.plan, 'basic');
  assert.deepEqual(me.product.prices, { basic: 15, pro: 35 });

  // Everyday reports work on Basic.
  await owner.ok('GET', '/api/reports/pnl');
  await owner.ok('GET', '/api/reports/sales?groupBy=service');
  await owner.ok('GET', `/api/accounts/${d.cash}/ledger`);
  const revenue = await accountId(owner, (a) => a.role === 'revenue' && a.service === 'visa');
  const capital = await accountId(owner, (a) => a.name === "Owner's capital");

  const proOnly: [string, string, unknown][] = [
    ['GET', '/api/journal', undefined],
    ['GET', '/api/reports/trial-balance', undefined],
    ['GET', '/api/reports/sales?groupBy=agent', undefined],
    ['GET', `/api/accounts/${revenue}/ledger`, undefined],
    [
      'POST',
      '/api/journal',
      {
        date: today(),
        memo: 'Capital',
        lines: [
          { accountId: d.cash, currency: 'USD', debit: m(10), credit: 0 },
          { accountId: capital, currency: 'USD', debit: 0, credit: m(10) },
        ],
      },
    ],
  ];
  for (const [method, path, body] of proOnly) {
    const r = await owner.req(method, path, body);
    assert.equal(r.status, 403, `${method} ${path} should need Pro → ${r.status}`);
    assert.match(r.body.error, /Pro plan/);
  }
  // The accounting entries behind a booking are Pro too.
  assert.deepEqual((await owner.ok('GET', `/api/bookings/${d.booking}`)).entries, []);
  assert.deepEqual((await owner.ok('GET', `/api/vouchers/${d.voucher}`)).lines, []);

  // The platform admin upgrades them.
  await admin.ok('POST', `/api/admin/companies/${me.company.id}/plan`, { plan: 'pro' });
  for (const [method, path, body] of proOnly) {
    const r = await owner.req(method, path, body);
    assert.ok(r.status < 300, `${method} ${path} should work on Pro → ${r.status} ${JSON.stringify(r.body)}`);
  }
  assert.ok((await owner.ok('GET', `/api/bookings/${d.booking}`)).entries.length > 0);
  const list = await admin.ok('GET', '/api/admin/companies');
  assert.equal(list.summary.pro, 1);

  // Recording a payment can set the plan, and Pro is billed at its own price.
  await admin.ok('POST', `/api/admin/companies/${me.company.id}/payments`, { plan: 'basic', months: 1, amount: m(15), method: 'FIB' });
  assert.equal((await owner.ok('GET', '/api/me')).company.plan, 'basic');
  await admin.ok('POST', `/api/admin/companies/${me.company.id}/payments`, { plan: 'pro', months: 1, amount: m(35), method: 'FIB' });
  const after = await admin.ok('GET', '/api/admin/companies');
  assert.equal(after.summary.mrrUsd, 35);
});

test('a refund can hand the money back in the same step', async () => {
  const { app, sql } = setup();
  const owner = await signup(app);
  const d = await companyWithData(owner);
  // Booking is $120; the customer paid $50 and owes $70.
  await owner.ok('POST', `/api/bookings/${d.booking}/refunds`, {
    date: today(),
    customerAmount: m(50),
    supplierAmount: m(40),
    payBackFrom: d.cash,
  });
  // $50 credited and $50 handed back: they still owe $70.
  assert.deepEqual((await owner.ok('GET', `/api/parties/${d.customer}`)).balances, { USD: m(70) });
  const { accounts } = await owner.ok('GET', '/api/accounts');
  assert.deepEqual(accounts.find((a: any) => a.id === d.cash).balances, {}); // 50 in, 50 out
  const detail = await owner.ok('GET', `/api/bookings/${d.booking}`);
  assert.equal(detail.vouchers.filter((v: any) => v.type === 'payment').length, 1);
  assertLedgerBalanced(sql);
});

test('agents see only the payments they took, with today’s total for handing over', async () => {
  const { app } = setup();
  const owner = await signup(app);
  await owner.ok('POST', '/api/users', { name: 'Dana', email: 'dana@example.com', password: 'agent password 1', role: 'agent' });
  const agent = await staffSignIn(app, 'dana@example.com', 'agent password 1');

  const d = await companyWithData(owner); // the owner takes $50
  const iqd = await accountId(owner, (a) => a.role === 'money' && a.currency === 'IQD');
  await agent.ok('POST', '/api/vouchers', { type: 'receipt', date: today(), moneyAccountId: d.cash, amount: m(30), partyId: d.customer });
  await agent.ok('POST', '/api/vouchers', {
    type: 'receipt',
    date: today(),
    moneyAccountId: iqd,
    amount: m(29_000),
    partyId: d.customer,
    appliedCurrency: 'USD',
    appliedAmount: m(20),
  });

  const mine = await agent.ok('GET', '/api/vouchers');
  assert.equal(mine.count, 2, 'the owner’s payment is not in the agent’s list');
  assert.ok(mine.rows.every((r: any) => r.createdBy === 'Dana'));
  // Even asking for another type or the whole agency gets only their own receipts.
  assert.equal((await agent.ok('GET', '/api/vouchers?type=payment')).count, 2);

  const dash = await agent.ok('GET', '/api/dashboard');
  assert.deepEqual(dash.myTakingsToday, { USD: m(30), IQD: m(29_000) });
  assert.equal(dash.myReceiptsToday.length, 2);

  // The owner still sees every payment the agency took.
  assert.equal((await owner.ok('GET', '/api/vouchers')).count, 3);
  assert.deepEqual((await owner.ok('GET', '/api/dashboard')).myTakingsToday, { USD: m(50) });
});

test('sales agents record refunds; the cash goes back through someone with cash access', async () => {
  const { app } = setup();
  const owner = await signup(app);
  await owner.ok('POST', '/api/users', { name: 'Shilan', email: 'shilan@example.com', password: 'agent password 1', role: 'agent' });
  const agent = await staffSignIn(app, 'shilan@example.com', 'agent password 1');
  const d = await companyWithData(agent); // a $120 visa costing $90; $50 paid
  await agent.ok('POST', '/api/vouchers', { type: 'receipt', date: today(), moneyAccountId: d.cash, amount: m(70), partyId: d.customer });

  // The visa is refused: the supplier returns all $90, the customer gets $80 back.
  const handBack = await agent.req('POST', `/api/bookings/${d.booking}/refunds`, {
    date: today(),
    customerAmount: m(80),
    supplierAmount: m(90),
    note: 'Visa refused',
    payBackFrom: d.cash,
  });
  assert.equal(handBack.status, 403, 'agents cannot hand back cash');
  await agent.ok('POST', `/api/bookings/${d.booking}/refunds`, { date: today(), customerAmount: m(80), supplierAmount: m(90), note: 'Visa refused' });

  // The agent still sees no costs.
  const seen = await agent.ok('GET', `/api/bookings/${d.booking}`);
  assert.equal(seen.booking.cost, undefined);
  assert.equal(seen.refunds[0].supplierAmount, undefined);
  assert.equal(seen.booking.costCurrency, 'USD');

  // The owner's home screen shows the $80 to give back; paying it clears the list.
  const dash = await owner.ok('GET', '/api/dashboard');
  assert.deepEqual(
    dash.customersOwed.map((p: any) => [p.name, p.balances]),
    [['Hawre', { USD: m(80) }]],
  );
  await owner.ok('POST', '/api/vouchers', { type: 'payment', date: today(), moneyAccountId: d.cash, amount: m(80), partyId: d.customer });
  assert.deepEqual((await owner.ok('GET', '/api/dashboard')).customersOwed, []);
  const booking = await owner.ok('GET', `/api/bookings/${d.booking}`);
  assert.equal(booking.booking.profitBase, m(40)); // $30 on the sale + $10 kept from the refund

  // Agents' dashboards never list it.
  assert.equal((await agent.ok('GET', '/api/dashboard')).customersOwed, undefined);
});

test('a password someone else set must be replaced before anything else works', async () => {
  const { app } = setup();
  const owner = await signup(app);
  const { id } = await owner.ok('POST', '/api/users', { name: 'Shilan', email: 'shilan@example.com', password: 'given by owner', role: 'agent' });
  const agent = new Client(app);
  await agent.ok('POST', '/api/auth/login', { email: 'shilan@example.com', password: 'given by owner' });

  const me = await agent.ok('GET', '/api/me');
  assert.equal(me.user.mustChangePassword, true);
  assert.equal((await agent.get('/api/bookings')).status, 403);
  assert.equal((await agent.post('/api/parties', { kind: 'customer', name: 'X' })).status, 403);

  // No current password needed, but it can't stay the same.
  assert.equal((await agent.post('/api/me/password', { newPassword: 'given by owner' })).status, 400);
  await agent.ok('POST', '/api/me/password', { newPassword: 'my own password' });
  assert.equal((await agent.ok('GET', '/api/me')).user.mustChangePassword, false);
  assert.equal((await agent.get('/api/bookings')).status, 200);
  // From now on the current password is required again.
  assert.equal((await agent.post('/api/me/password', { newPassword: 'another one 1' })).status, 400);

  // The owner resets it: temporary again, and every session ends.
  await owner.ok('PATCH', `/api/users/${id}`, { password: 'reset by owner' });
  assert.equal((await agent.get('/api/me')).status, 401);
  await agent.ok('POST', '/api/auth/login', { email: 'shilan@example.com', password: 'reset by owner' });
  assert.equal((await agent.ok('GET', '/api/me')).user.mustChangePassword, true);

  // Owners changing their own details are not asked again.
  const ownerMe = await owner.ok('GET', '/api/me');
  await owner.ok('PATCH', `/api/users/${ownerMe.user.id}`, { password: 'owner new pass' });
  assert.equal((await owner.ok('GET', '/api/me')).user.mustChangePassword, false);
});

test('the platform admin can give a locked-out user a temporary password', async () => {
  const { app, sql } = setup();
  const admin = await signup(app, { company: 'Platform operator' });
  sql.run(`UPDATE users SET is_platform_admin = 1 WHERE email = ?`, admin.email);
  const owner = await signup(app);
  const me = await owner.ok('GET', '/api/me');
  const co = me.company.id;

  // Only the platform admin can see or do this.
  assert.equal((await owner.get(`/api/admin/companies/${co}/users`)).status, 404);
  assert.equal((await owner.post(`/api/admin/companies/${co}/users/${me.user.id}/password`)).status, 404);

  const { users } = await admin.ok('GET', `/api/admin/companies/${co}/users`);
  assert.equal(users[0].email, owner.email);
  assert.equal(users[0].role, 'owner');
  assert.ok(!('password_hash' in users[0]));
  // A user from another company can't be reached through this one.
  const adminMe = await admin.ok('GET', '/api/me');
  assert.equal((await admin.post(`/api/admin/companies/${co}/users/${adminMe.user.id}/password`)).status, 404);

  const { password } = await admin.ok('POST', `/api/admin/companies/${co}/users/${me.user.id}/password`);
  assert.match(password, /^[a-hj-km-np-z2-9]{4}-[a-hj-km-np-z2-9]{4}-[a-hj-km-np-z2-9]{4}$/);

  // Old sessions and the old password stop working; the temporary one works once, then theirs.
  assert.equal((await owner.get('/api/me')).status, 401);
  assert.equal((await owner.post('/api/auth/login', { email: owner.email, password: 'correct horse battery' })).status, 401);
  await owner.ok('POST', '/api/auth/login', { email: owner.email, password });
  assert.equal((await owner.ok('GET', '/api/me')).user.mustChangePassword, true);
  await owner.ok('POST', '/api/me/password', { newPassword: 'back in business' });
  assert.equal((await owner.get('/api/bookings')).status, 200);

  const log = sql.get<{ action: string; detail: string }>(`SELECT action, detail FROM audit_log WHERE company_id = ? AND action LIKE 'user.password_reset%'`, co);
  assert.equal(log?.action, 'user.password_reset_by_platform');
});

test('export: the whole book for owners and accountants, nothing for sales agents', async () => {
  const { app, sql } = setup();
  const owner = await signup(app);
  const d = await companyWithData(owner);
  const other = await signup(app, { company: 'Someone Else Travel' });
  await other.ok('POST', '/api/parties', { kind: 'customer', name: 'Not yours' });

  const bookings = await owner.ok('GET', '/api/export/bookings');
  assert.equal(bookings.rows.length, 1);
  assert.deepEqual(
    { number: bookings.rows[0].number, customer: bookings.rows[0].customer, price: bookings.rows[0].price, cost: bookings.rows[0].cost, profitBase: bookings.rows[0].profitBase },
    { number: 1, customer: 'Hawre', price: m(120), cost: m(90), profitBase: m(30) },
  );
  const customers = await owner.ok('GET', '/api/export/customers');
  assert.deepEqual(customers.rows.map((r: any) => [r.name, r.balances]), [['Hawre', { USD: m(70) }]]);
  const suppliers = await owner.ok('GET', '/api/export/suppliers');
  assert.deepEqual(suppliers.rows.map((r: any) => [r.name, r.balances]), [['Qandil Travel', { USD: m(90) }]]);
  const money = await owner.ok('GET', '/api/export/money');
  assert.deepEqual(money.rows.map((r: any) => [r.type, r.amount, r.currency, r.party]), [['receipt', m(50), 'USD', 'Hawre']]);
  assert.deepEqual(bookings.currencies, ['USD', 'IQD']);
  assert.equal(bookings.baseCurrency, 'USD');
  assert.equal((await owner.get('/api/export/everything')).status, 404);

  // The journal is a Pro tool.
  assert.equal((await owner.get('/api/export/journal')).status, 403);
  await makePro(sql, owner);
  const journal = await owner.ok('GET', '/api/export/journal');
  const sum = (cur: string) => journal.rows.filter((r: any) => r.currency === cur).reduce((s: number, r: any) => s + r.amount, 0);
  assert.equal(sum('USD'), 0, 'the exported lines balance');

  // Sales agents can't take the customer list.
  await owner.ok('POST', '/api/users', { name: 'Shilan', email: 'shilan@example.com', password: 'agent password 1', role: 'agent' });
  const agent = await staffSignIn(app, 'shilan@example.com', 'agent password 1');
  for (const name of ['bookings', 'customers', 'suppliers', 'money', 'journal']) {
    assert.equal((await agent.get(`/api/export/${name}`)).status, 403, name);
  }

  // A lapsed account can still take its data out, and every export is logged.
  const me = await owner.ok('GET', '/api/me');
  sql.run(`UPDATE companies SET trial_ends_at = ? WHERE id = ?`, addDays(today(), -1), me.company.id);
  await owner.ok('GET', '/api/export/customers');
  const logged = sql.all<{ detail: string }>(`SELECT detail FROM audit_log WHERE company_id = ? AND action = 'data.exported' ORDER BY id`, me.company.id);
  assert.deepEqual(logged.map((r) => r.detail.split(':')[0]), ['bookings', 'customers', 'suppliers', 'money', 'journal', 'customers']);
  void d;
});

test('payment instructions written on one line in the settings file keep their line breaks', async () => {
  const { configFromEnv } = await import('../server/app.ts');
  assert.equal(configFromEnv({ PAYMENT_INSTRUCTIONS: 'FIB 0750 000 0000\\nSend the reference on WhatsApp' }).paymentInstructions, 'FIB 0750 000 0000\nSend the reference on WhatsApp');
  assert.match(configFromEnv({}).paymentInstructions, /^Pay by FIB/);
});

test('an owner removes someone from the team: signed out, email free, name kept on their work', async () => {
  const { app, sql } = setup();
  const owner = await signup(app);
  const ownerMe = await owner.ok('GET', '/api/me');
  const { id: agentId } = await owner.ok('POST', '/api/users', { name: 'Shilan', email: 'shilan@example.com', role: 'agent', password: 'temporary pw1' });
  const agent = await staffSignIn(app, 'shilan@example.com', 'temporary pw1');
  const customer = (await agent.ok('POST', '/api/parties', { kind: 'customer', name: 'Hawre' })).id;
  const booking = (
    await agent.ok('POST', '/api/bookings', {
      date: today(), service: 'flight', customerId: customer, price: m(300), priceCurrency: 'USD', cost: 0, costCurrency: 'USD',
    })
  ).id;

  // Not yourself, and not someone in another agency.
  assert.equal((await owner.req('DELETE', `/api/users/${ownerMe.user.id}`)).status, 400);
  const other = await signup(app);
  assert.equal((await other.req('DELETE', `/api/users/${agentId}`)).status, 404);
  // Only those who manage users.
  assert.equal((await agent.req('DELETE', `/api/users/${ownerMe.user.id}`)).status, 403);

  await owner.ok('DELETE', `/api/users/${agentId}`);
  assert.equal((await agent.get('/api/me')).status, 401);
  assert.equal((await agent.post('/api/auth/login', { email: 'shilan@example.com', password: 'temporary pw1 mine' })).status, 401);
  // Gone from the team list and the admin's counts, but their name stays on the booking.
  const { users } = await owner.ok('GET', '/api/users');
  assert.deepEqual(users.map((u: any) => u.name), ['Owner']);
  assert.equal((await owner.req('PATCH', `/api/users/${agentId}`, { name: 'Back' })).status, 404);
  const detail = await owner.ok('GET', `/api/bookings/${booking}`);
  assert.equal(detail.agent?.name, 'Shilan');
  assert.equal(sql.get<{ name: string }>(`SELECT name FROM users WHERE id = ?`, agentId)?.name, 'Shilan');
  // The email can be used again, here or for a new agency.
  await owner.ok('POST', '/api/users', { name: 'Shilan again', email: 'shilan@example.com', role: 'agent', password: 'temporary pw2' });
  assert.equal((await owner.req('DELETE', `/api/users/${agentId}`)).status, 404);
  assert.equal(sql.get<{ action: string }>(`SELECT action FROM audit_log WHERE action = 'user.removed'`)?.action, 'user.removed');

  // A company keeps at least one active owner.
  const { id: second } = await owner.ok('POST', '/api/users', { name: 'Partner', email: 'partner@example.com', role: 'owner', password: 'temporary pw3' });
  const partner = await staffSignIn(app, 'partner@example.com', 'temporary pw3');
  await partner.ok('DELETE', `/api/users/${ownerMe.user.id}`);
  assert.equal((await owner.get('/api/me')).status, 401);
  assert.equal((await partner.req('DELETE', `/api/users/${second}`)).status, 400);
});

test('the platform admin deletes an agency for good, and its emails can sign up again', async () => {
  const { app, sql } = setup();
  const admin = await signup(app, { company: 'Platform operator' });
  sql.run(`UPDATE users SET is_platform_admin = 1 WHERE email = ?`, admin.email);
  const adminMe = await admin.ok('GET', '/api/me');

  // An agency with a bit of everything: bookings, a refund, a reversed payment, staff, a logo, a payment to us.
  const owner = await signup(app, { company: 'Zagros Travel' });
  const me = await owner.ok('GET', '/api/me');
  const co = me.company.id;
  const d = await companyWithData(owner);
  await owner.ok('POST', `/api/bookings/${d.booking}/refunds`, { date: today(), customerAmount: m(20), supplierAmount: m(10), note: 'Changed plans' });
  await owner.ok('POST', `/api/vouchers/${d.voucher}/void`, { reason: 'Typed twice' });
  await owner.ok('PUT', '/api/company/logo', {
    logo: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  });
  await owner.ok('POST', '/api/users', { name: 'Shilan', email: 'shilan@example.com', role: 'agent', password: 'temporary pw1' });
  await admin.ok('POST', `/api/admin/companies/${co}/payments`, { months: 1, amount: m(15), method: 'FIB' });
  // Another agency, untouched by all this.
  const neighbour = await signup(app, { company: 'Erbil Tours' });
  const kept = await companyWithData(neighbour);

  // Only the platform admin, never the platform's own agency, and only with the name typed out.
  assert.equal((await owner.req('DELETE', `/api/admin/companies/${co}`, { confirm: 'Zagros Travel' })).status, 404);
  assert.equal((await admin.req('DELETE', `/api/admin/companies/${adminMe.company.id}`, { confirm: 'Platform operator' })).status, 400);
  assert.equal((await admin.req('DELETE', `/api/admin/companies/${co}`, { confirm: 'Zagros' })).status, 400);
  assert.equal((await owner.get('/api/me')).status, 200);

  await admin.ok('DELETE', `/api/admin/companies/${co}`, { confirm: ' Zagros Travel ' });

  // Nothing of it is left, in any table.
  const tables = sql.all<{ name: string }>(`SELECT name FROM sqlite_master WHERE type = 'table'`);
  for (const { name } of tables) {
    const columns = sql.all<{ name: string }>(`SELECT name FROM pragma_table_info(?)`, name).map((c) => c.name);
    if (columns.includes('company_id')) {
      assert.equal(sql.get<{ n: number }>(`SELECT COUNT(*) AS n FROM ${name} WHERE company_id = ?`, co)!.n, 0, `${name} still has rows`);
    }
  }
  assert.equal(sql.get(`SELECT 1 FROM companies WHERE id = ?`, co), undefined);
  assert.equal((await owner.get('/api/me')).status, 401);
  assertLedgerBalanced(sql);
  // The neighbour still has everything.
  assert.equal((await neighbour.ok('GET', `/api/bookings/${kept.booking}`)).booking.id, kept.booking);
  // Its emails sign up again.
  const again = new Client(app);
  await again.ok('POST', '/api/auth/signup', {
    companyName: 'Zagros Travel', name: 'Owner', phone: '0750 123 4567', email: owner.email, password: 'a fresh start please', baseCurrency: 'USD', currencies: ['USD'],
  });
  assert.equal((await again.ok('GET', '/api/me')).company.name, 'Zagros Travel');
  // Noted in the operator's own log.
  const log = sql.get<{ detail: string }>(`SELECT detail FROM audit_log WHERE company_id = ? AND action = 'company.deleted'`, adminMe.company.id);
  assert.match(log!.detail, /^Zagros Travel \(#\d+\): 2 people, 1 bookings$/);
});

test('every table with agency rows is cleared when an agency is deleted', async () => {
  const { sql } = setup();
  const { COMPANY_TABLES } = await import('../server/erase.ts');
  const tables = sql
    .all<{ name: string }>(`SELECT name FROM sqlite_master WHERE type = 'table'`)
    .filter(({ name }) => sql.all<{ name: string }>(`SELECT name FROM pragma_table_info(?)`, name).some((c) => c.name === 'company_id'))
    .map(({ name }) => name)
    .filter((name) => name !== 'users');
  assert.deepEqual([...tables].sort(), [...COMPANY_TABLES].sort());
});

test('the App Review account: realistic books, open a year, a new password each time', async () => {
  const { app, sql } = setup();
  const { reviewAccount, REVIEW_OWNER } = await import('../server/review-account.ts');
  const { hashPassword } = await import('../server/auth.ts');
  const neighbour = await signup(app);

  const first = await reviewAccount(sql, hashPassword);
  assert.equal(first.created, true);
  assert.equal(first.email, REVIEW_OWNER);
  assert.match(first.password, /^[a-hj-km-np-z2-9]{4}(-[a-hj-km-np-z2-9]{4}){3}$/);
  const reviewer = new Client(app);
  await reviewer.ok('POST', '/api/auth/login', { email: REVIEW_OWNER, password: first.password });
  const me = await reviewer.ok('GET', '/api/me');
  // Writable, nothing to change first, and plenty to look at.
  assert.equal(me.user.mustChangePassword, false);
  assert.equal(me.subscription.writable, true);
  assert.equal(me.subscription.state, 'trial');
  assert.equal(me.company.plan, 'pro');
  assert.ok(sql.get<{ t: string }>(`SELECT trial_ends_at AS t FROM companies WHERE id = ?`, first.companyId)!.t >= addDays(today(), 364));
  assert.ok((await reviewer.ok('GET', '/api/bookings')).count > 20);

  // Again: the same books, a new password, the old one and its sessions gone.
  const second = await reviewAccount(sql, hashPassword);
  assert.equal(second.created, false);
  assert.equal(second.companyId, first.companyId);
  assert.notEqual(second.password, first.password);
  assert.equal((await reviewer.get('/api/me')).status, 401);
  assert.equal((await new Client(app).post('/api/auth/login', { email: REVIEW_OWNER, password: first.password })).status, 401);
  await new Client(app).ok('POST', '/api/auth/login', { email: REVIEW_OWNER, password: second.password });

  // --fresh: the books made again from scratch; the neighbour untouched.
  const before = sql.get<{ n: number }>(`SELECT COUNT(*) AS n FROM bookings`)!.n;
  const third = await reviewAccount(sql, hashPassword, { fresh: true });
  assert.equal(third.created, true);
  assert.equal(sql.get<{ n: number }>(`SELECT COUNT(*) AS n FROM companies WHERE name = 'Demo Travel & Tourism'`)!.n, 1);
  assert.equal(sql.get<{ n: number }>(`SELECT COUNT(*) AS n FROM bookings`)!.n, before);
  assert.equal((await new Client(app).post('/api/auth/login', { email: REVIEW_OWNER, password: second.password })).status, 401);
  await new Client(app).ok('POST', '/api/auth/login', { email: REVIEW_OWNER, password: third.password });
  assert.equal((await neighbour.get('/api/me')).status, 200);
  assertLedgerBalanced(sql);
});

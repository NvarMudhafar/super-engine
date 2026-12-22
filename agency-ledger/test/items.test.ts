import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accountId, assertLedgerBalanced, m, makePro, setup, signup, type Client } from './helpers.ts';

async function seed(c: Client) {
  await c.ok('PUT', '/api/rates', { rates: { IQD: 1500 } });
  const customer = (await c.ok('POST', '/api/parties', { kind: 'customer', name: 'Ahmed Karim', phone: '0750 000 0000' })).id;
  const ticketing = (await c.ok('POST', '/api/parties', { kind: 'supplier', name: 'Erbil Ticketing Center', category: 'consolidator' })).id;
  const hotel = (await c.ok('POST', '/api/parties', { kind: 'supplier', name: 'Hilton Istanbul', category: 'hotel' })).id;
  const visaOffice = (await c.ok('POST', '/api/parties', { kind: 'supplier', name: 'Turkish visa office', category: 'visa' })).id;
  return { customer, ticketing, hotel, visaOffice };
}

/** A trip to Istanbul: two tickets on different routes, a hotel and a visa. */
const trip = (s: Awaited<ReturnType<typeof seed>>, extra: object = {}) => ({
  date: '2026-11-02',
  // What older apps send; with items, the server goes by the items.
  service: 'flight',
  customerId: s.customer,
  description: null,
  passengers: 'AHMED KARIM\nSARA KARIM',
  reference: null,
  price: 0,
  priceCurrency: 'USD',
  cost: 0,
  costCurrency: 'USD',
  items: [
    { service: 'flight', description: 'EBL → IST', reference: 'X7K2QP', travelDate: '2026-12-10', supplierId: s.ticketing, price: m(300), cost: m(270) },
    { service: 'flight', description: 'IST → EBL', reference: 'Y8L3RQ', travelDate: '2026-12-17', supplierId: s.ticketing, price: m(250), cost: m(225) },
    { service: 'hotel', description: 'Hilton Istanbul, 7 nights', reference: 'H-99', travelDate: '2026-12-10', returnDate: '2026-12-17', supplierId: s.hotel, price: m(700), cost: m(600) },
    { service: 'visa', description: 'Turkey e-visa', supplierId: s.visaOffice, price: m(80), cost: m(60) },
  ],
  ...extra,
});

test('a booking of several items charges the total, owes each supplier its part and books each service', async () => {
  const { app, sql } = setup();
  const c = await signup(app);
  await makePro(sql, c);
  const s = await seed(c);
  const { id } = await c.ok('POST', '/api/bookings', trip(s));
  const d = await c.ok('GET', `/api/bookings/${id}`);

  // The booking holds the totals and a summary; the items hold the detail.
  assert.equal(d.booking.price, m(1330));
  assert.equal(d.booking.cost, m(1155));
  assert.equal(d.booking.profitBase, m(175));
  assert.equal(d.booking.service, 'flight');
  assert.equal(d.booking.description, 'EBL → IST + IST → EBL + Hilton Istanbul, 7 nights + Turkey e-visa');
  assert.equal(d.booking.reference, 'X7K2QP · Y8L3RQ · H-99');
  assert.equal(d.booking.travelDate, '2026-12-10');
  assert.equal(d.booking.returnDate, '2026-12-17');
  assert.equal(d.booking.visaStatus, 'received', 'a booking with a visa in it follows the visa');
  assert.deepEqual(
    d.items.map((i: any) => [i.service, i.supplierName, i.price, i.cost, i.profitBase]),
    [
      ['flight', 'Erbil Ticketing Center', m(300), m(270), m(30)],
      ['flight', 'Erbil Ticketing Center', m(250), m(225), m(25)],
      ['hotel', 'Hilton Istanbul', m(700), m(600), m(100)],
      ['visa', 'Turkish visa office', m(80), m(60), m(20)],
    ],
  );

  // One charge to the customer; each supplier is owed its own part.
  assert.deepEqual((await c.ok('GET', `/api/parties/${s.customer}`)).balances, { USD: m(1330) });
  assert.deepEqual((await c.ok('GET', `/api/parties/${s.ticketing}`)).balances, { USD: m(495) });
  assert.deepEqual((await c.ok('GET', `/api/parties/${s.hotel}`)).balances, { USD: m(600) });
  assert.deepEqual((await c.ok('GET', `/api/parties/${s.visaOffice}`)).balances, { USD: m(60) });

  // Profit by service counts the hotel as a hotel and the visa as a visa.
  const byService = await c.ok('GET', '/api/reports/sales?groupBy=service&from=2026-11-01&to=2026-11-30');
  const svc = Object.fromEntries(byService.rows.map((r: any) => [r.key, [r.bookings, r.salesBase, r.profitBase]]));
  assert.deepEqual(svc, { flight: [2, m(550), m(55)], hotel: [1, m(700), m(100)], visa: [1, m(80), m(20)] });
  const bySupplier = await c.ok('GET', '/api/reports/sales?groupBy=supplier&from=2026-11-01&to=2026-11-30');
  assert.equal(bySupplier.rows.find((r: any) => r.key === s.hotel).profitBase, m(100));
  const pnl = await c.ok('GET', '/api/reports/pnl?from=2026-11-01&to=2026-11-30');
  assert.equal(pnl.grossProfit.base, m(175));

  // Lists find it by any item's service or supplier.
  const found = (q: string) => c.ok('GET', `/api/bookings?from=2026-11-01&to=2026-11-30&${q}`).then((r) => r.rows.map((b: any) => b.id));
  assert.deepEqual(await found('service=hotel'), [id]);
  assert.deepEqual(await found(`supplierId=${s.visaOffice}`), [id]);
  assert.deepEqual(await found('service=insurance'), []);
  const row = (await c.ok('GET', '/api/bookings?from=2026-11-01&to=2026-11-30')).rows[0];
  assert.deepEqual(row.services, ['flight', 'flight', 'hotel', 'visa']);
  assert.equal((await c.ok('GET', `/api/parties/${s.hotel}`)).bookings, 1);
  assertLedgerBalanced(sql);
});

test('a refund is for one item: its service, its supplier, what is left of it', async () => {
  const { app, sql } = setup();
  const c = await signup(app);
  await makePro(sql, c);
  const s = await seed(c);
  const { id } = await c.ok('POST', '/api/bookings', trip(s));
  const d = await c.ok('GET', `/api/bookings/${id}`);
  const hotel = d.items.find((i: any) => i.service === 'hotel');

  const vague = await c.post(`/api/bookings/${id}/refunds`, { date: '2026-11-05', customerAmount: m(100), supplierAmount: m(100) });
  assert.equal(vague.status, 400);
  assert.equal(vague.body.error, 'Choose which item is being refunded.');
  const tooMuch = await c.post(`/api/bookings/${id}/refunds`, { date: '2026-11-05', itemId: hotel.id, customerAmount: m(800), supplierAmount: 0 });
  assert.equal(tooMuch.status, 400, 'no more than the hotel was sold for');

  // The hotel is cancelled: the customer gets $650 back, the hotel returns $600.
  await c.ok('POST', `/api/bookings/${id}/refunds`, { date: '2026-11-05', itemId: hotel.id, customerAmount: m(650), supplierAmount: m(600) });
  const after = await c.ok('GET', `/api/bookings/${id}`);
  const h = after.items.find((i: any) => i.id === hotel.id);
  assert.equal(h.refundedPrice, m(650));
  assert.equal(h.profitBase, m(50));
  assert.equal(after.booking.refundedPrice, m(650));
  assert.equal(after.booking.profitBase, m(125));
  assert.equal(after.refunds[0].itemId, hotel.id);
  assert.deepEqual((await c.ok('GET', `/api/parties/${s.hotel}`)).balances, {});
  assert.deepEqual((await c.ok('GET', `/api/parties/${s.ticketing}`)).balances, { USD: m(495) }, 'the ticketing agent is untouched');
  const svc = await c.ok('GET', '/api/reports/sales?groupBy=service&from=2026-11-01&to=2026-11-30');
  assert.equal(svc.rows.find((r: any) => r.key === 'hotel').profitBase, m(50));
  assertLedgerBalanced(sql);
});

test('one item works as before, and older apps can neither fold several items into one nor refund blindly', async () => {
  const { app, sql } = setup();
  const c = await signup(app);
  await makePro(sql, c);
  const s = await seed(c);
  const usd = await accountId(c, (a) => a.role === 'money' && a.currency === 'USD');

  // An older app: no items, one service.
  const single = {
    date: '2026-11-02', service: 'flight', customerId: s.customer, supplierId: s.ticketing, description: 'EBL → IST',
    passengers: 'AHMED KARIM', reference: 'X7K2QP', price: m(300), priceCurrency: 'USD', cost: m(270), costCurrency: 'USD',
  };
  const { id: one } = await c.ok('POST', '/api/bookings', single);
  const d1 = await c.ok('GET', `/api/bookings/${one}`);
  assert.equal(d1.items.length, 1);
  assert.deepEqual([d1.items[0].service, d1.items[0].description, d1.items[0].price], ['flight', 'EBL → IST', m(300)]);
  assert.equal(d1.booking.description, 'EBL → IST');
  // It can still edit and refund it without naming the item.
  await c.ok('PUT', `/api/bookings/${one}`, { ...single, price: m(320) });
  assert.equal((await c.ok('GET', `/api/bookings/${one}`)).items[0].price, m(320));
  await c.ok('POST', `/api/bookings/${one}/refunds`, { date: '2026-11-03', customerAmount: m(20), supplierAmount: 0, payBackFrom: usd });

  // But a booking of several items is edited with its items.
  const { id: many } = await c.ok('POST', '/api/bookings', trip(s));
  const folded = await c.put(`/api/bookings/${many}`, single);
  assert.equal(folded.status, 400);
  assert.equal(folded.body.error, 'This booking has more than one item. Edit it on the website.');
  assert.equal((await c.ok('GET', `/api/bookings/${many}`)).items.length, 4);

  // Editing with items: the visa goes, a transfer comes in, totals follow.
  const items = trip(s).items.filter((i) => i.service !== 'visa');
  items.push({ service: 'transport', description: 'Airport transfer', supplierId: null as unknown as number, price: m(40), cost: 0 } as any);
  await c.ok('PUT', `/api/bookings/${many}`, trip(s, { items }));
  const d2 = await c.ok('GET', `/api/bookings/${many}`);
  assert.deepEqual(d2.items.map((i: any) => i.service), ['flight', 'flight', 'hotel', 'transport']);
  assert.equal(d2.booking.price, m(1290));
  assert.equal(d2.booking.visaStatus, null, 'no visa left in it');
  assert.deepEqual((await c.ok('GET', `/api/parties/${s.visaOffice}`)).balances, {});

  // Each item is checked on its own.
  const noSupplier = await c.post('/api/bookings', trip(s, { items: [{ service: 'hotel', description: 'x', price: m(100), cost: m(80) }] }));
  assert.equal(noSupplier.status, 400);
  assert.match(noSupplier.body.error, /supplier/);
  assertLedgerBalanced(sql);
});

test('every booking from before becomes a booking of one item, refunds included', async () => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { openDatabase } = await import('../server/db.ts');
  const { createApp } = await import('../server/app.ts');
  const { testConfig, Client } = await import('./helpers.ts');
  const dir = mkdtempSync(join(tmpdir(), 'folio-items-'));
  const file = join(dir, 'books.db');
  try {
    let sql = openDatabase(file);
    let app = createApp(sql, testConfig);
    const c = await signup(app);
    const s = await seed(c);
    const single = {
      date: '2026-11-02', service: 'hotel', customerId: s.customer, supplierId: s.hotel, description: 'Hilton Istanbul',
      passengers: 'AHMED KARIM', reference: 'H-1', travelDate: '2026-12-10', returnDate: '2026-12-14',
      price: m(500), priceCurrency: 'USD', cost: m(420), costCurrency: 'USD',
    };
    const { id } = await c.ok('POST', '/api/bookings', single);
    await c.ok('POST', `/api/bookings/${id}/refunds`, { date: '2026-11-03', customerAmount: m(100), supplierAmount: m(80) });
    // Back to how the books looked before items: no items table, no item on the refund.
    sql.db.exec(`ALTER TABLE booking_refunds DROP COLUMN item_id`);
    sql.db.exec(`DROP TABLE booking_items`);
    sql.run(`UPDATE meta SET value = '14' WHERE key = 'schema_version'`);
    sql.db.close();

    sql = openDatabase(file);
    app = createApp(sql, testConfig);
    const again = new Client(app);
    again.cookie = c.cookie;
    const d = await again.ok('GET', `/api/bookings/${id}`);
    assert.equal(d.items.length, 1);
    const [item] = d.items;
    assert.deepEqual(
      [item.service, item.description, item.reference, item.travelDate, item.returnDate, item.supplierId, item.price, item.cost, item.refundedPrice, item.refundedCost, item.profitBase],
      ['hotel', 'Hilton Istanbul', 'H-1', '2026-12-10', '2026-12-14', s.hotel, m(500), m(420), m(100), m(80), m(60)],
    );
    assert.equal(d.refunds[0].itemId, item.id);
    assert.equal(item.passengers, 'AHMED KARIM', 'the item keeps the booking’s passengers');
    // And it carries on: refunded again without naming the item.
    await again.ok('POST', `/api/bookings/${id}/refunds`, { date: '2026-11-04', customerAmount: m(50), supplierAmount: 0 });
    assert.equal((await again.ok('GET', `/api/bookings/${id}`)).items[0].refundedPrice, m(150));
    assertLedgerBalanced(sql);
    sql.db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('sales agents see what was sold in a booking, never its costs or profit', async () => {
  const { app, sql } = setup();
  const owner = await signup(app);
  await makePro(sql, owner);
  const s = await seed(owner);
  const { id } = await owner.ok('POST', '/api/bookings', trip(s));
  await owner.ok('POST', '/api/users', { name: 'Lana', email: 'lana@example.com', role: 'agent', password: 'agent password 1' });
  const { staffSignIn } = await import('./helpers.ts');
  const agent = await staffSignIn(app, 'lana@example.com', 'agent password 1');
  const d = await agent.ok('GET', `/api/bookings/${id}`);
  assert.equal(d.items.length, 4);
  assert.deepEqual(d.items.map((i: any) => i.price), [m(300), m(250), m(700), m(80)]);
  const text = JSON.stringify(d.items);
  for (const secret of ['cost', 'refundedCost', 'profitBase']) assert.ok(!text.includes(`"${secret}"`), `no ${secret} for agents`);
  assert.equal(d.booking.cost, undefined);
});

test('each item has its own passengers; the booking keeps everyone on it', async () => {
  const { app, sql } = setup();
  const c = await signup(app);
  await makePro(sql, c);
  const s = await seed(c);
  const items = [
    { service: 'flight', description: 'EBL → IST', passengers: 'AHMED KARIM', supplierId: s.ticketing, price: m(300), cost: m(270) },
    { service: 'flight', description: 'EBL → DXB', passengers: 'SARA KARIM', supplierId: s.ticketing, price: m(280), cost: m(250) },
    { service: 'hotel', description: 'Hilton Istanbul', passengers: 'AHMED KARIM\nSARA KARIM', supplierId: s.hotel, price: m(700), cost: m(600) },
  ];
  const { id } = await c.ok('POST', '/api/bookings', trip(s, { passengers: null, items }));
  const d = await c.ok('GET', `/api/bookings/${id}`);
  assert.deepEqual(d.items.map((i: any) => i.passengers), ['AHMED KARIM', 'SARA KARIM', 'AHMED KARIM\nSARA KARIM']);
  assert.equal(d.booking.passengers, 'AHMED KARIM\nSARA KARIM', 'everyone, each once');
  // Found by a passenger on any item.
  const found = await c.ok('GET', '/api/bookings?from=2026-11-01&to=2026-11-30&q=SARA');
  assert.deepEqual(found.rows.map((r: any) => r.id), [id]);
  // Items sent without passengers take the booking's.
  const { id: plain } = await c.ok('POST', '/api/bookings', trip(s));
  assert.ok((await c.ok('GET', `/api/bookings/${plain}`)).items.every((i: any) => i.passengers === 'AHMED KARIM\nSARA KARIM'));
});

test('each ticket keeps its own flights, for its own itinerary', async () => {
  const { app, sql } = setup();
  const c = await signup(app);
  await makePro(sql, c);
  const s = await seed(c);
  const seg = (from: string, to: string, date: string) => ({ airline: 'TK', flight: '789', cls: 'Y', date, from, to, depart: '04:30', arrive: '06:35', nextDay: false });
  const items = [
    { service: 'flight', description: 'EBL → IST', passengers: 'AHMED KARIM', reference: 'X7K2QP', supplierId: s.ticketing, price: m(300), cost: m(270),
      segments: [seg('EBL', 'IST', '2026-12-10')], tickets: [{ number: '2351234567890', passenger: 'AHMED KARIM' }] },
    { service: 'flight', description: 'EBL → DXB', passengers: 'SARA KARIM', reference: 'Y8L3RQ', supplierId: s.ticketing, price: m(280), cost: m(250),
      segments: [seg('EBL', 'DXB', '2026-12-12')], tickets: [{ number: '1761234567890', passenger: 'SARA KARIM' }] },
    { service: 'hotel', description: 'Hilton Istanbul', passengers: 'AHMED KARIM', supplierId: s.hotel, price: m(700), cost: m(600) },
  ];
  const { id } = await c.ok('POST', '/api/bookings', trip(s, { items }));
  let d = await c.ok('GET', `/api/bookings/${id}`);
  assert.deepEqual(d.items.map((i: any) => i.segments.map((x: any) => x.to)), [['IST'], ['DXB'], []]);
  assert.deepEqual(d.items.map((i: any) => i.tickets.map((x: any) => x.passenger)), [['AHMED KARIM'], ['SARA KARIM'], []]);
  // The booking holds them all, for the travel details and older apps.
  assert.deepEqual(d.booking.segments.map((x: any) => x.to), ['IST', 'DXB']);
  // A save that leaves the flights out keeps each ticket's own.
  const kept = items.map(({ segments: _s, tickets: _t, ...rest }) => rest);
  await c.ok('PUT', `/api/bookings/${id}`, trip(s, { items: kept }));
  d = await c.ok('GET', `/api/bookings/${id}`);
  assert.deepEqual(d.items.map((i: any) => i.segments.map((x: any) => x.to)), [['IST'], ['DXB'], []]);
});

/** A ticket sold three times in dollars, and visas sold in dinars but bought in dollars. */
const mixed = (s: Awaited<ReturnType<typeof seed>>, extra: object = {}) => ({
  ...trip(s),
  items: [
    { service: 'flight', description: 'EBL → IST', supplierId: s.ticketing, quantity: 3, price: m(900), priceCurrency: 'USD', cost: m(810), costCurrency: 'USD' },
    { service: 'visa', description: 'Turkey e-visa', supplierId: s.visaOffice, quantity: 2, price: m(300_000), priceCurrency: 'IQD', cost: m(120), costCurrency: 'USD' },
    { service: 'transport', description: 'Airport car', price: m(75_000), priceCurrency: 'IQD', cost: 0, costCurrency: 'IQD' },
  ],
  ...extra,
});

test('dollar and dinar items share a booking: each currency is charged, owed and reported on its own', async () => {
  const { app, sql } = setup();
  const c = await signup(app);
  await makePro(sql, c);
  const s = await seed(c); // 1 USD = 1,500 IQD
  const { id } = await c.ok('POST', '/api/bookings', mixed(s));
  const d = await c.ok('GET', `/api/bookings/${id}`);

  assert.deepEqual(d.booking.prices, [
    { currency: 'USD', amount: m(900), refunded: 0 },
    { currency: 'IQD', amount: m(375_000), refunded: 0 },
  ]);
  assert.deepEqual(d.booking.costs, [{ currency: 'USD', amount: m(930), refunded: 0 }], 'a free item adds no dinar cost');
  // The booking's own fields, for older apps: its first currency, never a sum of both.
  assert.deepEqual([d.booking.price, d.booking.priceCurrency, d.booking.cost, d.booking.costCurrency], [m(900), 'USD', m(930), 'USD']);
  assert.deepEqual(d.items.map((i: any) => [i.quantity, i.price, i.priceCurrency, i.costCurrency, i.profitBase]), [
    [3, m(900), 'USD', 'USD', m(90)],
    [2, m(300_000), 'IQD', 'USD', m(80)], // $200 − $120
    [1, m(75_000), 'IQD', 'IQD', m(50)],
  ]);
  assert.equal(d.booking.profitBase, m(220));
  assert.equal(d.booking.description, '3 × EBL → IST + 2 × Turkey e-visa + Airport car');

  assert.deepEqual((await c.ok('GET', `/api/parties/${s.customer}`)).balances, { USD: m(900), IQD: m(375_000) });
  assert.deepEqual((await c.ok('GET', `/api/parties/${s.visaOffice}`)).balances, { USD: m(120) });

  // Lists, reports, the home screen and the export: per currency.
  const list = await c.ok('GET', '/api/bookings?from=2026-11-01&to=2026-11-30');
  assert.deepEqual(list.rows[0].prices, d.booking.prices);
  assert.deepEqual(list.totals, { USD: { sales: m(900), costs: m(930) }, IQD: { sales: m(375_000), costs: 0 } });
  assert.equal(list.profitBase, m(220));
  for (const by of ['customer', 'month', 'agent']) {
    const r = await c.ok('GET', `/api/reports/sales?groupBy=${by}&from=2026-11-01&to=2026-11-30`);
    assert.deepEqual(r.rows.map((x: any) => [x.bookings, x.sales, x.profitBase]), [[1, { USD: m(900), IQD: m(375_000) }, m(220)]], by);
  }
  const svc = await c.ok('GET', '/api/reports/sales?groupBy=service&from=2026-11-01&to=2026-11-30');
  assert.deepEqual(svc.rows.find((r: any) => r.key === 'visa').sales, { IQD: m(300_000) });
  assert.equal((await c.ok('GET', '/api/reports/pnl?from=2026-11-01&to=2026-11-30')).grossProfit.base, m(220));
  assert.deepEqual((await c.ok('GET', '/api/dashboard')).recentBookings[0].prices, d.booking.prices);
  const out = (await c.ok('GET', '/api/export/bookings')).rows;
  assert.deepEqual(out.map((r: any) => [r.number, r.quantity, r.price, r.priceCurrency]), [[1, 3, m(900), 'USD'], [1, 2, m(300_000), 'IQD'], [1, 1, m(75_000), 'IQD']]);
  assertLedgerBalanced(sql);
});

test('a dinar item is refunded in dinars, and handed back from the dinar cash box', async () => {
  const { app, sql } = setup();
  const c = await signup(app);
  await makePro(sql, c);
  const s = await seed(c);
  const { id } = await c.ok('POST', '/api/bookings', mixed(s));
  const d = await c.ok('GET', `/api/bookings/${id}`);
  const box = (await c.ok('GET', '/api/accounts')).accounts.find((a: any) => a.role === 'money' && a.currency === 'IQD');
  await c.ok('POST', '/api/vouchers', { type: 'receipt', date: '2026-11-03', moneyAccountId: box.id, amount: m(375_000), partyId: s.customer, bookingId: id });

  // One of the two visas is refused: half the line comes back.
  await c.ok('POST', `/api/bookings/${id}/refunds`, { date: '2026-11-05', itemId: d.items[1].id, customerAmount: m(150_000), supplierAmount: m(60), payBackFrom: box.id });
  const after = await c.ok('GET', `/api/bookings/${id}`);
  assert.deepEqual(after.booking.prices, [
    { currency: 'USD', amount: m(900), refunded: 0 },
    { currency: 'IQD', amount: m(375_000), refunded: m(150_000) },
  ]);
  assert.equal(after.booking.refundedPrice, 0, 'no dinars counted as dollars');
  assert.equal(after.booking.refundedCost, m(60));
  assert.deepEqual([after.refunds[0].customerCurrency, after.refunds[0].supplierCurrency], ['IQD', 'USD']);
  assert.equal(after.booking.profitBase, m(180)); // 220 − 100 + 60
  assert.equal(after.vouchers.at(-1).appliedCurrency, 'IQD');
  assert.deepEqual((await c.ok('GET', `/api/parties/${s.customer}`)).balances, { USD: m(900) });
  // Refunded in a second currency still means no more edits.
  assert.equal((await c.put(`/api/bookings/${id}`, mixed(s))).status, 400);
  await c.ok('POST', `/api/bookings/${id}/void`, { reason: 'test' });
  assertLedgerBalanced(sql);
});

test('quantity and currencies survive an edit, and an older app cannot turn dinars into dollars', async () => {
  const { app, sql } = setup();
  const c = await signup(app);
  await makePro(sql, c);
  const s = await seed(c);
  const { id } = await c.ok('POST', '/api/bookings', mixed(s));
  const old = mixed(s).items.map(({ priceCurrency: _p, costCurrency: _c, quantity: _q, ...i }: any) => i);
  const refused = await c.put(`/api/bookings/${id}`, mixed(s, { items: old }));
  assert.equal(refused.status, 400);
  assert.match(refused.body.error, /different currencies/);
  assert.equal((await c.ok('GET', `/api/bookings/${id}`)).items[1].priceCurrency, 'IQD');

  await c.ok('PUT', `/api/bookings/${id}`, mixed(s, { items: [mixed(s).items[1]] }));
  const d = await c.ok('GET', `/api/bookings/${id}`);
  assert.deepEqual([d.booking.price, d.booking.priceCurrency, d.booking.quantity], [m(300_000), 'IQD', 2]);
  assert.deepEqual((await c.ok('GET', `/api/parties/${s.customer}`)).balances, { IQD: m(300_000) });

  // An older app that knows no quantity keeps it while the price still divides.
  const plain = { ...trip(s), items: undefined, service: 'visa', supplierId: s.visaOffice, priceCurrency: 'IQD' };
  await c.ok('PUT', `/api/bookings/${id}`, { ...plain, price: m(320_000), cost: m(120) });
  assert.equal((await c.ok('GET', `/api/bookings/${id}`)).items[0].quantity, 2);

  const item = mixed(s).items[0];
  for (const bad of [{ quantity: 0 }, { quantity: 1.5 }, { quantity: 7 }]) {
    assert.equal((await c.post('/api/bookings', mixed(s, { items: [{ ...item, ...bad }] }))).status, 400, JSON.stringify(bad));
  }
  assertLedgerBalanced(sql);
});

test('a sales agent sees every currency the customer pays, and no cost in any', async () => {
  const { app, sql } = setup();
  const c = await signup(app);
  await makePro(sql, c);
  const s = await seed(c);
  const { id } = await c.ok('POST', '/api/bookings', mixed(s));
  await c.ok('POST', '/api/users', { name: 'Dara', email: 'dara@example.com', password: 'agent password 2', role: 'agent' });
  const { staffSignIn } = await import('./helpers.ts');
  const agent = await staffSignIn(app, 'dara@example.com', 'agent password 2');
  for (const path of [`/api/bookings/${id}`, '/api/bookings']) {
    const seen = await agent.ok('GET', path);
    const b = seen.booking ?? seen.rows[0];
    assert.equal(b.prices.length, 2, path);
    assert.equal(b.costs, undefined, path);
  }
});

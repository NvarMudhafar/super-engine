import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accountId, m, setup, signup, staffSignIn } from './helpers.ts';
import { addDays, addMonths, today } from '../server/util.ts';
import { flightsDescription, parseFlightCode, passportIssue } from '../shared/travel.ts';

/** Flights and a ticket as a booking from before keeps them. */
const FLIGHTS = {
  reference: '7XQK2L',
  passengers: ['MOHAMMAD ALI', 'FATIMA ALI'],
  segments: [
    { airline: 'TK', flight: '789', cls: 'Y', date: '2027-01-15', from: 'EBL', to: 'IST', depart: '03:10', arrive: '05:30', nextDay: false },
    { airline: 'TK', flight: '788', cls: 'Y', date: '2027-01-25', from: 'IST', to: 'EBL', depart: '20:50', arrive: '00:50', nextDay: true },
  ],
  tickets: [{ number: '235-2401234567', passenger: 'MOHAMMAD ALI' }],
};

async function agency() {
  const { app, sql } = setup();
  const owner = await signup(app);
  const customer = (await owner.ok('POST', '/api/parties', { kind: 'customer', name: 'Hawre', phone: '0750 111 2233' })).id;
  return { app, sql, owner, customer };
}

const sale = (customerId: number, extra: object = {}) => ({
  date: today(),
  service: 'flight',
  customerId,
  price: m(500),
  priceCurrency: 'USD',
  cost: 0,
  costCurrency: 'USD',
  ...extra,
});

test('there is no PNR reader any more', async () => {
  const { owner } = await agency();
  assert.equal((await owner.post('/api/pnr', { text: 'RP/EBLIQ2100 7XQK2L', date: '2026-12-12' })).status, 404);
});

test('flights, tickets and passports are kept with the booking; an app that doesn’t send them keeps them', async () => {
  const { owner, customer } = await agency();
  const p = { ...FLIGHTS, locator: FLIGHTS.reference };
  const travel = addDays(today(), 30);
  const id = (
    await owner.ok('POST', '/api/bookings', sale(customer, {
      reference: p.locator,
      passengers: p.passengers.join('\n'),
      travelDate: travel,
      segments: p.segments,
      tickets: p.tickets,
      passports: [{ name: 'MOHAMMAD ALI', number: 'A12345678', nationality: 'IRQ', expiry: addMonths(travel, 3) }],
    }))
  ).id;
  let d = (await owner.ok('GET', `/api/bookings/${id}`)).booking;
  assert.equal(d.segments.length, 2);
  assert.equal(d.tickets[0].number, '235-2401234567');
  assert.equal(d.passports[0].issue, 'short', 'three months after travel is under six');
  assert.equal(d.visaStatus, null);

  // The iPhone app edits without the new fields: they stay.
  const { segments, tickets, passports, ...older } = sale(customer, { description: 'Edited on the phone', travelDate: travel }) as any;
  void segments, tickets, passports;
  await owner.ok('PUT', `/api/bookings/${id}`, older);
  d = (await owner.ok('GET', `/api/bookings/${id}`)).booking;
  assert.equal(d.description, 'Edited on the phone');
  assert.equal(d.segments.length, 2);
  assert.equal(d.passports.length, 1);
  // Sent as null: cleared.
  await owner.ok('PUT', `/api/bookings/${id}`, sale(customer, { segments: null, tickets: [], passports: null }));
  d = (await owner.ok('GET', `/api/bookings/${id}`)).booking;
  assert.deepEqual([d.segments, d.tickets, d.passports], [[], [], []]);

  // Bad flight data is refused.
  assert.equal((await owner.post('/api/bookings', sale(customer, { segments: [{ ...p.segments[0], from: 'Erbil' }] }))).status, 400);
});

test('passport warnings: on the booking, in the list and on the dashboard', async () => {
  const { owner, customer } = await agency();
  const travel = addDays(today(), 20);
  const passports = (expiry: string) => [{ name: 'SARA KARIM', number: 'A1', nationality: 'IRQ', expiry }];
  const ends = (await owner.ok('POST', '/api/bookings', sale(customer, { travelDate: travel, passports: passports(addDays(travel, -1)) }))).id;
  const short = (await owner.ok('POST', '/api/bookings', sale(customer, { travelDate: travel, passports: passports(addMonths(travel, 5)) }))).id;
  const fine = (await owner.ok('POST', '/api/bookings', sale(customer, { travelDate: travel, passports: passports(addMonths(travel, 7)) }))).id;
  const { rows } = await owner.ok('GET', '/api/bookings');
  const issue = (id: number) => rows.find((r: any) => r.id === id).passportIssue;
  assert.deepEqual([issue(ends), issue(short), issue(fine)], ['ends', 'short', null]);
  assert.ok(!('passports' in rows[0]), 'the list carries the warning, not the passports');
  const dash = await owner.ok('GET', '/api/dashboard');
  assert.deepEqual(dash.passportAlerts.map((a: any) => [a.bookingId, a.issue]).sort(), [[ends, 'ends'], [short, 'short']].sort());
  // The rule itself.
  assert.equal(passportIssue('2027-01-01', '2027-01-02', '2026-12-12'), 'ends');
  assert.equal(passportIssue('2027-06-30', '2027-01-01', '2026-12-12'), 'short');
  assert.equal(passportIssue('2027-07-01', '2027-01-01', '2026-12-12'), null);
  assert.equal(passportIssue(null, '2027-01-01', '2026-12-12'), null);
});

test('visa stages: received at first, moved on by anyone who sells, listed and counted', async () => {
  const { app, owner, customer } = await agency();
  await owner.ok('POST', '/api/users', { name: 'Dana', email: 'dana@example.com', role: 'agent', password: 'temporary pw1' });
  const agent = await staffSignIn(app, 'dana@example.com', 'temporary pw1');
  const visa = (await agent.ok('POST', '/api/bookings', sale(customer, { service: 'visa', description: 'Turkey e-visa' }))).id;
  const flight = (await owner.ok('POST', '/api/bookings', sale(customer))).id;
  assert.equal((await owner.ok('GET', `/api/bookings/${visa}`)).booking.visaStatus, 'received');
  assert.deepEqual((await owner.ok('GET', '/api/dashboard')).visas, { received: 1, submitted: 0, approved: 0 });

  await agent.ok('POST', `/api/bookings/${visa}/visa`, { status: 'submitted' });
  assert.equal((await owner.ok('GET', `/api/bookings/${visa}`)).booking.visaStatus, 'submitted');
  assert.equal((await owner.post(`/api/bookings/${flight}/visa`, { status: 'approved' })).status, 400);
  assert.equal((await owner.post(`/api/bookings/${visa}/visa`, { status: 'stamped' })).status, 400);

  const open = await owner.ok('GET', '/api/bookings?visa=open');
  assert.deepEqual(open.rows.map((r: any) => [r.id, r.visaStatus]), [[visa, 'submitted']]);
  await owner.ok('POST', `/api/bookings/${visa}/visa`, { status: 'delivered' });
  assert.equal((await owner.ok('GET', '/api/bookings?visa=open')).rows.length, 0);
  assert.equal((await owner.ok('GET', '/api/bookings?visa=delivered')).rows.length, 1);
  // An edit that leaves the stage out keeps it.
  await owner.ok('PUT', `/api/bookings/${visa}`, sale(customer, { service: 'visa', description: 'Turkey e-visa, 30 days' }));
  assert.equal((await owner.ok('GET', `/api/bookings/${visa}`)).booking.visaStatus, 'delivered');
});

test('debt age: payments settle the oldest first; deleted and edited bookings count once', async () => {
  const { sql, owner, customer } = await agency();
  const other = (await owner.ok('POST', '/api/parties', { kind: 'customer', name: 'Shilan' })).id;
  const cash = await accountId(owner, (a) => a.role === 'money' && a.currency === 'USD');
  const t = today();
  const book = async (party: number, daysAgo: number, usd: number) =>
    (await owner.ok('POST', '/api/bookings', sale(party, { date: addDays(t, -daysAgo), price: m(usd) }))).id;
  await book(customer, 100, 300); // over 90
  await book(customer, 70, 200); // 61–90
  await book(customer, 40, 100); // 31–60
  await book(customer, 5, 50); // 0–30
  // 350 paid: settles the 300 from 100 days ago and 50 of the 200.
  await owner.ok('POST', '/api/vouchers', { type: 'receipt', date: t, moneyAccountId: cash, amount: m(350), partyId: customer });
  // Deleted: doesn't count. Edited: counts once, at its new price.
  const deleted = await book(customer, 10, 999);
  await owner.ok('POST', `/api/bookings/${deleted}/void`, { reason: 'Typed twice' });
  const edited = await book(other, 45, 80);
  await owner.ok('PUT', `/api/bookings/${edited}`, sale(other, { date: addDays(t, -45), price: m(90) }));
  // Paid ahead, then owed: nothing left.
  const ahead = (await owner.ok('POST', '/api/parties', { kind: 'customer', name: 'Paid ahead' })).id;
  await owner.ok('POST', '/api/vouchers', { type: 'receipt', date: addDays(t, -20), moneyAccountId: cash, amount: m(100), partyId: ahead });
  await book(ahead, 3, 100);

  const r = await owner.ok('GET', '/api/reports/aging');
  assert.deepEqual(r.buckets, [30, 60, 90]);
  const row = (id: number) => r.rows.find((x: any) => x.partyId === id);
  assert.deepEqual(row(customer).buckets, [m(50), m(100), m(150), 0]);
  assert.equal(row(customer).total, m(300));
  assert.equal(row(customer).oldest, addDays(t, -70));
  assert.equal(row(customer).phone, '0750 111 2233');
  assert.deepEqual(row(other).buckets, [0, m(90), 0, 0]);
  assert.equal(row(ahead), undefined);
  assert.deepEqual(r.totals.USD, { total: m(390), buckets: [m(50), m(190), m(150), 0] });
  // Longest overdue first.
  assert.equal(r.rows[0].partyId, customer);
  // It matches the customers' balances.
  const balance = sql.get<{ s: number }>(`SELECT SUM(l.amount) AS s FROM journal_lines l JOIN accounts a ON a.id = l.account_id WHERE a.role = 'receivable' AND l.party_id = ?`, customer)!.s;
  assert.equal(balance, row(customer).total);
});

test('debt age is for those who see the books', async () => {
  const { app, owner } = await agency();
  await owner.ok('POST', '/api/users', { name: 'Dana', email: 'dana@example.com', role: 'agent', password: 'temporary pw1' });
  const agent = await staffSignIn(app, 'dana@example.com', 'temporary pw1');
  assert.equal((await agent.get('/api/reports/aging')).status, 403);
});

test('a flight typed as TK 789 is read; the description comes from the flights', () => {
  assert.deepEqual(parseFlightCode('tk 789'), { airline: 'TK', flight: '789' });
  assert.deepEqual(parseFlightCode('IA0123'), { airline: 'IA', flight: '0123' });
  assert.deepEqual(parseFlightCode(' 3L 125 '), { airline: '3L', flight: '125' });
  assert.equal(parseFlightCode('789'), null);
  assert.equal(parseFlightCode('12 345'), null, 'an airline code has a letter');
  assert.equal(parseFlightCode('TK 78901'), null);
  assert.equal(flightsDescription(FLIGHTS.segments), 'EBL → IST → EBL, Turkish Airlines');
  assert.equal(flightsDescription([]), '');
});

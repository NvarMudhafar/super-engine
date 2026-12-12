/**
 * The demo agency: three months of realistic activity, posted through the same
 * service code as the API, so the books are real. Used by `npm run seed-demo`
 * and by the in-browser demo build.
 */
import type { Sql } from './db.ts';
import type { Currency, Service } from '../shared/domain.ts';
import { createCompany, createMoneyAccount } from './company.ts';
import { accountOpening, createParty } from './parties.ts';
import { createBooking, refundBooking, voidBooking } from './bookings.ts';
import { createVoucher } from './vouchers.ts';
import { addDays, nowIso, today } from './util.ts';
import type { Ctx } from './ledger.ts';

export const DEMO_DOMAIN = 'agencyledger.test';
export const DEMO_PASSWORD = 'demo-password';
export const DEMO_OWNER = `demo@${DEMO_DOMAIN}`;

export function demoExists(sql: Sql): boolean {
  return !!sql.get(`SELECT id FROM users WHERE email = ?`, DEMO_OWNER);
}

/** `domain` and `password` let another copy live beside the public demo, such
 *  as the App Review account (server/review-account.ts): demo@, accountant@
 *  and agent@ that domain, all with that password. */
export async function seedDemo(
  sql: Sql,
  hashPassword: (password: string) => Promise<string>,
  opts: { domain?: string; password?: string } = {},
): Promise<{ companyId: number; ownerId: number; bookings: number; vouchers: number }> {
  const DOMAIN = opts.domain ?? DEMO_DOMAIN;
  // Deterministic randomness, so every seed produces the same books.
  let seed = 20261130;
  const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)];
  const between = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1));
  const $ = (x: number) => Math.round(x * 100);

  const hash = await hashPassword(opts.password ?? DEMO_PASSWORD);
  const t = today();

  const { companyId, ownerId, agentId } = sql.tx(() => {
    const companyId = createCompany(sql, {
      name: 'Demo Travel & Tourism',
      baseCurrency: 'USD',
      currencies: ['USD', 'IQD', 'TRY'],
      trialDays: 14,
    });
    sql.run(
      `UPDATE companies SET phone = ?, email = ?, address = ?, city = ?, invoice_note = ?, rates_updated_at = ? WHERE id = ?`,
      '0750 000 0000',
      `info@${DOMAIN}`,
      '100 Meter Street',
      'Erbil',
      'Thank you for travelling with us.\nTicket changes and refunds follow the airline’s fare rules.',
      nowIso(),
      companyId,
    );
    sql.run(`UPDATE rates SET per_usd = 1460 WHERE company_id = ? AND currency = 'IQD'`, companyId);
    sql.run(`UPDATE rates SET per_usd = 42.5 WHERE company_id = ? AND currency = 'TRY'`, companyId);
    const user = (email: string, name: string, role: string) =>
      sql.run(
        `INSERT INTO users (company_id, email, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
        companyId,
        email,
        name,
        hash,
        role,
        nowIso(),
      ).id;
    const ownerId = user(`demo@${DOMAIN}`, 'Aram Kareem', 'owner');
    user(`accountant@${DOMAIN}`, 'Nazdar Salih', 'accountant');
    const agentId = user(`agent@${DOMAIN}`, 'Dana Rashid', 'agent');
    return { companyId, ownerId, agentId };
  });

  const ctx: Ctx = { companyId, userId: ownerId };
  const account = (name: string) => sql.get<{ id: number }>(`SELECT id FROM accounts WHERE company_id = ? AND name = ?`, companyId, name)!.id;
  const usdCash = account('Cash box – USD');
  const iqdCash = account('Cash box – IQD');
  const fib = sql.tx(() => createMoneyAccount(sql, companyId, { name: 'FIB wallet – USD', currency: 'USD', kind: 'wallet' }));
  const bank = sql.tx(() => createMoneyAccount(sql, companyId, { name: 'Bank account – IQD', currency: 'IQD', kind: 'bank' }));

  // Three months of activity: from the 1st of the month two months back, to today.
  const firstMonth = new Date(`${t}T00:00:00Z`);
  firstMonth.setUTCMonth(firstMonth.getUTCMonth() - 2, 1);
  const first = firstMonth.toISOString().slice(0, 10);
  const start = addDays(first, -1);
  accountOpening(sql, ctx, usdCash, { date: start, amount: $(8000) });
  accountOpening(sql, ctx, iqdCash, { date: start, amount: $(6_000_000) });
  accountOpening(sql, ctx, fib, { date: start, amount: $(3000) });
  accountOpening(sql, ctx, bank, { date: start, amount: $(12_000_000) });
  // Lira is only ever owed to the Turkish hotel supplier; no lira cash is kept.
  sql.run(`UPDATE accounts SET archived = 1 WHERE company_id = ? AND name = 'Cash box – TRY'`, companyId);

  const party = (kind: 'customer' | 'supplier', name: string, category: string, phone?: string) =>
    createParty(sql, companyId, { kind, name, category, phone: phone ?? null, email: null, notes: null });

  const customers = [
    party('customer', 'Hawre Abdullah', 'individual', '0750 111 2233'),
    party('customer', 'Shilan Karim', 'individual', '0751 234 5678'),
    party('customer', 'Rebaz Omar', 'individual', '0770 987 6543'),
    party('customer', 'Avin Jalal', 'individual', '0750 555 1212'),
    party('customer', 'Dilshad Rasul', 'individual', '0773 444 8899'),
    party('customer', 'Sozan Ahmed', 'individual', '0750 321 7654'),
    party('customer', 'Karwan Mahmood', 'individual', '0751 876 1100'),
    party('customer', 'Sami Construction Co.', 'corporate', '066 222 3344'),
    party('customer', 'Northern Oilfield Services', 'corporate', '066 555 7788'),
    party('customer', 'Soran Travel (sub-agent)', 'subagent', '0750 909 0909'),
  ];
  const corporate = customers.slice(7);
  const individuals = customers.slice(0, 7);

  const sup = {
    tickets: party('supplier', 'Erbil Ticketing Center', 'consolidator', '0750 100 2000'),
    tickets2: party('supplier', 'Sulaymaniyah Air Desk', 'consolidator', '0770 300 4000'),
    hotels: party('supplier', 'Antalya Hotel Partners', 'hotel'),
    dubai: party('supplier', 'Dubai Holiday Wholesale', 'hotel'),
    visa: party('supplier', 'Visa Express Office', 'visa', '0750 600 7000'),
    umrah: party('supplier', 'Makkah Umrah Operator', 'other'),
    road: party('supplier', 'Mountain Road Transport', 'transport'),
  };

  const ROUTES = ['EBL → IST → EBL', 'EBL → DXB → EBL', 'ISU → IST → ISU', 'EBL → AMM → EBL', 'EBL → FRA → EBL', 'EBL → CAI', 'EBL → BEY → EBL', 'ISU → DXB', 'EBL → TBS → EBL', 'EBL → DOH → LHR'];
  const NAMES = ['AHMED ALI', 'SARA OMAR', 'HEMIN AZAD', 'ROJ KAMAL', 'BEXAL FARHAD', 'ZHIR NAWZAD', 'LANA SAMAN', 'ARAS HAMID', 'TARA YOUSIF', 'SHWAN RAUF', 'NAZ KARIM', 'BAWAN SALAR'];
  const pnr = () => Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(rand() * 32)]).join('');
  const paxList = (n: number) => Array.from({ length: n }, () => pick(NAMES)).filter((v, i, a) => a.indexOf(v) === i).join('\n');

  interface Plan {
    service: Service;
    supplier: number;
    description: string;
    cost: number;
    costCurrency: Currency;
    price: number;
    priceCurrency: Currency;
    pax: number;
    stay?: number;
  }

  function plan(): Plan {
    const roll = rand();
    if (roll < 0.04) {
      // A customer moves their flight: the airline's fee and fare difference, plus the agency's fee.
      const cost = between(25, 140);
      return { service: 'change', supplier: sup.tickets, description: `Date change, ${pick(ROUTES)}`, cost: $(cost), costCurrency: 'USD', price: $(cost + between(10, 25)), priceCurrency: 'USD', pax: 1 };
    }
    if (roll < 0.5) {
      const pax = between(1, 3);
      const cost = between(180, 850) * pax;
      return { service: 'flight', supplier: rand() < 0.7 ? sup.tickets : sup.tickets2, description: pick(ROUTES), cost: $(cost), costCurrency: 'USD', price: $(cost + between(25, 60) * pax), priceCurrency: 'USD', pax };
    }
    if (roll < 0.63) {
      const nights = between(3, 7);
      const costTry = nights * between(2200, 4800);
      const price = Math.round((costTry / 42.5) * 1.12);
      return { service: 'hotel', supplier: sup.hotels, description: `Antalya resort, ${nights} nights, all inclusive`, cost: $(costTry), costCurrency: 'TRY', price: $(price), priceCurrency: 'USD', pax: 2, stay: nights };
    }
    if (roll < 0.78) {
      const v = pick([
        { d: 'Turkey e-visa', c: 60, p: 90 },
        { d: 'UAE tourist visa, 30 days', c: 105, p: 150 },
        { d: 'Schengen appointment and file', c: 190, p: 260 },
      ]);
      // Walk-in visa customers often pay in dinars.
      const inDinars = rand() < 0.4;
      return { service: 'visa', supplier: sup.visa, description: v.d, cost: $(v.c), costCurrency: 'USD', price: inDinars ? $(Math.round((v.p * 1460) / 5000) * 5000) : $(v.p), priceCurrency: inDinars ? 'IQD' : 'USD', pax: 1 };
    }
    if (roll < 0.85) {
      const cost = between(1050, 1350);
      return { service: 'umrah_hajj', supplier: sup.umrah, description: 'Umrah 10 days, Makkah & Madinah, 4★', cost: $(cost), costCurrency: 'USD', price: $(cost + between(150, 260)), priceCurrency: 'USD', pax: 1 };
    }
    if (roll < 0.94) {
      const cost = between(850, 1600);
      return { service: 'package', supplier: sup.dubai, description: 'Dubai 5 nights, flights + hotel + desert safari', cost: $(cost), costCurrency: 'USD', price: $(Math.round(cost * 1.13)), priceCurrency: 'USD', pax: 2, stay: 5 };
    }
    if (roll < 0.98) {
      return { service: 'transport', supplier: sup.road, description: 'Erbil → Istanbul by coach', cost: $(120_000), costCurrency: 'IQD', price: $(160_000), priceCurrency: 'IQD', pax: 1 };
    }
    return { service: 'insurance', supplier: sup.visa, description: 'Schengen travel insurance, 15 days', cost: $(14), costCurrency: 'USD', price: $(30), priceCurrency: 'USD', pax: 1 };
  }

  const bookings: { id: number; date: string; customer: number; p: Plan }[] = [];
  for (let date = first; date <= t; date = addDays(date, 1)) {
    const n = rand() < 0.25 ? 0 : between(1, 3);
    for (let i = 0; i < n; i++) {
      const p = plan();
      const customer = p.service === 'flight' && rand() < 0.3 ? pick(corporate) : pick(individuals);
      const travel = addDays(date, between(5, 40));
      const id = createBooking(sql, { companyId, userId: rand() < 0.5 ? agentId : ownerId }, {
        date,
        service: p.service,
        customerId: customer,
        supplierId: p.supplier,
        description: p.description,
        passengers: paxList(p.pax),
        reference: p.service === 'flight' || p.service === 'change' ? pnr() : p.service === 'visa' ? null : `V-${between(10000, 99999)}`,
        travelDate: travel,
        returnDate: p.stay ? addDays(travel, p.stay) : p.service === 'flight' && p.description.split('→').length === 3 ? addDays(travel, between(4, 21)) : null,
        price: p.price,
        priceCurrency: p.priceCurrency,
        cost: p.cost,
        costCurrency: p.costCurrency,
        agentId: null,
        notes: null,
      });
      bookings.push({ id, date, customer, p });
    }
  }

  // Customers pay: individuals mostly within days (often in dinars), companies on account later.
  for (const b of bookings) {
    const isCorporate = corporate.includes(b.customer);
    const payDate = addDays(b.date, isCorporate ? between(10, 30) : between(0, 4));
    if (payDate > t || rand() < 0.12) continue;
    if (b.p.priceCurrency === 'IQD') {
      createVoucher(sql, ctx, { type: 'receipt', date: payDate, moneyAccountId: iqdCash, amount: b.p.price, partyId: b.customer, bookingId: b.id, reference: null, memo: null });
    } else if (!isCorporate && rand() < 0.45) {
      // Dollar price, paid in dinars at the agency's counter rate.
      const rate = between(1455, 1470);
      createVoucher(sql, ctx, {
        type: 'receipt',
        date: payDate,
        moneyAccountId: iqdCash,
        amount: Math.round((b.p.price / 100) * rate / 250) * 250 * 100,
        partyId: b.customer,
        appliedCurrency: 'USD',
        appliedAmount: b.p.price,
        bookingId: b.id,
        reference: null,
        memo: `At ${rate}`,
      });
    } else {
      const partial = isCorporate && rand() < 0.4;
      createVoucher(sql, ctx, {
        type: 'receipt',
        date: payDate,
        moneyAccountId: rand() < 0.3 ? fib : usdCash,
        amount: partial ? Math.round(b.p.price / 2) : b.p.price,
        partyId: b.customer,
        bookingId: b.id,
        reference: null,
        memo: partial ? 'Part payment' : null,
      });
    }
  }

  // Running costs, before anything else spends the cash.
  const expense = (name: string) => account(name);
  for (let m = new Date(firstMonth); m.toISOString().slice(0, 10) <= t; m.setUTCMonth(m.getUTCMonth() + 1)) {
    const day1 = m.toISOString().slice(0, 10);
    const on = (n: number) => (addDays(day1, n) > t ? day1 : addDays(day1, n));
    createVoucher(sql, ctx, { type: 'expense', date: day1, moneyAccountId: usdCash, amount: $(800), expenseAccountId: expense('Rent'), reference: null, memo: 'Office rent' });
    createVoucher(sql, ctx, { type: 'expense', date: on(1), moneyAccountId: bank, amount: $(2_200_000), expenseAccountId: expense('Salaries & wages'), reference: null, memo: 'Staff salaries' });
    createVoucher(sql, ctx, { type: 'expense', date: on(2), moneyAccountId: iqdCash, amount: $(250_000), expenseAccountId: expense('Electricity & generator'), reference: null, memo: 'Neighbourhood generator' });
    createVoucher(sql, ctx, { type: 'expense', date: on(2), moneyAccountId: iqdCash, amount: $(75_000), expenseAccountId: expense('Internet & phone'), reference: null, memo: null });
  }
  createVoucher(sql, ctx, { type: 'expense', date: addDays(t, -20), moneyAccountId: fib, amount: $(150), expenseAccountId: expense('Marketing & advertising'), reference: null, memo: 'Social media ads' });

  const balanceAt = (accountId: number, date: string) =>
    sql.get<{ s: number | null }>(`SELECT SUM(amount) AS s FROM journal_lines WHERE account_id = ? AND date <= ?`, accountId, date)!.s ?? 0;
  const owed = (supplier: number, asOf: string) =>
    sql.all<{ currency: Currency; total: number }>(
      `SELECT currency, -SUM(amount) AS total FROM journal_lines
        WHERE company_id = ? AND party_id = ? AND date <= ? GROUP BY currency`,
      companyId,
      supplier,
      asOf,
    );
  const wholeDollars = (x: number) => Math.floor(x / 100) * 100;

  // Every week: change surplus dinars into dollars, then pay suppliers from the money on hand.
  for (let date = addDays(first, 6); date <= addDays(t, -3); date = addDays(date, 7)) {
    const dinars = balanceAt(iqdCash, date);
    if (dinars > $(4_000_000)) {
      const sell = Math.floor((dinars - $(2_000_000)) / $(1_000_000)) * $(1_000_000);
      const rate = between(1462, 1468);
      createVoucher(sql, ctx, { type: 'transfer', date, moneyAccountId: iqdCash, amount: sell, toAccountId: usdCash, toAmount: wholeDollars(sell / rate), reference: null, memo: `Exchange shop at ${rate}` });
    }
    for (const s of Object.values(sup)) {
      for (const { currency, total } of owed(s, date)) {
        if (total <= 0) continue;
        const target = Math.round(total * 0.85);
        if (currency === 'USD') {
          let left = wholeDollars(target);
          for (const [acct, reserve] of [[usdCash, $(1500)], [fib, $(200)]] as const) {
            const pay = Math.min(left, wholeDollars(balanceAt(acct, date) - reserve));
            if (pay <= 0) continue;
            createVoucher(sql, ctx, { type: 'payment', date, moneyAccountId: acct, amount: pay, partyId: s, reference: `TRX-${between(100000, 999999)}`, memo: null });
            left -= pay;
          }
        } else if (currency === 'TRY') {
          // Lira bills are paid by dollar transfer.
          const rate = 42.6;
          const usd = wholeDollars(target / rate);
          if (usd > 0 && balanceAt(usdCash, date) - $(1500) >= usd) {
            createVoucher(sql, ctx, { type: 'payment', date, moneyAccountId: usdCash, amount: usd, partyId: s, appliedCurrency: 'TRY', appliedAmount: Math.round(usd * rate), reference: null, memo: `Paid in USD at ${rate}` });
          }
        } else if (currency === 'IQD') {
          const pay = Math.min(Math.floor(target / $(1000)) * $(1000), balanceAt(iqdCash, date) - $(500_000));
          if (pay > 0) createVoucher(sql, ctx, { type: 'payment', date, moneyAccountId: iqdCash, amount: pay, partyId: s, reference: null, memo: null });
        }
      }
    }
  }

  // A cancelled flight: the airline keeps a penalty, the agency keeps its fee.
  const flight = bookings.find((b) => b.p.service === 'flight' && b.date < addDays(t, -20));
  if (flight) {
    refundBooking(sql, ctx, flight.id, {
      date: addDays(flight.date, 3),
      customerAmount: flight.p.price - $(60),
      supplierAmount: flight.p.cost - $(50),
      note: 'Cancelled; airline penalty $50',
    });
    const credit = -(sql.get<{ s: number | null }>(
      `SELECT SUM(amount) AS s FROM journal_lines WHERE party_id = ? AND currency = 'USD'`,
      flight.customer,
    )!.s ?? 0);
    if (credit > 0) {
      createVoucher(sql, ctx, { type: 'payment', date: addDays(flight.date, 4), moneyAccountId: usdCash, amount: credit, partyId: flight.customer, bookingId: flight.id, reference: null, memo: 'Refund handed back' });
    }
  }
  // A booking entered twice by mistake, then voided.
  const original = bookings.find((b) => b.date >= addDays(t, -9) && b.p.service === 'flight');
  if (original) {
    const dupId = createBooking(sql, { companyId, userId: agentId }, {
      date: original.date,
      service: original.p.service,
      customerId: original.customer,
      supplierId: original.p.supplier,
      description: original.p.description,
      passengers: null,
      reference: null,
      travelDate: null,
      returnDate: null,
      price: original.p.price,
      priceCurrency: original.p.priceCurrency,
      cost: original.p.cost,
      costCurrency: original.p.costCurrency,
      agentId: null,
      notes: null,
    });
    voidBooking(sql, ctx, dupId, 'Entered twice');
  }

  const counts = sql.get<{ b: number; v: number }>(
    `SELECT (SELECT COUNT(*) FROM bookings WHERE company_id = ?) AS b, (SELECT COUNT(*) FROM vouchers WHERE company_id = ?) AS v`,
    companyId,
    companyId,
  )!;
  // Visas move on as they would have: handed over after three weeks, approved
  // or submitted in the last few, the newest just received.
  sql.run(
    `UPDATE bookings SET visa_status = CASE
        WHEN date < ? THEN 'delivered'
        WHEN date < ? THEN 'approved'
        WHEN date < ? THEN 'submitted'
        ELSE 'received' END
      WHERE company_id = ? AND service = 'visa'`,
    addDays(t, -21),
    addDays(t, -10),
    addDays(t, -4),
    companyId,
  );
  return { companyId, ownerId, bookings: counts.b, vouchers: counts.v };
}

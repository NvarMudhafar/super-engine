/**
 * The demo agency, made ready for marketing screenshots (website and iPhone):
 *
 *   DATABASE_FILE=/tmp/marketing.db node scripts/marketing-demo.ts
 *
 * On top of the usual demo (npm run seed-demo) it:
 *   - removes every phone number and email, so nothing on screen could be a real person's;
 *   - puts the agency on a paid Pro plan, so no trial banner or prices show;
 *   - dates this month's office expenses on the month's last day (as rent and
 *     salaries usually are), so a month only days old doesn't open with a loss;
 *   - adds three bookings made today, so the newest bookings look like a normal day.
 *
 * Prints, as JSON, the bookings the screenshots open. Never run it against
 * your live database: it is the demo, with its printed password.
 */
import { join, resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { openDatabase } from '../server/db.ts';
import { hashPassword } from '../server/auth.ts';
import { seedDemo } from '../server/demo-seed.ts';
import { bookingDetail, createBooking } from '../server/bookings.ts';
import { createVoucher } from '../server/vouchers.ts';
import { addDays, monthStart, today } from '../server/util.ts';

const file = resolve(process.env.DATABASE_FILE || join(import.meta.dirname, '..', 'data', 'marketing.db'));
if (existsSync(file)) {
  console.error(`${file} already exists: give a new DATABASE_FILE.`);
  process.exit(1);
}
const sql = openDatabase(file);
const { companyId, ownerId } = await seedDemo(sql, hashPassword);
const ctx = { companyId, userId: ownerId };
const t = today();

sql.tx(() => {
  sql.run(`UPDATE companies SET email = NULL, phone = NULL, plan = 'pro', paid_until = ? WHERE id = ?`, addDays(t, 365), companyId);
  sql.run(`UPDATE parties SET phone = NULL, email = NULL WHERE company_id = ?`, companyId);

  const [y, m] = t.split('-').map(Number);
  const monthEnd = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  const expenses = sql.all<{ id: number }>(
    `SELECT id FROM vouchers WHERE company_id = ? AND type = 'expense' AND date >= ? AND date <= ?`,
    companyId,
    monthStart(t),
    t,
  );
  for (const { id } of expenses) {
    sql.run(`UPDATE vouchers SET date = ? WHERE id = ?`, monthEnd, id);
    for (const e of sql.all<{ id: number }>(`SELECT id FROM journal_entries WHERE source_type = 'voucher' AND source_id = ?`, id)) {
      sql.run(`UPDATE journal_entries SET date = ? WHERE id = ?`, monthEnd, e.id);
      sql.run(`UPDATE journal_lines SET date = ? WHERE entry_id = ?`, monthEnd, e.id);
    }
  }
});

const party = (kind: string, prefix: string) =>
  sql.get<{ id: number }>(`SELECT id FROM parties WHERE company_id = ? AND kind = ? AND name LIKE ?`, companyId, kind, `${prefix}%`)!.id;
const usdCash = sql.get<{ id: number }>(`SELECT id FROM accounts WHERE company_id = ? AND name = 'Cash box – USD'`, companyId)!.id;
const booking = (b: {
  service: 'flight' | 'hotel' | 'umrah_hajj';
  customer: string;
  supplier: string;
  description: string;
  passengers: string;
  reference: string;
  travel: string;
  back: string;
  price: number;
  cost: number;
}) =>
  sql.tx(() =>
    createBooking(sql, ctx, {
      date: t,
      service: b.service,
      customerId: party('customer', b.customer),
      supplierId: party('supplier', b.supplier),
      description: b.description,
      passengers: b.passengers,
      reference: b.reference,
      travelDate: addDays(t, Number(b.travel)),
      returnDate: addDays(t, Number(b.back)),
      price: b.price,
      priceCurrency: 'USD',
      cost: b.cost,
      costCurrency: 'USD',
      agentId: ownerId,
      notes: '',
      rates: null,
    }),
  );
const paid = (bookingId: number, customer: string, amount: number) =>
  sql.tx(() =>
    createVoucher(sql, ctx, {
      type: 'receipt',
      date: t,
      moneyAccountId: usdCash,
      amount,
      partyId: party('customer', customer),
      bookingId,
      appliedCurrency: 'USD',
      appliedAmount: null,
      reference: '',
      memo: '',
    }),
  );

const hotel = booking({
  service: 'hotel', customer: 'Shilan', supplier: 'Antalya', description: 'Hotel in Antalya, 4 nights, sea view',
  passengers: 'SHILAN KARIM\nDARA KARIM', reference: 'HB-55812', travel: '16', back: '20', price: 64000, cost: 54000,
});
paid(hotel, 'Shilan', 30000);
booking({
  service: 'umrah_hajj', customer: 'Rebaz', supplier: 'Makkah', description: 'Umrah 7 days, Makkah & Madinah',
  passengers: 'REBAZ OMAR', reference: 'U-30419', travel: '35', back: '42', price: 115000, cost: 99000,
});
const flight = booking({
  service: 'flight', customer: 'Hawre', supplier: 'Erbil Ticketing', description: 'EBL → IST → EBL, Turkish Airlines',
  passengers: 'HAWRE ABDULLAH\nSHNO ABDULLAH', reference: 'K7PQ2M', travel: '14', back: '21', price: 90000, cost: 79000,
});
paid(flight, 'Hawre', 90000);

// The bookings the screenshots open: a flight half paid, a dollar flight not
// paid yet (paid in dinars on screen), and a package for the invoice.
const rows = sql.all<{ id: number; service: string; price_currency: string }>(
  `SELECT id, service, price_currency FROM bookings WHERE company_id = ? AND status = 'active' ORDER BY id DESC`,
  companyId,
);
const paidSoFar = (id: number) => {
  const d = bookingDetail(sql, companyId, id);
  const got = d.vouchers
    .filter((v: any) => v.status === 'active' && v.partyId === d.customer.id && v.appliedCurrency === d.booking.priceCurrency)
    .reduce((s: number, v: any) => s + (v.type === 'receipt' ? 1 : v.type === 'payment' ? -1 : 0) * (v.appliedAmount ?? 0), 0);
  return { got, due: d.booking.price - d.booking.refundedPrice };
};
const flights = rows.filter((r) => r.service === 'flight' && r.price_currency === 'USD');
const partPaid = flights.find((r) => {
  const p = paidSoFar(r.id);
  return p.got > 0 && p.got < p.due;
});
const unpaid = flights.find((r) => paidSoFar(r.id).got === 0);
const invoice = rows.find((r) => r.service === 'package');
console.log(JSON.stringify({ partPaid: partPaid?.id, unpaid: unpaid?.id, invoice: invoice?.id }));

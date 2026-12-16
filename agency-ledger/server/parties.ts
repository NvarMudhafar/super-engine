/**
 * Customers and suppliers, their balances, and their statements.
 *
 * Sign convention for everything this module returns: a positive balance is
 * money owed — for a customer, what they owe you; for a supplier, what you owe
 * them. Negative means the reverse (an advance or credit on account).
 */
import type { Sql } from './db.ts';
import { bookingRef, voucherRef, type Currency, type VoucherType } from '../shared/domain.ts';
import { badRequest, nowIso } from './util.ts';
import { controlAccount, getAccount, getParty, postEntry, systemAccount, type Ctx, type PartyRow } from './ledger.ts';
import { assertEnabled } from './bookings.ts';

export type Balances = Partial<Record<Currency, number>>;

const sign = (kind: 'customer' | 'supplier') => (kind === 'customer' ? 1 : -1);

export function partyBalances(sql: Sql, companyId: number, partyIds?: number[]): Map<number, Balances> {
  const rows = sql.all<{ party_id: number; currency: Currency; total: number; kind: 'customer' | 'supplier' }>(
    `SELECT l.party_id, l.currency, SUM(l.amount) AS total, p.kind
       FROM journal_lines l JOIN parties p ON p.id = l.party_id
      WHERE l.company_id = ? AND l.party_id IS NOT NULL
        ${partyIds ? `AND l.party_id IN (${partyIds.map(() => '?').join(',') || 'NULL'})` : ''}
      GROUP BY l.party_id, l.currency`,
    companyId,
    ...(partyIds ?? []),
  );
  const out = new Map<number, Balances>();
  for (const r of rows) {
    if (r.total === 0) continue;
    const b = out.get(r.party_id) ?? {};
    b[r.currency] = sign(r.kind) * r.total;
    out.set(r.party_id, b);
  }
  return out;
}

export function listParties(
  sql: Sql,
  companyId: number,
  f: { kind: 'customer' | 'supplier'; q?: string; archived?: boolean; withBalance?: boolean; limit?: number },
) {
  const where = ['p.company_id = ?', 'p.kind = ?', 'p.archived = ?'];
  const params: (string | number)[] = [companyId, f.kind, f.archived ? 1 : 0];
  if (f.q) {
    const like = `%${f.q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    where.push(`(p.name LIKE ? ESCAPE '\\' OR p.phone LIKE ? ESCAPE '\\' OR p.email LIKE ? ESCAPE '\\')`);
    params.push(like, like, like);
  }
  const rows = sql.all<PartyRow & { last_activity: string | null }>(
    `SELECT p.*, (SELECT MAX(date) FROM journal_lines l WHERE l.party_id = p.id) AS last_activity
       FROM parties p WHERE ${where.join(' AND ')}
      ORDER BY p.name COLLATE NOCASE LIMIT ?`,
    ...params,
    Math.min(f.limit ?? 1000, 5000),
  );
  const balances = partyBalances(
    sql,
    companyId,
    rows.map((r) => r.id),
  );
  const list = rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    name: r.name,
    category: r.category,
    phone: r.phone,
    email: r.email,
    archived: !!r.archived,
    lastActivity: r.last_activity,
    balances: balances.get(r.id) ?? {},
  }));
  return f.withBalance ? list.filter((p) => Object.keys(p.balances).length > 0) : list;
}

export function partyDetail(sql: Sql, companyId: number, id: number) {
  const p = getParty(sql, companyId, id);
  const stats = sql.get<{ bookings: number; first: string | null; last: string | null }>(
    `SELECT COUNT(*) AS bookings, MIN(date) AS first, MAX(date) AS last FROM bookings b
      WHERE company_id = ? AND status = 'active' AND ${
        p.kind === 'customer'
          ? 'customer_id = ?'
          : 'EXISTS (SELECT 1 FROM booking_items i WHERE i.booking_id = b.id AND i.supplier_id = ?)'
      }`,
    companyId,
    id,
  )!;
  return {
    id: p.id,
    kind: p.kind,
    name: p.name,
    category: p.category,
    phone: p.phone,
    email: p.email,
    notes: p.notes,
    archived: !!p.archived,
    createdAt: p.created_at,
    balances: partyBalances(sql, companyId, [id]).get(id) ?? {},
    bookings: stats.bookings,
    firstBooking: stats.first,
    lastBooking: stats.last,
  };
}

export function createParty(
  sql: Sql,
  companyId: number,
  input: { kind: 'customer' | 'supplier'; name: string; category: string | null; phone: string | null; email: string | null; notes: string | null },
): number {
  const dup = sql.get(
    `SELECT id FROM parties WHERE company_id = ? AND kind = ? AND name = ? COLLATE NOCASE AND archived = 0`,
    companyId,
    input.kind,
    input.name,
  );
  if (dup) throw badRequest(`A ${input.kind} called "${input.name}" already exists.`);
  return sql.run(
    `INSERT INTO parties (company_id, kind, name, category, phone, email, notes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    companyId,
    input.kind,
    input.name,
    input.category,
    input.phone,
    input.email,
    input.notes,
    nowIso(),
  ).id;
}

export function updateParty(
  sql: Sql,
  companyId: number,
  id: number,
  input: Partial<{ name: string; category: string | null; phone: string | null; email: string | null; notes: string | null; archived: boolean }>,
) {
  const p = getParty(sql, companyId, id);
  sql.run(
    `UPDATE parties SET name = ?, category = ?, phone = ?, email = ?, notes = ?, archived = ? WHERE id = ?`,
    input.name ?? p.name,
    input.category !== undefined ? input.category : p.category,
    input.phone !== undefined ? input.phone : p.phone,
    input.email !== undefined ? input.email : p.email,
    input.notes !== undefined ? input.notes : p.notes,
    input.archived !== undefined ? input.archived : !!p.archived,
    id,
  );
}

/**
 * Record what a customer owed or a supplier was owed before you started using
 * the system. A zero balance posts nothing (there is nothing to record) and
 * returns null; the caller still notes it in the activity log.
 */
export function partyOpening(
  sql: Sql,
  ctx: Ctx,
  id: number,
  input: { date: string; currency: Currency; amount: number },
): number | null {
  return sql.tx(() => {
    const p = getParty(sql, ctx.companyId, id);
    assertEnabled(sql, ctx.companyId, input.currency);
    if (input.amount === 0) return null;
    const ledgerAmount = sign(p.kind) * input.amount;
    return postEntry(sql, ctx, {
      date: input.date,
      kind: 'opening',
      memo: `Opening balance · ${p.name}`,
      lines: [
        { accountId: controlAccount(sql, ctx.companyId, p), partyId: p.id, currency: input.currency, amount: ledgerAmount },
        { accountId: systemAccount(sql, ctx.companyId, 'opening'), currency: input.currency, amount: -ledgerAmount },
      ],
    });
  });
}

/** Opening balance of a cash box, bank account or wallet. Zero posts nothing and returns null, as for parties. */
export function accountOpening(sql: Sql, ctx: Ctx, id: number, input: { date: string; amount: number }): number | null {
  return sql.tx(() => {
    const a = getAccount(sql, ctx.companyId, id);
    if (a.role !== 'money') throw badRequest('Opening balances here are for cash, bank and wallet accounts.');
    if (input.amount === 0) return null;
    return postEntry(sql, ctx, {
      date: input.date,
      kind: 'opening',
      memo: `Opening balance · ${a.name}`,
      lines: [
        { accountId: a.id, currency: a.currency!, amount: input.amount },
        { accountId: systemAccount(sql, ctx.companyId, 'opening'), currency: a.currency!, amount: -input.amount },
      ],
    });
  });
}

/* ----------------------------------------------------------- statements */

interface LedgerLine {
  id: number;
  date: string;
  entry_id: number;
  entry_number: number;
  kind: string;
  memo: string | null;
  line_memo: string | null;
  currency: Currency;
  amount: number;
  source_type: string | null;
  booking_number: number | null;
  booking_id: number | null;
  voucher_type: VoucherType | null;
  voucher_number: number | null;
  voucher_id: number | null;
  reverses_id: number | null;
}

const LINE_SELECT = `
  SELECT l.id, l.date, l.entry_id, e.number AS entry_number, e.kind, e.memo, l.memo AS line_memo,
         l.currency, l.amount, e.source_type, e.reverses_id,
         b.number AS booking_number, b.id AS booking_id,
         v.type AS voucher_type, v.number AS voucher_number, v.id AS voucher_id
    FROM journal_lines l
    JOIN journal_entries e ON e.id = l.entry_id
    LEFT JOIN bookings b ON e.source_type = 'booking' AND b.id = e.source_id
    LEFT JOIN vouchers v ON e.source_type = 'voucher' AND v.id = e.source_id`;

function docRef(l: LedgerLine): { ref: string; link: string | null } {
  if (l.booking_number != null) return { ref: bookingRef(l.booking_number), link: `/bookings/${l.booking_id}` };
  if (l.voucher_type && l.voucher_number != null) {
    return { ref: voucherRef(l.voucher_type, l.voucher_number), link: `/cash/vouchers/${l.voucher_id}` };
  }
  return { ref: `J-${l.entry_number}`, link: null };
}

export interface StatementSection {
  currency: Currency;
  opening: number;
  closing: number;
  increase: number;
  decrease: number;
  lines: {
    date: string;
    ref: string;
    link: string | null;
    kind: string;
    description: string;
    increase: number;
    decrease: number;
    balance: number;
  }[];
}

/**
 * Lines grouped per currency with opening and running balances. `flip` turns
 * the ledger's debit-positive amounts into "owed" amounts for suppliers.
 */
function buildSections(openings: { currency: Currency; total: number }[], lines: LedgerLine[], flip: number) {
  const currencies = new Set<Currency>([...openings.map((o) => o.currency), ...lines.map((l) => l.currency)]);
  const sections: StatementSection[] = [];
  for (const cur of currencies) {
    const opening = flip * (openings.find((o) => o.currency === cur)?.total ?? 0);
    let balance = opening;
    let increase = 0;
    let decrease = 0;
    const rows = lines
      .filter((l) => l.currency === cur)
      .map((l) => {
        const amt = flip * l.amount;
        balance += amt;
        if (amt > 0) increase += amt;
        else decrease -= amt;
        return {
          date: l.date,
          ...docRef(l),
          kind: l.kind,
          description: [l.memo, l.line_memo].filter(Boolean).join(' · '),
          increase: amt > 0 ? amt : 0,
          decrease: amt < 0 ? -amt : 0,
          balance,
        };
      });
    if (rows.length === 0 && opening === 0) continue;
    sections.push({ currency: cur, opening, closing: balance, increase, decrease, lines: rows });
  }
  return sections.sort((a, b) => a.currency.localeCompare(b.currency));
}

export function partyStatement(sql: Sql, companyId: number, id: number, from: string, to: string) {
  const p = getParty(sql, companyId, id);
  const openings = sql.all<{ currency: Currency; total: number }>(
    `SELECT currency, SUM(amount) AS total FROM journal_lines
      WHERE company_id = ? AND party_id = ? AND date < ? GROUP BY currency`,
    companyId,
    id,
    from,
  );
  const lines = sql.all<LedgerLine>(
    `${LINE_SELECT} WHERE l.company_id = ? AND l.party_id = ? AND l.date >= ? AND l.date <= ?
     ORDER BY l.date, l.entry_id, l.id`,
    companyId,
    id,
    from,
    to,
  );
  return {
    party: { id: p.id, name: p.name, kind: p.kind, phone: p.phone, email: p.email },
    from,
    to,
    sections: buildSections(openings, lines, sign(p.kind)),
  };
}

/** Movements of one account (usually a cash box or bank) with running balances. */
export function accountLedger(sql: Sql, companyId: number, id: number, from: string, to: string) {
  const a = getAccount(sql, companyId, id);
  const openings = sql.all<{ currency: Currency; total: number }>(
    `SELECT currency, SUM(amount) AS total FROM journal_lines
      WHERE company_id = ? AND account_id = ? AND date < ? GROUP BY currency`,
    companyId,
    id,
    from,
  );
  const lines = sql.all<LedgerLine>(
    `${LINE_SELECT} WHERE l.company_id = ? AND l.account_id = ? AND l.date >= ? AND l.date <= ?
     ORDER BY l.date, l.entry_id, l.id`,
    companyId,
    id,
    from,
    to,
  );
  // Credit-normal accounts (income, liabilities, equity) read naturally with the sign flipped.
  const flip = a.type === 'asset' || a.type === 'expense' ? 1 : -1;
  return {
    account: { id: a.id, code: a.code, name: a.name, type: a.type, role: a.role, currency: a.currency },
    from,
    to,
    sections: buildSections(openings, lines, flip),
  };
}

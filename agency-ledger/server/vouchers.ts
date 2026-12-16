/**
 * Vouchers: money moving through a cash box, bank account or wallet.
 *
 *   receipt   money in from a customer (or a supplier refunding you)
 *   payment   money out to a supplier (or a customer you are refunding)
 *   expense   money out for running the office
 *   transfer  money between two of your own accounts, including currency exchange
 *
 * A receipt or payment can settle a balance in a different currency from the
 * money that changed hands — the everyday case of a customer paying dinars
 * against a dollar ticket. The difference between the agreed rate and the
 * day's rate lands in the Currency exchange account.
 */
import type { Sql } from './db.ts';
import { VOUCHER_LABELS, voucherRef, type Currency, type VoucherType } from '../shared/domain.ts';
import { badRequest, notFound } from './util.ts';
import {
  controlAccount,
  getAccount,
  getParty,
  postEntry,
  reverseEntry,
  systemAccount,
  type Ctx,
  type LineInput,
} from './ledger.ts';
import { assertEnabled, getBooking } from './bookings.ts';
import type { VoucherInput } from './schemas.ts';
import { nowIso } from './util.ts';

interface VoucherRow {
  id: number;
  type: VoucherType;
  number: number;
  status: 'active' | 'void';
  entry_id: number | null;
}

export function createVoucher(sql: Sql, ctx: Ctx, input: VoucherInput): number {
  return sql.tx(() => {
    const money = getAccount(sql, ctx.companyId, input.moneyAccountId);
    if (money.role !== 'money') throw badRequest('Choose a cash box, bank account or wallet.');
    const cur = money.currency!;
    const fx = () => systemAccount(sql, ctx.companyId, 'fx');
    const lines: LineInput[] = [];
    let memo: string;
    let partyId: number | null = null;
    let appliedCurrency: Currency | null = null;
    let appliedAmount: number | null = null;
    let counterAccountId: number | null = null;
    let counterAmount: number | null = null;
    let bookingId: number | null = null;

    switch (input.type) {
      case 'receipt':
      case 'payment': {
        const party = getParty(sql, ctx.companyId, input.partyId);
        partyId = party.id;
        appliedCurrency = input.appliedCurrency ?? cur;
        assertEnabled(sql, ctx.companyId, appliedCurrency);
        if (appliedCurrency === cur) {
          if (input.appliedAmount != null && input.appliedAmount !== input.amount) {
            throw badRequest('In the same currency, the amount settled must equal the amount paid.');
          }
          appliedAmount = input.amount;
        } else {
          if (!input.appliedAmount) throw badRequest(`Enter how much of the ${appliedCurrency} balance this settles.`);
          appliedAmount = input.appliedAmount;
        }
        if (input.bookingId) {
          const b = getBooking(sql, ctx.companyId, input.bookingId);
          const suppliers = sql.all<{ id: number }>(`SELECT supplier_id AS id FROM booking_items WHERE booking_id = ?`, b.id).map((r) => r.id);
          if (b.customer_id !== party.id && !suppliers.includes(party.id)) {
            throw badRequest('That booking belongs to a different customer or supplier.');
          }
          bookingId = b.id;
        }
        const control = controlAccount(sql, ctx.companyId, party);
        const sign = input.type === 'receipt' ? 1 : -1;
        lines.push(
          { accountId: money.id, currency: cur, amount: sign * input.amount },
          { accountId: control, partyId: party.id, currency: appliedCurrency, amount: -sign * appliedAmount },
        );
        if (appliedCurrency !== cur) {
          lines.push(
            { accountId: fx(), currency: cur, amount: -sign * input.amount },
            { accountId: fx(), currency: appliedCurrency, amount: sign * appliedAmount },
          );
        }
        memo = input.type === 'receipt' ? `Received from ${party.name}` : `Paid to ${party.name}`;
        break;
      }
      case 'expense': {
        const exp = getAccount(sql, ctx.companyId, input.expenseAccountId);
        if (exp.role !== 'expense') throw badRequest('Choose an expense category.');
        counterAccountId = exp.id;
        lines.push(
          { accountId: exp.id, currency: cur, amount: input.amount },
          { accountId: money.id, currency: cur, amount: -input.amount },
        );
        memo = exp.name;
        break;
      }
      case 'transfer': {
        const to = getAccount(sql, ctx.companyId, input.toAccountId);
        if (to.role !== 'money') throw badRequest('Choose the cash box, bank account or wallet receiving the money.');
        if (to.id === money.id) throw badRequest('Choose two different accounts.');
        const toCur = to.currency!;
        if (toCur === cur) {
          if (input.toAmount != null && input.toAmount !== input.amount) {
            throw badRequest('Both accounts hold the same currency, so the amounts must match.');
          }
          counterAmount = input.amount;
        } else {
          if (!input.toAmount) throw badRequest(`Enter how much ${toCur} arrived.`);
          counterAmount = input.toAmount;
        }
        counterAccountId = to.id;
        lines.push(
          { accountId: money.id, currency: cur, amount: -input.amount },
          { accountId: to.id, currency: toCur, amount: counterAmount },
        );
        if (toCur !== cur) {
          lines.push(
            { accountId: fx(), currency: cur, amount: input.amount },
            { accountId: fx(), currency: toCur, amount: -counterAmount },
          );
        }
        memo = `${money.name} → ${to.name}`;
        break;
      }
    }

    const number = sql.next(ctx.companyId, `voucher:${input.type}`);
    const { id } = sql.run(
      `INSERT INTO vouchers
         (company_id, type, number, date, money_account_id, amount, party_id, applied_currency, applied_amount,
          counter_account_id, counter_amount, booking_id, reference, memo, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ctx.companyId,
      input.type,
      number,
      input.date,
      money.id,
      input.amount,
      partyId,
      appliedCurrency,
      appliedAmount,
      counterAccountId,
      counterAmount,
      bookingId,
      input.reference,
      input.memo,
      ctx.userId,
      nowIso(),
    );
    const entryId = postEntry(sql, ctx, {
      date: input.date,
      kind: input.type,
      sourceType: 'voucher',
      sourceId: id,
      memo: [voucherRef(input.type, number), memo, input.memo].filter(Boolean).join(' · '),
      lines,
    });
    sql.run(`UPDATE vouchers SET entry_id = ? WHERE id = ?`, entryId, id);
    return id;
  });
}

export function voidVoucher(sql: Sql, ctx: Ctx, id: number, reason: string) {
  sql.tx(() => {
    const v = sql.get<VoucherRow>(`SELECT * FROM vouchers WHERE id = ? AND company_id = ?`, id, ctx.companyId);
    if (!v) throw notFound('Voucher not found.');
    if (v.status === 'void') throw badRequest('This voucher is already void.');
    if (v.entry_id) reverseEntry(sql, ctx, v.entry_id, `${voucherRef(v.type, v.number)} voided: ${reason}`);
    sql.run(`UPDATE vouchers SET status = 'void', void_reason = ? WHERE id = ?`, reason, id);
  });
}

const VOUCHER_SELECT = `
  SELECT v.id, v.type, v.number, v.date, v.status, v.void_reason AS voidReason,
         v.money_account_id AS moneyAccountId, m.name AS moneyAccountName, m.currency,
         v.amount, v.party_id AS partyId, p.name AS partyName, p.kind AS partyKind,
         v.applied_currency AS appliedCurrency, v.applied_amount AS appliedAmount,
         v.counter_account_id AS counterAccountId, ca.name AS counterAccountName, ca.currency AS counterCurrency,
         v.counter_amount AS counterAmount, v.booking_id AS bookingId, b.number AS bookingNumber,
         v.reference, v.memo, u.name AS createdBy, v.created_at AS createdAt
    FROM vouchers v
    JOIN accounts m ON m.id = v.money_account_id
    LEFT JOIN accounts ca ON ca.id = v.counter_account_id
    LEFT JOIN parties p ON p.id = v.party_id
    LEFT JOIN bookings b ON b.id = v.booking_id
    LEFT JOIN users u ON u.id = v.created_by`;

export interface VoucherFilters {
  type?: VoucherType;
  from?: string;
  to?: string;
  accountId?: number;
  partyId?: number;
  /** Only what this user recorded. */
  createdBy?: number;
  status?: 'active' | 'void' | 'all';
  limit?: number;
  offset?: number;
}

export function listVouchers(sql: Sql, companyId: number, f: VoucherFilters) {
  const where = ['v.company_id = ?'];
  const params: (string | number)[] = [companyId];
  if (f.type) (where.push('v.type = ?'), params.push(f.type));
  if (f.from) (where.push('v.date >= ?'), params.push(f.from));
  if (f.to) (where.push('v.date <= ?'), params.push(f.to));
  if (f.accountId) (where.push('(v.money_account_id = ? OR v.counter_account_id = ?)'), params.push(f.accountId, f.accountId));
  if (f.partyId) (where.push('v.party_id = ?'), params.push(f.partyId));
  if (f.createdBy) (where.push('v.created_by = ?'), params.push(f.createdBy));
  const status = f.status ?? 'all';
  if (status !== 'all') (where.push('v.status = ?'), params.push(status));
  const rows = sql.all(
    `${VOUCHER_SELECT} WHERE ${where.join(' AND ')} ORDER BY v.date DESC, v.id DESC LIMIT ? OFFSET ?`,
    ...params,
    Math.min(f.limit ?? 100, 500),
    f.offset ?? 0,
  );
  const { n } = sql.get<{ n: number }>(`SELECT COUNT(*) AS n FROM vouchers v WHERE ${where.join(' AND ')}`, ...params)!;
  return { rows, count: n };
}

export function voucherDetail(sql: Sql, companyId: number, id: number) {
  const v = sql.get<Record<string, unknown> & { type: VoucherType }>(
    `${VOUCHER_SELECT} WHERE v.id = ? AND v.company_id = ?`,
    id,
    companyId,
  );
  if (!v) throw notFound('Voucher not found.');
  const lines = sql.all(
    `SELECT l.entry_id AS entryId, a.code, a.name AS account, p.name AS party, l.currency, l.amount, l.base_amount AS baseAmount
       FROM journal_lines l
       JOIN journal_entries e ON e.id = l.entry_id
       JOIN accounts a ON a.id = l.account_id
       LEFT JOIN parties p ON p.id = l.party_id
      WHERE e.company_id = ? AND e.source_type = 'voucher' AND e.source_id = ?
      ORDER BY l.entry_id, l.id`,
    companyId,
    id,
  );
  return { voucher: { ...v, label: VOUCHER_LABELS[v.type] }, lines };
}

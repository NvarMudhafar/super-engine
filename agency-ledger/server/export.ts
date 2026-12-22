/**
 * An agency's data, whole, for "Export to Excel". Each dataset is a list of
 * plain rows; the web app turns them into CSV with headers in the reader's
 * language. Amounts are hundredths, as everywhere else.
 *
 * Only for people who can see the books (finance.view); the journal also
 * needs the Pro plan, like the journal itself.
 */
import type { Sql } from './db.ts';
import { partyBalances } from './parties.ts';

export const EXPORTS = ['bookings', 'customers', 'suppliers', 'money', 'journal'] as const;
export type ExportName = (typeof EXPORTS)[number];

export function exportRows(sql: Sql, companyId: number, name: ExportName): unknown[] {
  switch (name) {
    case 'bookings':
      return sql.all(
        // A row for each thing sold: items can be in different currencies.
        `SELECT b.number, b.date, b.status, b.void_reason AS voidReason, i.service, i.description, i.passengers,
                i.reference, i.travel_date AS travelDate, i.return_date AS returnDate,
                c.name AS customer, s.name AS supplier, u.name AS soldBy, i.quantity,
                i.price, i.price_currency AS priceCurrency, i.refunded_price AS refundedPrice,
                i.cost, i.cost_currency AS costCurrency, i.refunded_cost AS refundedCost,
                CASE WHEN b.status = 'void' THEN 0
                     ELSE (i.price_base - i.refunded_price_base) - (i.cost_base - i.refunded_cost_base) END AS profitBase,
                b.notes
           FROM bookings b
           JOIN booking_items i ON i.booking_id = b.id
           JOIN parties c ON c.id = b.customer_id
           LEFT JOIN parties s ON s.id = i.supplier_id
           LEFT JOIN users u ON u.id = b.agent_id
          WHERE b.company_id = ?
          ORDER BY b.number, i.position, i.id`,
        companyId,
      );

    case 'customers':
    case 'suppliers': {
      const rows = sql.all<{ id: number; name: string; category: string | null; phone: string | null; email: string | null; notes: string | null; archived: number; createdAt: string }>(
        `SELECT id, name, category, phone, email, notes, archived, created_at AS createdAt
           FROM parties WHERE company_id = ? AND kind = ? ORDER BY name COLLATE NOCASE`,
        companyId,
        name === 'customers' ? 'customer' : 'supplier',
      );
      const balances = partyBalances(sql, companyId, rows.map((r) => r.id));
      return rows.map(({ id, archived, ...r }) => ({ ...r, archived: !!archived, balances: balances.get(id) ?? {} }));
    }

    case 'money':
      return sql.all(
        `SELECT v.type, v.number, v.date, v.status, v.void_reason AS voidReason,
                p.name AS party, a.name AS account, a.currency, v.amount,
                v.applied_currency AS appliedCurrency, v.applied_amount AS appliedAmount,
                ca.name AS counterAccount, ca.currency AS counterCurrency, v.counter_amount AS counterAmount,
                b.number AS bookingNumber, v.reference, v.memo, u.name AS recordedBy
           FROM vouchers v
           JOIN accounts a ON a.id = v.money_account_id
           LEFT JOIN parties p ON p.id = v.party_id
           LEFT JOIN accounts ca ON ca.id = v.counter_account_id
           LEFT JOIN bookings b ON b.id = v.booking_id
           LEFT JOIN users u ON u.id = v.created_by
          WHERE v.company_id = ?
          ORDER BY v.date, v.id`,
        companyId,
      );

    case 'journal':
      return sql.all(
        `SELECT e.number, e.date, e.kind, e.memo AS entryMemo, a.code AS accountCode, a.name AS account,
                p.name AS party, l.currency, l.amount, l.base_amount AS baseAmount, l.memo
           FROM journal_lines l
           JOIN journal_entries e ON e.id = l.entry_id
           JOIN accounts a ON a.id = l.account_id
           LEFT JOIN parties p ON p.id = l.party_id
          WHERE l.company_id = ?
          ORDER BY e.date, e.number, l.id`,
        companyId,
      );
  }
}

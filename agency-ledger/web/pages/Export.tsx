/**
 * Settings → Export to Excel: the agency's books as CSV files, for the owner
 * and the accountant. Headers follow the reader's language; amounts are plain
 * numbers with the currency in the next column.
 */
import { useState } from 'react';
import { bookingRef, CUSTOMER_CATEGORIES, serviceLabel, VOUCHER_LABELS, voucherRef, type Currency, type VoucherType } from '../../shared/domain.ts';
import { get } from '../lib/api.ts';
import { csvAmount, saveFile, toCsv, type Column } from '../lib/csv.ts';
import { accountName, memoText } from '../lib/labels.ts';
import { useSession, useToast } from '../lib/session.tsx';
import { t } from '../lib/i18n.tsx';
import { Card, ErrorNote, Icon } from '../components/ui.tsx';
import { ENTRY_KINDS } from './Journal.tsx';

type Name = 'bookings' | 'customers' | 'suppliers' | 'money' | 'journal';

interface Export<R> {
  rows: R[];
  baseCurrency: Currency;
  currencies: Currency[];
}

interface BookingRow {
  number: number;
  date: string;
  status: 'active' | 'void';
  voidReason: string | null;
  service: string;
  description: string | null;
  passengers: string | null;
  reference: string | null;
  travelDate: string | null;
  returnDate: string | null;
  customer: string;
  supplier: string | null;
  soldBy: string | null;
  quantity: number;
  price: number;
  priceCurrency: Currency;
  refundedPrice: number;
  cost: number;
  costCurrency: Currency;
  refundedCost: number;
  profitBase: number;
  notes: string | null;
}

interface PartyRow {
  name: string;
  category: string | null;
  phone: string | null;
  email: string | null;
  notes: string | null;
  archived: boolean;
  balances: Partial<Record<Currency, number>>;
}

interface MoneyRow {
  type: VoucherType;
  number: number;
  date: string;
  status: 'active' | 'void';
  voidReason: string | null;
  party: string | null;
  account: string;
  currency: Currency;
  amount: number;
  appliedCurrency: Currency | null;
  appliedAmount: number | null;
  counterAccount: string | null;
  counterCurrency: Currency | null;
  counterAmount: number | null;
  bookingNumber: number | null;
  reference: string | null;
  memo: string | null;
  recordedBy: string | null;
}

interface JournalRow {
  number: number;
  date: string;
  kind: string;
  entryMemo: string | null;
  accountCode: string;
  account: string;
  party: string | null;
  currency: Currency;
  amount: number;
  baseAmount: number;
  memo: string | null;
}

const status = (s: 'active' | 'void') => (s === 'void' ? t('Deleted') : t('Active'));

function bookingColumns(base: Currency): Column<BookingRow>[] {
  return [
    { label: t('Booking'), value: (r) => bookingRef(r.number) },
    { label: t('Date'), value: (r) => r.date },
    { label: t('Status'), value: (r) => status(r.status) },
    { label: t('Service'), value: (r) => t(serviceLabel(r.service)) },
    { label: t('Description'), value: (r) => r.description, typed: true },
    { label: t('Customer'), value: (r) => r.customer, typed: true },
    { label: t('Passengers'), value: (r) => (r.passengers ?? '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean).join('; '), typed: true },
    { label: t('Reference'), value: (r) => r.reference, typed: true },
    { label: t('Travel date'), value: (r) => r.travelDate },
    { label: t('Return date'), value: (r) => r.returnDate },
    { label: t('Supplier'), value: (r) => r.supplier, typed: true },
    { label: t('Sold by'), value: (r) => r.soldBy, typed: true },
    { label: t('Quantity'), value: (r) => r.quantity },
    { label: t('Price'), value: (r) => csvAmount(r.price, r.priceCurrency) },
    { label: t('Price currency'), value: (r) => r.priceCurrency },
    { label: t('Refunded to the customer'), value: (r) => csvAmount(r.refundedPrice, r.priceCurrency) },
    { label: t('Cost'), value: (r) => csvAmount(r.cost, r.costCurrency) },
    { label: t('Cost currency'), value: (r) => r.costCurrency },
    { label: t('Refunded by the supplier'), value: (r) => csvAmount(r.refundedCost, r.costCurrency) },
    { label: t('Profit ({currency})', { currency: base }), value: (r) => csvAmount(r.profitBase, base) },
    { label: t('Notes'), value: (r) => r.notes, typed: true },
    { label: t('Reason'), value: (r) => r.voidReason, typed: true },
  ];
}

function partyColumns(kind: 'customer' | 'supplier', currencies: Currency[]): Column<PartyRow>[] {
  return [
    { label: t('Name'), value: (r) => r.name, typed: true },
    ...(kind === 'customer'
      ? [{ label: t('Type'), value: (r: PartyRow) => t(CUSTOMER_CATEGORIES.find((c) => c.key === r.category)?.label ?? '') || '' }]
      : []),
    { label: t('Phone'), value: (r) => r.phone, typed: true },
    { label: t('Email'), value: (r) => r.email, typed: true },
    ...currencies.map((cur) => ({
      label: kind === 'customer' ? t('Owes you ({currency})', { currency: cur }) : t('You owe ({currency})', { currency: cur }),
      value: (r: PartyRow) => csvAmount(r.balances[cur] ?? 0, cur),
    })),
    { label: t('Notes'), value: (r) => r.notes, typed: true },
    { label: t('Archived'), value: (r) => (r.archived ? t('Archived') : '') },
  ];
}

const moneyColumns: () => Column<MoneyRow>[] = () => [
  { label: t('Number'), value: (r) => voucherRef(r.type, r.number) },
  { label: t('Date'), value: (r) => r.date },
  { label: t('Type'), value: (r) => t(VOUCHER_LABELS[r.type]) },
  { label: t('Status'), value: (r) => status(r.status) },
  { label: t('Customer or supplier'), value: (r) => r.party, typed: true },
  { label: t('Account'), value: (r) => accountName(r.account), typed: true },
  { label: t('Amount'), value: (r) => csvAmount(r.amount, r.currency) },
  { label: t('Currency'), value: (r) => r.currency },
  { label: t('Pays off'), value: (r) => (r.appliedCurrency && r.appliedCurrency !== r.currency ? csvAmount(r.appliedAmount, r.appliedCurrency) : '') },
  { label: t('Pays off currency'), value: (r) => (r.appliedCurrency && r.appliedCurrency !== r.currency ? r.appliedCurrency : '') },
  { label: t('Expense type or destination'), value: (r) => (r.counterAccount ? accountName(r.counterAccount) : ''), typed: true },
  { label: t('Amount arriving'), value: (r) => (r.type === 'transfer' ? csvAmount(r.counterAmount, r.counterCurrency) : '') },
  { label: t('Currency arriving'), value: (r) => (r.type === 'transfer' ? r.counterCurrency : '') },
  { label: t('Booking'), value: (r) => (r.bookingNumber ? bookingRef(r.bookingNumber) : '') },
  { label: t('Reference'), value: (r) => r.reference, typed: true },
  { label: t('Note'), value: (r) => memoText(r.memo), typed: true },
  { label: t('Recorded by'), value: (r) => r.recordedBy, typed: true },
  { label: t('Reason'), value: (r) => r.voidReason, typed: true },
];

function journalColumns(base: Currency): Column<JournalRow>[] {
  return [
    { label: t('Entry'), value: (r) => r.number },
    { label: t('Date'), value: (r) => r.date },
    { label: t('Kind'), value: (r) => t(ENTRY_KINDS[r.kind] ?? r.kind) },
    { label: t('Memo'), value: (r) => memoText(r.entryMemo), typed: true },
    { label: t('Code'), value: (r) => r.accountCode },
    { label: t('Account'), value: (r) => accountName(r.account), typed: true },
    { label: t('Customer or supplier'), value: (r) => r.party, typed: true },
    { label: t('Currency'), value: (r) => r.currency },
    { label: t('Debit'), value: (r) => (r.amount > 0 ? csvAmount(r.amount, r.currency) : '') },
    { label: t('Credit'), value: (r) => (r.amount < 0 ? csvAmount(-r.amount, r.currency) : '') },
    { label: t('Debit ({currency})', { currency: base }), value: (r) => (r.baseAmount > 0 ? csvAmount(r.baseAmount, base) : '') },
    { label: t('Credit ({currency})', { currency: base }), value: (r) => (r.baseAmount < 0 ? csvAmount(-r.baseAmount, base) : '') },
    { label: t('Note'), value: (r) => memoText(r.memo), typed: true },
  ];
}

async function buildCsv(name: Name): Promise<string> {
  switch (name) {
    case 'bookings': {
      const d = await get<Export<BookingRow>>('/export/bookings');
      return toCsv(bookingColumns(d.baseCurrency), d.rows);
    }
    case 'customers':
    case 'suppliers': {
      const d = await get<Export<PartyRow>>(`/export/${name}`);
      // Every currency the agency uses, plus any an old balance is still in.
      const used = new Set<Currency>(d.currencies);
      for (const r of d.rows) for (const cur of Object.keys(r.balances) as Currency[]) used.add(cur);
      return toCsv(partyColumns(name === 'customers' ? 'customer' : 'supplier', [...used]), d.rows);
    }
    case 'money': {
      const d = await get<Export<MoneyRow>>('/export/money');
      return toCsv(moneyColumns(), d.rows);
    }
    case 'journal': {
      const d = await get<Export<JournalRow>>('/export/journal');
      return toCsv(journalColumns(d.baseCurrency), d.rows);
    }
  }
}

export function ExportSettings() {
  const { me, pro } = useSession();
  const toast = useToast();
  const [busy, setBusy] = useState<Name | null>(null);
  const [error, setError] = useState<string>();

  const files: { name: Name; title: string; about: string }[] = [
    { name: 'bookings', title: t('Bookings'), about: t('Every booking, with price, cost and profit.') },
    { name: 'customers', title: t('Customers'), about: t('Names, phone numbers and what each one owes you.') },
    { name: 'suppliers', title: t('Suppliers'), about: t('Names, phone numbers and what you owe each one.') },
    { name: 'money', title: t('Money in and out'), about: t('Every payment received or made, expense and transfer.') },
    ...(pro ? [{ name: 'journal' as const, title: t('Journal'), about: t('Every accounting entry, line by line, for your accountant.') }] : []),
  ];

  const download = async (name: Name) => {
    if (busy) return;
    setBusy(name);
    setError(undefined);
    try {
      const outcome = await saveFile(`${name}-${me.today}.csv`, await buildCsv(name));
      if (outcome === 'saved') toast(t('{file} saved', { file: `${name}-${me.today}.csv` }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card title={t('Export to Excel')} flush>
      <p className="muted" style={{ margin: '0 16px 12px' }}>
        {t('Download your books as CSV files. They open in Excel, Google Sheets or Numbers. Amounts are plain numbers, with the currency in the next column.')}
      </p>
      {error && (
        <div style={{ margin: '0 16px 12px' }}>
          <ErrorNote error={error} />
        </div>
      )}
      <div className="list">
        {files.map((f) => (
          <div key={f.name} className="list-item export-item">
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="cell-main">{f.title}</div>
              <div className="cell-sub">{f.about}</div>
            </div>
            <button className="btn sm" onClick={() => void download(f.name)} disabled={busy !== null}>
              <Icon name="download" size={16} /> {busy === f.name ? t('Preparing…') : t('Download CSV')}
            </button>
          </div>
        ))}
      </div>
    </Card>
  );
}

import { PRINT_VERB } from '../lib/env.ts';
import { useState } from 'react';
import { MONEY_KINDS, VOUCHER_LABELS, voucherRef, type Currency, type VoucherType } from '../../shared/domain.ts';
import { qs, useQuery } from '../lib/api.ts';
import { date, dateTime, money, monthStartIso } from '../lib/format.ts';
import { Link, PrintLink, navigate, setQuery, useLocation } from '../lib/router.tsx';
import { useSession, useToast } from '../lib/session.tsx';
import type { Account, StatementSection, Voucher } from '../lib/types.ts';
import { OpeningBalanceForm, VoidForm, VoucherForm } from '../components/forms.tsx';
import { Badge, Card, DateRange, Empty, ErrorNote, Icon, Loading, Page } from '../components/ui.tsx';

export function CashPage() {
  const { me, can } = useSession();
  const { query } = useLocation();
  const finance = can('finance.view');
  const from = query.get('from') ?? monthStartIso(me.today);
  const to = query.get('to') ?? me.today;
  const type = (query.get('type') ?? '') as VoucherType | '';
  const [form, setForm] = useState<VoucherType | null>(null);
  const accounts = useQuery<{ accounts: Account[] }>(finance ? '/accounts' : null);
  const vouchers = useQuery<{ rows: Voucher[]; count: number }>(`/vouchers${qs({ from, to, type, limit: 300 })}`);
  const money_ = (accounts.data?.accounts ?? []).filter((a) => a.role === 'money' && !a.archived);
  const totalBase = money_.reduce((s, a) => s + (a.baseValue ?? 0), 0);

  const reload = () => {
    accounts.reload();
    vouchers.reload();
  };

  return (
    <Page
      title={finance ? 'Cash & bank' : 'Your payments'}
      sub={finance ? 'Cash boxes, bank accounts and wallets, and every movement of money.' : 'Customer payments you recorded yourself.'}
      actions={
        <>
          {can('receipts.write') && (
            <button className="btn primary" onClick={() => setForm('receipt')}>
              Customer paid
            </button>
          )}
          {can('cash.write') && (
            <>
              <button className="btn" onClick={() => setForm('payment')}>
                Pay a supplier
              </button>
              <button className="btn" onClick={() => setForm('expense')}>
                Pay an expense
              </button>
              <button className="btn" onClick={() => setForm('transfer')}>
                <Icon name="swap" size={16} /> Exchange or move money
              </button>
            </>
          )}
        </>
      }
    >
      {finance && (
        <>
          <div className="kpis">
            {money_.map((a) => (
              <a
                key={a.id}
                href={`/cash/accounts/${a.id}`}
                className="card stat"
                style={{ color: 'inherit', textDecoration: 'none' }}
                onClick={(e) => {
                  e.preventDefault();
                  navigate(`/cash/accounts/${a.id}`);
                }}
              >
                <div className="stat-label">{a.name}</div>
                <div className={`stat-value ${(a.balances?.[a.currency!] ?? 0) < 0 ? 'neg' : ''}`}>
                  {money(a.balances?.[a.currency!] ?? 0, a.currency!)}
                </div>
                <div className="stat-sub">{MONEY_KINDS.find((k) => k.key === a.moneyKind)?.label ?? ''}</div>
              </a>
            ))}
          </div>
          {money_.length > 1 && (
            <p className="muted" style={{ marginTop: -6, marginBottom: 16 }}>
              Altogether <strong className="num">{money(totalBase, me.company.baseCurrency)}</strong> at today's rates.{' '}
              {can('settings.manage') && <Link to="/settings?tab=accounts">Add a bank account or wallet</Link>}
            </p>
          )}
        </>
      )}

      <div className="filters">
        <DateRange today={me.today} value={{ from, to }} onChange={(r) => setQuery({ from: r.from, to: r.to })} />
        {finance && (
          <div className="field">
            <label htmlFor="v-type">Type</label>
            <select id="v-type" className="select" value={type} onChange={(e) => setQuery({ type: e.target.value || null })}>
              <option value="">Everything</option>
              {(Object.keys(VOUCHER_LABELS) as VoucherType[]).map((t) => (
                <option key={t} value={t}>
                  {VOUCHER_LABELS[t]}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      <ErrorNote error={vouchers.error} />
      <Card flush>
        {!vouchers.data ? (
          <Loading />
        ) : vouchers.data.rows.length === 0 ? (
          <Empty title="No money movements in this period" />
        ) : (
          <div className="table-wrap" style={{ opacity: vouchers.loading ? 0.6 : 1 }}>
            <VoucherTable rows={vouchers.data.rows} />
          </div>
        )}
      </Card>

      {form && <VoucherForm type={form} onClose={() => setForm(null)} onSaved={reload} />}
    </Page>
  );
}

function counterparty(v: Voucher) {
  if (v.type === 'expense') return v.counterAccountName ?? '—';
  if (v.type === 'transfer') return `→ ${v.counterAccountName ?? ''}`;
  return v.partyName ?? '—';
}

function VoucherTable({ rows }: { rows: Voucher[] }) {
  return (
    <table className="table">
      <thead>
        <tr>
          <th>Ref</th>
          <th>Date</th>
          <th>Type</th>
          <th>Who / what</th>
          <th>Account</th>
          <th className="num">In</th>
          <th className="num">Out</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((v) => {
          const inflow = v.type === 'receipt';
          return (
            <tr key={v.id} className={`click ${v.status === 'void' ? 'void' : ''}`} onClick={() => navigate(`/cash/vouchers/${v.id}`)}>
              <td className="nowrap">
                <Link to={`/cash/vouchers/${v.id}`} onClick={(e) => e.stopPropagation()}>
                  {voucherRef(v.type, v.number)}
                </Link>
              </td>
              <td className="nowrap">{date(v.date, true)}</td>
              <td className="nowrap">
                {VOUCHER_LABELS[v.type]} {v.status === 'void' && <Badge tone="bad">Deleted</Badge>}
              </td>
              <td>
                {counterparty(v)}
                {v.bookingNumber && <div className="cell-sub">for B-{v.bookingNumber}</div>}
                {v.memo && <div className="cell-sub">{v.memo}</div>}
              </td>
              <td>{v.moneyAccountName}</td>
              <td className="num">
                {inflow ? money(v.amount, v.currency) : ''}
                {inflow && v.appliedCurrency && v.appliedCurrency !== v.currency && (
                  <div className="cell-sub">pays off {money(v.appliedAmount, v.appliedCurrency)}</div>
                )}
              </td>
              <td className="num">
                {!inflow ? money(v.amount, v.currency) : ''}
                {v.type === 'payment' && v.appliedCurrency && v.appliedCurrency !== v.currency && (
                  <div className="cell-sub">pays off {money(v.appliedAmount, v.appliedCurrency)}</div>
                )}
                {v.type === 'transfer' && v.counterCurrency && v.counterCurrency !== v.currency && (
                  <div className="cell-sub">became {money(v.counterAmount, v.counterCurrency)}</div>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/* --------------------------------------------------------- account ledger */

export function AccountLedgerPage({ id }: { id: number }) {
  const { me, can } = useSession();
  const toast = useToast();
  const { query } = useLocation();
  const from = query.get('from') ?? monthStartIso(me.today);
  const to = query.get('to') ?? me.today;
  const [opening, setOpening] = useState(false);
  const q = useQuery<{
    account: { id: number; code: string; name: string; type: string; role: string; currency: Currency | null };
    sections: StatementSection[];
  }>(`/accounts/${id}/ledger${qs({ from, to })}`);

  if (q.error && !q.data) return <ErrorNote error={q.error} />;
  if (!q.data) return <Loading />;
  const a = q.data.account;
  const isMoney = a.role === 'money';

  return (
    <Page
      title={a.name}
      crumb={isMoney ? { to: '/cash', label: 'Cash & bank' } : { to: '/reports?tab=trial', label: 'Trial balance' }}
      sub={`Account ${a.code}${a.currency ? ` · ${a.currency}` : ''}`}
      actions={
        isMoney &&
        can('journal.write') && (
          <button className="btn" onClick={() => setOpening(true)}>
            Starting balance
          </button>
        )
      }
    >
      <div className="filters">
        <DateRange today={me.today} value={{ from, to }} onChange={(r) => setQuery({ from: r.from, to: r.to })} />
      </div>
      {q.data.sections.length === 0 ? (
        <Card>
          <Empty title="No movements in this period" />
        </Card>
      ) : (
        <div className="stack" style={{ opacity: q.loading ? 0.6 : 1 }}>
          {q.data.sections.map((s) => (
            <section key={s.currency} className="card">
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Ref</th>
                      <th style={{ width: '45%' }}>Description</th>
                      <th className="num">{isMoney ? 'In' : 'Increase'}</th>
                      <th className="num">{isMoney ? 'Out' : 'Decrease'}</th>
                      <th className="num">Balance ({s.currency})</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="subtotal">
                      <td className="nowrap">{date(from, true)}</td>
                      <td />
                      <td>Balance at the start</td>
                      <td />
                      <td />
                      <td className="num">{money(s.opening, s.currency)}</td>
                    </tr>
                    {s.lines.map((l, i) => (
                      <tr key={i}>
                        <td className="nowrap">{date(l.date, true)}</td>
                        <td className="nowrap">{l.link ? <Link to={l.link}>{l.ref}</Link> : l.ref}</td>
                        <td>{l.description}</td>
                        <td className="num">{l.increase ? money(l.increase, s.currency) : ''}</td>
                        <td className="num">{l.decrease ? money(l.decrease, s.currency) : ''}</td>
                        <td className={`num ${l.balance < 0 ? 'neg' : ''}`}>{money(l.balance, s.currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={3}>Balance at the end</td>
                      <td className="num">{money(s.increase, s.currency)}</td>
                      <td className="num">{money(s.decrease, s.currency)}</td>
                      <td className="num">{money(s.closing, s.currency)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          ))}
        </div>
      )}
      {opening && a.currency && (
        <OpeningBalanceForm
          target={{ kind: 'account', id: a.id, name: a.name, currency: a.currency }}
          onClose={() => setOpening(false)}
          onSaved={() => {
            setOpening(false);
            toast('Starting balance saved');
            q.reload();
          }}
        />
      )}
    </Page>
  );
}

/* ---------------------------------------------------------------- voucher */

export function VoucherPage({ id }: { id: number }) {
  const { can, me, tools } = useSession();
  const toast = useToast();
  const q = useQuery<{ voucher: Voucher & { label: string }; lines: { code: string; account: string; party: string | null; currency: Currency; amount: number; baseAmount: number }[] }>(
    `/vouchers/${id}`,
  );
  const [voiding, setVoiding] = useState(false);
  if (q.error && !q.data) return <ErrorNote error={q.error} />;
  if (!q.data) return <Loading />;
  const v = q.data.voucher;
  const ref = voucherRef(v.type, v.number);
  const cross = v.appliedCurrency && v.appliedCurrency !== v.currency;

  return (
    <Page
      title={`${ref} · ${v.label}`}
      crumb={can('finance.view') ? { to: '/cash', label: 'Cash & bank' } : { to: '/', label: 'Home' }}
      sub={
        <span className="row">
          {date(v.date)} {v.status === 'void' && <Badge tone="bad">Deleted</Badge>}
        </span>
      }
      actions={
        <>
          <PrintLink className="btn" to={`/print/voucher/${v.id}`}>
            <Icon name="print" size={16} /> {PRINT_VERB}
          </PrintLink>
          {v.status === 'active' && can('cash.write') && (
            <button className="btn danger" onClick={() => setVoiding(true)}>
              Delete
            </button>
          )}
        </>
      }
    >
      {v.status === 'void' && v.voidReason && <div className="callout bad" style={{ marginBottom: 16 }}>Deleted: {v.voidReason}</div>}
      <div className="grid-2" style={{ alignItems: 'start' }}>
        <Card title="Details">
          <dl className="dl">
            {v.partyName && (
              <>
                <dt>{v.type === 'receipt' ? 'Received from' : 'Paid to'}</dt>
                <dd>
                  <Link to={`/${v.partyKind}s/${v.partyId}`}>{v.partyName}</Link>
                </dd>
              </>
            )}
            {v.type === 'expense' && (
              <>
                <dt>Expense</dt>
                <dd>{v.counterAccountName}</dd>
              </>
            )}
            <dt>{v.type === 'receipt' ? 'Into' : 'From'}</dt>
            <dd>{v.moneyAccountName}</dd>
            <dt>Amount</dt>
            <dd className="num">
              <strong>{money(v.amount, v.currency)}</strong>
            </dd>
            {cross && (
              <>
                <dt>Pays off</dt>
                <dd className="num">{money(v.appliedAmount, v.appliedCurrency!)} of what is owed in {v.appliedCurrency}</dd>
              </>
            )}
            {v.type === 'transfer' && (
              <>
                <dt>To</dt>
                <dd>
                  {v.counterAccountName}
                  {v.counterCurrency !== v.currency && <span className="num"> · received {money(v.counterAmount, v.counterCurrency!)}</span>}
                </dd>
              </>
            )}
            {v.bookingId && (
              <>
                <dt>For booking</dt>
                <dd>
                  <Link to={`/bookings/${v.bookingId}`}>B-{v.bookingNumber}</Link>
                </dd>
              </>
            )}
            {v.reference && (
              <>
                <dt>Reference</dt>
                <dd>{v.reference}</dd>
              </>
            )}
            {v.memo && (
              <>
                <dt>Note</dt>
                <dd>{v.memo}</dd>
              </>
            )}
            <dt>Recorded by</dt>
            <dd className="muted">
              {v.createdBy ?? '—'} · {dateTime(v.createdAt)}
            </dd>
          </dl>
        </Card>
        {tools && (
          <Card title="Accounting entries" flush>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Account</th>
                    <th className="num">Debit</th>
                    <th className="num">Credit</th>
                  </tr>
                </thead>
                <tbody>
                  {q.data.lines.map((l, i) => (
                    <tr key={i}>
                      <td>
                        <span className="faint">{l.code}</span> {l.account}
                        {l.party && <span className="muted"> · {l.party}</span>}
                      </td>
                      <td className="num">{l.amount > 0 ? money(l.amount, l.currency) : ''}</td>
                      <td className="num">{l.amount < 0 ? money(-l.amount, l.currency) : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="faint small" style={{ padding: '8px 16px 12px', margin: 0 }}>
              Each currency balances on its own; base currency is {me.company.baseCurrency}.
            </p>
          </Card>
        )}
      </div>
      {voiding && (
        <VoidForm
          what={ref}
          path={`/vouchers/${v.id}/void`}
          onClose={() => setVoiding(false)}
          onSaved={() => {
            setVoiding(false);
            toast(`${ref} deleted`);
            q.reload();
          }}
        />
      )}
    </Page>
  );
}

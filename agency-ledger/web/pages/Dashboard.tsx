import { useState } from 'react';
import { serviceLabel, type Currency, type VoucherType } from '../../shared/domain.ts';
import { useQuery } from '../lib/api.ts';
import { balancesText, date, money, monthName, type Balances } from '../lib/format.ts';
import { Link, navigate } from '../lib/router.tsx';
import { useSession } from '../lib/session.tsx';
import { VoucherForm } from '../components/forms.tsx';
import { Badge, Card, Empty, ErrorNote, Icon, Loading, Page } from '../components/ui.tsx';

interface Period {
  sales: Balances;
  salesBase: number;
  costBase: number;
  expenseBase: number;
  grossProfitBase: number;
  netProfitBase: number;
}

interface DashboardData {
  today: string;
  month: string;
  baseCurrency: Currency;
  myBookingsThisMonth: number;
  myBookingsToday: number;
  recentBookings: {
    id: number;
    number: number;
    date: string;
    service: string;
    description: string | null;
    passengers: string | null;
    price: number;
    priceCurrency: Currency;
    customerName: string;
    status: string;
  }[];
  ratesUpdatedAt: string | null;
  bookingsThisMonth?: number;
  bookingsToday?: number;
  thisMonth?: Period;
  lastMonth?: Period;
  receivables?: Balances;
  receivablesBase?: number | null;
  payables?: Balances;
  payablesBase?: number | null;
  moneyAccounts?: { id: number; name: string; currency: Currency; moneyKind: string; balance: number; baseValue: number | null }[];
  cashBase?: number;
  salesByService?: { service: string; n: number; salesBase: number; profitBase: number }[];
  topDebtors?: { id: number; name: string; balances: Balances; value: number }[];
}

export function Dashboard() {
  const { me, can } = useSession();
  const q = useQuery<DashboardData>('/dashboard');
  const [voucher, setVoucher] = useState<VoucherType | null>(null);
  const d = q.data;
  const base = me.company.baseCurrency;
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: 'Asia/Baghdad' }).format(new Date()));
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  const ratesAge = d?.ratesUpdatedAt ? Math.floor((Date.now() - Date.parse(d.ratesUpdatedAt)) / 86_400_000) : null;

  return (
    <Page
      title={`${greeting}, ${me.user.name.split(' ')[0]}`}
      sub={`${me.company.name} · ${date(me.today)}`}
      actions={
        <>
          {can('bookings.write') && (
            <Link to="/bookings/new" className="btn primary">
              <Icon name="plus" size={16} /> New booking
            </Link>
          )}
          {can('receipts.write') && (
            <button className="btn" onClick={() => setVoucher('receipt')}>
              Receive money
            </button>
          )}
          {can('cash.write') && (
            <>
              <button className="btn" onClick={() => setVoucher('payment')}>
                Pay supplier
              </button>
              <button className="btn" onClick={() => setVoucher('expense')}>
                Expense
              </button>
            </>
          )}
        </>
      }
    >
      <ErrorNote error={q.error} />
      {!d ? (
        <Loading />
      ) : (
        <div className="stack" style={{ opacity: q.loading ? 0.6 : 1 }}>
          {d.recentBookings.length === 0 && can('company.manage') && (
            <Card title="Get set up — about five minutes">
              <ol className="setup">
                {[
                  {
                    done: d.ratesUpdatedAt != null,
                    to: '/settings?tab=rates',
                    title: 'Set today’s exchange rate',
                    text: 'The dinar rate you actually trade at, so dinar payments convert correctly.',
                  },
                  {
                    done: (d.cashBase ?? 0) !== 0,
                    to: '/cash',
                    title: 'Enter the money you have now',
                    text: 'Open each cash box or bank account and use “Opening balance”. Add FIB, FastPay or bank accounts under Settings.',
                  },
                  {
                    done: false,
                    to: '/customers',
                    title: 'Bring over what is already owed',
                    text: 'Add customers who owe you and suppliers you owe, each with an opening balance.',
                  },
                  { done: false, to: '/settings?tab=users', title: 'Add your staff', text: 'Sales agents can book and take payments without seeing costs or cash.' },
                  { done: false, to: '/bookings/new', title: 'Record your first booking', text: 'A ticket, hotel, visa or package — the profit is worked out for you.' },
                ].map((s) => (
                  <li key={s.title} className={s.done ? 'done' : ''}>
                    <span className="setup-mark" aria-hidden="true">
                      {s.done ? <Icon name="check" size={14} /> : null}
                    </span>
                    <div>
                      <Link to={s.to} className="cell-main">
                        {s.title}
                      </Link>
                      {s.done && <span className="sr-only"> (done)</span>}
                      <div className="cell-sub">{s.text}</div>
                    </div>
                  </li>
                ))}
              </ol>
            </Card>
          )}
          {can('settings.manage') && d.recentBookings.length > 0 && (ratesAge === null || ratesAge >= 3) && (
            <div className="callout warn row">
              <Icon name="alert" size={16} />
              <span>
                {ratesAge === null
                  ? 'Exchange rates are still the starting defaults (IQD at the official 1,310). Set the rate you actually trade at so dinar amounts convert correctly.'
                  : `Exchange rates were last updated ${ratesAge} days ago.`}
              </span>
              <span className="spacer" />
              <Link to="/settings?tab=rates" className="btn sm">
                Update rates
              </Link>
            </div>
          )}

          {d.thisMonth ? <FinanceTiles d={d} base={base} /> : <AgentTiles d={d} />}

          {d.salesByService && d.moneyAccounts && (
            <div className="grid-2">
              <Card title={`Sales by service · ${monthName(d.month)}`}>
                <SalesByService rows={d.salesByService} base={base} />
              </Card>
              <Card
                title="Cash & bank"
                actions={
                  <Link to="/cash" className="btn sm ghost">
                    All movements
                  </Link>
                }
                flush
              >
                <div className="list">
                  {d.moneyAccounts.map((a) => (
                    <Link key={a.id} to={`/cash/accounts/${a.id}`} className="list-item">
                      <Icon name="wallet" size={16} />
                      <span style={{ flex: 1 }}>{a.name}</span>
                      <span className={`num ${a.balance < 0 ? 'neg' : ''}`}>{money(a.balance, a.currency)}</span>
                    </Link>
                  ))}
                  <div className="list-item" style={{ background: 'var(--surface-2)' }}>
                    <strong style={{ flex: 1 }}>Total at today's rates</strong>
                    <strong className="num">{money(d.cashBase ?? 0, base)}</strong>
                  </div>
                </div>
              </Card>
            </div>
          )}

          <div className={d.topDebtors ? 'grid-2' : ''}>
            <Card
              title={d.thisMonth ? 'Recent bookings' : 'Your recent bookings'}
              actions={
                <Link to="/bookings" className="btn sm ghost">
                  All bookings
                </Link>
              }
              flush
            >
              {d.recentBookings.length === 0 ? (
                <Empty title="No bookings yet">
                  <p>Record your first ticket, hotel or visa sale.</p>
                  {can('bookings.write') && (
                    <Link to="/bookings/new" className="btn primary">
                      New booking
                    </Link>
                  )}
                </Empty>
              ) : (
                <div className="list">
                  {d.recentBookings.map((b) => (
                    <Link key={b.id} to={`/bookings/${b.id}`} className="list-item">
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="cell-main">
                          B-{b.number} · {b.customerName} {b.status === 'void' && <Badge tone="bad">Void</Badge>}
                        </div>
                        <div className="cell-sub" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {serviceLabel(b.service)}
                          {b.description ? ` · ${b.description}` : ''} · {date(b.date, true)}
                        </div>
                      </div>
                      <span className="num">{money(b.price, b.priceCurrency)}</span>
                    </Link>
                  ))}
                </div>
              )}
            </Card>
            {d.topDebtors && (
              <Card
                title="Customers who owe the most"
                actions={
                  <Link to="/reports?tab=balances" className="btn sm ghost">
                    All balances
                  </Link>
                }
                flush
              >
                {d.topDebtors.length === 0 ? (
                  <Empty title="Nobody owes you anything">
                    <p>Unpaid bookings show up here.</p>
                  </Empty>
                ) : (
                  <div className="list">
                    {d.topDebtors.map((p) => (
                      <Link key={p.id} to={`/customers/${p.id}`} className="list-item">
                        <span style={{ flex: 1 }}>{p.name}</span>
                        <span className="num">{balancesText(p.balances)}</span>
                      </Link>
                    ))}
                  </div>
                )}
              </Card>
            )}
          </div>
        </div>
      )}
      {voucher && (
        <VoucherForm
          type={voucher}
          onClose={() => setVoucher(null)}
          onSaved={() => q.reload()}
        />
      )}
    </Page>
  );
}

function FinanceTiles({ d, base }: { d: DashboardData; base: Currency }) {
  const t = d.thisMonth!;
  const l = d.lastMonth!;
  const salesBreakdown = balancesText(t.sales, 'No sales yet');
  return (
    <div className="kpis">
      <Stat label={`Sales · ${monthName(d.month)}`} value={money(t.salesBase, base, { compact: t.salesBase >= 10_000_000 })} sub={`${d.bookingsThisMonth} bookings · ${salesBreakdown}`} />
      <Stat
        label="Gross profit this month"
        value={money(t.grossProfitBase, base, { compact: Math.abs(t.grossProfitBase) >= 10_000_000 })}
        sub={`Last month ${money(l.grossProfitBase, base)}`}
      />
      <Stat
        label="Net profit this month"
        value={money(t.netProfitBase, base, { compact: Math.abs(t.netProfitBase) >= 10_000_000 })}
        sub={`After ${money(t.expenseBase, base)} expenses`}
        negative={t.netProfitBase < 0}
      />
      <Stat
        label="Customers owe you"
        value={d.receivablesBase == null ? '—' : money(d.receivablesBase, base, { compact: d.receivablesBase >= 10_000_000 })}
        sub={balancesText(d.receivables, 'Nothing outstanding')}
        to="/reports?tab=balances"
      />
      <Stat
        label="You owe suppliers"
        value={d.payablesBase == null ? '—' : money(d.payablesBase, base, { compact: d.payablesBase >= 10_000_000 })}
        sub={balancesText(d.payables, 'Nothing outstanding')}
        to="/reports?tab=balances"
      />
    </div>
  );
}

function AgentTiles({ d }: { d: DashboardData }) {
  return (
    <div className="kpis">
      <Stat label="Your bookings today" value={String(d.myBookingsToday)} />
      <Stat label={`Your bookings · ${monthName(d.month)}`} value={String(d.myBookingsThisMonth)} />
    </div>
  );
}

function Stat({ label, value, sub, to, negative }: { label: string; value: string; sub?: string; to?: string; negative?: boolean }) {
  const body = (
    <>
      <div className="stat-label">{label}</div>
      <div className={`stat-value ${negative ? 'neg' : ''}`}>{value}</div>
      {sub && <div className="stat-sub num" style={{ whiteSpace: 'normal' }}>{sub}</div>}
    </>
  );
  return to ? (
    <a
      href={to}
      className="card stat"
      style={{ color: 'inherit', textDecoration: 'none' }}
      onClick={(e) => {
        e.preventDefault();
        navigate(to);
      }}
    >
      {body}
    </a>
  ) : (
    <div className="card stat">{body}</div>
  );
}

/** Ranked horizontal bars, one hue, every figure printed beside its bar. */
function SalesByService({ rows, base }: { rows: NonNullable<DashboardData['salesByService']>; base: Currency }) {
  if (rows.length === 0) {
    return (
      <Empty title="No sales this month yet">
        <p>Bookings you record appear here, ranked by value.</p>
      </Empty>
    );
  }
  const max = Math.max(...rows.map((r) => r.salesBase), 1);
  return (
    <div className="ranked" role="list" aria-label="Sales by service this month">
      {rows.map((r) => (
        <div key={r.service} className="ranked-row" role="listitem" aria-label={`${serviceLabel(r.service)}: ${money(r.salesBase, base)} sales, ${money(r.profitBase, base)} profit, ${r.n} bookings`}>
          <span className="ranked-name">{serviceLabel(r.service)}</span>
          <div className="ranked-track">
            <div className="ranked-bar" style={{ width: `${Math.max(0, (r.salesBase / max) * 100)}%` }} />
          </div>
          <span className="ranked-figure num">{money(r.salesBase, base)}</span>
          <span className="ranked-meta">
            {r.n} booking{r.n === 1 ? '' : 's'} · profit <span className="num">{money(r.profitBase, base)}</span>
          </span>
        </div>
      ))}
    </div>
  );
}

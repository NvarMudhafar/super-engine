import { useState } from 'react';
import { serviceLabel, type Currency, type VoucherType } from '../../shared/domain.ts';
import { useQuery } from '../lib/api.ts';
import { balancesText, date, money, monthName, profitText, profitTone, type Balances } from '../lib/format.ts';
import { Link, navigate } from '../lib/router.tsx';
import { useSession } from '../lib/session.tsx';
import { VoucherForm, type VoucherPreset } from '../components/forms.tsx';
import type { CurrencyTotal } from '../lib/types.ts';
import { Amounts, Badge, Card, Empty, ErrorNote, Icon, Loading, Page } from '../components/ui.tsx';
import { VISA_STAGE_LABELS } from '../../shared/travel.ts';
import { accountName } from '../lib/labels.ts';
import { t, tn, tp } from '../lib/i18n.tsx';
import { Fold } from '../components/brand.tsx';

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
  myTakingsToday: Balances;
  myReceiptsToday: {
    id: number;
    number: number;
    amount: number;
    currency: Currency;
    accountName: string;
    customerName: string | null;
    createdAt: string;
  }[];
  recentBookings: {
    id: number;
    number: number;
    date: string;
    service: string;
    description: string | null;
    passengers: string | null;
    prices: CurrencyTotal[];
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
  cashStarted?: boolean;
  salesByService?: { service: string; n: number; salesBase: number; profitBase: number }[];
  topDebtors?: { id: number; name: string; balances: Balances; value: number }[];
  customersOwed?: { id: number; name: string; balances: Balances; value: number }[];
  /** Trips in the next four months with a passport that won't do. */
  passportAlerts: { bookingId: number; number: number; customerName: string; travelDate: string; name: string; expiry: string; issue: 'ends' | 'short' }[];
  /** Visa applications still in hand, by stage. */
  visas: { received: number; submitted: number; approved: number };
}

export function Dashboard() {
  const { me, can } = useSession();
  const q = useQuery<DashboardData>('/dashboard');
  const [voucher, setVoucher] = useState<VoucherType | null>(null);
  const [giveBack, setGiveBack] = useState<VoucherPreset | null>(null);
  const d = q.data;
  const base = me.company.baseCurrency;
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: 'Asia/Baghdad' }).format(new Date()));
  const name = me.user.name.split(' ')[0];
  const greeting = hour < 12 ? t('Good morning, {name}', { name }) : hour < 18 ? t('Good afternoon, {name}', { name }) : t('Good evening, {name}', { name });

  const ratesAge = d?.ratesUpdatedAt ? Math.floor((Date.now() - Date.parse(d.ratesUpdatedAt)) / 86_400_000) : null;

  return (
    <Page
      title={greeting}
      sub={`${me.company.name} · ${date(me.today)}`}
      actions={
        <>
          {can('bookings.write') && (
            <Link to="/bookings/new" className="btn primary">
              <Icon name="plus" size={16} /> {t("New booking")}
            </Link>
          )}
          {can('receipts.write') && (
            <button className="btn" onClick={() => setVoucher('receipt')}>
              {t("Customer paid")}
            </button>
          )}
          {can('cash.write') && (
            <>
              <button className="btn" onClick={() => setVoucher('payment')}>
                {t("Pay supplier")}
              </button>
              <button className="btn" onClick={() => setVoucher('expense')}>
                {t("Pay an expense")}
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
            <Card title={t("Get set up — about five minutes")}>
              <ol className="setup">
                {[
                  {
                    done: d.ratesUpdatedAt != null,
                    to: '/settings?tab=rates',
                    title: t("Set today’s dollar rate"),
                    text: t("How many dinars you get for one dollar, so dinar payments are counted correctly."),
                  },
                  {
                    done: d.cashStarted ?? (d.cashBase ?? 0) !== 0,
                    to: '/cash',
                    title: t("Enter the money you have now"),
                    text: t("Open each cash box under Cash & bank and enter its starting balance. Add FIB, FastPay or bank accounts in Settings."),
                  },
                  {
                    done: false,
                    to: '/customers',
                    title: t("Bring over what is already owed"),
                    text: t("Add customers who owe you and suppliers you owe, each with a starting balance."),
                  },
                  { done: false, to: '/settings?tab=users', title: t("Add your staff"), text: t("Sales agents can book and take payments without seeing costs or cash.") },
                  { done: false, to: '/bookings/new', title: t("Record your first booking"), text: t("A ticket, hotel, visa or package — the profit is worked out for you.") },
                ].map((s) => (
                  <li key={s.title} className={s.done ? 'done' : ''}>
                    <span className="setup-mark" aria-hidden="true">
                      {s.done ? <Icon name="check" size={14} /> : null}
                    </span>
                    <div>
                      <Link to={s.to} className="cell-main">
                        {s.title}
                      </Link>
                      {s.done && <span className="sr-only"> {t("(done)")}</span>}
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
                  ? t("Set today’s dollar rate (how many dinars for one dollar) so dinar payments are counted correctly.")
                  : tp('The dollar rate was last updated {n} day ago. Is it still right?', 'The dollar rate was last updated {n} days ago. Is it still right?', ratesAge)}
              </span>
              <span className="spacer" />
              <Link to="/settings?tab=rates" className="btn sm">
                {t("Set the rate")}
              </Link>
            </div>
          )}

          {d.thisMonth ? <FinanceTiles d={d} base={base} /> : <AgentTiles d={d} />}

          {(d.passportAlerts?.length > 0 || (d.visas && d.visas.received + d.visas.submitted + d.visas.approved > 0)) && (
            <div className="grid-2">
              {d.passportAlerts?.length > 0 && (
                <Card title={t("Passports to check")} flush>
                  <div className="list">
                    {d.passportAlerts.map((a) => (
                      <Link key={`${a.bookingId}-${a.name}`} to={`/bookings/${a.bookingId}`} className="list-item">
                        <Badge tone={a.issue === 'ends' ? 'bad' : 'warn'}>{a.issue === 'ends' ? t("Ends before travel") : t("Under 6 months at travel")}</Badge>
                        <span style={{ flex: 1, minWidth: 0 }}>
                          <span className="cell-main">{a.name}</span>
                          <span className="cell-sub">
                            {' '}
                            · B-{a.number} · {a.customerName}
                          </span>
                        </span>
                        <span className="muted small nowrap">{t('travels {date}', { date: date(a.travelDate, true) })}</span>
                      </Link>
                    ))}
                  </div>
                </Card>
              )}
              {d.visas && d.visas.received + d.visas.submitted + d.visas.approved > 0 && (
                <Card title={t("Visas in progress")} flush>
                  <div className="list">
                    {(['received', 'submitted', 'approved'] as const).map((st) => (
                      <Link key={st} to={`/bookings?service=visa&visa=${st}&from=${yearAgo(d.today)}`} className="list-item">
                        <span style={{ flex: 1 }}>{t(VISA_STAGE_LABELS[st])}</span>
                        <strong className="num">{d.visas[st]}</strong>
                      </Link>
                    ))}
                  </div>
                </Card>
              )}
            </div>
          )}

          {can('cash.write') && d.customersOwed && d.customersOwed.length > 0 && (
            <Card title={t("Customers you owe")} flush>
              <p className="muted small" style={{ margin: '0 16px 8px' }}>
                {t("Usually after a refund. Give it back, or keep it for their next booking.")}
              </p>
              <div className="list">
                {d.customersOwed.map((p) => {
                  const [cur, amount] = Object.entries(p.balances)[0] as [Currency, number];
                  return (
                    <div key={p.id} className="list-item">
                      <span style={{ flex: 1 }}>
                        <Link to={`/customers/${p.id}`}>{p.name}</Link>
                      </span>
                      <span className="num">{balancesText(p.balances)}</span>
                      <button className="btn sm" onClick={() => setGiveBack({ partyKind: 'customer', partyId: p.id, currency: cur, amount })}>
                        {t("Give back")}
                      </button>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}

          {d.salesByService && d.moneyAccounts && (
            <div className="grid-2">
              <Card title={t('Sales by service · {month}', { month: monthName(d.month) })}>
                <SalesByService rows={d.salesByService} base={base} />
              </Card>
              <Card
                title={t("Cash & bank")}
                actions={
                  <Link to="/cash" className="btn sm ghost">
                    {t("All movements")}
                  </Link>
                }
                flush
              >
                <div className="list">
                  {d.moneyAccounts.map((a) => (
                    <Link key={a.id} to={`/cash/accounts/${a.id}`} className="list-item">
                      <Icon name="wallet" size={16} />
                      <span style={{ flex: 1 }}>{accountName(a.name)}</span>
                      <span className={`num ${a.balance < 0 ? 'neg' : ''}`}>{money(a.balance, a.currency)}</span>
                    </Link>
                  ))}
                  <div className="list-item" style={{ background: 'var(--surface-2)' }}>
                    <strong style={{ flex: 1 }}>{t("Total at today's rates")}</strong>
                    <strong className="num">{money(d.cashBase ?? 0, base)}</strong>
                  </div>
                </div>
              </Card>
            </div>
          )}

          <div className={d.topDebtors ? 'grid-2' : ''}>
            <Card
              title={d.thisMonth ? t("Recent bookings") : t("Your recent bookings")}
              actions={
                <Link to="/bookings" className="btn sm ghost">
                  {t("All bookings")}
                </Link>
              }
              flush
            >
              {d.recentBookings.length === 0 ? (
                <Empty title={t("No bookings yet")}>
                  <p>{t("Record your first ticket, hotel or visa sale.")}</p>
                  {can('bookings.write') && (
                    <Link to="/bookings/new" className="btn primary">
                      {t("New booking")}
                    </Link>
                  )}
                </Empty>
              ) : (
                <div className="list">
                  {d.recentBookings.map((b) => (
                    <Link key={b.id} to={`/bookings/${b.id}`} className="list-item">
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="cell-main">
                          B-{b.number} · {b.customerName} {b.status === 'void' && <Badge tone="bad">{t("Deleted")}</Badge>}
                        </div>
                        <div className="cell-sub" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {t(serviceLabel(b.service))}
                          {b.description ? ` · ${b.description}` : ''} · {date(b.date, true)}
                        </div>
                      </div>
                      <span className="num" style={{ textAlign: 'end' }}><Amounts list={b.prices} gross /></span>
                    </Link>
                  ))}
                </div>
              )}
            </Card>
            {d.topDebtors && (
              <Card
                title={t("Customers who owe the most")}
                actions={
                  <Link to="/reports?tab=balances" className="btn sm ghost">
                    {t("All balances")}
                  </Link>
                }
                flush
              >
                {d.topDebtors.length === 0 ? (
                  <Empty title={t("Nobody owes you anything")}>
                    <p>{t("Unpaid bookings show up here.")}</p>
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
      {giveBack && (
        <VoucherForm
          type="payment"
          preset={giveBack}
          onClose={() => setGiveBack(null)}
          onSaved={() => q.reload()}
        />
      )}
    </Page>
  );
}

function FinanceTiles({ d, base }: { d: DashboardData; base: Currency }) {
  const tm = d.thisMonth!;
  const l = d.lastMonth!;
  const big = (v: number) => money(v, base, { compact: Math.abs(v) >= 10_000_000 });
  return (
    <div className="kpis">
      <Stat
        label={t("Sales this month")}
        value={big(tm.salesBase)}
        sub={`${tp('{n} booking', '{n} bookings', d.bookingsThisMonth ?? 0)} · ${balancesText(tm.sales, t('none yet'))}`}
        to="/bookings"
      />
      <Stat
        label={t("Profit this month")}
        value={profitText(tm.grossProfitBase, base, { compact: Math.abs(tm.grossProfitBase) >= 10_000_000 })}
        sub={t('After office expenses: {net} · last month {last}', {
          net: profitText(tm.netProfitBase, base),
          last: profitText(l.grossProfitBase, base),
        })}
        tone={profitTone(tm.grossProfitBase)}
        to="/reports"
        folded
      />
      <Stat
        label={t("Customers owe you")}
        value={d.receivablesBase == null ? '—' : big(d.receivablesBase)}
        sub={balancesText(d.receivables, t('Nothing'))}
        to="/reports?tab=balances"
      />
      <Stat
        label={t("You owe suppliers")}
        value={d.payablesBase == null ? '—' : big(d.payablesBase)}
        sub={balancesText(d.payables, t('Nothing'))}
        to="/reports?tab=balances"
      />
      <Stat
        label={t("Cash you have")}
        value={big(d.cashBase ?? 0)}
        sub={tp('In {n} cash box and account', 'In {n} cash boxes and accounts', d.moneyAccounts?.length ?? 0)}
        to="/cash"
      />
    </div>
  );
}

function AgentTiles({ d }: { d: DashboardData }) {
  const takings = Object.entries(d.myTakingsToday) as [Currency, number][];
  return (
    <>
      <div className="kpis">
        <Stat label={t("Your bookings today")} value={String(d.myBookingsToday)} />
        <Stat label={t('Your bookings · {month}', { month: monthName(d.month) })} value={String(d.myBookingsThisMonth)} />
      </div>
      <Card
        title={t("Money you took in today")}
        actions={
          <Link to="/cash" className="btn sm ghost">
            {t("All your payments")}
          </Link>
        }
      >
        {takings.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            {t("Nothing yet. Payments you record with “Customer paid” add up here, ready to hand over at the end of the day.")}
          </p>
        ) : (
          <div className="stack" style={{ gap: 12 }}>
            <div className="takings">
              {takings.map(([cur, v]) => (
                <div key={cur} className="takings-total">
                  <span className="stat-label">{cur}</span>
                  <strong className="num">{money(v, cur)}</strong>
                </div>
              ))}
            </div>
            <table className="table">
              <tbody>
                {d.myReceiptsToday.map((r) => (
                  <tr key={r.id} className="click" onClick={() => navigate(`/cash/vouchers/${r.id}`)}>
                    <td className="nowrap">
                      <Link to={`/cash/vouchers/${r.id}`} onClick={(e) => e.stopPropagation()}>
                        R-{r.number}
                      </Link>
                    </td>
                    <td>{r.customerName ?? '—'}</td>
                    <td className="muted">{accountName(r.accountName)}</td>
                    <td className="num">{money(r.amount, r.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

function Stat({ label, value, sub, to, tone, folded }: { label: string; value: string; sub?: string; to?: string; tone?: '' | 'pos' | 'neg'; folded?: boolean }) {
  const body = (
    <>
      {folded && <Fold cut />}
      <div className="stat-label">{label}</div>
      <div className={`stat-value ${tone ?? ''}`}>{value}</div>
      {sub && <div className="stat-sub num" style={{ whiteSpace: 'normal' }}>{sub}</div>}
    </>
  );
  return to ? (
    <a
      href={to}
      className={`card stat ${folded ? 'folded' : ''}`}
      style={{ color: 'inherit', textDecoration: 'none' }}
      onClick={(e) => {
        e.preventDefault();
        navigate(to);
      }}
    >
      {body}
    </a>
  ) : (
    <div className={`card stat ${folded ? 'folded' : ''}`}>{body}</div>
  );
}

/** Ranked horizontal bars, one hue, every figure printed beside its bar. */
function SalesByService({ rows, base }: { rows: NonNullable<DashboardData['salesByService']>; base: Currency }) {
  if (rows.length === 0) {
    return (
      <Empty title={t("No sales this month yet")}>
        <p>{t("Bookings you record appear here, ranked by value.")}</p>
      </Empty>
    );
  }
  const max = Math.max(...rows.map((r) => r.salesBase), 1);
  return (
    <div className="ranked" role="list" aria-label={t("Sales by service this month")}>
      {rows.map((r) => (
        <div key={r.service} className="ranked-row" role="listitem" aria-label={t('{service}: {sales} sales, {profit} profit, {n} bookings', {
            service: t(serviceLabel(r.service)),
            sales: money(r.salesBase, base),
            profit: profitText(r.profitBase, base),
            n: r.n,
          })}>
          <span className="ranked-name">{t(serviceLabel(r.service))}</span>
          <div className="ranked-track">
            <div className="ranked-bar" style={{ width: `${Math.max(0, (r.salesBase / max) * 100)}%` }} />
          </div>
          <span className="ranked-figure num">{money(r.salesBase, base)}</span>
          <span className="ranked-meta">
            {tp('{n} booking', '{n} bookings', r.n)} · {tn('profit {amount}', { amount: <span className={`num ${profitTone(r.profitBase)}`}>{profitText(r.profitBase, base)}</span> })}
          </span>
        </div>
      ))}
    </div>
  );
}

/** A year before `day`: the visa lists look this far back. */
function yearAgo(day: string): string {
  return `${Number(day.slice(0, 4)) - 1}${day.slice(4)}`;
}

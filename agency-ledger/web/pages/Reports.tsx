import { serviceLabel, type Currency } from '../../shared/domain.ts';
import { qs, useQuery } from '../lib/api.ts';
import { date, money, monthName, monthStartIso, profitText, profitTone, type Balances } from '../lib/format.ts';
import { Link, navigate, setQuery, useLocation } from '../lib/router.tsx';
import { useSession } from '../lib/session.tsx';
import { DEMO } from '../lib/env.ts';
import type { PartySummary } from '../lib/types.ts';
import { BalanceList, Badge, Card, DateRange, Empty, ErrorNote, Icon, Loading, Page } from '../components/ui.tsx';
import { accountName } from '../lib/labels.ts';
import { ltr, t } from '../lib/i18n.tsx';
import { whatsAppLink } from '../lib/whatsapp.ts';

const TABS = [
  { key: 'profit', label: 'Profit', pro: false },
  { key: 'balances', label: 'Who owes what', pro: false },
  { key: 'aging', label: 'How long it’s owed', pro: false },
  { key: 'pnl', label: 'Detailed profit & loss', pro: true },
  { key: 'sales', label: 'Sales analysis', pro: true },
  { key: 'trial', label: 'Trial balance', pro: true },
] as const;

export function ReportsPage() {
  const { me, can, tools } = useSession();
  const { query } = useLocation();
  const tabs = TABS.filter((tb) => !tb.pro || tools);
  const tab = tabs.find((tb) => tb.key === query.get('tab'))?.key ?? 'profit';
  if (!can('finance.view')) return <ErrorNote error={t("Reports are for owners and accountants.")} />;
  return (
    <Page title={t("Reports")} sub={me.company.name}>
      <div className="tabs" role="tablist">
        {tabs.map((tb) => (
          <button key={tb.key} role="tab" aria-selected={tab === tb.key} className={tab === tb.key ? 'on' : ''} onClick={() => setQuery({ tab: tb.key === 'profit' ? null : tb.key })}>
            {t(tb.label)}
          </button>
        ))}
      </div>
      {tab === 'profit' && <SimpleProfit />}
      {tab === 'balances' && <WhoOwesWhat />}
      {tab === 'aging' && <DebtAge />}
      {tab === 'pnl' && <ProfitAndLoss />}
      {tab === 'sales' && <Sales />}
      {tab === 'trial' && <TrialBalance />}
      {!tools && can('company.manage') && <ProNote />}
    </Page>
  );
}

/** For Basic owners: what Pro adds, without getting in the way. */
function ProNote() {
  const { me } = useSession();
  return (
    <div className="pro-note no-print">
      <div>
        <strong>{t("Have an accountant?")}</strong>{' '}
        {t('The Pro plan (${price} a month) adds a detailed profit & loss in every currency, sales by agent, customer and supplier, the journal and the trial balance.', {
          price: me.product.prices.pro,
        })}
      </div>
      <Link to="/billing" className="btn sm">
        {t("See plans")}
      </Link>
    </div>
  );
}

/* --------------------------------------------------------- simple profit */

function SimpleProfit() {
  const { from, to, today } = usePeriod();
  const q = useQuery<Pnl>(`/reports/pnl${qs({ from, to })}`);
  const services = useQuery<SalesData>(`/reports/sales${qs({ from, to, groupBy: 'service' })}`);
  const d = q.data;
  const cur = d?.baseCurrency ?? 'USD';
  return (
    <>
      <div className="filters no-print">
        <DateRange today={today} value={{ from, to }} onChange={(r) => setQuery({ from: r.from, to: r.to })} />
      </div>
      <ErrorNote error={q.error} />
      {!d ? (
        <Loading />
      ) : (
        <div className="grid-2" style={{ alignItems: 'start', opacity: q.loading ? 0.6 : 1 }}>
          <Card title={`${date(d.from)} – ${date(d.to)}`}>
            <div className="sum">
              <div className="sum-row">
                <span>{t("Sales")}</span>
                <span className="num">{money(d.income.total.base, cur)}</span>
              </div>
              <div className="sum-row">
                <span>{t("What you paid suppliers for them")}</span>
                <span className="num">−{money(d.cost.total.base, cur)}</span>
              </div>
              <div className="sum-row total">
                <span>{t("Profit on sales")}</span>
                <span className={`num ${profitTone(d.grossProfit.base)}`}>{profitText(d.grossProfit.base, cur)}</span>
              </div>
              {d.refundsKept !== 0 && (
                <div className="sum-row sub">
                  <span>{d.refundsKept > 0 ? t("Includes what you kept from refunds") : t("Includes what refunds cost you")}</span>
                  <span className="num">{money(Math.abs(d.refundsKept), cur)}</span>
                </div>
              )}
              <div className="sum-row">
                <span>{t("Office expenses")}</span>
                <span className="num">−{money(d.expenses.total.base, cur)}</span>
              </div>
              {d.expenses.rows.map((r) => (
                <div key={r.accountId} className="sum-row sub">
                  <span>{accountName(r.name)}</span>
                  <span className="num">{money(r.base, cur)}</span>
                </div>
              ))}
              {d.exchangeResult !== 0 && (
                <div className="sum-row">
                  <span>
                    {d.exchangeResult > 0 ? t('Gained on exchange rates') : t('Lost on exchange rates')}
                    <span className="cell-sub" style={{ display: 'block' }}>
                      {t("From dinars or other currencies taken or changed at a different rate than the day's.")}
                    </span>
                  </span>
                  <span className="num">{money(d.exchangeResult, cur, { sign: true })}</span>
                </div>
              )}
              <div className="sum-row grand">
                <span>{t("Profit")}</span>
                <span className={`num ${profitTone(d.netProfit)}`}>{profitText(d.netProfit, cur)}</span>
              </div>
            </div>
            <p className="faint small" style={{ margin: '12px 0 0' }}>
              {t('Dinar and other amounts are counted in {currency} at the rate on the day of each sale or payment.', { currency: cur })}
            </p>
          </Card>
          <Card title={t("By service")} flush>
            {!services.data ? (
              <Loading />
            ) : services.data.rows.length === 0 ? (
              <Empty title={t("No bookings in this period")} />
            ) : (
              <table className="table">
                <thead>
                  <tr>
                    <th>{t("Service")}</th>
                    <th className="num">{t("Bookings")}</th>
                    <th className="num">{t("Sales")}</th>
                    <th className="num">{t("Profit")}</th>
                  </tr>
                </thead>
                <tbody>
                  {services.data.rows.map((r) => (
                    <tr key={String(r.key)}>
                      <td>{t(serviceLabel(r.label))}</td>
                      <td className="num">{r.bookings}</td>
                      <td className="num">{money(r.salesBase, cur)}</td>
                      <td className={`num ${profitTone(r.profitBase)}`}>{profitText(r.profitBase, cur)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </div>
      )}
    </>
  );
}

function usePeriod() {
  const { me } = useSession();
  const { query } = useLocation();
  return { from: query.get('from') ?? monthStartIso(me.today), to: query.get('to') ?? me.today, today: me.today };
}

function PrintButton() {
  if (DEMO) return null;
  return (
    <button className="btn no-print" onClick={() => window.print()}>
      <Icon name="print" size={16} /> {t("Print")}
    </button>
  );
}

/* ----------------------------------------------------------- profit & loss */

interface PlRow {
  accountId: number;
  code: string;
  name: string;
  byCurrency: Balances;
  base: number;
}
interface PlSection {
  rows: PlRow[];
  total: { byCurrency: Balances; base: number };
}
interface Pnl {
  from: string;
  to: string;
  baseCurrency: Currency;
  currencies: Currency[];
  income: PlSection;
  cost: PlSection;
  grossProfit: { byCurrency: Balances; base: number };
  expenses: PlSection;
  operatingProfit: { byCurrency: Balances; base: number };
  exchangeResult: number;
  netProfit: number;
  /** Base-currency amount refunds left with the agency (already in the figures above). */
  refundsKept: number;
}

function ProfitAndLoss() {
  const { from, to, today } = usePeriod();
  const q = useQuery<Pnl>(`/reports/pnl${qs({ from, to })}`);
  const d = q.data;
  return (
    <>
      <div className="filters no-print">
        <DateRange today={today} value={{ from, to }} onChange={(r) => setQuery({ from: r.from, to: r.to })} />
        <span className="spacer" />
        <PrintButton />
      </div>
      <ErrorNote error={q.error} />
      {!d ? (
        <Loading />
      ) : (
        <Card title={t('Profit & loss · {from} – {to}', { from: date(d.from), to: date(d.to) })} flush>
          <div className="table-wrap" style={{ opacity: q.loading ? 0.6 : 1 }}>
            <PnlTable d={d} />
          </div>
          <p className="faint small" style={{ padding: '10px 16px 14px', margin: 0 }}>
            {t("Each currency column is exact. The {currency} column converts every line at the rate on its own day, so it adds up across currencies. The exchange line is what you gained or lost by taking or changing money at rates different from the day's rate.", {
              currency: d.baseCurrency,
            })}
          </p>
        </Card>
      )}
    </>
  );
}

function PnlTable({ d }: { d: Pnl }) {
  const cols = d.currencies.length > 1 || (d.currencies[0] && d.currencies[0] !== d.baseCurrency) ? d.currencies : [];
  const cells = (v: { byCurrency: Balances; base: number }, strong = false) => (
    <>
      {cols.map((c) => (
        <td key={c} className="num">
          {v.byCurrency[c] ? money(v.byCurrency[c]!, c) : ''}
        </td>
      ))}
      <td className="num" style={{ fontWeight: strong ? 700 : 560 }}>
        {money(v.base, d.baseCurrency)}
      </td>
    </>
  );
  const section = (title: string, s: PlSection, totalLabel: string) => (
    <>
      <tr className="subtotal">
        <td colSpan={cols.length + 2}>{t(title)}</td>
      </tr>
      {s.rows.length === 0 ? (
        <tr>
          <td className="indent faint" colSpan={cols.length + 2}>
            {t("Nothing in this period")}
          </td>
        </tr>
      ) : (
        s.rows.map((r) => (
          <tr key={r.accountId} className="click" onClick={() => navigate(`/cash/accounts/${r.accountId}`)}>
            <td className="indent">{accountName(r.name)}</td>
            {cells(r)}
          </tr>
        ))
      )}
      <tr>
        <td className="indent" style={{ fontWeight: 600 }}>
          {t(totalLabel)}
        </td>
        {cells(s.total, true)}
      </tr>
    </>
  );
  return (
    <table className="table">
      <thead>
        <tr>
          <th />
          {cols.map((c) => (
            <th key={c} className="num">
              {c}
            </th>
          ))}
          <th className="num">{t('Total in {currency}', { currency: d.baseCurrency })}</th>
        </tr>
      </thead>
      <tbody>
        {section('Sales', d.income, 'Total sales')}
        {section('Cost of sales', d.cost, 'Total cost of sales')}
        <tr className="total">
          <td>{t("Gross profit")}</td>
          {cells(d.grossProfit, true)}
        </tr>
        {section('Running costs', d.expenses, 'Total running costs')}
        <tr className="total">
          <td>{t("Operating profit")}</td>
          {cells(d.operatingProfit, true)}
        </tr>
        <tr>
          <td>{t("Exchange gain / loss")}</td>
          {cols.map((c) => (
            <td key={c} />
          ))}
          <td className={`num ${d.exchangeResult < 0 ? 'neg' : ''}`}>{money(d.exchangeResult, d.baseCurrency)}</td>
        </tr>
        <tr className="total">
          <td style={{ fontSize: 15 }}>{t("Net profit")}</td>
          {cols.map((c) => (
            <td key={c} />
          ))}
          <td className={`num ${profitTone(d.netProfit)}`} style={{ fontSize: 15, fontWeight: 700 }}>
            {profitText(d.netProfit, d.baseCurrency)}
          </td>
        </tr>
      </tbody>
    </table>
  );
}

/* ------------------------------------------------------------------- sales */

const GROUPS = [
  { key: 'service', label: 'Service' },
  { key: 'agent', label: 'Sales agent' },
  { key: 'customer', label: 'Customer' },
  { key: 'supplier', label: 'Supplier' },
  { key: 'month', label: 'Month' },
] as const;

interface SalesData {
  baseCurrency: Currency;
  groupBy: string;
  rows: { key: string | number | null; label: string; bookings: number; sales: Balances; salesBase: number; costBase: number; profitBase: number; margin: number | null }[];
  total: { bookings: number; salesBase: number; costBase: number; profitBase: number };
}

function Sales() {
  const { from, to, today } = usePeriod();
  const { query } = useLocation();
  const groupBy = GROUPS.find((g) => g.key === query.get('group'))?.key ?? 'service';
  const q = useQuery<SalesData>(`/reports/sales${qs({ from, to, groupBy })}`);
  const d = q.data;
  const label = (r: SalesData['rows'][number]) =>
    groupBy === 'service' ? t(serviceLabel(r.label)) : groupBy === 'month' ? monthName(String(r.label)) : r.label === 'No agent' || r.label === 'No supplier' ? t(r.label) : r.label;
  const link = (r: SalesData['rows'][number]) =>
    groupBy === 'customer' ? `/customers/${r.key}` : groupBy === 'supplier' && r.key ? `/suppliers/${r.key}` : null;
  return (
    <>
      <div className="filters no-print">
        <DateRange today={today} value={{ from, to }} onChange={(r) => setQuery({ from: r.from, to: r.to })} />
        <div className="field">
          <label htmlFor="s-group">{t("Group by")}</label>
          <select id="s-group" className="select" value={groupBy} onChange={(e) => setQuery({ group: e.target.value === 'service' ? null : e.target.value })}>
            {GROUPS.map((g) => (
              <option key={g.key} value={g.key}>
                {t(g.label)}
              </option>
            ))}
          </select>
        </div>
        <span className="spacer" />
        <PrintButton />
      </div>
      <ErrorNote error={q.error} />
      {!d ? (
        <Loading />
      ) : d.rows.length === 0 ? (
        <Card>
          <Empty title={t("No bookings in this period")} />
        </Card>
      ) : (
        <Card flush>
          <div className="table-wrap" style={{ opacity: q.loading ? 0.6 : 1 }}>
            <table className="table">
              <thead>
                <tr>
                  <th>{t(GROUPS.find((g) => g.key === groupBy)?.label ?? '')}</th>
                  <th className="num">{t("Bookings")}</th>
                  <th className="num">{t("Sales")}</th>
                  <th className="num">{t('Sales ({currency})', { currency: d.baseCurrency })}</th>
                  <th className="num">{t('Cost ({currency})', { currency: d.baseCurrency })}</th>
                  <th className="num">{t('Profit ({currency})', { currency: d.baseCurrency })}</th>
                  <th className="num">{t("Margin")}</th>
                </tr>
              </thead>
              <tbody>
                {d.rows.map((r) => {
                  const href = link(r);
                  return (
                    <tr key={String(r.key)}>
                      <td>{href ? <Link to={href}>{label(r)}</Link> : label(r)}</td>
                      <td className="num">{r.bookings}</td>
                      <td className="num">
                        <BalanceList balances={r.sales} />
                      </td>
                      <td className="num">{money(r.salesBase, d.baseCurrency)}</td>
                      <td className="num">{money(r.costBase, d.baseCurrency)}</td>
                      <td className={`num ${profitTone(r.profitBase)}`}>{profitText(r.profitBase, d.baseCurrency)}</td>
                      <td className="num">{r.margin == null ? '—' : `${(r.margin * 100).toFixed(1)}%`}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td>{t("Total")}</td>
                  <td className="num">{d.total.bookings}</td>
                  <td />
                  <td className="num">{money(d.total.salesBase, d.baseCurrency)}</td>
                  <td className="num">{money(d.total.costBase, d.baseCurrency)}</td>
                  <td className={`num ${profitTone(d.total.profitBase)}`}>{profitText(d.total.profitBase, d.baseCurrency)}</td>
                  <td className="num">{d.total.salesBase ? `${((d.total.profitBase / d.total.salesBase) * 100).toFixed(1)}%` : '—'}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}

/* --------------------------------------------------------- who owes what */

function WhoOwesWhat() {
  const customers = useQuery<{ parties: PartySummary[] }>('/parties?kind=customer&withBalance=1');
  const suppliers = useQuery<{ parties: PartySummary[] }>('/parties?kind=supplier&withBalance=1');
  return (
    <div className="stack">
      <div className="filters no-print" style={{ marginBottom: 0 }}>
        <span className="muted">{t("Balances as of today. Open anyone for their statement.")}</span>
        <span className="spacer" />
        <PrintButton />
      </div>
      <div className="grid-2" style={{ alignItems: 'start' }}>
        <BalanceTable title={t("Customers who owe you")} kind="customer" q={customers} />
        <BalanceTable title={t("Suppliers you owe")} kind="supplier" q={suppliers} />
      </div>
    </div>
  );
}

function BalanceTable({ title, kind, q }: { title: string; kind: 'customer' | 'supplier'; q: { data?: { parties: PartySummary[] }; error?: string } }) {
  const totals: Balances = {};
  for (const p of q.data?.parties ?? []) {
    for (const [c, v] of Object.entries(p.balances) as [Currency, number][]) totals[c] = (totals[c] ?? 0) + v;
  }
  return (
    <Card title={title} flush>
      <ErrorNote error={q.error} />
      {!q.data ? (
        <Loading />
      ) : q.data.parties.length === 0 ? (
        <Empty title={t("All settled")} />
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>{t("Name")}</th>
              <th>{t("Last activity")}</th>
              <th className="num">{t("Balance")}</th>
            </tr>
          </thead>
          <tbody>
            {q.data.parties.map((p) => (
              <tr key={p.id} className="click" onClick={() => navigate(`/${kind}s/${p.id}`)}>
                <td>
                  <Link to={`/${kind}s/${p.id}`} onClick={(e) => e.stopPropagation()}>
                    {p.name}
                  </Link>
                  {p.phone && <div className="cell-sub">{ltr(p.phone)}</div>}
                </td>
                <td className="nowrap">{date(p.lastActivity, true)}</td>
                <td className="num">
                  <BalanceList balances={p.balances} />
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={2}>{t("Total")}</td>
              <td className="num">
                <BalanceList balances={totals} />
              </td>
            </tr>
          </tfoot>
        </table>
      )}
    </Card>
  );
}

/* ----------------------------------------------------------- trial balance */

interface Trial {
  asOf: string;
  baseCurrency: Currency;
  rows: { accountId: number; code: string; name: string; currency: Currency; debit: number; credit: number; baseDebit: number; baseCredit: number }[];
  totals: Partial<Record<Currency, { debit: number; credit: number }>>;
  baseDebit: number;
  baseCredit: number;
  balanced: boolean;
}

function TrialBalance() {
  const { me } = useSession();
  const { query } = useLocation();
  const asOf = query.get('asOf') ?? me.today;
  const q = useQuery<Trial>(`/reports/trial-balance${qs({ asOf })}`);
  const d = q.data;
  return (
    <>
      <div className="filters no-print">
        <div className="field">
          <label htmlFor="tb-asof">{t("As of")}</label>
          <input id="tb-asof" type="date" className="input" value={asOf} onChange={(e) => e.target.value && setQuery({ asOf: e.target.value })} />
        </div>
        <span className="spacer" />
        <PrintButton />
      </div>
      <ErrorNote error={q.error} />
      {!d ? (
        <Loading />
      ) : (
        <Card
          title={t('Trial balance · {date}', { date: date(d.asOf) })}
          actions={d.balanced ? <Badge tone="good">{t("✓ Balanced")}</Badge> : <Badge tone="bad">{t("Out of balance")}</Badge>}
          flush
        >
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t("Code")}</th>
                  <th>{t("Account")}</th>
                  <th>{t("Currency")}</th>
                  <th className="num">{t("Debit")}</th>
                  <th className="num">{t("Credit")}</th>
                  <th className="num">{t('Debit ({currency})', { currency: d.baseCurrency })}</th>
                  <th className="num">{t('Credit ({currency})', { currency: d.baseCurrency })}</th>
                </tr>
              </thead>
              <tbody>
                {d.rows.map((r) => (
                  <tr key={`${r.accountId}-${r.currency}`} className="click" onClick={() => navigate(`/cash/accounts/${r.accountId}`)}>
                    <td className="faint">{r.code}</td>
                    <td>{accountName(r.name)}</td>
                    <td>{r.currency}</td>
                    <td className="num">{r.debit ? money(r.debit, r.currency) : ''}</td>
                    <td className="num">{r.credit ? money(r.credit, r.currency) : ''}</td>
                    <td className="num muted">{r.baseDebit ? money(r.baseDebit, d.baseCurrency) : ''}</td>
                    <td className="num muted">{r.baseCredit ? money(r.baseCredit, d.baseCurrency) : ''}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                {(Object.entries(d.totals) as [Currency, { debit: number; credit: number }][]).map(([c, tot]) => (
                  <tr key={c}>
                    <td colSpan={2}>{t('Total {currency}', { currency: c })}</td>
                    <td>{c}</td>
                    <td className="num">{money(tot.debit, c)}</td>
                    <td className="num">{money(tot.credit, c)}</td>
                    <td colSpan={2} />
                  </tr>
                ))}
                <tr>
                  <td colSpan={5}>{t('Total in {currency}', { currency: d.baseCurrency })}</td>
                  <td className="num">{money(d.baseDebit, d.baseCurrency)}</td>
                  <td className="num">{money(d.baseCredit, d.baseCurrency)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}

/* ------------------------------------------------------------- debt age */

interface Aging {
  today: string;
  buckets: [number, number, number];
  rows: { partyId: number; name: string; phone: string | null; currency: Currency; total: number; buckets: [number, number, number, number]; oldest: string; days: number }[];
  totals: Record<string, { total: number; buckets: [number, number, number, number] }>;
}

const AGE_HEADS = ['0–30 days', '31–60 days', '61–90 days', 'Over 90 days'];

/** What each customer owes, by how long: the oldest is what to chase first. */
function DebtAge() {
  const { me } = useSession();
  const q = useQuery<Aging>('/reports/aging');
  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <Loading />;
  const { rows, totals } = q.data;
  const cell = (amount: number, currency: Currency, k: number) => (
    <td key={k} className={`num ${amount && k === 3 ? 'neg' : ''}`} style={amount && k === 2 ? { color: 'var(--warn)' } : undefined}>
      {amount ? money(amount, currency) : '—'}
    </td>
  );
  const remind = (r: Aging['rows'][number]) =>
    whatsAppLink(
      r.phone,
      t('Hello {name}, a friendly reminder from {agency}: {amount} is still outstanding on your account. Thank you!', {
        name: r.name,
        agency: me.company.name,
        amount: money(r.total, r.currency),
      }),
    );
  return (
    <div className="stack">
      <div className="filters no-print" style={{ marginBottom: 0 }}>
        <span className="muted">{t("What customers owe, by how long since the sale. Payments count against their oldest bookings first.")}</span>
        <span className="spacer" />
        <PrintButton />
      </div>
      <Card flush>
        {rows.length === 0 ? (
          <Empty title={t("All settled")} />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t("Customer")}</th>
                  {AGE_HEADS.map((h) => (
                    <th key={h} className="num">
                      {/* "0–30" keeps its order inside Kurdish and Arabic. */}
                      {t(h).replace(/\d+–\d+/, (range) => ltr(range))}
                    </th>
                  ))}
                  <th className="num">{t("Total")}</th>
                  <th className="no-print" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const link = remind(r);
                  return (
                    <tr key={`${r.partyId}-${r.currency}`}>
                      <td>
                        <Link to={`/customers/${r.partyId}`} className="cell-main">
                          {r.name}
                        </Link>
                        <div className="cell-sub">{t('Oldest unpaid: {date} ({n} days)', { date: date(r.oldest, true), n: r.days })}</div>
                      </td>
                      {r.buckets.map((x, k) => cell(x, r.currency, k))}
                      <td className="num" style={{ fontWeight: 650 }}>
                        {money(r.total, r.currency)}
                      </td>
                      <td className="right no-print">
                        {link && (
                          <a className="btn sm" href={link} target="_blank" rel="noreferrer">
                            {t("WhatsApp reminder")}
                          </a>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                {(Object.entries(totals) as [Currency, Aging['totals'][string]][]).map(([cur, tot]) => (
                  <tr key={cur} className="total">
                    <td>{t('Total in {currency}', { currency: cur })}</td>
                    {tot.buckets.map((x, k) => (
                      <td key={k} className="num">
                        {x ? money(x, cur) : '—'}
                      </td>
                    ))}
                    <td className="num">{money(tot.total, cur)}</td>
                    <td className="no-print" />
                  </tr>
                ))}
              </tfoot>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

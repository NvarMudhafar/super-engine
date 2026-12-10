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
import { accountName, memoText } from '../lib/labels.ts';
import { forwardArrow, t } from '../lib/i18n.tsx';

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
      title={finance ? t("Cash & bank") : t("Your payments")}
      sub={finance ? t("Cash boxes, bank accounts and wallets, and every movement of money.") : t("Customer payments you recorded yourself.")}
      actions={
        <>
          {can('receipts.write') && (
            <button className="btn primary" onClick={() => setForm('receipt')}>
              {t("Customer paid")}
            </button>
          )}
          {can('cash.write') && (
            <>
              <button className="btn" onClick={() => setForm('payment')}>
                {t("Pay a supplier")}
              </button>
              <button className="btn" onClick={() => setForm('expense')}>
                {t("Pay an expense")}
              </button>
              <button className="btn" onClick={() => setForm('transfer')}>
                <Icon name="swap" size={16} /> {t("Exchange or move money")}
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
                <div className="stat-label">{accountName(a.name)}</div>
                <div className={`stat-value ${(a.balances?.[a.currency!] ?? 0) < 0 ? 'neg' : ''}`}>
                  {money(a.balances?.[a.currency!] ?? 0, a.currency!)}
                </div>
                <div className="stat-sub">{t(MONEY_KINDS.find((k) => k.key === a.moneyKind)?.label ?? '')}</div>
              </a>
            ))}
          </div>
          {money_.length > 1 && (
            <p className="muted" style={{ marginTop: -6, marginBottom: 16 }}>
              {t("Altogether")} <strong className="num">{money(totalBase, me.company.baseCurrency)}</strong> {t("at today's rates.")}{' '}
              {can('settings.manage') && <Link to="/settings?tab=accounts">{t("Add a bank account or wallet")}</Link>}
            </p>
          )}
        </>
      )}

      <div className="filters">
        <DateRange today={me.today} value={{ from, to }} onChange={(r) => setQuery({ from: r.from, to: r.to })} />
        {finance && (
          <div className="field">
            <label htmlFor="v-type">{t("Type")}</label>
            <select id="v-type" className="select" value={type} onChange={(e) => setQuery({ type: e.target.value || null })}>
              <option value="">{t("Everything")}</option>
              {(Object.keys(VOUCHER_LABELS) as VoucherType[]).map((vt) => (
                <option key={vt} value={vt}>
                  {t(VOUCHER_LABELS[vt])}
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
          <Empty title={t("No money movements in this period")} />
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
  if (v.type === 'expense') return v.counterAccountName ? accountName(v.counterAccountName) : '—';
  if (v.type === 'transfer') return `${forwardArrow()} ${accountName(v.counterAccountName ?? '')}`;
  return v.partyName ?? '—';
}

function VoucherTable({ rows }: { rows: Voucher[] }) {
  return (
    <table className="table">
      <thead>
        <tr>
          <th>{t("Ref")}</th>
          <th>{t("Date")}</th>
          <th>{t("Type")}</th>
          <th>{t("Who / what")}</th>
          <th>{t("Account")}</th>
          <th className="num">{t("In")}</th>
          <th className="num">{t("Out")}</th>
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
                {t(VOUCHER_LABELS[v.type])} {v.status === 'void' && <Badge tone="bad">{t("Deleted")}</Badge>}
              </td>
              <td>
                {counterparty(v)}
                {v.bookingNumber && <div className="cell-sub">{t('for B-{n}', { n: v.bookingNumber })}</div>}
                {v.memo && <div className="cell-sub">{memoText(v.memo)}</div>}
              </td>
              <td>{accountName(v.moneyAccountName)}</td>
              <td className="num">
                {inflow ? money(v.amount, v.currency) : ''}
                {inflow && v.appliedCurrency && v.appliedCurrency !== v.currency && (
                  <div className="cell-sub">{t('pays off {amount}', { amount: money(v.appliedAmount, v.appliedCurrency) })}</div>
                )}
              </td>
              <td className="num">
                {!inflow ? money(v.amount, v.currency) : ''}
                {v.type === 'payment' && v.appliedCurrency && v.appliedCurrency !== v.currency && (
                  <div className="cell-sub">{t('pays off {amount}', { amount: money(v.appliedAmount, v.appliedCurrency) })}</div>
                )}
                {v.type === 'transfer' && v.counterCurrency && v.counterCurrency !== v.currency && (
                  <div className="cell-sub">{t('became {amount}', { amount: money(v.counterAmount, v.counterCurrency) })}</div>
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
      title={accountName(a.name)}
      crumb={isMoney ? { to: '/cash', label: t("Cash & bank") } : { to: '/reports?tab=trial', label: t("Trial balance") }}
      sub={a.currency ? t('Account {code} · {currency}', { code: a.code, currency: a.currency }) : t('Account {code}', { code: a.code })}
      actions={
        isMoney &&
        can('journal.write') && (
          <button className="btn" onClick={() => setOpening(true)}>
            {t("Starting balance")}
          </button>
        )
      }
    >
      <div className="filters">
        <DateRange today={me.today} value={{ from, to }} onChange={(r) => setQuery({ from: r.from, to: r.to })} />
      </div>
      {q.data.sections.length === 0 ? (
        <Card>
          <Empty title={t("No movements in this period")} />
        </Card>
      ) : (
        <div className="stack" style={{ opacity: q.loading ? 0.6 : 1 }}>
          {q.data.sections.map((s) => (
            <section key={s.currency} className="card">
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{t("Date")}</th>
                      <th>{t("Ref")}</th>
                      <th style={{ width: '45%' }}>{t("Description")}</th>
                      <th className="num">{isMoney ? t("In") : t("Increase")}</th>
                      <th className="num">{isMoney ? t("Out") : t("Decrease")}</th>
                      <th className="num">{t('Balance ({currency})', { currency: s.currency })}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="subtotal">
                      <td className="nowrap">{date(from, true)}</td>
                      <td />
                      <td>{t("Balance at the start")}</td>
                      <td />
                      <td />
                      <td className="num">{money(s.opening, s.currency)}</td>
                    </tr>
                    {s.lines.map((l, i) => (
                      <tr key={i}>
                        <td className="nowrap">{date(l.date, true)}</td>
                        <td className="nowrap">{l.link ? <Link to={l.link}>{l.ref}</Link> : l.ref}</td>
                        <td>{memoText(l.description)}</td>
                        <td className="num">{l.increase ? money(l.increase, s.currency) : ''}</td>
                        <td className="num">{l.decrease ? money(l.decrease, s.currency) : ''}</td>
                        <td className={`num ${l.balance < 0 ? 'neg' : ''}`}>{money(l.balance, s.currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={3}>{t("Balance at the end")}</td>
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
            toast(t("Starting balance saved"));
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
      title={`${ref} · ${t(v.label)}`}
      crumb={can('finance.view') ? { to: '/cash', label: t("Cash & bank") } : { to: '/', label: t("Home") }}
      sub={
        <span className="row">
          {date(v.date)} {v.status === 'void' && <Badge tone="bad">{t("Deleted")}</Badge>}
        </span>
      }
      actions={
        <>
          <PrintLink className="btn" to={`/print/voucher/${v.id}`}>
            <Icon name="print" size={16} /> {t(PRINT_VERB)}
          </PrintLink>
          {v.status === 'active' && can('cash.write') && (
            <button className="btn danger" onClick={() => setVoiding(true)}>
              {t("Delete")}
            </button>
          )}
        </>
      }
    >
      {v.status === 'void' && v.voidReason && <div className="callout bad" style={{ marginBottom: 16 }}>{t('Deleted: {reason}', { reason: v.voidReason })}</div>}
      <div className="grid-2" style={{ alignItems: 'start' }}>
        <Card title={t("Details")}>
          <dl className="dl">
            {v.partyName && (
              <>
                <dt>{v.type === 'receipt' ? t("Received from") : t("Paid to")}</dt>
                <dd>
                  <Link to={`/${v.partyKind}s/${v.partyId}`}>{v.partyName}</Link>
                </dd>
              </>
            )}
            {v.type === 'expense' && (
              <>
                <dt>{t("Expense")}</dt>
                <dd>{accountName(v.counterAccountName ?? '')}</dd>
              </>
            )}
            <dt>{v.type === 'receipt' ? t("Into") : t("From")}</dt>
            <dd>{accountName(v.moneyAccountName)}</dd>
            <dt>{t("Amount")}</dt>
            <dd className="num">
              <strong>{money(v.amount, v.currency)}</strong>
            </dd>
            {cross && (
              <>
                <dt>{t("Pays off")}</dt>
                <dd className="num">{t('{amount} of what is owed in {currency}', { amount: money(v.appliedAmount, v.appliedCurrency!), currency: v.appliedCurrency! })}</dd>
              </>
            )}
            {v.type === 'transfer' && (
              <>
                <dt>{t("To")}</dt>
                <dd>
                  {accountName(v.counterAccountName ?? '')}
                  {v.counterCurrency !== v.currency && <span className="num"> · {t('received {amount}', { amount: money(v.counterAmount, v.counterCurrency!) })}</span>}
                </dd>
              </>
            )}
            {v.bookingId && (
              <>
                <dt>{t("For booking")}</dt>
                <dd>
                  <Link to={`/bookings/${v.bookingId}`}>B-{v.bookingNumber}</Link>
                </dd>
              </>
            )}
            {v.reference && (
              <>
                <dt>{t("Reference")}</dt>
                <dd>{v.reference}</dd>
              </>
            )}
            {v.memo && (
              <>
                <dt>{t("Note")}</dt>
                <dd>{v.memo}</dd>
              </>
            )}
            <dt>{t("Recorded by")}</dt>
            <dd className="muted">
              {v.createdBy ?? '—'} · {dateTime(v.createdAt)}
            </dd>
          </dl>
        </Card>
        {tools && (
          <Card title={t("Accounting entries")} flush>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>{t("Account")}</th>
                    <th className="num">{t("Debit")}</th>
                    <th className="num">{t("Credit")}</th>
                  </tr>
                </thead>
                <tbody>
                  {q.data.lines.map((l, i) => (
                    <tr key={i}>
                      <td>
                        <span className="faint">{l.code}</span> {accountName(l.account)}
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
              {t('Each currency balances on its own; base currency is {currency}.', { currency: me.company.baseCurrency })}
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

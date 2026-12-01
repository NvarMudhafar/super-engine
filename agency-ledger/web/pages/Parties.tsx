import { PRINT_VERB } from '../lib/env.ts';
import { useEffect, useState } from 'react';
import { CUSTOMER_CATEGORIES, SUPPLIER_CATEGORIES, type Currency } from '../../shared/domain.ts';
import { patch, qs, useQuery } from '../lib/api.ts';
import { addMonthsIso, date, money, monthStartIso } from '../lib/format.ts';
import { Link, PrintLink, navigate, setQuery, useLocation } from '../lib/router.tsx';
import { useSession, useToast } from '../lib/session.tsx';
import type { BookingList, PartyDetail, PartySummary, StatementSection } from '../lib/types.ts';
import { OpeningBalanceForm, VoucherForm } from '../components/forms.tsx';
import { PartyForm } from '../components/parties.tsx';
import { BalanceList, Badge, Card, DateRange, Empty, ErrorNote, Icon, Loading, Page } from '../components/ui.tsx';
import { BookingTable } from './Bookings.tsx';
import { memoText } from '../lib/labels.ts';
import { ltr, t } from '../lib/i18n.tsx';

type Kind = 'customer' | 'supplier';

const categoryLabel = (kind: Kind, key: string | null) =>
  t(
  (kind === 'customer' ? CUSTOMER_CATEGORIES : SUPPLIER_CATEGORIES).find((c) => c.key === key)?.label ?? '');

export function PartiesPage({ kind }: { kind: Kind }) {
  const { can } = useSession();
  const { query } = useLocation();
  const [search, setSearch] = useState(query.get('q') ?? '');
  const [adding, setAdding] = useState(false);
  const owing = query.get('owing') === '1';
  const archived = query.get('archived') === '1';
  const showBalances = kind === 'customer' || can('finance.view');

  useEffect(() => {
    const timer = setTimeout(() => setQuery({ q: search.trim() || null }), 250);
    return () => clearTimeout(timer);
  }, [search]);

  const list = useQuery<{ parties: PartySummary[] }>(
    `/parties${qs({ kind, q: query.get('q'), withBalance: owing, archived })}`,
  );

  const totals: Partial<Record<Currency, number>> = {};
  for (const p of list.data?.parties ?? []) {
    for (const [cur, v] of Object.entries(p.balances) as [Currency, number][]) totals[cur] = (totals[cur] ?? 0) + v;
  }
  const plural = kind === 'customer' ? t('Customers') : t('Suppliers');

  return (
    <Page
      title={plural}
      sub={
        kind === 'customer'
          ? t("Travellers, companies and sub-agents you sell to.")
          : t("Airlines, ticketing agents, hotels and visa providers you buy from.")
      }
      actions={
        can('parties.write') && (
          <button className="btn primary" onClick={() => setAdding(true)}>
            <Icon name="plus" size={16} /> {kind === 'customer' ? t('New customer') : t('New supplier')}
          </button>
        )
      }
    >
      <div className="filters">
        <div className="field grow">
          <label htmlFor="p-search">{t("Search")}</label>
          <input id="p-search" className="input" type="search" value={search} placeholder={t("Name, phone or email")} onChange={(e) => setSearch(e.target.value)} />
        </div>
        {showBalances && (
          <label className="check" style={{ height: 36 }}>
            <input type="checkbox" checked={owing} onChange={(e) => setQuery({ owing: e.target.checked ? 1 : null })} />
            {t("Only with a balance")}
          </label>
        )}
        <label className="check" style={{ height: 36 }}>
          <input type="checkbox" checked={archived} onChange={(e) => setQuery({ archived: e.target.checked ? 1 : null })} />
          {t("Archived")}
        </label>
      </div>
      <ErrorNote error={list.error} />
      <Card flush>
        {!list.data ? (
          <Loading />
        ) : list.data.parties.length === 0 ? (
          <Empty title={kind === 'customer' ? t('No customers here yet') : t('No suppliers here yet')}>
            {can('parties.write') && !query.get('q') && (
              <button className="btn primary" onClick={() => setAdding(true)}>
                {kind === 'customer' ? t('Add a customer') : t('Add a supplier')}
              </button>
            )}
          </Empty>
        ) : (
          <div className="table-wrap" style={{ opacity: list.loading ? 0.6 : 1 }}>
            <table className="table">
              <thead>
                <tr>
                  <th>{t("Name")}</th>
                  <th>{t("Phone")}</th>
                  <th>{t("Last activity")}</th>
                  {showBalances && <th className="num">{kind === 'customer' ? t("Owes you") : t("You owe")}</th>}
                </tr>
              </thead>
              <tbody>
                {list.data.parties.map((p) => (
                  <tr key={p.id} className="click" onClick={() => navigate(`/${kind}s/${p.id}`)}>
                    <td>
                      <Link to={`/${kind}s/${p.id}`} className="cell-main" onClick={(e) => e.stopPropagation()}>
                        {p.name}
                      </Link>
                      <div className="cell-sub">{categoryLabel(kind, p.category)}</div>
                    </td>
                    <td className="nowrap">{p.phone ?? '—'}</td>
                    <td className="nowrap">{date(p.lastActivity, true)}</td>
                    {showBalances && (
                      <td className="num">
                        <BalanceList balances={p.balances} empty={t("Settled")} />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
              {showBalances && Object.keys(totals).length > 0 && (
                <tfoot>
                  <tr>
                    <td colSpan={3}>{t("Total")}</td>
                    <td className="num">
                      <BalanceList balances={totals} />
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        )}
      </Card>
      {adding && (
        <PartyForm
          kind={kind}
          initialName={search.trim()}
          onClose={() => setAdding(false)}
          onSaved={(p) => navigate(`/${kind}s/${p.id}`)}
        />
      )}
    </Page>
  );
}

export function PartyPage({ kind, id }: { kind: Kind; id: number }) {
  const { can, me } = useSession();
  const toast = useToast();
  const { query } = useLocation();
  const tab = query.get('tab') === 'bookings' ? 'bookings' : 'statement';
  const q = useQuery<PartyDetail>(`/parties/${id}`);
  const [modal, setModal] = useState<'edit' | 'money' | 'opening' | null>(null);
  const finance = can('finance.view');
  const canSeeMoney = kind === 'customer' || finance;

  if (q.error && !q.data) return <ErrorNote error={q.error} />;
  if (!q.data) return <Loading />;
  const p = q.data;
  if (p.kind !== kind) {
    return (
      <div className="callout">
        {p.kind === 'customer' ? t('{name} is a customer.', { name: p.name }) : t('{name} is a supplier.', { name: p.name })}{' '}
        <Link to={`/${p.kind}s/${p.id}`}>{p.kind === 'customer' ? t('Open the customer page') : t('Open the supplier page')}</Link>
      </div>
    );
  }
  const balances = Object.entries(p.balances).filter(([, v]) => v) as [Currency, number][];

  return (
    <Page
      title={p.name}
      crumb={{ to: `/${kind}s`, label: kind === 'customer' ? t('Customers') : t('Suppliers') }}
      sub={
        <span className="row">
          {[categoryLabel(kind, p.category), ltr(p.phone), ltr(p.email)].filter(Boolean).join(' · ') || t("No contact details")}
          {p.archived && <Badge>{t("Archived")}</Badge>}
        </span>
      }
      actions={
        <>
          {kind === 'customer' && can('bookings.write') && (
            <Link to={`/bookings/new?customerId=${p.id}`} className="btn primary">
              <Icon name="plus" size={16} /> {t("New booking")}
            </Link>
          )}
          {kind === 'customer' && can('receipts.write') && (
            <button className="btn" onClick={() => setModal('money')}>
              {t("Customer paid")}
            </button>
          )}
          {kind === 'supplier' && can('cash.write') && (
            <button className="btn primary" onClick={() => setModal('money')}>
              {t("Pay supplier")}
            </button>
          )}
          {can('journal.write') && (
            <button className="btn" onClick={() => setModal('opening')}>
              {t("Starting balance")}
            </button>
          )}
          {can('parties.write') && (
            <>
              <button className="btn" onClick={() => setModal('edit')}>
                {t("Edit")}
              </button>
              <button
                className="btn ghost"
                onClick={async () => {
                  await patch(`/parties/${p.id}`, { archived: !p.archived });
                  toast(p.archived ? 'Restored' : 'Archived');
                  q.reload();
                }}
              >
                {p.archived ? t("Restore") : t("Archive")}
              </button>
            </>
          )}
        </>
      }
    >
      {canSeeMoney && (
        <div className="kpis">
          {balances.length === 0 ? (
            <div className="card stat">
              <div className="stat-label">{t("Balance")}</div>
              <div className="stat-value">{t("Settled")}</div>
              <div className="stat-sub">{t("Nothing outstanding in any currency.")}</div>
            </div>
          ) : (
            balances.map(([cur, v]) => (
              <div key={cur} className="card stat">
                <div className="stat-label">
                  {v > 0 ? (kind === 'customer' ? t("Owes you") : t("You owe")) : kind === 'customer' ? t("Paid in advance (you owe them)") : t("Owes you back")} · {cur}
                </div>
                <div className="stat-value">{money(Math.abs(v), cur)}</div>
              </div>
            ))
          )}
          <div className="card stat">
            <div className="stat-label">{t("Bookings")}</div>
            <div className="stat-value">{p.bookings}</div>
            <div className="stat-sub">{p.lastBooking ? t('Last on {date}', { date: date(p.lastBooking) }) : t("None yet")}</div>
          </div>
        </div>
      )}

      <div className="tabs" role="tablist">
        {canSeeMoney && (
          <button role="tab" aria-selected={tab === 'statement'} className={tab === 'statement' ? 'on' : ''} onClick={() => setQuery({ tab: null })}>
            {t("Statement")}
          </button>
        )}
        <button role="tab" aria-selected={tab === 'bookings' || !canSeeMoney} className={tab === 'bookings' || !canSeeMoney ? 'on' : ''} onClick={() => setQuery({ tab: 'bookings' })}>
          {t("Bookings")}
        </button>
      </div>

      {tab === 'statement' && canSeeMoney ? (
        <Statement id={p.id} kind={kind} today={me.today} />
      ) : (
        <PartyBookings id={p.id} kind={kind} />
      )}
      {p.notes && (
        <p className="muted small" style={{ marginTop: 16 }}>
          {t('Notes: {notes}', { notes: p.notes })}
        </p>
      )}

      {modal === 'edit' && (
        <PartyForm
          kind={kind}
          party={p}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            toast(t("Saved"));
            q.reload();
          }}
        />
      )}
      {modal === 'money' && (
        <VoucherForm
          type={kind === 'customer' ? 'receipt' : 'payment'}
          preset={{ partyId: p.id, partyKind: kind, currency: balances.find(([, v]) => v > 0)?.[0], amount: balances.find(([, v]) => v > 0)?.[1] }}
          onClose={() => setModal(null)}
          onSaved={() => q.reload()}
        />
      )}
      {modal === 'opening' && (
        <OpeningBalanceForm
          target={{ kind, id: p.id, name: p.name }}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            toast(t("Starting balance saved"));
            q.reload();
          }}
        />
      )}
    </Page>
  );
}

function Statement({ id, kind, today }: { id: number; kind: Kind; today: string }) {
  const { query } = useLocation();
  const from = query.get('from') ?? addMonthsIso(monthStartIso(today), -2);
  const to = query.get('to') ?? today;
  const q = useQuery<{ sections: StatementSection[] }>(`/parties/${id}/statement${qs({ from, to })}`);

  return (
    <>
      <div className="filters">
        <DateRange today={today} value={{ from, to }} onChange={(r) => setQuery({ from: r.from, to: r.to })} />
        <span className="spacer" />
        <PrintLink className="btn" to={`/print/statement/${id}${qs({ from, to })}`}>
          <Icon name="print" size={16} /> {t(`${PRINT_VERB} statement`)}
        </PrintLink>
      </div>
      <ErrorNote error={q.error} />
      {!q.data ? (
        <Loading />
      ) : q.data.sections.length === 0 ? (
        <Card>
          <Empty title={t("Nothing in this period")}>
            <p>{t('No charges or payments between {from} and {to}.', { from: date(from), to: date(to) })}</p>
          </Empty>
        </Card>
      ) : (
        <div className="stack" style={{ opacity: q.loading ? 0.6 : 1 }}>
          {q.data.sections.map((s) => (
            <StatementTable key={s.currency} section={s} kind={kind} from={from} />
          ))}
        </div>
      )}
    </>
  );
}

/**
 * On screen the labels speak to the agency ("They bought"); a printed
 * statement is read by the customer or supplier, so it uses neutral words.
 */
export function StatementTable({ section: s, kind, from, print }: { section: StatementSection; kind: Kind; from: string; print?: boolean }) {
  const [up, down, owe] = print
    ? ['Charges', 'Payments', 'Balance']
    : kind === 'customer'
      ? ['They bought', 'They paid', 'They owe']
      : ['You bought', 'You paid', 'You owe'];
  return (
    <section className={print ? '' : 'card'}>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>{t("Date")}</th>
              <th>{t("Ref")}</th>
              <th style={{ width: '45%' }}>{t("Description")}</th>
              <th className="num">{t(up)}</th>
              <th className="num">{t(down)}</th>
              <th className="num">
                {t(owe)} ({s.currency})
              </th>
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
                <td className="nowrap">{l.link && !print ? <Link to={l.link}>{l.ref}</Link> : l.ref}</td>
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
              <td className={`num ${s.closing < 0 ? 'neg' : ''}`}>{money(s.closing, s.currency)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

function PartyBookings({ id, kind }: { id: number; kind: Kind }) {
  const { can, me } = useSession();
  const q = useQuery<BookingList>(`/bookings${qs({ [kind === 'customer' ? 'customerId' : 'supplierId']: id, status: 'all', limit: 200 })}`);
  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <Loading />;
  if (q.data.rows.length === 0) {
    return (
      <Card>
        <Empty title={t("No bookings yet")} />
      </Card>
    );
  }
  return (
    <Card flush>
      <div className="table-wrap">
        <BookingTable rows={q.data.rows} finance={can('finance.view')} base={me.company.baseCurrency} hideCustomer={kind === 'customer'} />
      </div>
    </Card>
  );
}

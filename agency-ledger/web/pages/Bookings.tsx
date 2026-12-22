import { useEffect, useState } from 'react';
import { SERVICES, serviceLabel, type Currency } from '../../shared/domain.ts';
import { qs, useQuery } from '../lib/api.ts';
import { date, money, monthStartIso, profitText, profitTone, totalsText } from '../lib/format.ts';
import { Link, navigate, setQuery, useLocation } from '../lib/router.tsx';
import { useSession } from '../lib/session.tsx';
import type { BookingList, BookingRow } from '../lib/types.ts';
import { Amounts, Badge, Card, DateRange, Empty, ErrorNote, Icon, Loading, Page } from '../components/ui.tsx';
import { t, tp } from '../lib/i18n.tsx';
import { VISA_STAGE_LABELS, VISA_STAGES } from '../../shared/travel.ts';

export function BookingsPage() {
  const { me, can } = useSession();
  const { query } = useLocation();
  const from = query.get('from') ?? monthStartIso(me.today);
  const to = query.get('to') ?? me.today;
  const service = query.get('service') ?? '';
  const status = query.get('status') ?? 'active';
  const visa = query.get('visa') ?? '';
  const [search, setSearch] = useState(query.get('q') ?? '');
  const [limit, setLimit] = useState(100);

  // Debounce the search box into the URL.
  useEffect(() => {
    const timer = setTimeout(() => setQuery({ q: search.trim() || null }), 250);
    return () => clearTimeout(timer);
  }, [search]);

  const q = query.get('q') ?? '';
  const list = useQuery<BookingList>(`/bookings${qs({ from, to, service, status, visa: service === 'visa' ? visa : '', q, limit })}`);
  const finance = can('finance.view');

  return (
    <Page
      title={t("Bookings")}
      sub={t("Every ticket, hotel, visa and package you have sold.")}
      actions={
        can('bookings.write') && (
          <Link to="/bookings/new" className="btn primary">
            <Icon name="plus" size={16} /> {t("New booking")}
          </Link>
        )
      }
    >
      <div className="filters">
        <DateRange today={me.today} value={{ from, to }} onChange={(r) => setQuery({ from: r.from, to: r.to })} />
        <div className="field">
          <label htmlFor="bk-service">{t("Service")}</label>
          <select id="bk-service" className="select" value={service} onChange={(e) => setQuery({ service: e.target.value || null })}>
            <option value="">{t("All services")}</option>
            {SERVICES.map((s) => (
              <option key={s.key} value={s.key}>
                {t(s.label)}
              </option>
            ))}
          </select>
        </div>
        {service === 'visa' && (
          <div className="field">
            <label htmlFor="bk-visa">{t("Visa stage")}</label>
            <select id="bk-visa" className="select" value={visa} onChange={(e) => setQuery({ visa: e.target.value || null })}>
              <option value="">{t("All stages")}</option>
              <option value="open">{t("Still in progress")}</option>
              {VISA_STAGES.map((st) => (
                <option key={st} value={st}>
                  {t(VISA_STAGE_LABELS[st])}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="field">
          <label htmlFor="bk-status">{t("Status")}</label>
          <select id="bk-status" className="select" value={status} onChange={(e) => setQuery({ status: e.target.value === 'active' ? null : e.target.value })}>
            <option value="active">{t("Current")}</option>
            <option value="void">{t("Deleted")}</option>
            <option value="all">{t("All")}</option>
          </select>
        </div>
        <div className="field grow">
          <label htmlFor="bk-search">{t("Search")}</label>
          <input
            id="bk-search"
            className="input"
            type="search"
            placeholder={t("Passenger, PNR, ticket number, customer or B-number")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      <ErrorNote error={list.error} />
      <Card flush>
        {!list.data ? (
          <Loading />
        ) : list.data.rows.length === 0 ? (
          <Empty title={t("No bookings match")}>
            <p>{t("Try another period or clear the search.")}</p>
          </Empty>
        ) : (
          <div className="table-wrap" style={{ opacity: list.loading ? 0.6 : 1 }}>
            <BookingTable rows={list.data.rows} finance={finance} base={me.company.baseCurrency} />
          </div>
        )}
      </Card>
      {list.data && list.data.rows.length > 0 && (
        <Totals list={list.data} finance={finance} base={me.company.baseCurrency} />
      )}
      {list.data && list.data.count > list.data.rows.length && (
        <div className="row" style={{ justifyContent: 'center', marginTop: 12 }}>
          <button className="btn" onClick={() => setLimit((l) => l + 100)}>
            {t('Show more ({n} left)', { n: list.data.count - list.data.rows.length })}
          </button>
        </div>
      )}
    </Page>
  );
}

export function BookingTable({
  rows,
  finance,
  base,
  hideCustomer,
}: {
  rows: BookingRow[];
  finance: boolean;
  base: Currency;
  hideCustomer?: boolean;
}) {
  return (
    <table className="table">
      <thead>
        <tr>
          <th>{t("Booking")}</th>
          <th>{t("Date")}</th>
          {!hideCustomer && <th>{t("Customer")}</th>}
          <th>{t("Details")}</th>
          <th className="num">{t("Price")}</th>
          {finance && <th className="num">{t("Cost")}</th>}
          {finance && <th className="num">{t("Profit")}</th>}
        </tr>
      </thead>
      <tbody>
        {rows.map((b) => {
          const pax = b.passengers?.split(/\r?\n|,/).map((s) => s.trim()).filter(Boolean) ?? [];
          const refunded = b.prices.filter((p) => p.refunded > 0).map((p) => ({ currency: p.currency, amount: p.refunded }));
          return (
            <tr key={b.id} className={`click ${b.status === 'void' ? 'void' : ''}`} onClick={() => navigate(`/bookings/${b.id}`)}>
              <td className="nowrap">
                <Link to={`/bookings/${b.id}`} onClick={(e) => e.stopPropagation()} className="cell-main">
                  B-{b.number}
                </Link>
                <div className="cell-sub">{(b.services?.length ? b.services : [b.service]).map((s) => t(serviceLabel(s))).join(' + ')}</div>
              </td>
              <td className="nowrap">{date(b.date, true)}</td>
              {!hideCustomer && <td>{b.customerName}</td>}
              <td>
                <div>{b.quantity > 1 && <span className="num">{b.quantity} × </span>}{b.description || (b.quantity > 1 ? t(serviceLabel(b.service)) : '—')}</div>
                <div className="cell-sub">
                  {[pax.length ? `${pax[0]}${pax.length > 1 ? ` +${pax.length - 1}` : ''}` : null, b.reference, b.travelDate ? t('travels {date}', { date: date(b.travelDate, true) }) : null]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
                {(b.status === 'void' || refunded.length > 0 || b.visaStatus || b.passportIssue) && (
                  <div className="row" style={{ marginTop: 4, gap: 6 }}>
                    {b.status === 'void' && <Badge tone="bad">{t("Deleted")}</Badge>}
                    {b.status !== 'void' && refunded.length > 0 && <Badge>{t('Refunded {amount}', { amount: totalsText(refunded) })}</Badge>}
                    {b.status !== 'void' && b.visaStatus && (
                      <Badge tone={b.visaStatus === 'rejected' ? 'bad' : b.visaStatus === 'delivered' ? 'good' : 'info'}>{t(VISA_STAGE_LABELS[b.visaStatus])}</Badge>
                    )}
                    {b.passportIssue && (
                      <Badge tone={b.passportIssue === 'ends' ? 'bad' : 'warn'}>
                        {b.passportIssue === 'ends' ? t("Passport ends before travel") : t("Passport under 6 months")}
                      </Badge>
                    )}
                  </div>
                )}
              </td>
              <td className="num"><Amounts list={b.prices} /></td>
              {finance && <td className="num"><Amounts list={b.costs} /></td>}
              {finance && <td className={`num ${profitTone(b.profitBase)}`}>{profitText(b.profitBase, base)}</td>}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Totals({ list, finance, base }: { list: BookingList; finance: boolean; base: Currency }) {
  const entries = Object.entries(list.totals) as [Currency, { sales: number; costs?: number }][];
  return (
    <div className="row" style={{ marginTop: 12, gap: 20, justifyContent: 'flex-end' }}>
      <span className="muted">{tp('{n} booking', '{n} bookings', list.count)}</span>
      {entries.map(([cur, tot]) => (
        <span key={cur} className="num">
          {t('Sales {amount}', { amount: money(tot.sales, cur) })}
          {finance && tot.costs !== undefined ? ` · ${t('cost {amount}', { amount: money(tot.costs, cur) })}` : ''}
        </span>
      ))}
      {finance && (
        <strong className={`num ${profitTone(list.profitBase)}`}>{t('Profit {amount}', { amount: profitText(list.profitBase, base) })}</strong>
      )}
    </div>
  );
}

import { useEffect, useState } from 'react';
import { SERVICES, serviceLabel, type Currency } from '../../shared/domain.ts';
import { qs, useQuery } from '../lib/api.ts';
import { date, money, monthStartIso } from '../lib/format.ts';
import { Link, navigate, setQuery, useLocation } from '../lib/router.tsx';
import { useSession } from '../lib/session.tsx';
import type { BookingList, BookingRow } from '../lib/types.ts';
import { Badge, Card, DateRange, Empty, ErrorNote, Icon, Loading, Page } from '../components/ui.tsx';

export function BookingsPage() {
  const { me, can } = useSession();
  const { query } = useLocation();
  const from = query.get('from') ?? monthStartIso(me.today);
  const to = query.get('to') ?? me.today;
  const service = query.get('service') ?? '';
  const status = query.get('status') ?? 'active';
  const [search, setSearch] = useState(query.get('q') ?? '');
  const [limit, setLimit] = useState(100);

  // Debounce the search box into the URL.
  useEffect(() => {
    const t = setTimeout(() => setQuery({ q: search.trim() || null }), 250);
    return () => clearTimeout(t);
  }, [search]);

  const q = query.get('q') ?? '';
  const list = useQuery<BookingList>(`/bookings${qs({ from, to, service, status, q, limit })}`);
  const finance = can('finance.view');

  return (
    <Page
      title="Bookings"
      sub="Every ticket, hotel, visa and package you have sold."
      actions={
        can('bookings.write') && (
          <Link to="/bookings/new" className="btn primary">
            <Icon name="plus" size={16} /> New booking
          </Link>
        )
      }
    >
      <div className="filters">
        <DateRange today={me.today} value={{ from, to }} onChange={(r) => setQuery({ from: r.from, to: r.to })} />
        <div className="field">
          <label htmlFor="bk-service">Service</label>
          <select id="bk-service" className="select" value={service} onChange={(e) => setQuery({ service: e.target.value || null })}>
            <option value="">All services</option>
            {SERVICES.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="bk-status">Status</label>
          <select id="bk-status" className="select" value={status} onChange={(e) => setQuery({ status: e.target.value === 'active' ? null : e.target.value })}>
            <option value="active">Current</option>
            <option value="void">Deleted</option>
            <option value="all">All</option>
          </select>
        </div>
        <div className="field grow">
          <label htmlFor="bk-search">Search</label>
          <input
            id="bk-search"
            className="input"
            type="search"
            placeholder="Passenger, PNR, ticket number, customer or B-number"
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
          <Empty title="No bookings match">
            <p>Try another period or clear the search.</p>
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
            Show more ({list.data.count - list.data.rows.length} left)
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
          <th>Booking</th>
          <th>Date</th>
          {!hideCustomer && <th>Customer</th>}
          <th>Details</th>
          <th className="num">Price</th>
          {finance && <th className="num">Cost</th>}
          {finance && <th className="num">Profit</th>}
        </tr>
      </thead>
      <tbody>
        {rows.map((b) => {
          const pax = b.passengers?.split(/\r?\n|,/).map((s) => s.trim()).filter(Boolean) ?? [];
          return (
            <tr key={b.id} className={`click ${b.status === 'void' ? 'void' : ''}`} onClick={() => navigate(`/bookings/${b.id}`)}>
              <td className="nowrap">
                <Link to={`/bookings/${b.id}`} onClick={(e) => e.stopPropagation()} className="cell-main">
                  B-{b.number}
                </Link>
                <div className="cell-sub">{serviceLabel(b.service)}</div>
              </td>
              <td className="nowrap">{date(b.date, true)}</td>
              {!hideCustomer && <td>{b.customerName}</td>}
              <td>
                <div>{b.description || '—'}</div>
                <div className="cell-sub">
                  {[pax.length ? `${pax[0]}${pax.length > 1 ? ` +${pax.length - 1}` : ''}` : null, b.reference, b.travelDate ? `travels ${date(b.travelDate, true)}` : null]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
                {(b.status === 'void' || b.refundedPrice > 0) && (
                  <div style={{ marginTop: 4 }}>
                    {b.status === 'void' ? <Badge tone="bad">Deleted</Badge> : <Badge tone="warn">Refunded {money(b.refundedPrice, b.priceCurrency)}</Badge>}
                  </div>
                )}
              </td>
              <td className="num">{money(b.price - b.refundedPrice, b.priceCurrency)}</td>
              {finance && <td className="num">{money(b.cost - b.refundedCost, b.costCurrency)}</td>}
              {finance && <td className={`num ${b.profitBase < 0 ? 'neg' : ''}`}>{money(b.profitBase, base)}</td>}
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
      <span className="muted">{list.count} booking{list.count === 1 ? '' : 's'}</span>
      {entries.map(([cur, t]) => (
        <span key={cur} className="num">
          Sales {money(t.sales, cur)}
          {finance && t.costs !== undefined ? ` · cost ${money(t.costs, cur)}` : ''}
        </span>
      ))}
      {finance && (
        <strong className={`num ${list.profitBase < 0 ? 'neg' : ''}`}>Profit {money(list.profitBase, base)}</strong>
      )}
    </div>
  );
}

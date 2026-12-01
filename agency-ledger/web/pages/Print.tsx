import { useEffect, type ReactNode } from 'react';
import { SERVICES, voucherRef, type Currency } from '../../shared/domain.ts';
import { qs, useQuery } from '../lib/api.ts';
import { date, money } from '../lib/format.ts';
import { useLocation } from '../lib/router.tsx';
import { DEMO } from '../lib/env.ts';
import { useSession } from '../lib/session.tsx';
import type { BookingDetail, StatementSection, Voucher } from '../lib/types.ts';
import { ErrorNote, Icon, Loading } from '../components/ui.tsx';
import { StatementTable } from './Parties.tsx';

function PrintFrame({ title, docTitle, meta, children }: { title: string; docTitle: string; meta: ReactNode; children: ReactNode }) {
  const { me } = useSession();
  const c = me.company;
  useEffect(() => {
    document.title = title;
  }, [title]);
  return (
    <div className="print-root" style={{ minHeight: '100vh', paddingBottom: 24 }}>
      <div className="print-toolbar no-print">
        {DEMO ? (
          <>
            <button className="btn" onClick={() => history.back()}>
              ← Back
            </button>
            <span className="muted small" style={{ alignSelf: 'center' }}>
              In the installed app this opens in its own tab, ready to print or save as PDF.
            </span>
          </>
        ) : (
          <>
            <button className="btn primary" onClick={() => window.print()}>
              <Icon name="print" size={16} /> Print or save as PDF
            </button>
            <button className="btn" onClick={() => window.close()}>
              Close
            </button>
          </>
        )}
      </div>
      <article className="print-page">
        <header className="print-head">
          <div>
            <div style={{ fontSize: 18, fontWeight: 700 }}>{c.name}</div>
            <div style={{ color: '#555', fontSize: 13, marginTop: 4, lineHeight: 1.5 }}>
              {[c.address, c.city].filter(Boolean).join(', ')}
              {(c.address || c.city) && <br />}
              {[c.phone, c.email].filter(Boolean).join(' · ')}
            </div>
          </div>
          <div>
            <div className="print-title">{docTitle}</div>
            <div style={{ textAlign: 'right', color: '#555', fontSize: 13, marginTop: 4, lineHeight: 1.5 }}>{meta}</div>
          </div>
        </header>
        {children}
      </article>
    </div>
  );
}

/* ---------------------------------------------------------------- invoice */

export function PrintBooking({ id }: { id: number }) {
  const { me } = useSession();
  const q = useQuery<BookingDetail>(`/bookings/${id}`);
  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <Loading />;
  const { booking: b, customer } = q.data;
  const service = SERVICES.find((s) => s.key === b.service)?.label ?? b.service;
  const pax = (b.passengers ?? '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const ref = `B-${b.number}`;
  const due = b.price - b.refundedPrice;
  return (
    <PrintFrame
      title={`Invoice ${ref}`}
      docTitle={b.status === 'void' ? 'INVOICE — VOID' : 'INVOICE'}
      meta={
        <>
          No. {ref}
          <br />
          Date {date(b.date)}
        </>
      }
    >
      <section style={{ marginBottom: 20 }}>
        <div style={{ color: '#777', fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Bill to</div>
        <div style={{ fontWeight: 650, fontSize: 15, marginTop: 4 }}>{customer.name}</div>
        <div style={{ color: '#555', fontSize: 13 }}>{[customer.phone, customer.email].filter(Boolean).join(' · ')}</div>
      </section>
      <table className="table">
        <thead>
          <tr>
            <th>Description</th>
            <th className="num">Amount</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <div style={{ fontWeight: 600 }}>
                {service}
                {b.description ? ` — ${b.description}` : ''}
              </div>
              {pax.length > 0 && <div style={{ marginTop: 4 }}>Passengers: {pax.join(', ')}</div>}
              {b.reference && <div>Reference: {b.reference}</div>}
              {(b.travelDate || b.returnDate) && (
                <div>
                  Travel: {date(b.travelDate)}
                  {b.returnDate ? ` – ${date(b.returnDate)}` : ''}
                </div>
              )}
            </td>
            <td className="num">{money(b.price, b.priceCurrency)}</td>
          </tr>
          {q.data.refunds.map((r) => (
            <tr key={r.id}>
              <td>
                Refund {date(r.date)}
                {r.note ? ` — ${r.note}` : ''}
              </td>
              <td className="num">−{money(r.customerAmount, b.priceCurrency)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td style={{ textAlign: 'right' }}>Total</td>
            <td className="num" style={{ fontSize: 16 }}>
              {money(due, b.priceCurrency)}
            </td>
          </tr>
        </tfoot>
      </table>
      {me.company.invoiceNote && <p style={{ marginTop: 24, whiteSpace: 'pre-line', color: '#444' }}>{me.company.invoiceNote}</p>}
      <div className="signatures">
        <div>Issued by</div>
        <div>Customer signature</div>
      </div>
    </PrintFrame>
  );
}

/* ---------------------------------------------------------------- voucher */

export function PrintVoucher({ id }: { id: number }) {
  const q = useQuery<{ voucher: Voucher & { label: string } }>(`/vouchers/${id}`);
  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <Loading />;
  const v = q.data.voucher;
  const ref = voucherRef(v.type, v.number);
  const title = { receipt: 'RECEIPT', payment: 'PAYMENT VOUCHER', expense: 'EXPENSE VOUCHER', transfer: 'TRANSFER VOUCHER' }[v.type];
  const cross = v.appliedCurrency && v.appliedCurrency !== v.currency;
  return (
    <PrintFrame
      title={`${ref}`}
      docTitle={v.status === 'void' ? `${title} — VOID` : title}
      meta={
        <>
          No. {ref}
          <br />
          Date {date(v.date)}
        </>
      }
    >
      <table className="table" style={{ fontSize: 15 }}>
        <tbody>
          {v.partyName && (
            <Row label={v.type === 'receipt' ? 'Received from' : 'Paid to'}>
              <strong>{v.partyName}</strong>
            </Row>
          )}
          {v.type === 'expense' && <Row label="For">{v.counterAccountName}</Row>}
          <Row label="Amount">
            <strong style={{ fontSize: 20 }}>{money(v.amount, v.currency)}</strong>
          </Row>
          {cross && (
            <Row label="Settles">
              {money(v.appliedAmount, v.appliedCurrency as Currency)} of the {v.appliedCurrency} balance
            </Row>
          )}
          {v.type === 'transfer' && (
            <Row label="To">
              {v.counterAccountName}
              {v.counterCurrency !== v.currency && ` · ${money(v.counterAmount, v.counterCurrency as Currency)}`}
            </Row>
          )}
          <Row label={v.type === 'receipt' ? 'Into' : 'From'}>{v.moneyAccountName}</Row>
          {v.bookingNumber && <Row label="Booking">B-{v.bookingNumber}</Row>}
          {v.reference && <Row label="Reference">{v.reference}</Row>}
          {v.memo && <Row label="Note">{v.memo}</Row>}
        </tbody>
      </table>
      <div className="signatures">
        <div>{v.type === 'receipt' ? 'Received by' : 'Paid by'}</div>
        <div>{v.type === 'receipt' ? 'Paid by' : 'Received by'}</div>
      </div>
    </PrintFrame>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <tr>
      <td style={{ width: 170, color: '#666' }}>{label}</td>
      <td>{children}</td>
    </tr>
  );
}

/* -------------------------------------------------------------- statement */

export function PrintStatement({ id }: { id: number }) {
  const { query } = useLocation();
  const q = useQuery<{ party: { name: string; kind: 'customer' | 'supplier'; phone: string | null }; from: string; to: string; sections: StatementSection[] }>(
    `/parties/${id}/statement${qs({ from: query.get('from'), to: query.get('to') })}`,
  );
  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <Loading />;
  const { party, from, to, sections } = q.data;
  return (
    <PrintFrame
      title={`Statement · ${party.name}`}
      docTitle="STATEMENT"
      meta={
        <>
          {date(from)} – {date(to)}
        </>
      }
    >
      <section style={{ marginBottom: 20 }}>
        <div style={{ color: '#777', fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
          {party.kind === 'customer' ? 'Customer' : 'Supplier'}
        </div>
        <div style={{ fontWeight: 650, fontSize: 15, marginTop: 4 }}>{party.name}</div>
        {party.phone && <div style={{ color: '#555', fontSize: 13 }}>{party.phone}</div>}
      </section>
      {sections.length === 0 ? (
        <p>No transactions in this period.</p>
      ) : (
        <div className="stack">
          {sections.map((s) => (
            <div key={s.currency}>
              <h3 style={{ margin: '4px 0 8px' }}>{s.currency}</h3>
              <StatementTable section={s} up={party.kind === 'customer' ? 'Charges' : 'Purchases'} down="Payments & credits" from={from} print />
            </div>
          ))}
          <p style={{ fontWeight: 650 }}>
            {party.kind === 'customer' ? `Balance due from ${party.name}` : `Balance due to ${party.name}`}:{' '}
            {sections.map((s) => money(s.closing, s.currency)).join(' · ')}
          </p>
        </div>
      )}
    </PrintFrame>
  );
}

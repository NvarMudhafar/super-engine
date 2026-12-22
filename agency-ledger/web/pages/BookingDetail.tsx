import { useEffect, useRef, useState } from 'react';
import { SERVICES, voucherRef, type Currency } from '../../shared/domain.ts';
import { post, useQuery } from '../lib/api.ts';
import { date, dateTime, money, profitText, profitTone, usdRate, totalsText } from '../lib/format.ts';
import { Link, PrintLink, useLocation } from '../lib/router.tsx';
import { serviceLabel } from '../../shared/domain.ts';
import { useSession, useToast } from '../lib/session.tsx';
import type { BookingDetail } from '../lib/types.ts';
import { refundKept, RefundForm, VoidForm, VoucherForm } from '../components/forms.tsx';
import { Amounts, Badge, Card, ErrorNote, Icon, Loading, Modal, Page } from '../components/ui.tsx';
import { accountName, memoText } from '../lib/labels.ts';
import { ltr, t, tp } from '../lib/i18n.tsx';
import { FlightList, PassportBadge } from './BookingForm.tsx';
import { VISA_STAGE_LABELS, VISA_STAGES, type VisaStage } from '../../shared/travel.ts';

/** The traveller documents a booking prints: one itinerary for its flights, a voucher for each stay or trip. */
export function travelDocuments(d: BookingDetail): { to: string; label: string }[] {
  const items = d.items?.length ? d.items : [{ id: 0, service: d.booking.service, description: d.booking.description }];
  const out: { to: string; label: string }[] = [];
  const vouchers = items.filter((i) => travelDocument(i.service)?.path === 'travel-voucher');
  for (const i of vouchers) {
    const label = t(travelDocument(i.service)!.label);
    out.push({
      to: `/print/travel-voucher/${d.booking.id}${i.id ? `?item=${i.id}` : ''}`,
      // Two vouchers of a kind are told apart by what they are for.
      label: vouchers.filter((v) => v.service === i.service).length > 1 && i.description ? `${label}: ${i.description}` : label,
    });
  }
  return out;
}

/** The tickets of a booking, for its itineraries (a booking saved before items: the booking, if a ticket). */
function ticketItems(d: BookingDetail) {
  const isTicket = (s: string) => s === 'flight' || s === 'change';
  return d.items?.length ? d.items.filter((i) => isTicket(i.service)) : isTicket(d.booking.service) ? [null] : [];
}

/** "Itinerary": one ticket prints straight away; several open a checklist to choose which. */
function ItineraryButton({ d }: { d: BookingDetail }) {
  const tickets = ticketItems(d);
  const [open, setOpen] = useState(false);
  if (!tickets.length) return null;
  const label = (
    <>
      <Icon name="print" size={16} /> {t("Itinerary")}
    </>
  );
  if (tickets.length === 1) {
    return (
      <PrintLink className="btn" to={`/print/itinerary/${d.booking.id}`}>
        {label}
      </PrintLink>
    );
  }
  return (
    <>
      <button className="btn" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {label}
      </button>
      {open && <ItineraryPicker d={d} tickets={tickets.filter((i): i is NonNullable<typeof i> => !!i)} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Tick the tickets to print; each prints on its own page, one per traveller. */
function ItineraryPicker({ d, tickets, onClose }: { d: BookingDetail; tickets: BookingDetail['items']; onClose: () => void }) {
  // All ticked to start: printing every ticket is the usual case.
  const [picked, setPicked] = useState<number[]>(() => tickets.map((i) => i.id));
  const all = picked.length === tickets.length;
  const toggle = (id: number) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  // In the booking's order, whatever order they were ticked in.
  const chosen = tickets.filter((i) => picked.includes(i.id)).map((i) => i.id);
  const href = `/print/itinerary/${d.booking.id}?items=${chosen.join(',')}`;
  return (
    <Modal
      title={t("Which itineraries?")}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {t("Cancel")}
          </button>
          {chosen.length ? (
            <PrintLink className="btn primary" to={href} onClick={onClose}>
              <Icon name="print" size={16} /> {tp('Print {n} itinerary', 'Print {n} itineraries', chosen.length)}
            </PrintLink>
          ) : (
            <button type="button" className="btn primary" disabled>
              {t("Tick at least one")}
            </button>
          )}
        </>
      }
    >
      <p className="muted" style={{ marginTop: 0 }}>
        {t("Each ticket prints on its own page, so every traveller gets their own.")}
      </p>
      <div className="pick-head">
        <span className="muted small">{t('{n} of {total} ticked', { n: chosen.length, total: tickets.length })}</span>
        <button type="button" className="btn ghost sm" onClick={() => setPicked(all ? [] : tickets.map((i) => i.id))}>
          {all ? t("Clear") : t("Select all")}
        </button>
      </div>
      <div className="pick-list" role="group" aria-label={t("Tickets")}>
        {tickets.map((i) => {
          const pax = (i.passengers ?? '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
          const meta = [pax.join(', '), i.reference && t('PNR {ref}', { ref: i.reference }), i.travelDate && date(i.travelDate, true)].filter(Boolean);
          return (
            <label key={i.id} className={`pick-row ${picked.includes(i.id) ? 'on' : ''}`}>
              <input type="checkbox" checked={picked.includes(i.id)} onChange={() => toggle(i.id)} />
              <span className="pick-text">
                <strong>{i.description || t(serviceLabel(i.service))}</strong>
                {meta.length > 0 && <span className="cell-sub">{meta.join(' · ')}</span>}
              </span>
            </label>
          );
        })}
      </div>
    </Modal>
  );
}

/** Which traveller document a booking prints: an itinerary for flights, a voucher for stays and trips. */
export function travelDocument(service: string): { path: string; label: string } | null {
  if (service === 'flight' || service === 'change') return { path: 'itinerary', label: 'Itinerary' };
  if (service === 'hotel') return { path: 'travel-voucher', label: 'Hotel voucher' };
  if (service === 'visa') return null;
  return { path: 'travel-voucher', label: 'Voucher' };
}

export function BookingPage({ id }: { id: number }) {
  const { can, me, tools } = useSession();
  const toast = useToast();
  const q = useQuery<BookingDetail>(`/bookings/${id}`);
  const [modal, setModal] = useState<'receive' | 'refund' | 'void' | null>(null);
  // Arriving from "Refund" on the new-booking screen: open the refund form once.
  const { query } = useLocation();
  const askedRefund = useRef(query.get('refund') === '1');
  useEffect(() => {
    if (!askedRefund.current || !q.data) return;
    askedRefund.current = false;
    if (q.data.booking.status === 'active' && can('bookings.refund')) setModal('refund');
  }, [q.data, can]);

  if (q.error && !q.data) return <ErrorNote error={q.error} />;
  if (!q.data) return <Loading />;
  const { booking: b, customer, supplier, agent, refunds, vouchers, entries } = q.data;
  const items = q.data.items ?? [];
  const several = items.length > 1;
  const finance = can('finance.view');
  const active = b.status === 'active';
  // What the customer has paid for this booking in a currency, less anything handed back to them.
  const receivedIn = (cur: Currency) =>
    vouchers
      .filter((v) => v.status === 'active' && v.partyId === customer.id && v.appliedCurrency === cur)
      .reduce((s, v) => s + (v.type === 'receipt' ? 1 : v.type === 'payment' ? -1 : 0) * (v.appliedAmount ?? 0), 0);
  // Each currency is settled on its own: dollars paid leave the dinars still owed.
  const dues = b.prices.map((p) => {
    const net = p.amount - p.refunded;
    const received = receivedIn(p.currency);
    return { currency: p.currency, net, received, amount: Math.max(0, net - received) };
  });
  const left = dues.filter((d) => d.amount > 0);
  const paid = dues.every((d) => d.net <= 0)
    ? null
    : !left.length
      ? { tone: 'good' as const, label: t("Paid") }
      : dues.some((d) => d.received > 0)
        ? { tone: 'warn' as const, label: t('Part paid · {amount} left', { amount: totalsText(left) }) }
        : { tone: 'warn' as const, label: t("Not paid yet") };
  const givenBack = b.prices.filter((p) => p.refunded > 0).map((p) => ({ currency: p.currency, amount: p.refunded }));
  const supplierGave = (b.costs ?? []).filter((p) => p.refunded > 0).map((p) => ({ currency: p.currency, amount: p.refunded }));
  const service = SERVICES.find((s) => s.key === b.service);
  const pax = (b.passengers ?? '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const base = me.company.baseCurrency;

  return (
    <Page
      title={`B-${b.number} · ${several ? [...new Set(items.map((i) => t(SERVICES.find((s) => s.key === i.service)?.short ?? i.service)))].join(' + ') : t(service?.short ?? b.service)}`}
      crumb={{ to: '/bookings', label: t("Bookings") }}
      sub={
        <span className="row">
          {customer.name} · {date(b.date)}
          {!active && <Badge tone="bad">{t("Deleted")}</Badge>}
          {active && paid && <Badge tone={paid.tone}>{paid.label}</Badge>}
          {active && givenBack.length > 0 && <Badge>{t('Refunded {amount}', { amount: totalsText(givenBack) })}</Badge>}
        </span>
      }
      actions={
        <>
          <PrintLink className="btn" to={`/print/booking/${b.id}`}>
            <Icon name="print" size={16} /> {t("Invoice")}
          </PrintLink>
          <ItineraryButton d={q.data} />
          {travelDocuments(q.data).map((doc) => (
            <PrintLink key={doc.to} className="btn" to={doc.to}>
              <Icon name="print" size={16} /> {doc.label}
            </PrintLink>
          ))}
          {active && can('receipts.write') && (
            <button className="btn primary" onClick={() => setModal('receive')}>
              {t("Customer paid")}
            </button>
          )}
          {active && can('bookings.manage') && !refunds.length && (
            <Link to={`/bookings/${b.id}/edit`} className="btn">
              {t("Edit")}
            </Link>
          )}
          {active && can('bookings.refund') && (
            <button className="btn" onClick={() => setModal('refund')}>
              {t("Refund")}
            </button>
          )}
          {active && can('bookings.manage') && (
            <>
              <button className="btn danger" onClick={() => setModal('void')}>
                {t("Delete")}
              </button>
            </>
          )}
        </>
      }
    >
      {!active && b.voidReason && <div className="callout bad" style={{ marginBottom: 16 }}>{t('Deleted: {reason}', { reason: b.voidReason })}</div>}
      {active && b.passports.some((p) => p.issue) && (
        <div className={`callout ${b.passports.some((p) => p.issue === 'ends') ? 'bad' : 'warn'}`} style={{ marginBottom: 16 }}>
          {b.passports
            .filter((p) => p.issue)
            .map((p) => (
              <div key={p.name}>
                {p.issue === 'ends'
                  ? t('{name}’s passport ends on {date}, before the trip.', { name: p.name, date: date(p.expiry) })
                  : t('{name}’s passport ends on {date}, less than 6 months after the trip starts.', { name: p.name, date: date(p.expiry) })}
              </div>
            ))}
        </div>
      )}
      {b.visaStatus && (
        <VisaStageCard
          id={b.id}
          stage={b.visaStatus}
          since={b.visaStatusAt}
          canMove={active && can('bookings.write')}
          onMoved={(stage) => {
            toast(t('Visa stage: {stage}', { stage: t(VISA_STAGE_LABELS[stage]) }));
            q.reload();
          }}
        />
      )}
      {several && (
        <div style={{ marginBlock: 16 }}>
        <Card title={t("What was sold")} flush>
          <div className="table-wrap">
            <table className="table items-table">
              <thead>
                <tr>
                  <th>{t("Service")}</th>
                  <th>{t("Description")}</th>
                  {finance && <th>{t("Supplier")}</th>}
                  <th className="num">{t("Price")}</th>
                  {finance && <th className="num">{t("Cost")}</th>}
                  {finance && <th className="num">{t("Profit")}</th>}
                </tr>
              </thead>
              <tbody>
                {items.map((i) => (
                  <tr key={i.id}>
                    <td className="svc">{t(serviceLabel(i.service))}</td>
                    <td>
                      {i.quantity > 1 && <strong className="num">{i.quantity} × </strong>}
                      {i.description ?? (i.quantity > 1 ? t(serviceLabel(i.service)) : '—')}
                      {i.passengers && <div className="cell-sub">{i.passengers.split(/\r?\n/).filter(Boolean).join(', ')}</div>}
                      {(i.reference || i.travelDate) && (
                        <div className="cell-sub">
                          {[i.reference && ltr(i.reference), i.travelDate && `${date(i.travelDate, true)}${i.returnDate ? ` – ${date(i.returnDate, true)}` : ''}`]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      )}
                      {i.refundedPrice > 0 && ' '}
                      {i.refundedPrice > 0 && <Badge>{t('Refunded {amount}', { amount: money(i.refundedPrice, i.priceCurrency) })}</Badge>}
                    </td>
                    {finance && <td>{i.supplierId ? <Link to={`/suppliers/${i.supplierId}`}>{i.supplierName}</Link> : '—'}</td>}
                    <td className="num">
                      {money(i.price, i.priceCurrency)}
                      {i.quantity > 1 && <div className="cell-sub">{t('{amount} each', { amount: money(i.price / i.quantity, i.priceCurrency) })}</div>}
                    </td>
                    {finance && <td className="num">{money(i.cost, i.costCurrency)}</td>}
                    {finance && <td className={`num ${profitTone(i.profitBase)}`}>{profitText(i.profitBase, base)}</td>}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={finance ? 3 : 2}>{t("Total")}</td>
                  <td className="num"><Amounts list={b.prices} gross /></td>
                  {finance && <td className="num"><Amounts list={b.costs} gross /></td>}
                  {finance && <td className={`num ${profitTone(b.profitBase)}`}>{profitText(b.profitBase, base)}</td>}
                </tr>
              </tfoot>
            </table>
          </div>
        </Card>
        </div>
      )}
      <div className="grid-2" style={{ alignItems: 'start' }}>
        <Card title={t("Booking")}>
          <dl className="dl">
            <dt>{t("Customer")}</dt>
            <dd>
              <Link to={`/customers/${customer.id}`}>{customer.name}</Link>
              {customer.phone && <div className="cell-sub">{ltr(customer.phone)}</div>}
            </dd>
            {!several && (
              <>
                <dt>{t("Service")}</dt>
                <dd>
                  {b.quantity > 1 && <span className="num">{b.quantity} × </span>}
                  {service ? t(service.label) : b.service}
                </dd>
              </>
            )}
            {!several && b.description && (
              <>
                <dt>{t("Description")}</dt>
                <dd>{b.description}</dd>
              </>
            )}
            <dt>{t("Passengers")}</dt>
            <dd>{pax.length ? pax.map((p) => <div key={p}>{p}</div>) : '—'}</dd>
            {!several && b.reference && (
              <>
                <dt>{t("Reference")}</dt>
                <dd className="num">{b.reference}</dd>
              </>
            )}
            {(b.travelDate || b.returnDate) && (
              <>
                <dt>{t("Travel")}</dt>
                <dd>
                  {date(b.travelDate)}
                  {b.returnDate ? ` – ${date(b.returnDate)}` : ''}
                </dd>
              </>
            )}
            {!several && (
              <>
                <dt>{t("Bought from")}</dt>
                <dd>{supplier ? finance ? <Link to={`/suppliers/${supplier.id}`}>{supplier.name}</Link> : supplier.name : '—'}</dd>
              </>
            )}
            <dt>{t("Sales agent")}</dt>
            <dd>{agent?.name ?? '—'}</dd>
            {b.notes && (
              <>
                <dt>{t("Notes")}</dt>
                <dd>{b.notes}</dd>
              </>
            )}
            <dt>{t("Recorded")}</dt>
            <dd className="muted">
              {dateTime(b.createdAt)}
              {b.updatedAt !== b.createdAt && ` · ${t('changed {date}', { date: dateTime(b.updatedAt) })}`}
            </dd>
          </dl>
        </Card>

        <div className="stack">
          {(b.segments.length > 0 || b.tickets.length > 0 || b.passports.length > 0) && (
            <Card title={t("Travel details")}>
              {b.segments.length > 0 && <FlightList segments={b.segments} />}
              {b.tickets.length > 0 && (
                <dl className="dl" style={{ marginTop: 10 }}>
                  {b.tickets.map((tk) => (
                    <div key={tk.number} style={{ display: 'contents' }}>
                      <dt>{t("Ticket")}</dt>
                      <dd>
                        <bdi className="num">{tk.number}</bdi>
                        {tk.passenger && <span className="muted"> · {tk.passenger}</span>}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
              {b.passports.length > 0 && (
                <dl className="dl" style={{ marginTop: 10 }}>
                  {b.passports.map((p) => (
                    <div key={p.name} style={{ display: 'contents' }}>
                      <dt>{p.name}</dt>
                      <dd>
                        {p.number && <bdi className="num">{p.number}</bdi>}
                        {p.expiry && <span className="muted"> · {t('ends {date}', { date: date(p.expiry) })}</span>}{' '}
                        {active && <PassportBadge expiry={p.expiry} travelDate={b.travelDate} today={me.today} />}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </Card>
          )}
          <Card title={t("Money")}>
            <table className="table">
              <tbody>
                <tr>
                  <td>
                    {t("Customer pays")}
                    {b.quantity > 1 && (
                      <div className="cell-sub num">
                        {b.quantity} × {money(b.prices[0].amount / b.quantity, b.prices[0].currency)}
                      </div>
                    )}
                  </td>
                  <td className="num"><Amounts list={b.prices} gross /></td>
                </tr>
                {givenBack.length > 0 && (
                  <tr>
                    <td>{t("Refunded to customer")}</td>
                    <td className="num"><Amounts list={givenBack} minus /></td>
                  </tr>
                )}
                {finance && (
                  <>
                    <tr>
                      <td>{several ? t("You pay suppliers") : t("You pay the supplier")}</td>
                      <td className="num"><Amounts list={b.costs} gross /></td>
                    </tr>
                    {supplierGave.length > 0 && (
                      <tr>
                        <td>{t("Supplier gave back")}</td>
                        <td className="num"><Amounts list={supplierGave} minus /></td>
                      </tr>
                    )}
                    <tr className="total">
                      <td>{t("Your profit")}</td>
                      <td className={`num ${profitTone(b.profitBase)}`}>{profitText(b.profitBase, base)}</td>
                    </tr>
                  </>
                )}
              </tbody>
            </table>
            {b.rates && (
              <p className="muted small" style={{ marginTop: 10, marginBottom: 0 }}>
                {t("Exchange rate for this sale:")}{' '}
                <span className="num">
                  {(Object.entries(b.rates) as [Currency, number][]).map(([c, r]) => usdRate(c, r)).join(' · ')}
                </span>
              </p>
            )}
            {active && (
              <div className="muted small" style={{ marginTop: 10 }}>
                {dues.map((d) => (
                  <div key={d.currency}>
                    {t("Paid so far:")} <span className="num">{money(d.received, d.currency)}</span> {t("of")}{' '}
                    <span className="num">{money(d.net, d.currency)}</span>.
                  </div>
                ))}
                {left.length > 0 && <div>{t("If they paid without choosing this booking, the money is on their statement.")}</div>}
              </div>
            )}
          </Card>

          {refunds.length > 0 && (
            <Card title={t("Refunds")} flush>
              <table className="table">
                <thead>
                  <tr>
                    <th>{t("Date")}</th>
                    <th>{t("Note")}</th>
                    <th className="num">{t("To customer")}</th>
                    {finance && <th className="num">{t("From supplier")}</th>}
                    {finance && <th className="num">{t("You kept")}</th>}
                  </tr>
                </thead>
                <tbody>
                  {refunds.map((r) => (
                    <tr key={r.id}>
                      <td className="nowrap">{date(r.date, true)}</td>
                      <td>{r.note ?? '—'}</td>
                      <td className="num">{money(r.customerAmount, r.customerCurrency)}</td>
                      {finance && <td className="num">{money(r.supplierAmount, r.supplierCurrency)}</td>}
                      {finance && (
                        <td className="num">
                          {(() => {
                            const kept = refundKept(r, r.customerCurrency, r.supplierCurrency, me.company.baseCurrency, { ...me.rates, ...(b.rates ?? {}) });
                            return kept ? money(kept.value, kept.cur) : '—';
                          })()}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}

          {vouchers.length > 0 && (
            <Card title={t("Payments for this booking")} flush>
              <table className="table">
                <tbody>
                  {vouchers.map((v) => (
                    <tr key={v.id} className={v.status === 'void' ? 'void' : ''}>
                      <td className="nowrap">
                        <Link to={`/cash/vouchers/${v.id}`}>{voucherRef(v.type, v.number)}</Link>
                      </td>
                      <td className="nowrap">{date(v.date, true)}</td>
                      <td>{accountName(v.accountName)}</td>
                      <td className="num">
                        {money(v.amount, v.currency)}
                        {v.appliedCurrency && v.appliedCurrency !== v.currency && (
                          <div className="cell-sub">{t('pays off {amount}', { amount: money(v.appliedAmount, v.appliedCurrency) })}</div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </div>
      </div>

      {tools && entries.length > 0 && (
        <details style={{ marginTop: 16 }}>
          <summary className="muted" style={{ cursor: 'pointer' }}>
            {t('Accounting entries ({n})', { n: entries.length })}
          </summary>
          <div className="stack" style={{ marginTop: 12 }}>
            {entries.map((e) => (
              <Card key={e.id} title={<span className="small">J-{e.number} · {date(e.date)} · {memoText(e.memo)}</span>} flush>
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>{t("Account")}</th>
                        <th className="num">{t("Debit")}</th>
                        <th className="num">{t("Credit")}</th>
                        <th className="num">{t('In {currency}', { currency: base })}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {e.lines.map((l, i) => (
                        <tr key={i}>
                          <td>
                            <span className="faint">{l.code}</span> {accountName(l.account)}
                            {l.party && <span className="muted"> · {l.party}</span>}
                          </td>
                          <td className="num">{l.amount > 0 ? money(l.amount, l.currency) : ''}</td>
                          <td className="num">{l.amount < 0 ? money(-l.amount, l.currency) : ''}</td>
                          <td className="num muted">{money(l.baseAmount, base)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            ))}
          </div>
        </details>
      )}

      {modal === 'receive' && (
        <VoucherForm
          type="receipt"
          preset={{
            partyId: customer.id,
            partyKind: 'customer',
            bookingId: b.id,
            currency: (left[0] ?? dues[0]).currency,
            amount: left[0]?.amount,
            // Dollars and dinars owed on one booking: which of them is being paid.
            dues: left,
            rates: b.rates,
          }}
          onClose={() => setModal(null)}
          onSaved={() => q.reload()}
        />
      )}
      {modal === 'refund' && (
        <RefundForm
          booking={b}
          items={items}
          receivedIn={receivedIn}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            toast(can('cash.write') ? t("Refund recorded") : t("Refund recorded. The accountant hands back the money."));
            q.reload();
          }}
        />
      )}
      {modal === 'void' && (
        <VoidForm
          what={`B-${b.number}`}
          path={`/bookings/${b.id}/void`}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            toast(t('{ref} deleted', { ref: `B-${b.number}` }));
            q.reload();
          }}
        />
      )}
    </Page>
  );
}

/** Where the visa application is; one tap moves it on. */
function VisaStageCard({ id, stage, since, canMove, onMoved }: { id: number; stage: VisaStage; since: string | null; canMove: boolean; onMoved: (s: VisaStage) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const move = async (to: VisaStage) => {
    if (busy || to === stage) return;
    setBusy(true);
    setError(undefined);
    try {
      await post(`/bookings/${id}/visa`, { status: to });
      onMoved(to);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title={t("Visa application")}>
      <div className="visa-stages" role="radiogroup" aria-label={t("Visa stage")}>
        {VISA_STAGES.map((s) => (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={s === stage}
            className={`visa-stage ${s} ${s === stage ? 'on' : ''}`}
            disabled={!canMove || busy}
            onClick={() => move(s)}
          >
            {t(VISA_STAGE_LABELS[s])}
          </button>
        ))}
      </div>
      {since && <p className="muted small" style={{ marginBottom: 0 }}>{t('Since {date}', { date: dateTime(since) })}</p>}
      <ErrorNote error={error} />
    </Card>
  );
}

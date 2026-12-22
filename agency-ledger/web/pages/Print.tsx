import { useEffect, type CSSProperties, type ReactNode, useRef, useState, useLayoutEffect } from 'react';
import { paginate } from '../lib/paginate.ts';
import { SERVICES, voucherRef, type Currency } from '../../shared/domain.ts';
import { qs, useQuery } from '../lib/api.ts';
import { date, money } from '../lib/format.ts';
import { useLocation } from '../lib/router.tsx';
import { DEMO, OFFICE } from '../lib/env.ts';
import { useSession } from '../lib/session.tsx';
import type { BookingDetail, StatementSection, Voucher } from '../lib/types.ts';
import { Amounts, ErrorNote, Icon, Loading } from '../components/ui.tsx';
import { StatementTable } from './Parties.tsx';
import { accountName } from '../lib/labels.ts';
import { ltr, t } from '../lib/i18n.tsx';
import { APRICOT, Fold } from '../components/brand.tsx';
import { useAgencyLogo } from '../lib/logo.ts';
import { AIRLINES } from '../../shared/travel.ts';
import { nights } from '../../shared/travel.ts';

/** One page's part of the document. */
function PageBody({ nodes }: { nodes: Node[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => ref.current?.replaceChildren(...nodes), [nodes]);
  return <div className="print-body" ref={ref} />;
}

function PrintFrame({
  title,
  docTitle,
  meta,
  end,
  foot,
  children,
  toolbar = true,
}: {
  title: string;
  docTitle: string;
  meta: ReactNode;
  /** Off for the second page on of a printout of several (itineraries). */
  toolbar?: boolean;
  /** How the document ends (the total, a note): kept together on one page. */
  end?: ReactNode;
  /** Kept at the foot of the page, above the credit (signature lines). */
  foot?: ReactNode;
  children: ReactNode;
}) {
  const { me } = useSession();
  const c = me.company;
  const logo = useAgencyLogo();
  useEffect(() => {
    document.title = title;
  }, [title]);
  // Laid out once out of sight, then dealt into pages, each with its own footer.
  const source = useRef<HTMLDivElement>(null);
  const bench = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState<Node[][]>([]);
  useLayoutEffect(() => {
    const from = source.current;
    const on = bench.current;
    if (!from || !on) return;
    const split = () => setPages(paginate(from, on));
    split();
    // Again once the fonts or the logo arrive, or the document changes.
    const size = new ResizeObserver(split);
    size.observe(from);
    const change = new MutationObserver(split);
    change.observe(from, { childList: true, subtree: true, characterData: true });
    return () => {
      size.disconnect();
      change.disconnect();
    };
  }, []);
  const accent = { '--doc-accent': c.docAccent ?? APRICOT } as CSSProperties;
  return (
    <div className="print-root folio-light" style={{ minHeight: '100vh', paddingBottom: 24 }}>
      {toolbar && <div className="print-toolbar no-print">
        {DEMO ? (
          <>
            <button className="btn" onClick={() => history.back()}>
              {t("← Back")}
            </button>
            {!OFFICE && (
              <span className="muted small" style={{ alignSelf: 'center' }}>
                {t("In the installed app this opens in its own tab, ready to print or save as PDF.")}
              </span>
            )}
          </>
        ) : (
          <>
            <button className="btn primary" onClick={() => window.print()}>
              <Icon name="print" size={16} /> {t("Print or save as PDF")}
            </button>
            <button className="btn" onClick={() => window.close()}>
              {t("Close")}
            </button>
          </>
        )}
      </div>}
      <div className={`print-measure${c.docFold ? '' : ' no-fold'}`} style={accent} aria-hidden="true">
        <div className="print-body" ref={source}>
          <header className="print-head">
            <div>
              {logo && <img className="print-logo" src={logo} alt="" />}
              <div className="print-agency">{c.name}</div>
              <div className="print-sub">
                {/* bdi: an English address keeps its order on a Kurdish page ("100 Meter Street"). */}
                {(c.address || c.city) && <bdi>{[c.address, c.city].filter(Boolean).join(', ')}</bdi>}
                {(c.address || c.city) && <br />}
                {[ltr(c.phone), ltr(c.email)].filter(Boolean).join(' · ')}
              </div>
            </div>
            <div>
              <div className="print-title">{docTitle}</div>
              <div className="print-sub" style={{ textAlign: 'end' }}>{meta}</div>
            </div>
          </header>
          {children}
          {end && <div className="print-end">{end}</div>}
        </div>
        <div className="print-body" ref={bench} />
      </div>
      {pages.map((nodes, n) => (
        <article key={n} className={`print-page${c.docFold && n === 0 ? '' : ' no-fold'}`} style={accent}>
          {c.docFold && n === 0 && <Fold color={c.docAccent ?? APRICOT} />}
          <PageBody nodes={nodes} />
          {/* Takes up whatever room is left, so the credit sits at the foot of the page. */}
          <div className="print-push" aria-hidden="true" />
          {n === pages.length - 1 && foot}
          <footer className="print-credit">{t("Made with folioiraq.com")}</footer>
        </article>
      ))}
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
  const serviceName = (key: string) => {
    const known = SERVICES.find((s) => s.key === key);
    return known ? t(known.label) : key;
  };
  // One line for each thing sold (bookings saved before items had just the one).
  const lines = q.data.items;
  // How many and the price of one, once something was sold more than once.
  const counted = lines.some((i) => i.quantity > 1);
  const pax = (b.passengers ?? '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const ref = `B-${b.number}`;
  return (
    <PrintFrame
      title={t('Invoice {ref}', { ref })}
      docTitle={b.status === 'void' ? t('INVOICE — CANCELLED') : t('INVOICE')}
      end={
        <>
          <table className="table">
            <tbody>
              <tr className="print-total-row">
                <td style={{ textAlign: 'end', width: '100%' }}>{t("Total")}</td>
                <td className="num" style={{ fontSize: 16 }}>
                  <Amounts list={b.prices} />
                </td>
              </tr>
            </tbody>
          </table>
          {me.company.invoiceNote && <p style={{ marginTop: 24, whiteSpace: 'pre-line', unicodeBidi: 'plaintext', color: 'var(--folio-ink-muted)' }}>{me.company.invoiceNote}</p>}
        </>
      }
      meta={
        <>
          {t('No. {ref}', { ref })}
          <br />
          {t('Date {date}', { date: date(b.date) })}
        </>
      }
    >
      <section style={{ marginBottom: 20 }}>
        <div className="print-kicker">{t("Bill to")}</div>
        <div style={{ fontWeight: 650, fontSize: 15, marginTop: 4 }}>{customer.name}</div>
        <div className="print-sub">{[ltr(customer.phone), ltr(customer.email)].filter(Boolean).join(' · ')}</div>
      </section>
      <table className="table">
        <thead>
          <tr>
            <th>{t("Description")}</th>
            {counted && <th className="num">{t("Quantity")}</th>}
            {counted && <th className="num">{t("Price each")}</th>}
            <th className="num">{t("Amount")}</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((item, n) => (
            <tr key={n}>
              <td>
                <div style={{ fontWeight: 600 }}>
                  {serviceName(item.service)}
                  {item.description ? ` — ${item.description}` : ''}
                </div>
                {(() => {
                  // Each item's own travellers; a booking of one item, the booking's.
                  const who = 'passengers' in item && item.passengers ? item.passengers.split(/\r?\n/).map((s) => s.trim()).filter(Boolean) : n === 0 ? pax : [];
                  return who.length > 0 && <div style={{ marginTop: 4 }}>{t('Passengers: {names}', { names: who.join(', ') })}</div>;
                })()}
                {item.reference && <div>{t('Reference: {ref}', { ref: item.reference })}</div>}
                {(item.travelDate || item.returnDate) && (
                  <div>
                    {t('Travel: {date}', { date: date(item.travelDate) })}
                    {item.returnDate ? ` – ${date(item.returnDate)}` : ''}
                  </div>
                )}
              </td>
              {counted && <td className="num">{item.quantity}</td>}
              {counted && <td className="num nowrap">{money(item.price / item.quantity, item.priceCurrency)}</td>}
              <td className="num nowrap">{money(item.price, item.priceCurrency)}</td>
            </tr>
          ))}
          {q.data.refunds.map((r) => (
            <tr key={r.id}>
              <td colSpan={counted ? 3 : 1}>
                {t('Refund {date}', { date: date(r.date) })}
                {r.note ? ` — ${r.note}` : ''}
              </td>
              <td className="num">−{money(r.customerAmount, r.customerCurrency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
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
      docTitle={v.status === 'void' ? t('{title} — CANCELLED', { title: t(title) }) : t(title)}
      meta={
        <>
          {t('No. {ref}', { ref })}
          <br />
          {t('Date {date}', { date: date(v.date) })}
        </>
      }
      foot={
        <div className="signatures">
          {v.type === 'receipt' ? (
            <div>{t("Received by")}</div>
          ) : (
            <>
              <div>{t("Paid by")}</div>
              <div>{t("Received by")}</div>
            </>
          )}
        </div>
      }
    >
      <table className="table" style={{ fontSize: 15 }}>
        <tbody>
          {v.partyName && (
            <Row label={v.type === 'receipt' ? t("Received from") : t("Paid to")}>
              <strong>{v.partyName}</strong>
            </Row>
          )}
          {v.type === 'expense' && <Row label={t("For")}>{accountName(v.counterAccountName ?? '')}</Row>}
          <Row label={t("Amount")} total>
            <strong style={{ fontSize: 20 }}>{money(v.amount, v.currency)}</strong>
          </Row>
          {cross && (
            <Row label={t("Pays off")}>
              {t('{amount} of the {currency} balance', { amount: money(v.appliedAmount, v.appliedCurrency as Currency), currency: v.appliedCurrency ?? '' })}
            </Row>
          )}
          {v.type === 'transfer' && (
            <Row label={t("To")}>
              {accountName(v.counterAccountName ?? '')}
              {v.counterCurrency !== v.currency && ` · ${money(v.counterAmount, v.counterCurrency as Currency)}`}
            </Row>
          )}
          {v.type !== 'receipt' && <Row label={t("From")}>{accountName(v.moneyAccountName)}</Row>}
          {v.bookingNumber && <Row label={t("Booking")}>B-{v.bookingNumber}</Row>}
          {v.reference && <Row label={t("Reference")}>{v.reference}</Row>}
          {v.memo && <Row label={t("Note")}>{v.memo}</Row>}
        </tbody>
      </table>
    </PrintFrame>
  );
}

function Row({ label, total, children }: { label: string; total?: boolean; children: ReactNode }) {
  return (
    <tr className={total ? 'print-total-row' : undefined}>
      <td style={{ width: 170, color: total ? undefined : 'var(--folio-ink-muted)' }}>{label}</td>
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
      title={t('Statement · {name}', { name: party.name })}
      docTitle={t("STATEMENT")}
      end={
        sections.length > 0 && (
          <div className="print-total" style={{ marginTop: 18 }}>
            <span>{party.kind === 'customer' ? t('Balance due from {name}:', { name: party.name }) : t('Balance due to {name}:', { name: party.name })}</span>
            <strong className="num">{sections.map((s) => money(s.closing, s.currency)).join(' · ')}</strong>
          </div>
        )
      }
      meta={
        <>
          {date(from)} – {date(to)}
        </>
      }
    >
      <section style={{ marginBottom: 20 }}>
        <div className="print-kicker">
          {party.kind === 'customer' ? t("Customer") : t("Supplier")}
        </div>
        <div style={{ fontWeight: 650, fontSize: 15, marginTop: 4 }}>{party.name}</div>
        {party.phone && <div className="print-sub">{ltr(party.phone)}</div>}
      </section>
      {sections.length === 0 ? (
        <p>{t("No transactions in this period.")}</p>
      ) : (
        <div className="stack">
          {sections.map((s) => (
            <div key={s.currency}>
              <h3 style={{ margin: '4px 0 8px' }}>{s.currency}</h3>
              <StatementTable section={s} kind={party.kind} from={from} print />
            </div>
          ))}
        </div>
      )}
    </PrintFrame>
  );
}

/* ------------------------------------------------- traveller documents */

/** The dates' labels on a voucher, by service (as on the booking form). */
const VOUCHER_DATES: Record<string, [string, string]> = {
  hotel: ['Check-in', 'Check-out'],
  umrah_hajj: ['Departure', 'Return'],
  package: ['Start', 'End'],
  transport: ['Date', 'Return'],
  insurance: ['Cover starts', 'Cover ends'],
  other: ['Date', 'Until'],
};

/** For the travellers: their flights, names, PNR and tickets. No prices. */
export function PrintItinerary({ id }: { id: number }) {
  const { query } = useLocation();
  const q = useQuery<BookingDetail>(`/bookings/${id}`);
  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <Loading />;
  // ?items=3,5: those tickets of the booking, a page each (each traveller gets their own).
  const wanted = (query.get('items') ?? query.get('item') ?? '').split(',').filter(Boolean);
  const picked = (q.data.items ?? []).filter((i) => wanted.includes(String(i.id)));
  const pages = picked.length ? picked : [undefined];
  return (
    <>
      {pages.map((item, n) => (
        <ItineraryPage key={item?.id ?? 0} d={q.data!} item={item} toolbar={n === 0} />
      ))}
    </>
  );
}

/** One itinerary: of the booking, or of one ticket in it (its passengers, PNR and flights). */
function ItineraryPage({ d, item, toolbar }: { d: BookingDetail; item?: BookingDetail['items'][number]; toolbar: boolean }) {
  const { me } = useSession();
  const { booking, customer } = d;
  const b = item
    ? {
        ...booking,
        description: item.description,
        passengers: item.passengers ?? booking.passengers,
        reference: item.reference,
        travelDate: item.travelDate,
        returnDate: item.returnDate,
        segments: item.segments ?? [],
        tickets: item.tickets ?? [],
      }
    : booking;
  const ref = `B-${b.number}`;
  const pax = (b.passengers ?? '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const ticketOf = (name: string) => b.tickets.find((tk) => tk.passenger === name)?.number;
  const loose = b.tickets.filter((tk) => !tk.passenger || !pax.includes(tk.passenger));
  return (
    <PrintFrame
      toolbar={toolbar}
      title={t('Itinerary {ref}', { ref })}
      docTitle={t('ITINERARY')}
      end={
        <p className="print-sub" style={{ marginTop: 18 }}>
          {t("Times are local to each airport. Check in at least three hours before an international flight, with the passport named on the ticket.")}
        </p>
      }
      meta={
        <>
          {b.reference && (
            <>
              {t('PNR {ref}', { ref: b.reference })}
              <br />
            </>
          )}
          {t('No. {ref}', { ref })}
          <br />
          {t('Date {date}', { date: date(me.today) })}
        </>
      }
    >
      <section style={{ marginBottom: 20 }}>
        <div className="print-kicker">{t("Prepared for")}</div>
        <div style={{ fontWeight: 650, fontSize: 15, marginTop: 4 }}>{customer.name}</div>
      </section>
      {pax.length > 0 && (
        <table className="table" style={{ marginBottom: 20 }}>
          <thead>
            <tr>
              <th>{t("Passenger")}</th>
              <th className="num">{t("Ticket")}</th>
            </tr>
          </thead>
          <tbody>
            {pax.map((name) => (
              <tr key={name}>
                <td style={{ fontWeight: 600 }}>{name}</td>
                <td className="num">
                  <bdi>{ticketOf(name) ?? '—'}</bdi>
                </td>
              </tr>
            ))}
            {loose.map((tk) => (
              <tr key={tk.number}>
                <td>{tk.passenger ?? '—'}</td>
                <td className="num">
                  <bdi>{tk.number}</bdi>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {b.segments.length > 0 ? (
        <table className="table">
          <thead>
            <tr>
              <th>{t("Date")}</th>
              <th>{t("Flight")}</th>
              <th>{t("From")}</th>
              <th>{t("To")}</th>
              <th>{t("Departs")}</th>
              <th>{t("Arrives")}</th>
            </tr>
          </thead>
          <tbody>
            {b.segments.map((s, i) => (
              <tr key={i}>
                <td className="nowrap">{date(s.date)}</td>
                <td>
                  <bdi className="num" style={{ fontWeight: 650 }}>
                    {s.airline} {s.flight}
                  </bdi>
                  <div className="print-sub">
                    <bdi>{AIRLINES[s.airline] ?? s.airline}</bdi>
                    {s.cls ? ` · ${t('Class {cls}', { cls: s.cls })}` : ''}
                  </div>
                </td>
                <td className="num" style={{ fontWeight: 650 }}>
                  <bdi>{s.from}</bdi>
                </td>
                <td className="num" style={{ fontWeight: 650 }}>
                  <bdi>{s.to}</bdi>
                </td>
                <td className="num">
                  <bdi>{s.depart ?? '—'}</bdi>
                </td>
                <td className="num">
                  <bdi>
                    {s.arrive ?? '—'}
                    {s.nextDay ? ' +1' : ''}
                  </bdi>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <dl className="dl">
          {b.description && (
            <>
              <dt>{t("Route")}</dt>
              <dd style={{ fontWeight: 600 }}>{b.description}</dd>
            </>
          )}
          {b.travelDate && (
            <>
              <dt>{t("Departure")}</dt>
              <dd>{date(b.travelDate)}</dd>
            </>
          )}
          {b.returnDate && (
            <>
              <dt>{t("Return")}</dt>
              <dd>{date(b.returnDate)}</dd>
            </>
          )}
        </dl>
      )}
    </PrintFrame>
  );
}

/** For the travellers: a hotel voucher, or a voucher for a package, Umrah, transport or cover. No prices. */
export function PrintTravelVoucher({ id }: { id: number }) {
  const { me } = useSession();
  const { query } = useLocation();
  const q = useQuery<BookingDetail>(`/bookings/${id}`);
  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <Loading />;
  const { booking, customer } = q.data;
  // A booking of several items prints a voucher per item: the hotel's, the transfer's.
  const picked = q.data.items?.find((i) => String(i.id) === query.get('item')) ?? q.data.items?.find((i) => i.service !== 'flight' && i.service !== 'change' && i.service !== 'visa');
  const b = picked ? { ...booking, service: picked.service, description: picked.description, reference: picked.reference, travelDate: picked.travelDate, returnDate: picked.returnDate } : booking;
  const ref = `B-${b.number}`;
  const hotel = b.service === 'hotel';
  const known = SERVICES.find((s) => s.key === b.service);
  const [startLabel, endLabel] = VOUCHER_DATES[b.service] ?? VOUCHER_DATES.other;
  const pax = (b.passengers ?? '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const stay = hotel ? nights(b.travelDate, b.returnDate) : null;
  return (
    <PrintFrame
      title={t('Voucher {ref}', { ref })}
      docTitle={hotel ? t('HOTEL VOUCHER') : t('VOUCHER')}
      end={
        <p className="print-sub" style={{ marginTop: 18 }}>
          {hotel ? t("Please show this voucher at check-in.") : t("Please keep this voucher with you while you travel.")}
        </p>
      }
      meta={
        <>
          {t('No. {ref}', { ref })}
          <br />
          {t('Date {date}', { date: date(me.today) })}
        </>
      }
    >
      <dl className="dl print-voucher">
        <dt>{hotel ? t("Hotel and room") : t("Service")}</dt>
        <dd style={{ fontWeight: 650, fontSize: 15 }}>
          {hotel ? b.description || '—' : [known ? t(known.label) : b.service, b.description].filter(Boolean).join(' — ')}
        </dd>
        <dt>{hotel ? t("Guests") : t("Travellers")}</dt>
        <dd>{pax.length ? pax.map((p) => <div key={p} style={{ fontWeight: 600 }}>{p}</div>) : customer.name}</dd>
        {b.travelDate && (
          <>
            <dt>{t(startLabel)}</dt>
            <dd>{date(b.travelDate)}</dd>
          </>
        )}
        {b.returnDate && (
          <>
            <dt>{t(endLabel)}</dt>
            <dd>{date(b.returnDate)}</dd>
          </>
        )}
        {stay && (
          <>
            <dt>{t("Nights")}</dt>
            <dd className="num">{stay}</dd>
          </>
        )}
        {b.reference && (
          <>
            <dt>{hotel ? t("Confirmation number") : t("Reference")}</dt>
            <dd className="num">
              <bdi>{b.reference}</bdi>
            </dd>
          </>
        )}
        <dt>{t("Booked by")}</dt>
        <dd>{customer.name}</dd>
      </dl>
    </PrintFrame>
  );
}

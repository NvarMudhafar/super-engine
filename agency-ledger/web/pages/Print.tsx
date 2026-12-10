import { useEffect, type CSSProperties, type ReactNode } from 'react';
import { SERVICES, voucherRef, type Currency } from '../../shared/domain.ts';
import { qs, useQuery } from '../lib/api.ts';
import { date, money } from '../lib/format.ts';
import { useLocation } from '../lib/router.tsx';
import { DEMO, OFFICE } from '../lib/env.ts';
import { useSession } from '../lib/session.tsx';
import type { BookingDetail, StatementSection, Voucher } from '../lib/types.ts';
import { ErrorNote, Icon, Loading } from '../components/ui.tsx';
import { StatementTable } from './Parties.tsx';
import { accountName } from '../lib/labels.ts';
import { ltr, t } from '../lib/i18n.tsx';
import { APRICOT, Fold } from '../components/brand.tsx';
import { useAgencyLogo } from '../lib/logo.ts';

function PrintFrame({
  title,
  docTitle,
  meta,
  foot,
  children,
}: {
  title: string;
  docTitle: string;
  meta: ReactNode;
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
  return (
    <div className="print-root folio-light" style={{ minHeight: '100vh', paddingBottom: 24 }}>
      <div className="print-toolbar no-print">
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
      </div>
      <article
        className={`print-page${c.docFold ? '' : ' no-fold'}`}
        style={{ '--doc-accent': c.docAccent ?? APRICOT } as CSSProperties}
      >
        {c.docFold && <Fold color={c.docAccent ?? APRICOT} />}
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
        {/* Takes up whatever room is left, so the credit sits at the foot of the page. */}
        <div className="print-push" aria-hidden="true" />
        {foot}
        <footer className="print-credit">{t("Made with folioiraq.com")}</footer>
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
  const known = SERVICES.find((s) => s.key === b.service);
  const service = known ? t(known.label) : b.service;
  const pax = (b.passengers ?? '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const ref = `B-${b.number}`;
  const due = b.price - b.refundedPrice;
  return (
    <PrintFrame
      title={t('Invoice {ref}', { ref })}
      docTitle={b.status === 'void' ? t('INVOICE — CANCELLED') : t('INVOICE')}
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
            <th className="num">{t("Amount")}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <div style={{ fontWeight: 600 }}>
                {service}
                {b.description ? ` — ${b.description}` : ''}
              </div>
              {pax.length > 0 && <div style={{ marginTop: 4 }}>{t('Passengers: {names}', { names: pax.join(', ') })}</div>}
              {b.reference && <div>{t('Reference: {ref}', { ref: b.reference })}</div>}
              {(b.travelDate || b.returnDate) && (
                <div>
                  {t('Travel: {date}', { date: date(b.travelDate) })}
                  {b.returnDate ? ` – ${date(b.returnDate)}` : ''}
                </div>
              )}
            </td>
            <td className="num">{money(b.price, b.priceCurrency)}</td>
          </tr>
          {q.data.refunds.map((r) => (
            <tr key={r.id}>
              <td>
                {t('Refund {date}', { date: date(r.date) })}
                {r.note ? ` — ${r.note}` : ''}
              </td>
              <td className="num">−{money(r.customerAmount, b.priceCurrency)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="print-total-row">
            <td style={{ textAlign: 'end' }}>{t("Total")}</td>
            <td className="num" style={{ fontSize: 16 }}>
              {money(due, b.priceCurrency)}
            </td>
          </tr>
        </tfoot>
      </table>
      {me.company.invoiceNote && <p style={{ marginTop: 24, whiteSpace: 'pre-line', unicodeBidi: 'plaintext', color: 'var(--folio-ink-muted)' }}>{me.company.invoiceNote}</p>}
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
          <div className="print-total">
            <span>{party.kind === 'customer' ? t('Balance due from {name}:', { name: party.name }) : t('Balance due to {name}:', { name: party.name })}</span>
            <strong className="num">{sections.map((s) => money(s.closing, s.currency)).join(' · ')}</strong>
          </div>
        </div>
      )}
    </PrintFrame>
  );
}

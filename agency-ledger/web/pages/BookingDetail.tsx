import { useEffect, useRef, useState } from 'react';
import { SERVICES, voucherRef, type Currency } from '../../shared/domain.ts';
import { useQuery } from '../lib/api.ts';
import { date, dateTime, money, profitText, profitTone, usdRate } from '../lib/format.ts';
import { Link, PrintLink, useLocation } from '../lib/router.tsx';
import { useSession, useToast } from '../lib/session.tsx';
import type { BookingDetail } from '../lib/types.ts';
import { refundKept, RefundForm, VoidForm, VoucherForm } from '../components/forms.tsx';
import { Badge, Card, ErrorNote, Icon, Loading, Page } from '../components/ui.tsx';
import { accountName, memoText } from '../lib/labels.ts';
import { ltr, t } from '../lib/i18n.tsx';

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
  const finance = can('finance.view');
  const active = b.status === 'active';
  const netPrice = b.price - b.refundedPrice;
  // What the customer has paid for this booking, less anything handed back to them.
  const received = vouchers
    .filter((v) => v.status === 'active' && v.partyId === customer.id && v.appliedCurrency === b.priceCurrency)
    .reduce((s, v) => s + (v.type === 'receipt' ? 1 : v.type === 'payment' ? -1 : 0) * (v.appliedAmount ?? 0), 0);
  const paid =
    netPrice <= 0
      ? null
      : received >= netPrice
        ? { tone: 'good' as const, label: t("Paid") }
        : received > 0
          ? { tone: 'warn' as const, label: t('Part paid · {amount} left', { amount: money(netPrice - received, b.priceCurrency) }) }
          : { tone: 'warn' as const, label: t("Not paid yet") };
  const service = SERVICES.find((s) => s.key === b.service);
  const pax = (b.passengers ?? '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const base = me.company.baseCurrency;

  return (
    <Page
      title={`B-${b.number} · ${t(service?.short ?? b.service)}`}
      crumb={{ to: '/bookings', label: t("Bookings") }}
      sub={
        <span className="row">
          {customer.name} · {date(b.date)}
          {!active && <Badge tone="bad">{t("Deleted")}</Badge>}
          {active && paid && <Badge tone={paid.tone}>{paid.label}</Badge>}
          {active && b.refundedPrice > 0 && <Badge>{t('Refunded {amount}', { amount: money(b.refundedPrice, b.priceCurrency) })}</Badge>}
        </span>
      }
      actions={
        <>
          <PrintLink className="btn" to={`/print/booking/${b.id}`}>
            <Icon name="print" size={16} /> {t("Invoice")}
          </PrintLink>
          {active && can('receipts.write') && (
            <button className="btn primary" onClick={() => setModal('receive')}>
              {t("Customer paid")}
            </button>
          )}
          {active && can('bookings.manage') && b.refundedPrice === 0 && b.refundedCost === 0 && (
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
      <div className="grid-2" style={{ alignItems: 'start' }}>
        <Card title={t("Booking")}>
          <dl className="dl">
            <dt>{t("Customer")}</dt>
            <dd>
              <Link to={`/customers/${customer.id}`}>{customer.name}</Link>
              {customer.phone && <div className="cell-sub">{ltr(customer.phone)}</div>}
            </dd>
            <dt>{t("Service")}</dt>
            <dd>{service ? t(service.label) : b.service}</dd>
            {b.description && (
              <>
                <dt>{t("Description")}</dt>
                <dd>{b.description}</dd>
              </>
            )}
            <dt>{t("Passengers")}</dt>
            <dd>{pax.length ? pax.map((p) => <div key={p}>{p}</div>) : '—'}</dd>
            {b.reference && (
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
            <dt>{t("Bought from")}</dt>
            <dd>{supplier ? finance ? <Link to={`/suppliers/${supplier.id}`}>{supplier.name}</Link> : supplier.name : '—'}</dd>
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
          <Card title={t("Money")}>
            <table className="table">
              <tbody>
                <tr>
                  <td>{t("Customer pays")}</td>
                  <td className="num">{money(b.price, b.priceCurrency)}</td>
                </tr>
                {b.refundedPrice > 0 && (
                  <tr>
                    <td>{t("Refunded to customer")}</td>
                    <td className="num">−{money(b.refundedPrice, b.priceCurrency)}</td>
                  </tr>
                )}
                {finance && (
                  <>
                    <tr>
                      <td>{t("You pay the supplier")}</td>
                      <td className="num">{money(b.cost, b.costCurrency)}</td>
                    </tr>
                    {b.refundedCost > 0 && (
                      <tr>
                        <td>{t("Supplier gave back")}</td>
                        <td className="num">−{money(b.refundedCost, b.costCurrency)}</td>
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
              <p className="muted small" style={{ marginTop: 10 }}>
                {t("Paid so far:")} <span className="num">{money(received, b.priceCurrency)}</span> {t("of")}{' '}
                <span className="num">{money(netPrice, b.priceCurrency)}</span>.{' '}
                {received < netPrice && t("If they paid without choosing this booking, the money is on their statement.")}
              </p>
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
                      <td className="num">{money(r.customerAmount, b.priceCurrency)}</td>
                      {finance && <td className="num">{money(r.supplierAmount, b.costCurrency)}</td>}
                      {finance && (
                        <td className="num">
                          {(() => {
                            const kept = refundKept(r, b.priceCurrency, b.costCurrency, me.company.baseCurrency, { ...me.rates, ...(b.rates ?? {}) });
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
            currency: b.priceCurrency,
            amount: Math.max(0, netPrice - received) || undefined,
            rates: b.rates,
          }}
          onClose={() => setModal(null)}
          onSaved={() => q.reload()}
        />
      )}
      {modal === 'refund' && (
        <RefundForm
          booking={b}
          received={received}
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

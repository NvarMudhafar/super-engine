import { useEffect, useState, type FormEvent } from 'react';
import { SERVICES, serviceLabel, type Currency, type Service } from '../../shared/domain.ts';
import { post, put, qs, useQuery } from '../lib/api.ts';
import { date, money, profitText, rateText, toBase, usdRate } from '../lib/format.ts';
import { Link, navigate, useLocation } from '../lib/router.tsx';
import { useSession, useToast } from '../lib/session.tsx';
import type { BookingDetail, BookingList, UserRow } from '../lib/types.ts';
import { PartyPicker } from '../components/parties.tsx';
import { Badge, Card, Empty, ErrorNote, Field, Loading, MoneyField, Page } from '../components/ui.tsx';
import { t } from '../lib/i18n.tsx';

interface FormState {
  date: string;
  service: Service;
  customerId: number | null;
  supplierId: number | null;
  description: string;
  passengers: string;
  reference: string;
  travelDate: string;
  returnDate: string;
  price: number | null;
  priceCurrency: Currency;
  cost: number | null;
  costCurrency: Currency;
  agentId: number | null;
  notes: string;
  /** Rates agreed for this sale; a currency left out uses today's rate. */
  rates: Partial<Record<Currency, number>>;
}

const HINTS: Record<Service, { description: string; reference: string; travel: string; ret: string | null; price?: string; cost?: string }> = {
  flight: { description: 'EBL → IST → EBL, Turkish Airlines', reference: 'PNR or ticket number', travel: 'Departure', ret: 'Return' },
  change: {
    description: 'Which ticket, and what changed: new date, route or name',
    reference: 'New PNR or ticket number',
    travel: 'New departure',
    ret: 'New return',
    price: 'Change fee, fare difference and your service fee.',
    cost: 'What the airline or ticketing agent charges you for the change.',
  },
  hotel: { description: 'Hotel name, city, room, nights', reference: 'Hotel confirmation number', travel: 'Check-in', ret: 'Check-out' },
  visa: { description: 'Country and visa type', reference: 'Application or visa number', travel: 'Travel date', ret: null },
  umrah_hajj: { description: 'Package name, hotel, departure group', reference: 'Group or contract number', travel: 'Departure', ret: 'Return' },
  package: { description: 'Package name and destination', reference: 'Voucher number', travel: 'Start', ret: 'End' },
  transport: { description: 'Route and vehicle', reference: 'Voucher number', travel: 'Date', ret: 'Return' },
  insurance: { description: 'Cover and destination', reference: 'Policy number', travel: 'Cover starts', ret: 'Cover ends' },
  other: { description: 'What was sold', reference: 'Reference', travel: 'Date', ret: null },
};

/**
 * New booking, or editing one. On a new booking the type row also offers
 * "Refund", which leads to the booking being refunded: a refund is always
 * recorded against the original sale, so balances and profit stay right.
 */
export function BookingFormPage({ id }: { id?: number }) {
  const { query } = useLocation();
  return !id && query.get('type') === 'refund' ? <RefundStart /> : <SaleForm id={id} />;
}

/** The "What did you sell?" row. `selected` is a service, or 'refund'. */
function TypePicker({ selected, onPick, refund }: { selected: Service | 'refund'; onPick: (s: Service) => void; refund: boolean }) {
  return (
    <div className="service-picker" role="radiogroup" aria-label={t("Service")}>
      {SERVICES.map((sv) => (
        <button key={sv.key} type="button" role="radio" aria-checked={selected === sv.key} className={selected === sv.key ? 'on' : ''} onClick={() => onPick(sv.key)}>
          {t(sv.short)}
        </button>
      ))}
      {refund && (
        <button
          type="button"
          role="radio"
          aria-checked={selected === 'refund'}
          className={`refund ${selected === 'refund' ? 'on' : ''}`}
          onClick={() => selected !== 'refund' && navigate('/bookings/new?type=refund', { replace: true })}
        >
          {t("Refund")}
        </button>
      )}
    </div>
  );
}

/** Refund: find the booking, then refund it on its own page. */
function RefundStart() {
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSearch(text.trim()), 250);
    return () => clearTimeout(timer);
  }, [text]);
  const list = useQuery<BookingList>(`/bookings${qs({ q: search, limit: 8 })}`);
  const rows = list.data?.rows ?? [];

  return (
    <Page title={t("New booking")} crumb={{ to: '/bookings', label: t("Bookings") }}>
      <div className="stack" style={{ maxWidth: 880 }}>
        <Card title={t("What did you sell?")}>
          <TypePicker selected="refund" onPick={(s) => navigate(`/bookings/new?service=${s}`, { replace: true })} refund />
        </Card>
        <Card title={t("Which booking is being refunded?")}>
          <p className="muted" style={{ marginTop: 0 }}>
            {t("A refund goes against the original booking, so the customer’s balance and your profit stay right.")}
          </p>
          <input
            className="input"
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t("Passenger, PNR, ticket number, customer or B-number")}
            aria-label={t("Search")}
            autoFocus
          />
          {list.error && <ErrorNote error={list.error} />}
          {list.data && rows.length === 0 && (
            <Empty title={search ? t("No bookings match") : t("No bookings yet")}>{search ? t("Try another period or clear the search.") : null}</Empty>
          )}
          {rows.length > 0 && (
            <div className="list" style={{ marginTop: 12 }}>
              {rows.map((b) => (
                <div key={b.id} className="list-item">
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="cell-main">
                      B-{b.number} · {b.customerName}{' '}
                      {b.refundedPrice > 0 && <Badge>{t('Refunded {amount}', { amount: money(b.refundedPrice, b.priceCurrency) })}</Badge>}
                    </div>
                    <div className="cell-sub">
                      {t(serviceLabel(b.service))} · {date(b.date, true)}
                      {b.description ? ` · ${b.description}` : ''}
                    </div>
                  </div>
                  <span className="num">{money(b.price, b.priceCurrency)}</span>
                  <Link to={`/bookings/${b.id}?refund=1`} className="btn sm">
                    {t("Refund")}
                  </Link>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </Page>
  );
}

function SaleForm({ id }: { id?: number }) {
  const { me, can, currencies } = useSession();
  const toast = useToast();
  const { query } = useLocation();
  const existing = useQuery<BookingDetail>(id ? `/bookings/${id}` : null);
  const users = useQuery<{ users: UserRow[] }>(can('finance.view') ? '/users' : null);
  const defaultCur: Currency = currencies.includes('USD') ? 'USD' : me.company.baseCurrency;

  const [form, setForm] = useState<FormState | null>(
    id
      ? null
      : {
          date: me.today,
          service: (SERVICES.find((s) => s.key === query.get('service'))?.key ?? 'flight') as Service,
          customerId: Number(query.get('customerId')) || null,
          supplierId: Number(query.get('supplierId')) || null,
          description: '',
          passengers: '',
          reference: '',
          travelDate: '',
          returnDate: '',
          price: null,
          priceCurrency: defaultCur,
          cost: null,
          costCurrency: defaultCur,
          agentId: me.user.id,
          notes: '',
          rates: {},
        },
  );
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [rateOpen, setRateOpen] = useState(false);
  const [rateDrafts, setRateDrafts] = useState<Partial<Record<Currency, string>>>({});

  useEffect(() => {
    const d = existing.data;
    if (!d || form) return;
    const b = d.booking;
    setForm({
      date: b.date,
      service: b.service as Service,
      customerId: b.customerId,
      supplierId: b.supplierId,
      description: b.description ?? '',
      passengers: b.passengers ?? '',
      reference: b.reference ?? '',
      travelDate: b.travelDate ?? '',
      returnDate: b.returnDate ?? '',
      price: b.price,
      priceCurrency: b.priceCurrency,
      cost: b.cost,
      costCurrency: b.costCurrency,
      agentId: b.agentId,
      notes: b.notes ?? '',
      rates: b.rates ?? {},
    });
  }, [existing.data, form]);

  if (id && !can('bookings.manage')) {
    return (
      <Page title={t("Edit booking")} crumb={{ to: `/bookings/${id}`, label: t("Back to booking") }}>
        <div className="callout">{t("Only owners and accountants can change a booking once it is saved.")}</div>
      </Page>
    );
  }
  if (existing.error) return <ErrorNote error={existing.error} />;
  if (!form) return <Loading />;

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));
  const hints = HINTS[form.service];
  const price = form.price ?? 0;
  const cost = form.cost ?? 0;
  const base = me.company.baseCurrency;
  // The rate line covers the currencies this sale touches, plus dinars, since
  // a dollar sale is so often paid in dinars later.
  const rateCurrencies = [
    ...new Set<Currency>([form.priceCurrency, form.costCurrency, ...(currencies.includes('IQD') ? (['IQD'] as Currency[]) : [])]),
  ].filter((c) => c !== 'USD');
  const saleRates: Partial<Record<Currency, number>> = {};
  for (const c of rateCurrencies) {
    const r = form.rates[c] ?? me.rates[c];
    if (r) saleRates[c] = r;
  }
  const effectiveRates = { ...me.rates, ...saleRates };
  const changedRate = rateCurrencies.some((c) => form.rates[c] && form.rates[c] !== me.rates[c]);

  const profit =
    form.priceCurrency === form.costCurrency
      ? { value: price - cost, cur: form.priceCurrency, approx: false }
      : (() => {
          const p = toBase(price, form.priceCurrency, base, effectiveRates);
          const c = toBase(cost, form.costCurrency, base, effectiveRates);
          return p == null || c == null ? null : { value: p - c, cur: base, approx: true };
        })();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError(undefined);
    if (!form.customerId) return setError(t("Choose the customer."));
    if (form.price == null) return setError(t("Enter what the customer pays you."));
    setSaving(true);
    const body = {
      ...form,
      price,
      cost,
      supplierId: form.supplierId,
      travelDate: form.travelDate || null,
      returnDate: hints.ret ? form.returnDate || null : null,
      agentId: form.agentId,
      // Always record the rate the sale was made at, agreed or today's.
      rates: saleRates,
    };
    try {
      if (id) {
        await put(`/bookings/${id}`, body);
        toast(t('B-{n} updated', { n: existing.data!.booking.number }));
        navigate(`/bookings/${id}`);
      } else {
        const { id: newId } = await post('/bookings', body);
        toast(t("Booking saved"));
        navigate(`/bookings/${newId}`);
      }
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  };

  const showMore = moreOpen || !!form.notes || form.date !== me.today;

  return (
    <Page
      title={id ? t('Edit B-{n}', { n: existing.data?.booking.number ?? '' }) : t("New booking")}
      crumb={id ? { to: `/bookings/${id}`, label: t("Back to booking") } : { to: '/bookings', label: t("Bookings") }}
    >
      <form onSubmit={submit} className="stack" style={{ maxWidth: 880 }}>
        <Card title={t("What did you sell?")}>
          <TypePicker selected={form.service} onPick={(s) => set('service', s)} refund={!id && can('bookings.refund')} />
          <div className="form-grid" style={{ marginTop: 16 }}>
            <Field label={t("Customer")} htmlFor="bf-customer" className="full" hint={t("Type a name. New customers can be added right here.")}>
              <PartyPicker id="bf-customer" kind="customer" value={form.customerId} onChange={(v) => set('customerId', v)} autoFocus={!id && !form.customerId} />
            </Field>
            <Field label={t("Description")} htmlFor="bf-desc" className="full">
              <input id="bf-desc" className="input" value={form.description} onChange={(e) => set('description', e.target.value)} placeholder={t(hints.description)} />
            </Field>
            <Field label={t("Passenger names")} htmlFor="bf-pax" hint={t("One per line, as on the passport.")} className="full">
              <textarea id="bf-pax" className="textarea" rows={2} value={form.passengers} onChange={(e) => set('passengers', e.target.value)} />
            </Field>
            <Field label={t(hints.reference)} htmlFor="bf-ref">
              <input id="bf-ref" className="input" value={form.reference} onChange={(e) => set('reference', e.target.value)} />
            </Field>
            <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
              <Field label={t(hints.travel)} htmlFor="bf-travel" className="spacer">
                <input id="bf-travel" type="date" className="input" value={form.travelDate} onChange={(e) => set('travelDate', e.target.value)} />
              </Field>
              {hints.ret && (
                <Field label={t(hints.ret)} htmlFor="bf-return" className="spacer">
                  <input id="bf-return" type="date" className="input" value={form.returnDate} min={form.travelDate || undefined} onChange={(e) => set('returnDate', e.target.value)} />
                </Field>
              )}
            </div>
          </div>
        </Card>

        <Card title={t("Price")}>
          <div className="form-grid">
            <Field label={t("Customer pays you")} htmlFor="bf-price" hint={hints.price ? t(hints.price) : undefined}>
              <MoneyField id="bf-price" value={form.price} currency={form.priceCurrency} currencies={currencies} onChange={(v) => set('price', v)} onCurrency={(c) => set('priceCurrency', c)} />
            </Field>
            <Field label={t("You pay the supplier")} htmlFor="bf-cost" hint={t(hints.cost ?? 'Leave at 0 if it is your own service.')}>
              <MoneyField id="bf-cost" value={form.cost} currency={form.costCurrency} currencies={currencies} onChange={(v) => set('cost', v)} onCurrency={(c) => set('costCurrency', c)} />
            </Field>
            <Field label={t("Supplier")} htmlFor="bf-supplier" hint={t("Who you bought it from: ticketing agent, airline, hotel, visa office.")}>
              <PartyPicker id="bf-supplier" kind="supplier" value={form.supplierId} onChange={(v) => set('supplierId', v)} placeholder={t("Search suppliers…")} />
            </Field>
            <div className={`profit-box ${profit && profit.value < 0 ? 'loss' : ''}`}>
              <span className="label">{t("Your profit")}</span>
              <strong className="num">
                {profit ? profitText(profit.value, profit.cur) : '—'}
              </strong>
              <span className="hint">
                {profit?.approx
                  ? t("Price and cost are in different currencies, so this uses the exchange rate below.")
                  : price > 0 && profit
                    ? t('{pct}% of the price', { pct: ((profit.value / price) * 100).toFixed(1) })
                    : t("Fills in as you type.")}
              </span>
            </div>
          </div>
          {rateCurrencies.length > 0 && (
            <div className="rate-line">
              {rateOpen ? (
                <>
                  <span className="muted">{t("Exchange rate for this sale:")}</span>
                  {rateCurrencies.map((c) => (
                    <label key={c} className="rate-input">
                      <span>{t("1 USD =")}</span>
                      <input
                        className="input num"
                        inputMode="decimal"
                        aria-label={t('{currency} per US dollar for this sale', { currency: c })}
                        value={rateDrafts[c] ?? rateText(saleRates[c] ?? 0)}
                        onChange={(e) => {
                          const text = e.target.value;
                          setRateDrafts((d) => ({ ...d, [c]: text }));
                          const n = Number(text.replace(/,/g, ''));
                          if (Number.isFinite(n) && n > 0) set('rates', { ...form.rates, [c]: n });
                        }}
                      />
                      <span>{c}</span>
                    </label>
                  ))}
                  <button
                    type="button"
                    className="btn ghost sm"
                    onClick={() => {
                      set('rates', {});
                      setRateDrafts({});
                      setRateOpen(false);
                    }}
                  >
                    {t("Use today’s rate")}
                  </button>
                </>
              ) : (
                <>
                  <span className="muted">
                    {t("Exchange rate for this sale:")}{' '}
                    <span className="num">{rateCurrencies.map((c) => usdRate(c, saleRates[c] ?? 0)).join(' · ')}</span>
                    {changedRate ? t(" (agreed rate)") : t(" (today’s rate)")}
                  </span>
                  <button type="button" className="btn ghost sm" onClick={() => setRateOpen(true)}>
                    {t("Change")}
                  </button>
                </>
              )}
            </div>
          )}
        </Card>

        <div className="more">
          <button type="button" className="btn ghost sm" aria-expanded={showMore} onClick={() => setMoreOpen((o) => !o)}>
            {showMore ? '▾' : '▸'} {t("More options: date, sales agent, notes")}
          </button>
          {showMore && (
            <div className="form-grid" style={{ marginTop: 12 }}>
              <Field label={t("Booking date")} htmlFor="bf-date" hint={t("Today, unless you are entering an older sale.")}>
                <input id="bf-date" type="date" className="input" value={form.date} onChange={(e) => set('date', e.target.value)} required />
              </Field>
              {users.data && (
                <Field label={t("Sold by")} htmlFor="bf-agent">
                  <select id="bf-agent" className="select" value={form.agentId ?? ''} onChange={(e) => set('agentId', Number(e.target.value) || null)}>
                    {users.data.users
                      .filter((u) => u.active || u.id === form.agentId)
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                        </option>
                      ))}
                  </select>
                </Field>
              )}
              <Field label={t("Notes for your staff")} htmlFor="bf-notes" className="full">
                <input id="bf-notes" className="input" value={form.notes} onChange={(e) => set('notes', e.target.value)} placeholder={t("Customers never see this")} />
              </Field>
            </div>
          )}
        </div>

        <ErrorNote error={error} />
        <div className="row">
          <button type="submit" className="btn primary" disabled={saving} style={{ height: 44, padding: '0 28px', fontSize: 15 }}>
            {saving ? t("Saving…") : id ? t("Save changes") : t("Save booking")}
          </button>
          <button type="button" className="btn" style={{ height: 44 }} onClick={() => history.back()}>
            {t("Cancel")}
          </button>
        </div>
      </form>
    </Page>
  );
}

import { useEffect, useState, type FormEvent } from 'react';
import { SERVICES, serviceLabel, type Currency, type Service } from '../../shared/domain.ts';
import { post, put, qs, useQuery } from '../lib/api.ts';
import { date, money, profitText, rateText, toBase, usdRate } from '../lib/format.ts';
import { Link, navigate, useLocation } from '../lib/router.tsx';
import { useSession, useToast } from '../lib/session.tsx';
import type { BookingDetail, BookingList, UserRow } from '../lib/types.ts';
import { PartyPicker } from '../components/parties.tsx';
import { Badge, Card, Empty, ErrorNote, Field, FormModal, Loading, MoneyField, Page } from '../components/ui.tsx';
import { parsePnr, pnrDates, pnrDescription, type Pnr } from '../../shared/pnr.ts';
import { VISA_STAGE_LABELS, VISA_STAGES, passportIssue, type Passport, type Segment, type Ticket, type VisaStage } from '../../shared/travel.ts';
import { t, tp } from '../lib/i18n.tsx';

interface FormState {
  date: string;
  customerId: number | null;
  /** One selling and one buying currency for the whole booking. */
  priceCurrency: Currency;
  costCurrency: Currency;
  agentId: number | null;
  notes: string;
  /** Rates agreed for this sale; a currency left out uses today's rate. */
  rates: Partial<Record<Currency, number>>;
  passports: Passport[];
  visaStatus: VisaStage;
  /** What was sold: one item, or several (two tickets, a hotel and a visa). */
  items: ItemState[];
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
                      {(b.services?.length ? b.services : [b.service]).map((s) => t(serviceLabel(s))).join(' + ')} · {date(b.date, true)}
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

/** One thing sold, as typed. Its price and cost are in the booking's currencies. */
interface ItemState {
  key: string;
  service: Service;
  description: string;
  /** Who it is for, one per line: two tickets can be for two people. */
  passengers: string;
  /** A ticket's flights and ticket numbers, from a pasted PNR. */
  segments: Segment[];
  tickets: Ticket[];
  reference: string;
  travelDate: string;
  returnDate: string;
  price: number | null;
  cost: number | null;
  supplierId: number | null;
}

let itemKeys = 0;
const newItem = (service: Service, supplierId: number | null = null, passengers = ''): ItemState => ({
  key: `i${++itemKeys}`,
  service,
  description: '',
  passengers,
  segments: [],
  tickets: [],
  reference: '',
  travelDate: '',
  returnDate: '',
  price: null,
  cost: null,
  supplierId,
});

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
          customerId: Number(query.get('customerId')) || null,
          priceCurrency: defaultCur,
          costCurrency: defaultCur,
          agentId: me.user.id,
          notes: '',
          rates: {},
          passports: [],
          visaStatus: 'received',
          items: [
            newItem(
              (SERVICES.find((s) => s.key === query.get('service'))?.key ?? 'flight') as Service,
              Number(query.get('supplierId')) || null,
            ),
          ],
        },
  );
  /** The item a PNR is being pasted for. */
  const [pasting, setPasting] = useState<string | null>(null);
  /** Items whose passport fields are open (they open by themselves once one is filled). */
  const [passportsOpen, setPassportsOpen] = useState<string[]>([]);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [rateOpen, setRateOpen] = useState(false);
  const [rateDrafts, setRateDrafts] = useState<Partial<Record<Currency, string>>>({});

  useEffect(() => {
    const d = existing.data;
    if (!d || form) return;
    const b = d.booking;
    // Bookings saved before items had none to send: the booking is its one item.
    const items: ItemState[] = (d.items?.length
      ? d.items
      : [{ service: b.service, description: b.description, passengers: b.passengers, reference: b.reference, travelDate: b.travelDate, returnDate: b.returnDate, price: b.price, cost: b.cost, supplierId: b.supplierId }]
    ).map((i) => ({
      key: `i${++itemKeys}`,
      service: i.service as Service,
      description: i.description ?? '',
      passengers: i.passengers ?? b.passengers ?? '',
      // Saved before flights were kept per item: the booking's go on its one item.
      segments: ('segments' in i && i.segments) || (d.items?.length ? [] : b.segments ?? []),
      tickets: ('tickets' in i && i.tickets) || (d.items?.length ? [] : b.tickets ?? []),
      reference: i.reference ?? '',
      travelDate: i.travelDate ?? '',
      returnDate: i.returnDate ?? '',
      price: i.price,
      cost: i.cost,
      supplierId: i.supplierId,
    }));
    setForm({
      date: b.date,
      customerId: b.customerId,
      priceCurrency: b.priceCurrency,
      costCurrency: b.costCurrency,
      agentId: b.agentId,
      notes: b.notes ?? '',
      rates: b.rates ?? {},
      passports: (b.passports ?? []).map(({ issue: _issue, ...p }) => p),
      visaStatus: b.visaStatus ?? 'received',
      items,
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
  const setItem = (key: string, patch: Partial<ItemState>) =>
    setForm((f) => (f ? { ...f, items: f.items.map((i) => (i.key === key ? { ...i, ...patch } : i)) } : f));
  const several = form.items.length > 1;
  // Everyone on the booking, each name once: for passports and the itinerary.
  const everyone = [...new Set(form.items.flatMap((i) => paxNames(i.passengers)))];
  const price = form.items.reduce((a, i) => a + (i.price ?? 0), 0);
  const cost = form.items.reduce((a, i) => a + (i.cost ?? 0), 0);
  const hasVisa = form.items.some((i) => i.service === 'visa');
  const flightItem = form.items.find((i) => i.service === 'flight' || i.service === 'change');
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
    if (form.items.some((i) => i.price == null)) return setError(t("Enter what the customer pays you."));
    setSaving(true);
    // Passports of the passengers listed, where a number or date was given.
    const names = everyone;
    const items = form.items.map((i) => ({
      service: i.service,
      description: i.description || null,
      passengers: i.passengers.trim() || null,
      segments: i.segments,
      tickets: i.tickets,
      reference: i.reference || null,
      travelDate: i.travelDate || null,
      returnDate: HINTS[i.service].ret ? i.returnDate || null : null,
      supplierId: i.supplierId,
      price: i.price ?? 0,
      cost: i.cost ?? 0,
    }));
    const first = items[0];
    const body = {
      date: form.date,
      customerId: form.customerId,
      passengers: everyone.join('\n'),
      priceCurrency: form.priceCurrency,
      costCurrency: form.costCurrency,
      agentId: form.agentId,
      notes: form.notes,
      // Every item's flights, for apps that know one item per booking.
      segments: form.items.flatMap((i) => i.segments),
      tickets: form.items.flatMap((i) => i.tickets),
      passports: form.passports.filter((p) => names.includes(p.name) && (p.number || p.expiry)),
      visaStatus: hasVisa ? form.visaStatus : null,
      // Always record the rate the sale was made at, agreed or today's.
      rates: saleRates,
      items,
      // The booking as a whole, for apps that know one item per booking.
      service: first.service,
      description: first.description,
      reference: first.reference,
      travelDate: first.travelDate,
      returnDate: first.returnDate,
      supplierId: items.find((i) => i.supplierId)?.supplierId ?? null,
      price,
      cost,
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
        <Card
          title={t("Customer")}
          actions={
            flightItem && !several && (
              <button type="button" className="btn sm" onClick={() => setPasting(flightItem.key)}>
                {t("Paste a PNR")}
              </button>
            )
          }
        >
          <div className="form-grid">
            <Field label={t("Customer")} htmlFor="bf-customer" className="full" hint={t("Type a name. New customers can be added right here.")}>
              <PartyPicker id="bf-customer" kind="customer" value={form.customerId} onChange={(v) => set('customerId', v)} autoFocus={!id && !form.customerId} />
            </Field>
          </div>
        </Card>

        {form.items.map((item, n) => {
          const hints = HINTS[item.service];
          return (
            <Card
              key={item.key}
              title={several ? t('Item {n}: {service}', { n: n + 1, service: t(serviceLabel(item.service)) }) : t("What did you sell?")}
              actions={
                several && (
                  <span className="row" style={{ gap: 6 }}>
                    {(item.service === 'flight' || item.service === 'change') && (
                      <button type="button" className="btn sm" onClick={() => setPasting(item.key)}>
                        {t("Paste a PNR")}
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn ghost sm"
                      onClick={() => setForm((f) => (f ? { ...f, items: f.items.filter((i) => i.key !== item.key) } : f))}
                      aria-label={t('Remove item {n}', { n: n + 1 })}
                    >
                      {t("Remove")}
                    </button>
                  </span>
                )
              }
            >
              <TypePicker selected={item.service} onPick={(s) => setItem(item.key, { service: s })} refund={!id && !several && can('bookings.refund')} />
              <div className="form-grid" style={{ marginTop: 16 }}>
                <Field label={t("Description")} htmlFor={`bf-desc-${item.key}`} className="full">
                  <input id={`bf-desc-${item.key}`} className="input" value={item.description} onChange={(e) => setItem(item.key, { description: e.target.value })} placeholder={t(hints.description)} />
                </Field>
                <Field label={t("Passenger name(s)")} htmlFor={`bf-pax-${item.key}`} hint={t("One per line, as on the passport.")} className="full">
                  <textarea id={`bf-pax-${item.key}`} className="textarea" rows={2} value={item.passengers} onChange={(e) => setItem(item.key, { passengers: e.target.value })} />
                </Field>
                {paxNames(item.passengers).length > 0 && (
                  // Under the names they belong to. One person, one passport: the same
                  // traveller on two items shares what is typed on either.
                  <PassportFields
                    names={paxNames(item.passengers)}
                    passports={form.passports}
                    travelDate={item.travelDate}
                    today={me.today}
                    open={passportsOpen.includes(item.key) || form.passports.some((p) => paxNames(item.passengers).includes(p.name) && (p.number || p.expiry))}
                    onOpen={() => setPassportsOpen((o) => [...o, item.key])}
                    onChange={(list) => set('passports', list)}
                  />
                )}
                {item.service === 'visa' && (
                  <Field label={t("Visa stage")} htmlFor={`bf-visa-${item.key}`}>
                    <select id={`bf-visa-${item.key}`} className="select" value={form.visaStatus} onChange={(e) => set('visaStatus', e.target.value as VisaStage)}>
                      {VISA_STAGES.map((st) => (
                        <option key={st} value={st}>
                          {t(VISA_STAGE_LABELS[st])}
                        </option>
                      ))}
                    </select>
                  </Field>
                )}
                {item.segments.length > 0 && (
                  <div className="full trip-summary">
                    <div className="row" style={{ justifyContent: 'space-between' }}>
                      <strong>{t("Flights from the PNR")}</strong>
                      <button type="button" className="btn ghost sm" onClick={() => setItem(item.key, { segments: [], tickets: [] })}>
                        {t("Remove")}
                      </button>
                    </div>
                    <FlightList segments={item.segments} />
                    {item.tickets.length > 0 && (
                      <div className="cell-sub">
                        {t('Tickets: {numbers}', { numbers: item.tickets.map((tk) => tk.number).join(', ') })}
                      </div>
                    )}
                  </div>
                )}
                <Field label={t(hints.reference)} htmlFor={`bf-ref-${item.key}`}>
                  <input id={`bf-ref-${item.key}`} className="input" value={item.reference} onChange={(e) => setItem(item.key, { reference: e.target.value })} />
                </Field>
                <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
                  <Field label={t(hints.travel)} htmlFor={`bf-travel-${item.key}`} className="spacer">
                    <input id={`bf-travel-${item.key}`} type="date" className="input" value={item.travelDate} onChange={(e) => setItem(item.key, { travelDate: e.target.value })} />
                  </Field>
                  {hints.ret && (
                    <Field label={t(hints.ret)} htmlFor={`bf-return-${item.key}`} className="spacer">
                      <input id={`bf-return-${item.key}`} type="date" className="input" value={item.returnDate} min={item.travelDate || undefined} onChange={(e) => setItem(item.key, { returnDate: e.target.value })} />
                    </Field>
                  )}
                </div>
                <Field label={t("Customer pays you")} htmlFor={`bf-price-${item.key}`} hint={hints.price ? t(hints.price) : undefined}>
                  <MoneyField
                    id={`bf-price-${item.key}`}
                    value={item.price}
                    currency={form.priceCurrency}
                    // One selling currency per booking: chosen on the first item.
                    currencies={n === 0 ? currencies : [form.priceCurrency]}
                    onChange={(v) => setItem(item.key, { price: v })}
                    // The supplier is usually paid in the same currency; it can be changed after.
                    onCurrency={(c) => setForm((f) => (f ? { ...f, priceCurrency: c, costCurrency: c } : f))}
                  />
                </Field>
                <Field label={t("You pay the supplier")} htmlFor={`bf-cost-${item.key}`} hint={t(hints.cost ?? 'Leave at 0 if it is your own service.')}>
                  <MoneyField
                    id={`bf-cost-${item.key}`}
                    value={item.cost}
                    currency={form.costCurrency}
                    currencies={n === 0 ? currencies : [form.costCurrency]}
                    onChange={(v) => setItem(item.key, { cost: v })}
                    onCurrency={(c) => set('costCurrency', c)}
                  />
                </Field>
                <Field label={t("Supplier")} htmlFor={`bf-supplier-${item.key}`} className="full" hint={t("Who you bought it from: ticketing agent, airline, hotel, visa office.")}>
                  <PartyPicker id={`bf-supplier-${item.key}`} kind="supplier" value={item.supplierId} onChange={(v) => setItem(item.key, { supplierId: v })} placeholder={t("Search suppliers…")} />
                </Field>
              </div>
            </Card>
          );
        })}

        {form.items.length < 20 && (
          <button
            type="button"
            className="btn add-item"
            onClick={() => {
              // A new item starts as the next thing usually sold with a trip.
              const last = form.items[form.items.length - 1];
              const next: Service = last.service === 'flight' ? 'hotel' : last.service === 'hotel' ? 'visa' : 'flight';
              // Its passengers start empty: each item says who it is for.
              setForm((f) => (f ? { ...f, items: [...f.items, newItem(next)] } : f));
            }}
          >
            + {t("Add another item: ticket, hotel, visa…")}
          </button>
        )}

        <Card title={several ? t("Total") : t("Your profit")}>
          <div className="form-grid">
            {several && (
              <div className="totals">
                <div>
                  <span className="muted">{t("Customer pays you")}</span> <strong className="num">{money(price, form.priceCurrency)}</strong>
                </div>
                <div>
                  <span className="muted">{t("You pay suppliers")}</span> <strong className="num">{money(cost, form.costCurrency)}</strong>
                </div>
              </div>
            )}
            <div className={`profit-box ${profit && profit.value < 0 ? 'loss' : ''}`}>
              <span className="label">{t("Your profit")}</span>
              <strong className="num">{profit ? profitText(profit.value, profit.cur) : '—'}</strong>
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

        {pasting && (
          <PnrPaste
            today={form.date || me.today}
            onClose={() => setPasting(null)}
            onFill={(p) => {
              const dates = pnrDates(p.segments);
              setForm((f) => {
                if (!f) return f;
                // Passports from the PNR replace any typed for the same passenger.
                const kept = f.passports.filter((x) => !p.passports.some((y) => y.name === x.name));
                // The flights go on the first ticket item.
                const target = f.items.find((i) => i.key === pasting) ?? f.items.find((i) => i.service === 'flight' || i.service === 'change') ?? f.items[0];
                return {
                  ...f,
                  passports: [...kept, ...p.passports],
                  items: f.items.map((i) =>
                    i.key !== target.key
                      ? i
                      : {
                          ...i,
                          passengers: p.passengers.length ? p.passengers.join('\n') : i.passengers,
                          segments: p.segments.length ? p.segments : i.segments,
                          tickets: p.tickets.length ? p.tickets : i.tickets,
                          reference: p.locator ?? i.reference,
                          description: p.segments.length ? pnrDescription(p.segments) : i.description,
                          travelDate: dates.travelDate ?? i.travelDate,
                          returnDate: dates.returnDate ?? i.returnDate,
                        },
                  ),
                };
              });
              if (p.passports.length && pasting) setPassportsOpen((o) => [...o, pasting]);
              setPasting(null);
              toast(t("Filled in from the PNR. Check it, then save."));
            }}
          />
        )}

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

/** The passenger names typed, one per line. */
export const paxNames = (text: string) => text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);

/** Flights as a short table: date, flight, route and times. */
export function FlightList({ segments }: { segments: Segment[] }) {
  return (
    <table className="table flights" style={{ marginTop: 6 }}>
      <tbody>
        {segments.map((s, i) => (
          <tr key={i}>
            <td className="nowrap">{date(s.date, true)}</td>
            <td className="nowrap num">
              <bdi>{s.airline} {s.flight}</bdi>
            </td>
            <td className="nowrap num">
              <bdi>{s.from} → {s.to}</bdi>
            </td>
            <td className="nowrap num">
              <bdi>
                {s.depart ?? ''}
                {s.arrive ? ` – ${s.arrive}${s.nextDay ? ' +1' : ''}` : ''}
              </bdi>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** "Ends before travel" or "Under 6 months at travel", for a passport. */
export function PassportBadge({ expiry, travelDate, today }: { expiry: string | null; travelDate: string | null; today: string }) {
  const issue = passportIssue(expiry, travelDate, today);
  if (!issue) return null;
  return <Badge tone={issue === 'ends' ? 'bad' : 'warn'}>{issue === 'ends' ? t("Ends before travel") : t("Under 6 months at travel")}</Badge>;
}

/** Passport number and expiry for each passenger, optional. */
function PassportFields({
  names,
  passports,
  travelDate,
  today,
  open,
  onOpen,
  onChange,
}: {
  names: string[];
  passports: Passport[];
  travelDate: string;
  today: string;
  open: boolean;
  onOpen: () => void;
  onChange: (list: Passport[]) => void;
}) {
  if (!open) {
    return (
      <div className="full">
        <button type="button" className="btn ghost sm" onClick={onOpen}>
          ▸ {t("Passport numbers and expiry dates (optional)")}
        </button>
      </div>
    );
  }
  const of = (name: string): Passport => passports.find((p) => p.name === name) ?? { name, number: '', nationality: null, expiry: null };
  const put = (name: string, patch: Partial<Passport>) => onChange([...passports.filter((p) => p.name !== name), { ...of(name), ...patch }]);
  return (
    <div className="full passports">
      <div className="muted small" style={{ marginBottom: 6 }}>
        {t("Passports: Folio warns when one ends before the trip or less than 6 months after it.")}
      </div>
      {names.map((name, i) => {
        const p = of(name);
        return (
          <div key={name} className="passport-row">
            <span className="passport-name">{name}</span>
            <input
              className="input"
              aria-label={t('Passport number for {name}', { name })}
              placeholder={t("Passport number")}
              value={p.number}
              onChange={(e) => put(name, { number: e.target.value.toUpperCase() })}
              autoFocus={i === 0 && !p.number}
            />
            <input
              className="input"
              type="date"
              aria-label={t('Passport expiry for {name}', { name })}
              value={p.expiry ?? ''}
              onChange={(e) => put(name, { expiry: e.target.value || null })}
            />
            <PassportBadge expiry={p.expiry} travelDate={travelDate || null} today={today} />
          </div>
        );
      })}
    </div>
  );
}

/** Paste the reservation display; see what was found; fill the booking in. */
function PnrPaste({ today, onClose, onFill }: { today: string; onClose: () => void; onFill: (p: Pnr) => void }) {
  const [text, setText] = useState('');
  const p = text.trim() ? parsePnr(text, today) : null;
  const found = p
    ? [
        p.locator && t('PNR {ref}', { ref: p.locator }),
        p.passengers.length && tp('{n} passenger', '{n} passengers', p.passengers.length),
        p.segments.length && tp('{n} flight', '{n} flights', p.segments.length),
        p.tickets.length && tp('{n} ticket', '{n} tickets', p.tickets.length),
        p.passports.length && tp('{n} passport', '{n} passports', p.passports.length),
      ].filter(Boolean)
    : [];
  return (
    <FormModal
      title={t("Paste a PNR")}
      submitLabel={t("Fill in the booking")}
      wide
      onClose={onClose}
      onSubmit={async () => {
        if (!p || !found.length) throw new Error(t("Nothing to fill in yet. Paste the whole reservation, as the system shows it."));
        onFill(p);
      }}
    >
      <p className="muted" style={{ marginTop: 0 }}>
        {t("Copy the reservation from Amadeus, Galileo or Sabre and paste it here. Folio fills in the passengers, flights, dates, PNR, tickets and passports it finds.")}
      </p>
      <textarea
        className="textarea pnr-input"
        rows={10}
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-label={t("Reservation")}
        spellCheck={false}
        autoFocus
        dir="ltr"
      />
      <div className="small" style={{ marginTop: 8 }}>
        {found.length ? (
          <span className="good">{t('Found: {what}', { what: found.join(' · ') })}</span>
        ) : text.trim() ? (
          <span className="muted">{t("Nothing found yet. Paste the whole reservation, as the system shows it.")}</span>
        ) : null}
      </div>
      {p && p.segments.length > 0 && <FlightList segments={p.segments} />}
    </FormModal>
  );
}

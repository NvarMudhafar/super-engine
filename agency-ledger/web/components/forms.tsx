import { PRINT_VERB } from '../lib/env.ts';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { serviceLabel, VOUCHER_PREFIX, type Currency, type VoucherType } from '../../shared/domain.ts';
import { get, post, useQuery } from '../lib/api.ts';
import { balancesText, convert, money, pair, profitText, rateText, toBase } from '../lib/format.ts';
import { PrintLink } from '../lib/router.tsx';
import { useSession, useToast } from '../lib/session.tsx';
import { accountName } from '../lib/labels.ts';
import type { Account, PartyDetail } from '../lib/types.ts';
import { PartyPicker } from './parties.tsx';
import { Field, FormModal, Icon, Modal, MoneyField, MoneyInput, Segmented } from './ui.tsx';
import { t, tn } from '../lib/i18n.tsx';

/* ------------------------------------------------------------- vouchers */

const TITLES: Record<VoucherType, string> = {
  receipt: 'Customer paid',
  payment: 'Pay a supplier',
  expense: 'Pay an expense',
  transfer: 'Exchange or move money',
};

export interface VoucherPreset {
  partyId?: number;
  partyKind?: 'customer' | 'supplier';
  bookingId?: number;
  currency?: Currency;
  amount?: number;
  accountId?: number;
  /** What is still owed on the booking, when that is in more than one currency. */
  dues?: { currency: Currency; amount: number }[];
  /** Rates agreed on the booking this payment is for. */
  rates?: Partial<Record<Currency, number>> | null;
}

interface VoucherFormProps {
  type: VoucherType;
  preset?: VoucherPreset;
  onClose: () => void;
  onSaved?: (id: number) => void;
}

/**
 * A booking owed in dollars and in dinars is paid one currency at a time: the
 * form asks which, and starts again from that amount and a cash box for it.
 */
export function VoucherForm(props: VoucherFormProps) {
  // As it stood when the form opened: saving one part reloads the page behind.
  const [dues] = useState(props.preset?.dues ?? []);
  const [part, setPart] = useState(0);
  if (dues.length < 2) return <OneVoucherForm {...props} />;
  const due = dues[part];
  return (
    <OneVoucherForm
      key={due.currency}
      {...props}
      preset={{ ...props.preset, currency: due.currency, amount: due.amount }}
      partPicker={
        <Field label={t("Which part are they paying?")} className="full">
          <div>
            <Segmented
              value={String(part)}
              onChange={(v) => setPart(Number(v))}
              options={dues.map((d, n) => ({ value: String(n), label: <span className="num">{money(d.amount, d.currency)}</span> }))}
              label={t("Which part are they paying?")}
            />
          </div>
        </Field>
      }
    />
  );
}

function OneVoucherForm({ type, preset = {}, onClose, onSaved, partPicker }: VoucherFormProps & { partPicker?: ReactNode }) {
  const { me, base, currencies } = useSession();
  const toast = useToast();
  const accountsQ = useQuery<{ accounts: Account[] }>('/accounts');
  const money_ = useMemo(() => (accountsQ.data?.accounts ?? []).filter((a) => a.role === 'money' && !a.archived), [accountsQ.data]);
  const expenseAccounts = useMemo(() => (accountsQ.data?.accounts ?? []).filter((a) => a.role === 'expense' && !a.archived), [accountsQ.data]);

  const [date, setDate] = useState(me.today);
  const [partyKind, setPartyKind] = useState<'customer' | 'supplier'>(preset.partyKind ?? (type === 'payment' ? 'supplier' : 'customer'));
  const [partyId, setPartyId] = useState<number | null>(preset.partyId ?? null);
  const [party, setParty] = useState<PartyDetail | null>(null);
  const [accountId, setAccountId] = useState<number | null>(preset.accountId ?? null);
  const [amount, setAmount] = useState<number | null>(null);
  const [appliedCurrency, setAppliedCurrency] = useState<Currency>(preset.currency ?? base);
  const [applied, setApplied] = useState<number | null>(null);
  const [rate, setRate] = useState(0);
  const [rateText_, setRateText] = useState('');
  const [toAccountId, setToAccountId] = useState<number | null>(null);
  const [expenseAccountId, setExpenseAccountId] = useState<number | null>(null);
  const [reference, setReference] = useState('');
  const [memo, setMemo] = useState('');
  const [saved, setSaved] = useState<{ id: number; ref: string } | null>(null);
  const [appliedTouched, setAppliedTouched] = useState(!!preset.currency);
  const [accountTouched, setAccountTouched] = useState(!!preset.accountId);
  const [showExtra, setShowExtra] = useState(false);
  const { tools } = useSession();

  // Pick a sensible cash box once accounts arrive: one in the currency being settled.
  useEffect(() => {
    if (accountId || money_.length === 0) return;
    const want = preset.currency ?? base;
    setAccountId((money_.find((a) => a.currency === want) ?? money_[0]).id);
  }, [money_, accountId, preset.currency, base]);

  useEffect(() => {
    if (!partyId) {
      setParty(null);
      return;
    }
    let alive = true;
    get<PartyDetail>(`/parties/${partyId}`).then(
      (p) => {
        if (!alive) return;
        setParty(p);
        // Default to the currency they actually owe in (or you owe them in),
        // and to a cash box in that currency.
        const owed = (Object.entries(p.balances) as [Currency, number][]).filter(([, v]) => v > 0);
        if (owed.length === 1 && !appliedTouched) {
          const [c] = owed[0];
          setAppliedCurrency(c);
          if (!accountTouched) {
            const box = money_.find((a) => a.currency === c);
            if (box) setAccountId(box.id);
          }
        }
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [partyId]);

  const account = money_.find((a) => a.id === accountId);
  const cur = (account?.currency ?? base) as Currency;
  const toAccount = money_.find((a) => a.id === toAccountId);
  const counterCur: Currency | null =
    type === 'receipt' || type === 'payment' ? appliedCurrency : type === 'transfer' ? ((toAccount?.currency as Currency) ?? null) : null;
  const cross = !!counterCur && counterCur !== cur;
  // A payment for a booking starts from the rate the sale was agreed at.
  const startRates = { ...me.rates, ...(preset.rates ?? {}) };
  const agreed = !!counterCur && [cur, counterCur].some((c) => c !== 'USD' && preset.rates?.[c]);
  const p = counterCur ? pair(cur, counterCur, startRates) : null;

  // New currency pair: start from the company's rate for it.
  useEffect(() => {
    if (!cross || !p) return;
    setRate(p.rate);
    setRateText(rateText(p.rate));
    if (amount != null) setApplied(convert(amount, cur, counterCur!, p.major, p.rate));
  }, [cur, counterCur, cross]);

  // Prefill an amount the first time, e.g. the unpaid part of a booking.
  useEffect(() => {
    if (preset.amount != null && amount == null && account) {
      if (cur === (preset.currency ?? cur)) setAmount(preset.amount);
    }
  }, [account]);

  const onAmount = (v: number | null) => {
    setAmount(v);
    if (cross && p && v != null && rate) setApplied(convert(v, cur, counterCur!, p.major, rate));
  };
  const onRate = (text: string) => {
    setRateText(text);
    const r = Number(text.replace(/,/g, ''));
    if (!Number.isFinite(r) || r <= 0) return;
    setRate(r);
    if (cross && p && amount != null) setApplied(convert(amount, cur, counterCur!, p.major, r));
  };
  const onApplied = (v: number | null) => {
    setApplied(v);
    if (cross && p && amount && v) {
      const r = p.major === cur ? v / amount : amount / v;
      setRate(r);
      setRateText(rateText(r));
    }
  };

  const submit = async () => {
    if (!account) throw new Error(t("Choose an account."));
    if (!amount) throw new Error(t("Enter an amount."));
    const common = { date, moneyAccountId: account.id, amount, reference, memo };
    let body: Record<string, unknown>;
    if (type === 'receipt' || type === 'payment') {
      if (!partyId) throw new Error(type === 'receipt' ? t('Choose who paid.') : t('Choose who you are paying.'));
      body = {
        type,
        ...common,
        partyId,
        appliedCurrency,
        appliedAmount: cross ? applied : undefined,
        bookingId: preset.bookingId,
      };
    } else if (type === 'expense') {
      if (!expenseAccountId) throw new Error(t("Choose what the expense was for."));
      body = { type, ...common, expenseAccountId };
    } else {
      if (!toAccountId) throw new Error(t("Choose where the money is going."));
      body = { type, ...common, toAccountId, toAmount: cross ? applied : undefined };
    }
    const { id } = await post('/vouchers', body);
    const detail = await get<{ voucher: { number: number } }>(`/vouchers/${id}`).catch(() => null);
    const ref = detail ? `${VOUCHER_PREFIX[type]}-${detail.voucher.number}` : '';
    toast(t('{ref} saved', { ref }));
    onSaved?.(id);
    setSaved({ id, ref });
  };

  if (saved) {
    return (
      <Modal
        title={t('{ref} saved', { ref: saved.ref })}
        onClose={onClose}
        footer={
          <>
            <PrintLink className="btn" to={`/print/voucher/${saved.id}`}>
              <Icon name="print" size={16} /> {type === 'receipt' ? t(`${PRINT_VERB} receipt`) : t(`${PRINT_VERB} voucher`)}
            </PrintLink>
            <button type="button" className="btn primary" onClick={onClose} autoFocus>
              {t("Done")}
            </button>
          </>
        }
      >
        <div className="callout good">
          {t(type === 'receipt' ? '{amount} received into {account}.' : type === 'transfer' ? '{amount} moved from {account}.' : '{amount} paid from {account}.', {
            amount: money(amount, cur),
            account: accountName(account?.name ?? ''),
          })}
        </div>
      </Modal>
    );
  }

  const partyLabel = type === 'receipt' ? t('Who paid?') : t('Who are you paying?');
  const curOptions = currencies;
  const owedCurrencies = party ? (Object.entries(party.balances) as [Currency, number][]).filter(([, v]) => v !== 0) : [];
  const title =
    type === 'receipt'
      ? partyKind === 'customer'
        ? t('Customer paid')
        : t('Money back from a supplier')
      : type === 'payment'
        ? partyKind === 'supplier'
          ? t('Pay a supplier')
          : t('Give money back to a customer')
        : t(TITLES[type]);

  return (
    <FormModal title={title} submitLabel={t("Save")} onClose={onClose} onSubmit={submit} wide>
      <div className="form-grid">
        {partPicker}
        {(type === 'receipt' || type === 'payment') && (
          <>
            <div className="field full">
              <div className="row">
                <span className="label" style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink-2)' }}>
                  {partyLabel}
                </span>
                <span className="spacer" />
                {!preset.partyId && (
                  <Segmented
                    value={partyKind}
                    onChange={(k) => {
                      setPartyKind(k);
                      setPartyId(null);
                    }}
                    options={[
                      { value: type === 'receipt' ? 'customer' : 'supplier', label: type === 'receipt' ? t('A customer') : t('A supplier') },
                      {
                        value: type === 'receipt' ? 'supplier' : 'customer',
                        label: type === 'receipt' ? t('A supplier (refund)') : t('A customer (refund)'),
                      },
                    ]}
                    label={t("Customer or supplier")}
                  />
                )}
              </div>
              {preset.bookingId ? (
                // The booking says who: nothing to choose, and no list over the form.
                <strong>{party?.name ?? '…'}</strong>
              ) : (
                <PartyPicker kind={partyKind} value={partyId} onChange={(id) => setPartyId(id)} autoFocus={!preset.partyId} />
              )}
              {party && (
                <div className="hint">
                  {tn(partyKind === 'customer' ? 'They owe you: {amount}' : 'You owe them: {amount}', {
                    amount: <span className="num">{balancesText(party.balances, t('nothing'))}</span>,
                  })}
                </div>
              )}
            </div>
          </>
        )}

        {type === 'expense' && (
          <Field label={t("What was it for?")} htmlFor="v-exp">
            <select id="v-exp" className="select" value={expenseAccountId ?? ''} onChange={(e) => setExpenseAccountId(Number(e.target.value) || null)} autoFocus>
              <option value="">{t("Choose…")}</option>
              {expenseAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {accountName(a.name)}
                </option>
              ))}
            </select>
          </Field>
        )}

        <Field label={type === 'receipt' ? t("Paid into") : type === 'transfer' ? t("From") : t("Paid from")} htmlFor="v-acct">
          <select
            id="v-acct"
            className="select"
            value={accountId ?? ''}
            onChange={(e) => {
              setAccountId(Number(e.target.value) || null);
              setAccountTouched(true);
            }}
          >
            {money_.map((a) => (
              <option key={a.id} value={a.id}>
                {accountName(a.name)} ({a.currency})
              </option>
            ))}
          </select>
        </Field>

        {type === 'transfer' && (
          <Field label={t("To")} htmlFor="v-to">
            <select id="v-to" className="select" value={toAccountId ?? ''} onChange={(e) => setToAccountId(Number(e.target.value) || null)}>
              <option value="">{t("Choose…")}</option>
              {money_
                .filter((a) => a.id !== accountId)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {accountName(a.name)} ({a.currency})
                  </option>
                ))}
            </select>
          </Field>
        )}

        <Field label={type === 'transfer' ? t("Amount taken out") : t("Amount")} htmlFor="v-amount">
          <MoneyField id="v-amount" value={amount} currency={cur} onChange={onAmount} />
        </Field>

        {(type === 'receipt' || type === 'payment') && (cross || owedCurrencies.length > 1) && (
          <Field
            label={partyKind === 'customer' ? t("Take it off what they owe in") : t("Take it off what you owe in")}
            htmlFor="v-applied-cur"
          >
            <select
              id="v-applied-cur"
              className="select"
              value={appliedCurrency}
              onChange={(e) => {
                setAppliedCurrency(e.target.value as Currency);
                setAppliedTouched(true);
              }}
            >
              {curOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                  {party?.balances[c] ? ` (${t('balance {amount}', { amount: money(party.balances[c]!, c) })})` : ''}
                </option>
              ))}
            </select>
          </Field>
        )}

        {cross && p && (
          <>
            <Field label={t('Exchange rate: 1 {currency} =', { currency: p.major })} htmlFor="v-rate" hint={
                agreed
                  ? t("Rate agreed when this was sold: {rate} {currency}. Today's: {today}.", {
                      rate: rateText(p.rate),
                      currency: p.minor,
                      today: rateText(pair(cur, counterCur!, me.rates).rate),
                    })
                  : t("Today's rate: {rate} {currency}. Change it if you agreed another.", {
                      rate: rateText(pair(cur, counterCur!, me.rates).rate),
                      currency: p.minor,
                    })
              }>
              <div className="input-group">
                <input id="v-rate" className="input num" inputMode="decimal" value={rateText_} onChange={(e) => onRate(e.target.value)} />
                <span className="addon">{p.minor}</span>
              </div>
            </Field>
            <Field label={t(type === 'transfer' ? 'You get ({currency})' : 'That pays off ({currency})', { currency: counterCur! })} htmlFor="v-applied">
              <div className="input-group">
                <MoneyInput id="v-applied" value={applied} currency={counterCur!} onChange={onApplied} />
                <span className="addon">{counterCur}</span>
              </div>
            </Field>
          </>
        )}

        <Field label={t("Date")} htmlFor="v-date">
          <input id="v-date" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} required />
        </Field>
        {showExtra ? (
          <>
            <Field label={t("Reference")} htmlFor="v-ref" hint={t("FIB, transfer or cheque number")}>
              <input id="v-ref" className="input" value={reference} onChange={(e) => setReference(e.target.value)} />
            </Field>
            <Field label={t("Note")} className="full" htmlFor="v-memo">
              <input id="v-memo" className="input" value={memo} onChange={(e) => setMemo(e.target.value)} />
            </Field>
          </>
        ) : (
          <div className="field" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => setShowExtra(true)}>
              {t("+ Add a note or reference")}
            </button>
          </div>
        )}
      </div>
      {cross && amount != null && applied != null && (
        <div className="callout">
          {tn(
            type === 'transfer'
              ? '{from} becomes {to}.'
              : partyKind === 'customer'
                ? '{from} pays off {to} of what they owe.'
                : '{from} pays off {to} of what you owe.',
            { from: money(amount, cur), to: <strong className="num">{money(applied, counterCur!)}</strong> },
          )}
          {tools && ` ${t("Any difference from today's rate is recorded as an exchange gain or loss.")}`}
        </div>
      )}
    </FormModal>
  );
}

/* --------------------------------------------------------------- refunds */

/**
 * What a refund leaves with the agency: what the supplier gave back minus
 * what the customer got back, valued at the sale's rates when the two are in
 * different currencies. Null when a rate is missing.
 */
export function refundKept(
  r: { customerAmount: number; supplierAmount: number },
  priceCurrency: Currency,
  costCurrency: Currency,
  base: Currency,
  rates: Partial<Record<Currency, number>>,
): { value: number; cur: Currency } | null {
  if (priceCurrency === costCurrency) return { value: r.supplierAmount - r.customerAmount, cur: priceCurrency };
  const s = toBase(r.supplierAmount, costCurrency, base, rates);
  const c = toBase(r.customerAmount, priceCurrency, base, rates);
  return s == null || c == null ? null : { value: s - c, cur: base };
}

/**
 * Refund on a booking. The supplier often gives back more than the agency
 * passes on to the customer (their penalty is smaller than ours, or we keep a
 * refund fee): the difference is the agency's, and the form says so.
 * Sales agents record refunds too, without seeing the booking's cost; the
 * cash goes back to the customer through someone with cash access.
 */
export function RefundForm({
  booking,
  receivedIn,
  items,
  onClose,
  onSaved,
}: {
  booking: { id: number; number: number; rates?: Partial<Record<Currency, number>> | null };
  /** What the customer has paid against this booking in a currency; nothing paid means nothing to hand back. */
  receivedIn: (cur: Currency) => number;
  /** What was sold: a booking of several items is refunded one at a time, each in its own currencies. */
  items: {
    id: number;
    service: string;
    description: string | null;
    quantity: number;
    price: number;
    priceCurrency: Currency;
    /** Absent for sales agents. */
    cost?: number;
    costCurrency: Currency;
    refundedPrice: number;
    refundedCost?: number;
    supplierId: number | null;
  }[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { me, can } = useSession();
  const several = items.length > 1;
  const [itemId, setItemId] = useState<number | null>(several ? null : items[0].id);
  const item = items.find((i) => i.id === itemId) ?? null;
  const what = item ?? items[0];
  const priceCur = what.priceCurrency;
  const costCur = what.costCurrency;
  const seesCost = what.cost != null;
  const handsCash = can('cash.write');
  const accountsQ = useQuery<{ accounts: Account[] }>(handsCash ? '/accounts' : null);
  const boxes = (accountsQ.data?.accounts ?? []).filter((a) => a.role === 'money' && !a.archived && a.currency === priceCur);
  const leftPrice = what.price - what.refundedPrice;
  const leftCost = seesCost ? (what.cost ?? 0) - (what.refundedCost ?? 0) : null;
  const [date, setDate] = useState(me.today);
  const [supplierAmount, setSupplierAmount] = useState<number | null>(null);
  const [customerAmount, setCustomerAmount] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [payBackChoice, setPayBack] = useState<boolean | null>(null);
  const payBack = payBackChoice ?? (handsCash && receivedIn(priceCur) !== 0);
  const [payFrom, setPayFrom] = useState<number | null>(null);
  const from = (boxes.some((a) => a.id === payFrom) ? payFrom : null) ?? boxes[0]?.id ?? null;

  const base = me.company.baseCurrency;
  const rates = { ...me.rates, ...(booking.rates ?? {}) };
  const sup = what.supplierId ? (supplierAmount ?? 0) : 0;
  const cust = customerAmount ?? 0;
  const kept = sup || cust ? refundKept({ customerAmount: cust, supplierAmount: sup }, priceCur, costCur, base, rates) : null;
  // The booking's profit once this refund is in: what is left of every price minus what is left of every cost.
  const after = (() => {
    if (leftCost == null || !item) return null;
    const parts = items.flatMap((i) => [
      { cur: i.priceCurrency, amount: i.price - i.refundedPrice - (i === item ? cust : 0) },
      { cur: i.costCurrency, amount: -((i.cost ?? 0) - (i.refundedCost ?? 0) - (i === item ? sup : 0)) },
    ]).filter((p) => p.amount !== 0);
    if (parts.every((p) => p.cur === parts[0].cur)) return { value: parts.reduce((s, p) => s + p.amount, 0), cur: parts[0]?.cur ?? priceCur };
    let value = 0;
    for (const p of parts) {
      const v = toBase(p.amount, p.cur, base, rates);
      if (v == null) return null;
      value += v;
    }
    return { value, cur: base };
  })();

  return (
    <FormModal
      title={t('Refund B-{n}', { n: booking.number })}
      submitLabel={t("Save refund")}
      onClose={onClose}
      onSubmit={async () => {
        if (!item) throw new Error(t("Choose which item is being refunded."));
        await post(`/bookings/${booking.id}/refunds`, {
          itemId: item.id,
          date,
          customerAmount: cust,
          supplierAmount: sup,
          note,
          payBackFrom: handsCash && payBack && cust > 0 ? from : null,
        });
        onSaved();
      }}
    >
      <p className="muted">
        {t("For a cancelled trip: enter what the supplier gives back to you and what you give back to the customer. Whatever you keep is your profit.")}
      </p>
      <div className="form-grid">
        {several && (
          <Field label={t("Which item is being refunded?")} htmlFor="r-item" className="full">
            <select
              id="r-item"
              className="select"
              value={itemId ?? ''}
              onChange={(e) => {
                setItemId(Number(e.target.value) || null);
                setSupplierAmount(null);
                setCustomerAmount(null);
                setPayBack(null);
              }}
              autoFocus
            >
              <option value="">{t("Choose…")}</option>
              {items.map((i) => (
                <option key={i.id} value={i.id} disabled={i.price - i.refundedPrice <= 0 && (i.cost ?? 0) - (i.refundedCost ?? 0) <= 0}>
                  {[`${i.quantity > 1 ? `${i.quantity} × ` : ''}${t(serviceLabel(i.service))}`, i.description, money(i.price, i.priceCurrency)].filter(Boolean).join(' · ')}
                </option>
              ))}
            </select>
          </Field>
        )}
        {what.supplierId ? (
          <Field
            label={t("Supplier gives back to you")}
            hint={
              leftCost == null
                ? t("What the airline or ticketing agent refunds, after their penalty.")
                : t('You paid them {amount}. Take off any penalty they keep.', { amount: money(leftCost, costCur) })
            }
            htmlFor="r-supp"
          >
            <MoneyField id="r-supp" value={supplierAmount} currency={costCur} onChange={setSupplierAmount} autoFocus={!several} />
          </Field>
        ) : (
          <div />
        )}
        <Field label={t("Give back to the customer")} hint={t('Most you can give back: {amount}', { amount: money(leftPrice, priceCur) })} htmlFor="r-cust">
          <MoneyField id="r-cust" value={customerAmount} currency={priceCur} onChange={setCustomerAmount} autoFocus={!several && !what.supplierId} />
        </Field>
        {cust > 0 &&
          (handsCash ? (
            <div className="field full">
              <label className="check">
                <input type="checkbox" checked={payBack && boxes.length > 0} disabled={boxes.length === 0} onChange={(e) => setPayBack(e.target.checked)} />
                {t('Hand the customer their {amount} now', { amount: money(cust, priceCur) })}
              </label>
              {boxes.length === 0 ? (
                <div className="hint">
                  {t('No cash box holds {currency}. Record the refund, then pay them from Cash & bank.', { currency: priceCur })}
                </div>
              ) : (
                payBack && (
                  <select className="select" aria-label={t("Pay from")} value={from ?? ''} onChange={(e) => setPayFrom(Number(e.target.value))} style={{ maxWidth: 320 }}>
                    {boxes.map((a) => (
                      <option key={a.id} value={a.id}>
                        {t('From {account}', { account: accountName(a.name) })}
                      </option>
                    ))}
                  </select>
                )
              )}
            </div>
          ) : (
            <p className="hint full" style={{ margin: 0 }}>
              {t("The accountant hands the money back to the customer. It waits on the accountant’s home screen until it is paid.")}
            </p>
          ))}
        <Field label={t("Date")} htmlFor="r-date">
          <input id="r-date" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label={t("Reason")} htmlFor="r-note">
          <input id="r-note" className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("e.g. trip cancelled, airline penalty $40")} />
        </Field>
      </div>
      {kept && kept.value !== 0 && (
        <div className={`callout ${kept.value < 0 ? 'bad' : 'good'}`}>
          {kept.value > 0
            ? tn('You keep {amount} from this refund.', { amount: <strong className="num">{money(kept.value, kept.cur)}</strong> })
            : tn('This refund costs you {amount}: you give back more than the supplier returns.', {
                amount: <strong className="num">{money(-kept.value, kept.cur)}</strong>,
              })}
          {after && (
            <>
              {' '}
              {tn('After this refund your profit on the booking is {amount}.', { amount: <strong className="num">{profitText(after.value, after.cur)}</strong> })}
            </>
          )}
        </div>
      )}
    </FormModal>
  );
}

/* ----------------------------------------------------------------- voids */

export function VoidForm({
  what,
  path,
  onClose,
  onSaved,
}: {
  what: string;
  path: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [reason, setReason] = useState('');
  return (
    <FormModal
      title={t('Delete {what}?', { what })}
      submitLabel={t('Delete {what}', { what })}
      danger
      onClose={onClose}
      onSubmit={async () => {
        await post(path, { reason });
        onSaved();
      }}
    >
      <p className="muted">
        {t("Use this for something entered by mistake. It comes out of every balance and report. A crossed-out copy stays in the history, so nothing disappears without a trace.")}
      </p>
      <Field label={t("Why are you deleting it?")} htmlFor="void-reason">
        <input id="void-reason" className="input" value={reason} onChange={(e) => setReason(e.target.value)} required autoFocus placeholder={t("e.g. entered twice")} />
      </Field>
    </FormModal>
  );
}

/* -------------------------------------------------------- opening balances */

export function OpeningBalanceForm({
  target,
  onClose,
  onSaved,
}: {
  target: { kind: 'customer' | 'supplier'; id: number; name: string } | { kind: 'account'; id: number; name: string; currency: Currency };
  onClose: () => void;
  onSaved: () => void;
}) {
  const { me, base, currencies } = useSession();
  const [date, setDate] = useState(me.today);
  const [currency, setCurrency] = useState<Currency>(target.kind === 'account' ? target.currency : base);
  const [amount, setAmount] = useState<number | null>(null);
  const [direction, setDirection] = useState<'owed' | 'credit'>('owed');
  const owedLabel = target.kind === 'customer' ? t('They owe you') : target.kind === 'supplier' ? t('You owe them') : t('Money held');
  const creditLabel = target.kind === 'customer' ? t('You owe them (advance)') : t('They owe you (credit)');
  return (
    <FormModal
      title={t('Starting balance · {name}', { name: accountName(target.name) })}
      onClose={onClose}
      onSubmit={async () => {
        // Zero is a real answer ("it started empty"); only a blank field is missing.
        if (amount == null) throw new Error(t("Enter an amount."));
        const signed = direction === 'owed' ? amount : -amount;
        if (target.kind === 'account') await post(`/accounts/${target.id}/opening`, { date, amount: signed });
        else await post(`/parties/${target.id}/opening`, { date, currency, amount: signed });
        onSaved();
      }}
    >
      <p className="muted">
        {target.kind === 'customer'
          ? t("How much did this customer already owe you before you started using Folio?")
          : target.kind === 'supplier'
            ? t("How much did you already owe this supplier before you started using Folio?")
            : t("How much money was in here when you started using Folio?")}{' '}
        {t("Enter it once; everything after that is added automatically.")}
      </p>
      <div className="form-grid">
        {target.kind !== 'account' && (
          <Field label={t("Direction")} className="full">
            <Segmented
              value={direction}
              onChange={setDirection}
              options={[
                { value: 'owed', label: owedLabel },
                { value: 'credit', label: creditLabel },
              ]}
            />
          </Field>
        )}
        <Field label={t("Amount")} htmlFor="ob-amount">
          <MoneyField
            id="ob-amount"
            value={amount}
            currency={currency}
            currencies={target.kind === 'account' ? undefined : currencies}
            onChange={setAmount}
            onCurrency={target.kind === 'account' ? undefined : setCurrency}
          />
        </Field>
        <Field label={t("On")} htmlFor="ob-date">
          <input id="ob-date" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
      </div>
    </FormModal>
  );
}

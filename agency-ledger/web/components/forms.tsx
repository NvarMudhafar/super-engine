import { PRINT_VERB } from '../lib/env.ts';
import { useEffect, useMemo, useState } from 'react';
import { VOUCHER_PREFIX, type Currency, type VoucherType } from '../../shared/domain.ts';
import { get, post, useQuery } from '../lib/api.ts';
import { balancesText, convert, money, pair, rateText, toBase } from '../lib/format.ts';
import { PrintLink } from '../lib/router.tsx';
import { useSession, useToast } from '../lib/session.tsx';
import type { Account, PartyDetail } from '../lib/types.ts';
import { PartyPicker } from './parties.tsx';
import { Field, FormModal, Icon, Modal, MoneyField, MoneyInput, Segmented } from './ui.tsx';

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
  /** Rates agreed on the booking this payment is for. */
  rates?: Partial<Record<Currency, number>> | null;
}

export function VoucherForm({
  type,
  preset = {},
  onClose,
  onSaved,
}: {
  type: VoucherType;
  preset?: VoucherPreset;
  onClose: () => void;
  onSaved?: (id: number) => void;
}) {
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
    if (!account) throw new Error('Choose an account.');
    if (!amount) throw new Error('Enter an amount.');
    const common = { date, moneyAccountId: account.id, amount, reference, memo };
    let body: Record<string, unknown>;
    if (type === 'receipt' || type === 'payment') {
      if (!partyId) throw new Error(`Choose who the money is ${type === 'receipt' ? 'from' : 'for'}.`);
      body = {
        type,
        ...common,
        partyId,
        appliedCurrency,
        appliedAmount: cross ? applied : undefined,
        bookingId: preset.bookingId,
      };
    } else if (type === 'expense') {
      if (!expenseAccountId) throw new Error('Choose what the expense was for.');
      body = { type, ...common, expenseAccountId };
    } else {
      if (!toAccountId) throw new Error('Choose where the money is going.');
      body = { type, ...common, toAccountId, toAmount: cross ? applied : undefined };
    }
    const { id } = await post('/vouchers', body);
    const detail = await get<{ voucher: { number: number } }>(`/vouchers/${id}`).catch(() => null);
    const ref = detail ? `${VOUCHER_PREFIX[type]}-${detail.voucher.number}` : 'Voucher';
    toast(`${ref} saved`);
    onSaved?.(id);
    setSaved({ id, ref });
  };

  if (saved) {
    return (
      <Modal
        title={`${saved.ref} saved`}
        onClose={onClose}
        footer={
          <>
            <PrintLink className="btn" to={`/print/voucher/${saved.id}`}>
              <Icon name="print" size={16} /> {PRINT_VERB} {type === 'receipt' ? 'receipt' : 'voucher'}
            </PrintLink>
            <button type="button" className="btn primary" onClick={onClose} autoFocus>
              Done
            </button>
          </>
        }
      >
        <div className="callout good">
          {money(amount, cur)} {type === 'receipt' ? `received into ${account?.name}` : type === 'transfer' ? `moved from ${account?.name}` : `paid from ${account?.name}`}.
        </div>
      </Modal>
    );
  }

  const partyLabel = type === 'receipt' ? 'Who paid?' : 'Who are you paying?';
  const curOptions = currencies;
  const owedCurrencies = party ? (Object.entries(party.balances) as [Currency, number][]).filter(([, v]) => v !== 0) : [];
  const title =
    type === 'receipt'
      ? partyKind === 'customer'
        ? 'Customer paid'
        : 'Money back from a supplier'
      : type === 'payment'
        ? partyKind === 'supplier'
          ? 'Pay a supplier'
          : 'Give money back to a customer'
        : TITLES[type];

  return (
    <FormModal title={title} submitLabel="Save" onClose={onClose} onSubmit={submit} wide>
      <div className="form-grid">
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
                      { value: type === 'receipt' ? 'customer' : 'supplier', label: type === 'receipt' ? 'A customer' : 'A supplier' },
                      { value: type === 'receipt' ? 'supplier' : 'customer', label: type === 'receipt' ? 'A supplier (refund)' : 'A customer (refund)' },
                    ]}
                    label="Customer or supplier"
                  />
                )}
              </div>
              <PartyPicker kind={partyKind} value={partyId} onChange={(id) => setPartyId(id)} autoFocus={!preset.partyId} />
              {party && (
                <div className="hint">
                  {partyKind === 'customer' ? 'They owe you' : 'You owe them'}: <span className="num">{balancesText(party.balances, 'nothing')}</span>
                </div>
              )}
            </div>
          </>
        )}

        {type === 'expense' && (
          <Field label="What was it for?" htmlFor="v-exp">
            <select id="v-exp" className="select" value={expenseAccountId ?? ''} onChange={(e) => setExpenseAccountId(Number(e.target.value) || null)} autoFocus>
              <option value="">Choose…</option>
              {expenseAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </Field>
        )}

        <Field label={type === 'receipt' ? 'Paid into' : type === 'transfer' ? 'From' : 'Paid from'} htmlFor="v-acct">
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
                {a.name} ({a.currency})
              </option>
            ))}
          </select>
        </Field>

        {type === 'transfer' && (
          <Field label="To" htmlFor="v-to">
            <select id="v-to" className="select" value={toAccountId ?? ''} onChange={(e) => setToAccountId(Number(e.target.value) || null)}>
              <option value="">Choose…</option>
              {money_
                .filter((a) => a.id !== accountId)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.currency})
                  </option>
                ))}
            </select>
          </Field>
        )}

        <Field label={type === 'transfer' ? 'Amount taken out' : 'Amount'} htmlFor="v-amount">
          <MoneyField id="v-amount" value={amount} currency={cur} onChange={onAmount} />
        </Field>

        {(type === 'receipt' || type === 'payment') && (cross || owedCurrencies.length > 1) && (
          <Field
            label={partyKind === 'customer' ? 'Take it off what they owe in' : 'Take it off what you owe in'}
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
                  {party?.balances[c] ? ` (balance ${money(party.balances[c]!, c)})` : ''}
                </option>
              ))}
            </select>
          </Field>
        )}

        {cross && p && (
          <>
            <Field label={`Exchange rate: 1 ${p.major} =`} htmlFor="v-rate" hint={
                agreed
                  ? `Rate agreed when this was sold: ${rateText(p.rate)} ${p.minor}. Today's: ${rateText(pair(cur, counterCur!, me.rates).rate)}.`
                  : `Today's rate: ${rateText(pair(cur, counterCur!, me.rates).rate)} ${p.minor}. Change it if you agreed another.`
              }>
              <div className="input-group">
                <input id="v-rate" className="input num" inputMode="decimal" value={rateText_} onChange={(e) => onRate(e.target.value)} />
                <span className="addon">{p.minor}</span>
              </div>
            </Field>
            <Field label={type === 'transfer' ? `You get (${counterCur})` : `That pays off (${counterCur})`} htmlFor="v-applied">
              <div className="input-group">
                <MoneyInput id="v-applied" value={applied} currency={counterCur!} onChange={onApplied} />
                <span className="addon">{counterCur}</span>
              </div>
            </Field>
          </>
        )}

        <Field label="Date" htmlFor="v-date">
          <input id="v-date" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} required />
        </Field>
        {showExtra ? (
          <>
            <Field label="Reference" htmlFor="v-ref" hint="FIB, transfer or cheque number">
              <input id="v-ref" className="input" value={reference} onChange={(e) => setReference(e.target.value)} />
            </Field>
            <Field label="Note" className="full" htmlFor="v-memo">
              <input id="v-memo" className="input" value={memo} onChange={(e) => setMemo(e.target.value)} />
            </Field>
          </>
        ) : (
          <div className="field" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => setShowExtra(true)}>
              + Add a note or reference
            </button>
          </div>
        )}
      </div>
      {cross && amount != null && applied != null && (
        <div className="callout">
          {money(amount, cur)} {type === 'transfer' ? 'becomes' : 'pays off'} <strong className="num">{money(applied, counterCur!)}</strong>
          {type === 'transfer' ? '.' : partyKind === 'customer' ? ' of what they owe.' : ' of what you owe.'}
          {tools && " Any difference from today's rate is recorded as an exchange gain or loss."}
        </div>
      )}
    </FormModal>
  );
}

/* --------------------------------------------------------------- refunds */

export function RefundForm({
  booking,
  onClose,
  onSaved,
}: {
  booking: {
    id: number;
    number: number;
    price: number;
    priceCurrency: Currency;
    cost: number;
    costCurrency: Currency;
    refundedPrice: number;
    refundedCost: number;
    supplierId: number | null;
  };
  onClose: () => void;
  onSaved: () => void;
}) {
  const { me, can } = useSession();
  const accountsQ = useQuery<{ accounts: Account[] }>('/accounts');
  const boxes = (accountsQ.data?.accounts ?? []).filter((a) => a.role === 'money' && !a.archived && a.currency === booking.priceCurrency);
  const leftPrice = booking.price - booking.refundedPrice;
  const leftCost = booking.cost - booking.refundedCost;
  const [date, setDate] = useState(me.today);
  const [customerAmount, setCustomerAmount] = useState<number | null>(leftPrice);
  const [supplierAmount, setSupplierAmount] = useState<number | null>(booking.supplierId ? leftCost : 0);
  const [note, setNote] = useState('');
  const [payBack, setPayBack] = useState(can('cash.write'));
  const [payFrom, setPayFrom] = useState<number | null>(null);
  const from = payFrom ?? boxes[0]?.id ?? null;

  const base = me.company.baseCurrency;
  const priceAfter = leftPrice - (customerAmount ?? 0);
  const costAfter = leftCost - (supplierAmount ?? 0);
  const keep =
    booking.priceCurrency === booking.costCurrency
      ? { value: priceAfter - costAfter, cur: booking.priceCurrency }
      : (() => {
          const p = toBase(priceAfter, booking.priceCurrency, base, me.rates);
          const c = toBase(costAfter, booking.costCurrency, base, me.rates);
          return p == null || c == null ? null : { value: p - c, cur: base };
        })();

  return (
    <FormModal
      title={`Refund B-${booking.number}`}
      submitLabel="Save refund"
      onClose={onClose}
      onSubmit={async () => {
        await post(`/bookings/${booking.id}/refunds`, {
          date,
          customerAmount: customerAmount ?? 0,
          supplierAmount: booking.supplierId ? (supplierAmount ?? 0) : 0,
          note,
          payBackFrom: payBack && (customerAmount ?? 0) > 0 ? from : null,
        });
        onSaved();
      }}
    >
      <p className="muted">For a cancelled trip: enter what goes back to the customer and what the supplier gives back to you.</p>
      <div className="form-grid">
        <Field label="Give back to the customer" hint={`Most you can give back: ${money(leftPrice, booking.priceCurrency)}`} htmlFor="r-cust">
          <MoneyField id="r-cust" value={customerAmount} currency={booking.priceCurrency} onChange={setCustomerAmount} />
        </Field>
        {booking.supplierId ? (
          <Field label="Supplier gives back to you" hint={`You paid them ${money(leftCost, booking.costCurrency)}. Take off any penalty they keep.`} htmlFor="r-supp">
            <MoneyField id="r-supp" value={supplierAmount} currency={booking.costCurrency} onChange={setSupplierAmount} />
          </Field>
        ) : (
          <div />
        )}
        {can('cash.write') && (customerAmount ?? 0) > 0 && (
          <div className="field full">
            <label className="check">
              <input type="checkbox" checked={payBack && boxes.length > 0} disabled={boxes.length === 0} onChange={(e) => setPayBack(e.target.checked)} />
              Hand the customer their {money(customerAmount, booking.priceCurrency)} now
            </label>
            {boxes.length === 0 ? (
              <div className="hint">No cash box holds {booking.priceCurrency}. Record the refund, then pay them from Cash &amp; bank.</div>
            ) : (
              payBack && (
                <select className="select" aria-label="Pay from" value={from ?? ''} onChange={(e) => setPayFrom(Number(e.target.value))} style={{ maxWidth: 320 }}>
                  {boxes.map((a) => (
                    <option key={a.id} value={a.id}>
                      From {a.name}
                    </option>
                  ))}
                </select>
              )
            )}
          </div>
        )}
        <Field label="Date" htmlFor="r-date">
          <input id="r-date" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Reason" htmlFor="r-note">
          <input id="r-note" className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. trip cancelled, airline penalty $40" />
        </Field>
      </div>
      {keep && (
        <div className={`callout ${keep.value < 0 ? 'bad' : 'good'}`}>
          After this refund your profit on the booking is <strong className="num">{money(keep.value, keep.cur)}</strong>.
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
      title={`Delete ${what}?`}
      submitLabel={`Delete ${what}`}
      danger
      onClose={onClose}
      onSubmit={async () => {
        await post(path, { reason });
        onSaved();
      }}
    >
      <p className="muted">
        Use this for something entered by mistake. It comes out of every balance and report. A crossed-out copy stays in the
        history, so nothing disappears without a trace.
      </p>
      <Field label="Why are you deleting it?" htmlFor="void-reason">
        <input id="void-reason" className="input" value={reason} onChange={(e) => setReason(e.target.value)} required autoFocus placeholder="e.g. entered twice" />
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
  const owedLabel = target.kind === 'customer' ? 'They owe you' : target.kind === 'supplier' ? 'You owe them' : 'Money held';
  const creditLabel = target.kind === 'customer' ? 'You owe them (advance)' : 'They owe you (credit)';
  return (
    <FormModal
      title={`Starting balance · ${target.name}`}
      onClose={onClose}
      onSubmit={async () => {
        if (!amount) throw new Error('Enter an amount.');
        const signed = direction === 'owed' ? amount : -amount;
        if (target.kind === 'account') await post(`/accounts/${target.id}/opening`, { date, amount: signed });
        else await post(`/parties/${target.id}/opening`, { date, currency, amount: signed });
        onSaved();
      }}
    >
      <p className="muted">
        {target.kind === 'customer'
          ? 'How much did this customer already owe you before you started using Agency Ledger?'
          : target.kind === 'supplier'
            ? 'How much did you already owe this supplier before you started using Agency Ledger?'
            : 'How much money was in here when you started using Agency Ledger?'}{' '}
        Enter it once; everything after that is added automatically.
      </p>
      <div className="form-grid">
        {target.kind !== 'account' && (
          <Field label="Direction" className="full">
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
        <Field label="Amount" htmlFor="ob-amount">
          <MoneyField
            id="ob-amount"
            value={amount}
            currency={currency}
            currencies={target.kind === 'account' ? undefined : currencies}
            onChange={setAmount}
            onCurrency={target.kind === 'account' ? undefined : setCurrency}
          />
        </Field>
        <Field label="On" htmlFor="ob-date">
          <input id="ob-date" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
      </div>
    </FormModal>
  );
}

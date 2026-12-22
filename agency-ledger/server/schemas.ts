import { z } from 'zod';
import { VISA_STAGES } from '../shared/travel.ts';
import { CURRENCY_CODES, PLANS, ROLES, SERVICE_KEYS, SUBSCRIPTION_METHODS } from '../shared/domain.ts';
import { badRequest, isIsoDate } from './util.ts';

/* ------------------------------------------------------------ helpers */

export const isoDate = z.string().refine(isIsoDate, 'must be a date (YYYY-MM-DD)');
export const currency = z.enum(CURRENCY_CODES as [string, ...string[]]).transform((c) => c as (typeof CURRENCY_CODES)[number]);
/** Hundredths. 10^13 hundredths = 100 billion of any currency, far beyond any booking. */
export const money = z.number().int('must be a whole number of hundredths').min(0).max(1e13);
export const positiveMoney = money.refine((n) => n > 0, 'must be more than zero');
export const id = z.number().int().positive();

/** Optional free text: trimmed, empty becomes null. */
export const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `must be at most ${max} characters`)
    .nullish()
    .transform((s) => (s ? s : null));

export const requiredText = (max: number) =>
  z.string().trim().min(1, 'is required').max(max, `must be at most ${max} characters`);

const LABELS: Record<string, string> = {
  customerId: 'Customer',
  supplierId: 'Supplier',
  moneyAccountId: 'Account',
  partyId: 'Customer or supplier',
  companyName: 'Company name',
};

export function parse<T extends z.ZodType>(schema: T, data: unknown): z.output<T> {
  const r = schema.safeParse(data);
  if (r.success) return r.data;
  const issue = r.error.issues[0];
  const key = issue.path.map(String).join('.');
  const label = LABELS[key] ?? (key ? key.charAt(0).toUpperCase() + key.slice(1).replace(/([A-Z])/g, ' $1').toLowerCase() : '');
  throw badRequest(label ? `${label} ${issue.message}` : issue.message);
}

/* ---------------------------------------------------------------- auth */

export const password = z.string().min(8, 'must be at least 8 characters').max(200);
export const email = z.string().trim().toLowerCase().max(200).pipe(z.email('must be a valid email address'));

/** A phone number as people type it: 0750 123 4567, +964 750 123 4567, 07501234567. */
export const phoneNumber = z
  .string({ error: 'is required' })
  .trim()
  .min(1, 'is required')
  .max(30, 'must be at most 30 characters')
  .refine((v) => /^\+?\d{7,15}$/.test(v.replace(/[\s\-().]/g, '')), 'must be a phone number, e.g. 0750 123 4567');

export const signupInput = z.object({
  companyName: requiredText(120),
  name: requiredText(120),
  phone: phoneNumber,
  email,
  password,
  baseCurrency: currency,
  currencies: z.array(currency).max(CURRENCY_CODES.length).default(['USD', 'IQD']),
});

export const loginInput = z.object({ email, password: z.string().min(1).max(200) });

/** Push notifications for an app sign-in: the device token Apple gives the app, as hex. */
export const pushInput = z.object({
  token: z.string().regex(/^[0-9a-fA-F]{32,256}$/, 'is not a device token'),
  environment: z.enum(['production', 'sandbox']),
  language: z.enum(['en', 'ckb', 'ar']).default('en'),
});
/** Sign-in from a native app: the same, plus what to call the device. */
export const tokenInput = loginInput.extend({ device: z.string().trim().min(1).max(80) });

/* ------------------------------------------------------------ bookings */

/* The trip beyond the sale. Left out (as older apps send it), a field keeps what
   the booking has; null clears it. */
const segment = z.object({
  airline: z.string().regex(/^[A-Z0-9]{2}$/, 'must be an airline code such as TK'),
  flight: z.string().regex(/^\d{1,4}$/, 'must be a flight number'),
  cls: z.string().regex(/^[A-Z]$/).nullable(),
  date: isoDate,
  from: z.string().regex(/^[A-Z]{3}$/, 'must be an airport code such as EBL'),
  to: z.string().regex(/^[A-Z]{3}$/, 'must be an airport code such as IST'),
  depart: z.string().regex(/^\d{2}:\d{2}$/).nullable(),
  arrive: z.string().regex(/^\d{2}:\d{2}$/).nullable(),
  nextDay: z.boolean(),
});
const ticket = z.object({ number: z.string().trim().min(1).max(20), passenger: z.string().trim().max(120).nullable() });
const passport = z.object({
  name: z.string().trim().max(120),
  number: z.string().trim().max(30),
  nationality: z.string().trim().max(3).nullable(),
  expiry: isoDate.nullable(),
});

/** One thing sold in a booking: a ticket, a hotel, a visa…, one or several of it, in its own currencies. */
export const bookingItem = z.object({
  service: z.enum(SERVICE_KEYS),
  description: text(300),
  /** Who this item is for, one per line; left out, the booking's passengers. */
  passengers: text(2000).optional(),
  /** A ticket's flights and ticket numbers; left out, kept as they were. */
  segments: z.array(segment).max(16).nullish(),
  tickets: z.array(ticket).max(60).nullish(),
  reference: text(120),
  travelDate: isoDate.nullish(),
  returnDate: isoDate.nullish(),
  supplierId: id.nullish(),
  /** How many were sold; left out, as it was (or one). */
  quantity: z.number().int('must be a whole number').min(1, 'must be at least 1').max(999, 'must be 999 or less').optional(),
  /** For all of them together: three tickets at $100 is $300. */
  price: money,
  /** Left out, the booking's currencies (older apps). */
  priceCurrency: currency.optional(),
  cost: money,
  costCurrency: currency.optional(),
});
export type BookingItemInput = z.output<typeof bookingItem>;

export const bookingInput = z.object({
  date: isoDate,
  service: z.enum(SERVICE_KEYS),
  customerId: id,
  supplierId: id.nullish(),
  description: text(300),
  passengers: text(2000),
  reference: text(120),
  travelDate: isoDate.nullish(),
  returnDate: isoDate.nullish(),
  price: money,
  priceCurrency: currency,
  cost: money,
  costCurrency: currency,
  agentId: id.nullish(),
  notes: text(2000),
  /** The rate the sale was agreed at, as units of each currency per 1 USD. */
  rates: z.record(z.string(), z.number().positive('must be more than zero').max(1e9)).nullish(),
  segments: z.array(segment).max(16).nullish(),
  tickets: z.array(ticket).max(60).nullish(),
  passports: z.array(passport).max(60).nullish(),
  visaStatus: z.enum(VISA_STAGES).nullish(),
  /**
   * The things sold, when there is more than one (or to say exactly what the
   * one is). Left out, the booking is the single item described by service,
   * description, reference, dates, supplier, price and cost above: what older
   * apps send.
   */
  items: z.array(bookingItem).min(1).max(20).nullish(),
});
export type BookingInput = z.output<typeof bookingInput>;

export const visaStageInput = z.object({ status: z.enum(VISA_STAGES) });

export const refundInput = z.object({
  date: isoDate,
  /** Which item of the booking; needed only when it has more than one. */
  itemId: id.nullish(),
  customerAmount: money,
  supplierAmount: money,
  note: text(500),
  /** Hand the customer's money back straight away, from this cash box or account. */
  payBackFrom: id.nullish(),
});

export const voidInput = z.object({ reason: requiredText(300) });

/* ------------------------------------------------------------ vouchers */

const voucherBase = {
  date: isoDate,
  moneyAccountId: id,
  amount: positiveMoney,
  reference: text(120),
  memo: text(500),
};

export const voucherInput = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('receipt'),
    ...voucherBase,
    partyId: id,
    appliedCurrency: currency.nullish(),
    appliedAmount: positiveMoney.nullish(),
    bookingId: id.nullish(),
  }),
  z.object({
    type: z.literal('payment'),
    ...voucherBase,
    partyId: id,
    appliedCurrency: currency.nullish(),
    appliedAmount: positiveMoney.nullish(),
    bookingId: id.nullish(),
  }),
  z.object({ type: z.literal('expense'), ...voucherBase, expenseAccountId: id }),
  z.object({ type: z.literal('transfer'), ...voucherBase, toAccountId: id, toAmount: positiveMoney.nullish() }),
]);
export type VoucherInput = z.output<typeof voucherInput>;

/* ------------------------------------------------------------- parties */

export const partyInput = z.object({
  kind: z.enum(['customer', 'supplier']),
  name: requiredText(150),
  category: text(40),
  phone: text(60),
  email: text(200),
  notes: text(2000),
});

export const partyUpdate = partyInput.omit({ kind: true }).partial().extend({ archived: z.boolean().optional() });

/** A data: URL; server/logo.ts checks what's inside. */
export const logoInput = z.object({ logo: z.string().max(500_000) });

export const openingInput = z.object({
  date: isoDate,
  currency: currency.optional(),
  /**
   * Signed. For customers positive means they owe you; for suppliers, that you
   * owe them; for money accounts, money held. Zero is allowed: "it started
   * empty" is a real answer, recorded without touching the books.
   */
  amount: z.number().int().min(-1e13).max(1e13),
});

/* ------------------------------------------------------------- journal */

export const journalInput = z.object({
  date: isoDate,
  memo: requiredText(300),
  lines: z
    .array(
      z.object({
        accountId: id,
        partyId: id.nullish(),
        currency,
        debit: money,
        credit: money,
        memo: text(200),
      }),
    )
    .min(2, 'needs at least two lines')
    .max(50),
});

/* ------------------------------------------------------------ settings */

export const companyUpdate = z.object({
  name: requiredText(120).optional(),
  phone: text(60),
  email: text(200),
  address: text(300),
  city: text(80),
  invoiceNote: text(1000),
  baseCurrency: currency.optional(),
  currencies: z.array(currency).min(1).max(CURRENCY_CODES.length).optional(),
  /** Highlight colour of printed documents, "#RRGGBB"; null puts back Folio's apricot. */
  docAccent: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'must be a colour like #F0956A').nullable().optional(),
  /** The folded corner at the top of printed documents. */
  docFold: z.boolean().optional(),
});

export const ratesInput = z.object({
  rates: z.record(z.string(), z.number().positive().max(1e9)),
});

export const accountInput = z.discriminatedUnion('role', [
  z.object({
    role: z.literal('money'),
    name: requiredText(80),
    currency,
    moneyKind: z.enum(['cash', 'bank', 'wallet']),
  }),
  z.object({ role: z.literal('expense'), name: requiredText(80) }),
]);

export const accountUpdate = z.object({
  name: requiredText(80).optional(),
  archived: z.boolean().optional(),
});

export const userInput = z.object({
  name: requiredText(120),
  email,
  password,
  role: z.enum(ROLES),
});

export const userUpdate = z.object({
  name: requiredText(120).optional(),
  role: z.enum(ROLES).optional(),
  active: z.boolean().optional(),
  password: password.optional(),
});

export const changePasswordInput = z.object({
  // Not asked for when replacing a temporary password: signing in with it just now is the proof.
  currentPassword: z.string().min(1).max(200).optional(),
  newPassword: password,
});

/* ------------------------------------------------------------- billing */

export const planInput = z.object({ plan: z.enum(PLANS) });

export const suspendInput = z.object({ suspended: z.boolean() });

export const extendTrialInput = z.object({ days: z.number().int().min(1).max(365) });

/** An agency's own price: two prices and a date, or back to the list price. */
export const priceLockInput = z.object({
  clear: z.boolean().optional(),
  basic: z.number().positive().max(10_000).optional(),
  pro: z.number().positive().max(10_000).optional(),
  until: isoDate.optional(),
});

/** Deleting an agency: its name typed out, so it can't happen by a slip. */
export const deleteCompanyInput = z.object({ confirm: z.string().max(200) });

export const subscriptionPaymentInput = z.object({
  plan: z.enum(PLANS).optional(),
  months: z.number().int().min(1).max(36),
  amount: money,
  method: z.enum(SUBSCRIPTION_METHODS),
  reference: text(120),
  note: text(500),
  date: isoDate.optional(),
});

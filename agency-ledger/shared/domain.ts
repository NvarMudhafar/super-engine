/**
 * Domain constants shared by the server and the web app.
 *
 * Money is always an integer number of hundredths ("minor units ×100") for
 * every currency, including IQD. That keeps arithmetic exact and uniform; the
 * `decimals` below only control how an amount is shown and entered.
 */

export interface CurrencyInfo {
  name: string;
  decimals: number;
}

export const CURRENCIES = {
  USD: { name: 'US dollar', decimals: 2 },
  IQD: { name: 'Iraqi dinar', decimals: 0 },
  EUR: { name: 'Euro', decimals: 2 },
  TRY: { name: 'Turkish lira', decimals: 2 },
  AED: { name: 'UAE dirham', decimals: 2 },
  SAR: { name: 'Saudi riyal', decimals: 2 },
  GBP: { name: 'Pound sterling', decimals: 2 },
} as const satisfies Record<string, CurrencyInfo>;

export type Currency = keyof typeof CURRENCIES;
export const CURRENCY_CODES = Object.keys(CURRENCIES) as Currency[];

export function isCurrency(x: unknown): x is Currency {
  return typeof x === 'string' && Object.hasOwn(CURRENCIES, x);
}

/**
 * Starting exchange rates, as units of each currency per 1 USD. These are
 * placeholders that every company is asked to replace with the rate it
 * actually trades at; IQD starts at the Central Bank of Iraq's official rate.
 */
export const DEFAULT_RATES: Record<Currency, number> = {
  USD: 1,
  IQD: 1310,
  EUR: 0.86,
  TRY: 42,
  AED: 3.6725,
  SAR: 3.75,
  GBP: 0.76,
};

/**
 * What an agency sells, in the order the booking form shows them. `code` is
 * the last two digits of the service's sales (40xx) and cost (50xx) accounts;
 * it never changes, so a new service takes the next unused code wherever it
 * appears in the list (and a migration gives existing companies its accounts).
 */
export const SERVICES = [
  { key: 'flight', label: 'Flight tickets', short: 'Flight', code: '01' },
  { key: 'change', label: 'Ticket changes', short: 'Ticket change', code: '09' },
  { key: 'hotel', label: 'Hotels', short: 'Hotel', code: '02' },
  { key: 'visa', label: 'Visas', short: 'Visa', code: '03' },
  { key: 'umrah_hajj', label: 'Umrah & Hajj', short: 'Umrah/Hajj', code: '04' },
  { key: 'package', label: 'Tour packages', short: 'Package', code: '05' },
  { key: 'transport', label: 'Transport & transfers', short: 'Transport', code: '06' },
  { key: 'insurance', label: 'Travel insurance', short: 'Insurance', code: '07' },
  { key: 'other', label: 'Other services', short: 'Other', code: '08' },
] as const;

export type Service = (typeof SERVICES)[number]['key'];
export const SERVICE_KEYS = SERVICES.map((s) => s.key) as unknown as readonly [Service, ...Service[]];

export function serviceLabel(key: string): string {
  return SERVICES.find((s) => s.key === key)?.short ?? key;
}

export const CUSTOMER_CATEGORIES = [
  { key: 'individual', label: 'Individual' },
  { key: 'corporate', label: 'Company' },
  { key: 'subagent', label: 'Sub-agent' },
] as const;

export const SUPPLIER_CATEGORIES = [
  { key: 'airline', label: 'Airline' },
  { key: 'consolidator', label: 'Ticketing agent / consolidator' },
  { key: 'hotel', label: 'Hotel / hotel wholesaler' },
  { key: 'visa', label: 'Visa provider' },
  { key: 'transport', label: 'Transport' },
  { key: 'other', label: 'Other' },
] as const;

export const MONEY_KINDS = [
  { key: 'cash', label: 'Cash box' },
  { key: 'bank', label: 'Bank account' },
  { key: 'wallet', label: 'E-wallet (FIB, FastPay, ZainCash…)' },
] as const;
export type MoneyKind = (typeof MONEY_KINDS)[number]['key'];

/* ---------------------------------------------------------------- plans */

/**
 * Basic is the everyday app a travel agent can run without knowing
 * accounting. Pro adds the accountant's tools on top of the same books.
 */
export const PLANS = ['basic', 'pro'] as const;
export type Plan = (typeof PLANS)[number];
export const PLAN_LABELS: Record<Plan, string> = { basic: 'Basic', pro: 'Pro' };
export const PLAN_FEATURES: Record<Plan, string[]> = {
  basic: [
    'Bookings for tickets, hotels, visas, Umrah & Hajj and packages',
    'Customer payments in dollars or dinars',
    'Who owes you, and who you owe',
    'Cash boxes, bank accounts and FIB / FastPay wallets',
    'Monthly profit report',
    'Invoices, receipts and statements',
    'Unlimited staff',
  ],
  pro: [
    'Everything in Basic',
    'Detailed profit & loss in every currency',
    'Sales by agent, customer, supplier and month',
    'Journal with manual entries (capital, loans, corrections)',
    'Trial balance and account-by-account history',
    'The accounting entries behind every booking and payment',
  ],
};

/* ------------------------------------------------------------- prices */

/**
 * Prices are monthly, in US dollars, per agency (PRICE_USD and PRO_PRICE_USD
 * on the server). A year paid ahead costs YEAR_MONTHS months. An agency can
 * have its own price, kept until a date: the founding agencies' (the first
 * FOUNDING.places, and every agency that had paid before the December 2026
 * prices) is FOUNDING.basic / FOUNDING.pro for FOUNDING.months months.
 */
export const YEAR_MONTHS = 10;
export const FOUNDING = { basic: 15, pro: 35, months: 24, places: 20 } as const;

export interface PriceLock {
  basic: number;
  pro: number;
  /** The last day the agency's own price applies (YYYY-MM-DD). */
  until: string;
}

/** An agency's monthly prices on `day`: its own while its lock lasts, else the list prices. */
export function agencyPrices(list: Record<Plan, number>, lock: PriceLock | null, day: string): Record<Plan, number> {
  return lock && day <= lock.until ? { basic: lock.basic, pro: lock.pro } : { basic: list.basic, pro: list.pro };
}

/** What `months` paid at once cost at `monthly` a month: every full year costs YEAR_MONTHS months. */
export function periodPrice(monthly: number, months: number): number {
  return monthly * (Math.floor(months / 12) * YEAR_MONTHS + (months % 12));
}

/** A lock at the founding prices (whatever its date). */
export const isFoundingPrice = (lock: PriceLock | null) => !!lock && lock.basic === FOUNDING.basic && lock.pro === FOUNDING.pro;

export const SUBSCRIPTION_METHODS = ['FIB', 'FastPay', 'ZainCash', 'Bank transfer', 'Cash', 'Other'] as const;

/* ---------------------------------------------------------------- roles */

export const ROLES = ['owner', 'accountant', 'agent'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  owner: 'Owner',
  accountant: 'Accountant',
  agent: 'Sales agent',
};

export const PERMISSIONS = [
  'bookings.write', // create bookings
  'bookings.manage', // edit and void bookings
  'bookings.refund', // record a refund on a booking (handing back cash needs cash.write)
  'parties.write', // add and edit customers and suppliers
  'receipts.write', // take money in from customers
  'cash.write', // pay suppliers, record expenses, move money between accounts
  'finance.view', // balances of money accounts, reports, the journal
  'journal.write', // manual journal entries and opening balances
  'settings.manage', // exchange rates, money accounts, expense categories
  'users.manage', // invite and manage staff
  'company.manage', // company profile and billing
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  owner: PERMISSIONS,
  accountant: PERMISSIONS.filter((p) => p !== 'users.manage' && p !== 'company.manage'),
  agent: ['bookings.write', 'bookings.refund', 'parties.write', 'receipts.write'],
};

export function can(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

/* ------------------------------------------------------------ documents */

export const VOUCHER_TYPES = ['receipt', 'payment', 'expense', 'transfer'] as const;
export type VoucherType = (typeof VOUCHER_TYPES)[number];

export const VOUCHER_PREFIX: Record<VoucherType, string> = {
  receipt: 'R',
  payment: 'P',
  expense: 'E',
  transfer: 'T',
};

export const VOUCHER_LABELS: Record<VoucherType, string> = {
  receipt: 'Money received',
  payment: 'Money paid',
  expense: 'Expense',
  transfer: 'Transfer / exchange',
};

export function bookingRef(n: number): string {
  return `B-${n}`;
}

export function voucherRef(type: VoucherType, n: number): string {
  return `${VOUCHER_PREFIX[type]}-${n}`;
}

export function journalRef(n: number): string {
  return `J-${n}`;
}

/** Fixed time zone for "today" — the Kurdistan Region is UTC+3 all year. */
export const TIME_ZONE = 'Asia/Baghdad';

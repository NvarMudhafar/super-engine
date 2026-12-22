import type { Passport, PassportIssue, Segment, Ticket, VisaStage } from '../../shared/travel.ts';
import type { Currency, Permission, Plan, Role, VoucherType } from '../../shared/domain.ts';
import type { Balances, Rates } from './format.ts';

export interface Subscription {
  state: 'trial' | 'active' | 'expired' | 'suspended';
  trialEndsAt: string;
  paidUntil: string | null;
  accessUntil: string;
  daysLeft: number;
  writable: boolean;
}

export interface Company {
  id: number;
  name: string;
  baseCurrency: Currency;
  currencies: Currency[];
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  invoiceNote: string | null;
  /** When the logo last changed; null when there is none (web/lib/logo.ts). */
  logoVersion: string | null;
  /** Highlight colour of printed documents ("#RRGGBB"); null: Folio's apricot. */
  docAccent: string | null;
  /** The folded corner at the top of printed documents. */
  docFold: boolean;
  ratesUpdatedAt: string | null;
  createdAt: string;
  plan: Plan;
}

export interface Me {
  user: { id: number; name: string; email: string; role: Role; isPlatformAdmin: boolean; mustChangePassword: boolean };
  permissions: Permission[];
  company: Company;
  subscription: Subscription;
  rates: Rates;
  today: string;
  product: { appName: string; prices: Record<Plan, number>; supportContact: string };
}

export interface Account {
  id: number;
  code: string;
  name: string;
  type: string;
  role: 'money' | 'receivable' | 'payable' | 'revenue' | 'cost' | 'expense' | 'equity' | 'opening' | 'fx';
  currency: Currency | null;
  moneyKind: string | null;
  service: string | null;
  system: boolean;
  archived: boolean;
  balances?: Balances;
  baseValue?: number | null;
}

export interface PartySummary {
  id: number;
  kind: 'customer' | 'supplier';
  name: string;
  category: string | null;
  phone: string | null;
  email: string | null;
  archived: boolean;
  lastActivity: string | null;
  balances: Balances;
}

export interface PartyDetail extends Omit<PartySummary, 'lastActivity'> {
  notes: string | null;
  createdAt: string;
  bookings: number;
  firstBooking: string | null;
  lastBooking: string | null;
}

export interface StatementLine {
  date: string;
  ref: string;
  link: string | null;
  kind: string;
  description: string;
  increase: number;
  decrease: number;
  balance: number;
}

export interface StatementSection {
  currency: Currency;
  opening: number;
  closing: number;
  increase: number;
  decrease: number;
  lines: StatementLine[];
}

/** What a booking comes to in one currency; dollars and dinars are never added together. */
export interface CurrencyTotal {
  currency: Currency;
  amount: number;
  refunded: number;
}

export interface BookingRow {
  id: number;
  number: number;
  date: string;
  service: string;
  status: 'active' | 'void';
  description: string | null;
  passengers: string | null;
  reference: string | null;
  travelDate: string | null;
  price: number;
  priceCurrency: Currency;
  cost: number;
  costCurrency: Currency;
  refundedPrice: number;
  refundedCost: number;
  profitBase: number;
  customerId: number;
  customerName: string;
  supplierId: number | null;
  supplierName: string | null;
  agentId: number | null;
  agentName: string | null;
  visaStatus: VisaStage | null;
  /** The worst problem with this trip's passports, if any. */
  passportIssue: PassportIssue | null;
  /** Every item's service, in order. */
  services: string[];
  /** The totals in each currency it was sold and bought in. */
  prices: CurrencyTotal[];
  costs: CurrencyTotal[];
  /** How many were sold, for a booking of one item. */
  quantity: number;
}

export interface BookingList {
  rows: BookingRow[];
  count: number;
  profitBase: number;
  totals: Partial<Record<Currency, { sales: number; costs: number }>>;
}

export interface JournalLine {
  entryId?: number;
  code: string;
  account: string;
  party: string | null;
  currency: Currency;
  amount: number;
  baseAmount: number;
}

/** One thing sold in a booking: a ticket, a hotel, a visa…, one or several of it, in its own currencies. */
export interface BookingItem {
  id: number;
  service: string;
  description: string | null;
  /** Who this item is for, one per line. */
  passengers: string | null;
  /** A ticket's flights and ticket numbers, from a pasted PNR. */
  segments?: Segment[];
  tickets?: Ticket[];
  reference: string | null;
  travelDate: string | null;
  returnDate: string | null;
  supplierId: number | null;
  supplierName: string | null;
  quantity: number;
  /** For all of them together. */
  price: number;
  priceCurrency: Currency;
  cost: number;
  costCurrency: Currency;
  refundedPrice: number;
  refundedCost: number;
  profitBase: number;
}

export interface BookingDetail {
  booking: {
    id: number;
    number: number;
    date: string;
    service: string;
    status: 'active' | 'void';
    voidReason: string | null;
    description: string | null;
    passengers: string | null;
    reference: string | null;
    travelDate: string | null;
    returnDate: string | null;
    price: number;
    priceCurrency: Currency;
    cost: number;
    costCurrency: Currency;
    refundedPrice: number;
    refundedCost: number;
    /** The totals in each currency; price and cost above are only those in the first. */
    prices: CurrencyTotal[];
    costs: CurrencyTotal[];
    quantity: number;
    profitBase: number;
    notes: string | null;
    /** The rate the sale was agreed at (units per 1 USD), if one was recorded. */
    rates: Partial<Record<Currency, number>> | null;
    segments: Segment[];
    tickets: Ticket[];
    passports: (Passport & { issue: PassportIssue | null })[];
    visaStatus: VisaStage | null;
    visaStatusAt: string | null;
    customerId: number;
    supplierId: number | null;
    agentId: number | null;
    createdAt: string;
    updatedAt: string;
  };
  customer: { id: number; name: string; phone: string | null; email: string | null };
  supplier: { id: number; name: string } | null;
  /** What was sold: one item for most bookings. */
  items: BookingItem[];
  agent: { id: number; name: string } | null;
  refunds: { id: number; itemId: number | null; date: string; customerAmount: number; customerCurrency: Currency; supplierAmount: number; supplierCurrency: Currency; note: string | null; createdBy: string | null }[];
  vouchers: {
    id: number;
    type: VoucherType;
    number: number;
    date: string;
    amount: number;
    currency: Currency;
    accountName: string;
    partyId: number | null;
    appliedCurrency: Currency | null;
    appliedAmount: number | null;
    status: 'active' | 'void';
  }[];
  entries: { id: number; number: number; date: string; kind: string; memo: string | null; lines: JournalLine[] }[];
}

export interface Voucher {
  id: number;
  type: VoucherType;
  number: number;
  date: string;
  status: 'active' | 'void';
  voidReason: string | null;
  moneyAccountId: number;
  moneyAccountName: string;
  currency: Currency;
  amount: number;
  partyId: number | null;
  partyName: string | null;
  partyKind: 'customer' | 'supplier' | null;
  appliedCurrency: Currency | null;
  appliedAmount: number | null;
  counterAccountId: number | null;
  counterAccountName: string | null;
  counterCurrency: Currency | null;
  counterAmount: number | null;
  bookingId: number | null;
  bookingNumber: number | null;
  reference: string | null;
  memo: string | null;
  createdBy: string | null;
  createdAt: string;
}

export interface UserRow {
  id: number;
  name: string;
  role: Role;
  active: boolean;
  email?: string;
  createdAt?: string;
  lastLoginAt?: string | null;
}

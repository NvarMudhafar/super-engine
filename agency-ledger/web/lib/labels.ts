/**
 * Text the server writes, shown in the reader's language.
 *
 * The books store plain English for what the system itself names: built-in
 * accounts ("Cash box – USD", "Rent"), the descriptions it writes on each
 * entry ("Received from Hawre", "Refund on B-12") and its error messages.
 * These helpers translate those known shapes and leave anything a person
 * typed (a customer's name, a note) exactly as it is.
 */
import { SERVICES } from '../../shared/domain.ts';
import { forwardArrow, getLang, t } from './i18n.tsx';

/** A built-in or seeded account name, translated; names people typed are unchanged. */
export function accountName(name: string): string {
  if (getLang() === 'en' || !name) return name;
  let m: RegExpExecArray | null;
  if ((m = /^Cash box – ([A-Z]{3})$/.exec(name))) return t('Cash box – {currency}', { currency: m[1] });
  if ((m = /^Sales – (.+)$/.exec(name))) return t('Sales – {service}', { service: t(m[1]) });
  if ((m = /^Cost of sales – (.+)$/.exec(name))) return t('Cost of sales – {service}', { service: t(m[1]) });
  return t(name);
}

const SERVICE_SHORT = new Set<string>(SERVICES.map((s) => s.short));

const ARABIC_SCRIPT = /[\u0600-\u06FF]/;
const ISOLATE = (s: string) => `\u2068${s}\u2069`;

function segment(part: string, transfer: boolean): string {
  let m: RegExpExecArray | null;
  if (SERVICE_SHORT.has(part)) return t(part);
  if ((m = /^Received from (.+)$/.exec(part))) return t('Received from {name}', { name: m[1] });
  if ((m = /^Paid to (.+)$/.exec(part))) return t('Paid to {name}', { name: m[1] });
  if ((m = /^Refund on (B-\d+)$/.exec(part))) return t('Refund on {ref}', { ref: m[1] });
  if ((m = /^Reversal of (J-\d+) \((.*)\)$/.exec(part))) return t('Reversal of {ref} ({memo})', { ref: m[1], memo: memoText(m[2]) });
  if ((m = /^Reversal of (J-\d+)$/.exec(part))) return t('Reversal of {ref}', { ref: m[1] });
  if ((m = /^Booking (B-\d+) edited$/.exec(part))) return t('Booking {ref} edited', { ref: m[1] });
  if ((m = /^Booking (B-\d+) voided: (.*)$/.exec(part))) return t('Booking {ref} deleted: {reason}', { ref: m[1], reason: t(m[2]) });
  if ((m = /^([RPET]-\d+) voided: (.*)$/.exec(part))) return t('{ref} deleted: {reason}', { ref: m[1], reason: t(m[2]) });
  if (transfer && (m = /^(.+) → (.+)$/.exec(part))) {
    // A transfer between two accounts ("Cash box – USD → Cash box – IQD"), not a route.
    return `${ISOLATE(accountName(m[1]))} ${forwardArrow()} ${ISOLATE(accountName(m[2]))}`;
  }
  if ((m = /^Exchange shop at ([\d.,]+)$/.exec(part))) return t('Exchange shop at {rate}', { rate: m[1] });
  if ((m = /^Paid in USD at ([\d.,]+)$/.exec(part))) return t('Paid in USD at {rate}', { rate: m[1] });
  if ((m = /^At ([\d.,]+)$/.exec(part))) return t('At {rate}', { rate: m[1] });
  return accountName(part);
}

/** An entry's description, as the system wrote it, in the reader's language. */
export function memoText(text: string | null | undefined): string {
  if (!text) return '';
  if (getLang() === 'en') return text;
  const parts = text.split(' · ');
  const transfer = /^T-\d+$/.test(parts[0]);
  return parts
    .map((part, i) => {
      const out = segment(part, transfer && i === 1);
      // Parts in Latin letters (references, names, notes) are isolated so the
      // Kurdish parts set the reading order.
      return ARABIC_SCRIPT.test(out) ? out : ISOLATE(out);
    })
    .join(' · ');
}

/* ------------------------------------------------------------- errors */

const ERROR_PATTERNS: [RegExp, string][] = [
  [/^(.+) is not switched on for this company \(Settings → Company\)\.$/, '{0} is not switched on for this company (Settings → Company).'],
  [/^(.+) is not switched on for this company\.$/, '{0} is not switched on for this company.'],
  [/^(.+) must be at least (\d+) characters$/, '{0} must be at least {1} characters'],
  [/^(.+) must be at most (\d+) characters$/, '{0} must be at most {1} characters'],
  [/^(.+) is required$/, '{0} is required'],
  [/^(.+) must be a date \(YYYY-MM-DD\)$/, '{0} must be a date (YYYY-MM-DD)'],
  [/^(.+) must be a valid email address$/, '{0} must be a valid email address'],
  [/^(.+) must be a phone number, e\.g\. 0750 123 4567$/, '{0} must be a phone number, e.g. 0750 123 4567'],
  [/^(.+) must be more than zero$/, '{0} must be more than zero'],
  [/^Enter how much of the (.+) balance this settles\.$/, 'Enter how much of the {0} balance this settles.'],
  [/^Enter how much (.+) arrived\.$/, 'Enter how much {0} arrived.'],
  [/^"(.+)" only holds (.+)\.$/, '"{0}" only holds {1}.'],
  [/^"(.+)" is not a (customer|supplier)\.$/, '"{0}" is not a {1}.'],
  [/^Account "(.+)" is archived\.$/, 'Account "{0}" is archived.'],
  [/^Entry does not balance in (.+) \(off by (.+)\)\.$/, 'Entry does not balance in {0} (off by {1}).'],
  [/^Line (\d+): enter a debit or a credit, not both\.$/, 'Line {0}: enter a debit or a credit, not both.'],
  [/^Line (\d+): enter an amount\.$/, 'Line {0}: enter an amount.'],
  [/^A (customer|supplier) called "(.+)" already exists\.$/, 'A {0} called "{1}" already exists.'],
  [/^(.+) is in use, so it cannot be switched off\.$/, '{0} is in use, so it cannot be switched off.'],
  [/^Set an exchange rate for (.+) in Settings → Exchange rates first\.$/, 'Set an exchange rate for {0} in Settings → Exchange rates first.'],
];

/** Field names the server puts in front of validation messages. */
const FIELDS = new Set(['Password', 'Email', 'Name', 'Company name', 'Date', 'Customer', 'Supplier', 'Account', 'Amount', 'Memo', 'Reason']);

/** A message from the server, in the reader's language when it is one we know. */
export function translateError(message: string): string {
  if (getLang() === 'en') return message;
  const exact = t(message);
  if (exact !== message) return exact;
  for (const [re, key] of ERROR_PATTERNS) {
    const m = re.exec(message);
    if (!m) continue;
    const args = m.slice(1).map((v) => (FIELDS.has(v) || v === 'customer' || v === 'supplier' ? t(v) : v));
    return t(key).replace(/\{(\d)\}/g, (_, i: string) => args[Number(i)] ?? '');
  }
  return message;
}

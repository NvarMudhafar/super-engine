# Agency Ledger

Accounting for travel agencies in the Kurdistan Region, sold as a subscription
(default **$15 / month per agency**, 14-day free trial).

Agencies record what they sell — flight tickets, hotels, visas, Umrah & Hajj,
packages, transport, insurance — and the system keeps the books: what every
customer owes, what is owed to every supplier, the cash in every box, bank and
wallet, and the profit on every booking, in dollars and dinars side by side.

```bash
npm install
npm run seed-demo     # optional: a demo agency with three months of activity
npm run dev           # http://localhost:5173
```

Demo sign-in: `demo@agencyledger.test` / `demo-password` (owner). The same
password works for `accountant@agencyledger.test` and `agent@agencyledger.test`,
so you can show a prospect what each role sees.

> Never run `seed-demo` against your live database: it creates sign-ins whose
> password is printed right here. For a public demo, run a separate instance
> with its own `DATABASE_FILE`.

Requires **Node.js 22.18 or newer**. The server runs its TypeScript directly
and uses Node's built-in SQLite, so there is no compile step and no native
module to build.

## What an agency gets

- **Bookings** — service, customer, supplier, passengers, PNR / ticket /
  voucher number, travel dates, selling price and cost (each in its own
  currency: a hotel bought in lira and sold in dollars just works), profit
  worked out on entry. Edit, refund (customer credit and supplier credit
  separately, so penalties and fees fall out correctly), or void.
- **Customers and suppliers** with live balances per currency, printable
  statements with opening and running balances, and opening balances for
  migrating from Excel or paper.
- **Cash & bank** — cash boxes, bank accounts and FIB / FastPay / ZainCash
  wallets, each in one currency. Money received, money paid, expenses, and
  transfers / currency exchange between accounts. A customer can pay **dinars
  against a dollar balance** at an agreed rate ("1 USD = 1,470 IQD"); the
  difference from the day's rate is booked as an exchange gain or loss.
- **Reports** — profit & loss (exact per currency, plus a base-currency total),
  sales by service / agent / customer / supplier / month with margins, who owes
  what, trial balance, and a full journal (day book).
- **Printing** — invoices, receipts and payment vouchers with signature lines,
  and statements; all print cleanly or save as PDF.
- **Staff and roles** — owner, accountant, sales agent (see below), an activity
  log, and a setup checklist on the first dashboard.

## Roles

| | Owner | Accountant | Sales agent |
|---|:-:|:-:|:-:|
| Create bookings, customers, suppliers | ✓ | ✓ | ✓ |
| Take payments from customers | ✓ | ✓ | ✓ |
| See costs, profit, supplier balances, cash balances | ✓ | ✓ | — |
| Edit, refund, void bookings | ✓ | ✓ | — |
| Pay suppliers, expenses, transfers | ✓ | ✓ | — |
| Reports, journal, opening balances | ✓ | ✓ | — |
| Exchange rates, accounts, categories | ✓ | ✓ | — |
| Users, company details, subscription | ✓ | — | — |

Restrictions are enforced by the API, not just hidden in the interface: an
agent's requests never return cost, profit or supplier balances.

## Running it as a business

### Deploying

```bash
npm ci
npm run build                      # web app into dist/
NODE_ENV=production npm start      # serves the app and API on PORT (default 3000)
```

Put it behind a reverse proxy that terminates HTTPS. With Caddy, the whole
config is:

```
ledger.example.com {
    reverse_proxy localhost:3000
}
```

| Variable | Default | |
|---|---|---|
| `PORT` | `3000` | |
| `DATABASE_FILE` | `data/ledger.db` | One SQLite file holds every agency. |
| `APP_NAME` | `Agency Ledger` | Product name shown everywhere. |
| `PRICE_USD` | `15` | Monthly price per agency. |
| `TRIAL_DAYS` | `14` | |
| `PAYMENT_INSTRUCTIONS` | generic text | Shown on the Subscription page: your FIB / FastPay number, bank details, office address. Newlines are kept. |
| `SUPPORT_CONTACT` | — | e.g. a WhatsApp number. |
| `ALLOW_SIGNUP` | `true` | `false` to close self-service sign-up. |
| `COOKIE_SECURE` | `true` in production | Requires HTTPS. |
| `TRUST_PROXY` | `false` | `true` behind your own proxy, so sign-in rate limiting sees real client IPs. |

### Collecting payment

Card processors like Stripe do not operate in Iraq, so payment is recorded by
hand. The agency pays you by FIB, FastPay, ZainCash, bank transfer or cash, and
you record it:

1. Sign up for your own account in the app, then make yourself the platform admin:
   `npm run make-admin -- you@example.com`
2. **Platform admin** lists every agency: trial / active / expired, staff,
   bookings, last sign-in, monthly recurring revenue and money collected.
3. **Record payment** extends the subscription by the months paid, starting the
   day after the current period ends (or today if it already has). You can also
   extend a trial or suspend an account.

When a subscription lapses the agency's account becomes **read-only**: they can
still see, print and export everything, but can't save anything new until they
renew. Their data is never locked away or deleted.

### Backups

```bash
npm run backup        # consistent copy into backups/, safe while the server runs
```

Schedule it (cron or a systemd timer) and copy the files off the server. A
backup is a complete SQLite database. To restore, stop the server and put the
file back at `DATABASE_FILE`.

## How the accounting works

Everything is double-entry. Each booking, refund, payment, expense and
transfer posts one journal entry; balances, statements and reports are all
read from that one ledger, so they always agree with each other.

- **Each currency balances on its own.** Dollars balance against dollars and
  dinars against dinars, so a customer's dollar balance and dinar balance are
  both exact, never blurred by a conversion. When one entry spans two
  currencies, a *Currency exchange* account takes the other side in each, and
  its value is the exchange gain or loss.
- **A base currency for totals.** Every line also records its value in the
  agency's chosen base currency (USD or IQD) at that day's rate, with rounding
  settled so each entry balances exactly in base too. That gives the
  base-currency P&L and trial balance. The base currency is fixed once the
  agency has transactions.
- **Nothing is deleted.** Editing a booking reverses its entry and posts a
  corrected one; voiding posts an exact reversal dated on the original day. The
  history stays complete for the audit trail.
- Exchange rates are units per US dollar (1 USD = 1,460 IQD), set by each
  agency to the rate it actually trades at. New companies start at the CBI
  official rate, and the dashboard nags until it is changed.
- Money is stored as integer hundredths in every currency, so there is no
  floating-point drift.

## Security

- Each agency is a separate tenant. Every query is scoped to the signed-in
  user's company, and the test suite checks that one company can't read or
  change another's bookings, customers, suppliers, vouchers or accounts.
- Passwords are hashed with scrypt. Sessions are random tokens, stored only as
  SHA-256 hashes, in `HttpOnly`, `SameSite=Lax` cookies.
- The API only accepts JSON for writes, which blocks cross-site form posts.
  Security headers include a strict Content-Security-Policy.
- Sign-in and sign-up attempts are rate limited.
- Switching a user off, or resetting their password, ends their sessions
  everywhere.

## Development

```bash
npm run dev          # API on :3000 (restarts on change) + Vite on :5173
npm test             # server test suite
npm run typecheck
```

```
shared/domain.ts     currencies, services, roles and permissions (used by both sides)
server/
  db.ts              SQLite wrapper, transactions, schema migrations
  ledger.ts          the posting engine and its invariants
  bookings.ts        bookings, refunds, voids
  vouchers.ts        money in, money out, expenses, transfers
  parties.ts         customers, suppliers, statements, opening balances
  reports.ts         dashboard, P&L, trial balance, sales analysis, journal
  company.ts         new-company setup, chart of accounts, subscription state
  auth.ts            passwords, sessions, rate limiting
  app.ts             HTTP API (Hono), roles, read-only gate
web/                 React app (no UI framework; styles in web/styles.css)
scripts/             dev runner, demo seed, backups, platform admin
test/                accounting and multi-tenant tests (node:test)
```

Schema changes go in `MIGRATIONS` in `server/db.ts`: append, never edit one
that has shipped.

## Not built yet

Likely next steps, roughly in order of what agencies ask for first:

- **Kurdish (Sorani) and Arabic interface**, right-to-left. The UI is English
  only for now, with strings written inline in the components; pulling them
  into translation files is the first step.
- **Ticket import** from the GDS / airline portals (Amadeus, Sabre, Iraqi
  Airways…) instead of typing each ticket in.
- **Online subscription payment** through FIB or FastPay merchant APIs, so
  renewals don't need you to record them.
- **Email**: password reset (today an owner sets a new password), sending
  invoices and statements.
- **Receivables aging** (30 / 60 / 90 days) and credit limits for corporate
  customers and sub-agents.
- **Period closing** (lock a month once it's reported) and multiple branches.
- **Unrealised exchange revaluation** of open foreign-currency balances at
  month end.
- **PostgreSQL**, when one SQLite file on one server is no longer enough. The
  SQL is plain and portable.

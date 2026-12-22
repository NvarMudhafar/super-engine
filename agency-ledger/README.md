# Folio

**Folio** (فۆلیۆ in Sorani, فوليو in Arabic) is bookkeeping for travel agencies in the Kurdistan Region, sold as a
subscription with a 14-day free trial.

It is built for ordinary travel agents, not accountants. They record what they
sell (flight tickets, hotels, visas, Umrah & Hajj, packages) and what they are
paid, in the words they already use, and the app answers the questions they
ask every day: who owes me, who do I owe, how much cash do I have, and did I
make money this month. Underneath, a full double-entry ledger keeps the books
exact in dollars and dinars, and an agency with an accountant can switch on the
accountant's tools.

| Plan | Default price | For |
|---|---|---|
| **Basic** | $20 / month | Any travel agency: bookings, payments, balances, cash, a plain profit report, invoices and statements. |
| **Pro** | $40 / month | Agencies with an accountant: adds the detailed per-currency profit & loss, sales analysis, journal with manual entries, trial balance, and the accounting entries behind every transaction. |

Prices are settings (`PRICE_USD`, `PRO_PRICE_USD`), per agency with
unlimited staff, in US dollars (an agency may pay the same in dinars at the
day's rate). A year paid ahead costs ten months: $200 Basic, $400 Pro. The
platform admin can give an agency **its own price, kept until a date**;
wherever a price shows (Billing, the trial banner, the admin's payment form
and MRR) it is the agency's own while it lasts, then the list price
(`agencyPrices` and `periodPrice` in `shared/domain.ts`). Pro is enforced by
the API, not just hidden in the menus.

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

Every screen is in **Kurdish (Sorani)**, **Arabic** (as written in Iraq) and
**English**; each person picks with the کوردی / عربي / English switch on the
sign-in page or at the bottom of the menu, and the choice stays on that device.
In Kurdish and Arabic the whole page reads right to left, dates use the month
names used in Iraq ("1 کانوونی یەکەم 2026", "1 كانون الأول 2026"), and amounts
keep Western digits so they match receipts and bank slips. The Arabic is the
formal written Arabic of Iraqi offices, with their words: قاصة, زبون, مجهّز,
وصل قبض, سند صرف, كشف حساب.

### Basic: the everyday app

- **Bookings** in a few taps: pick the service (flight, ticket change, hotel, visa, Umrah & Hajj, package, transport, insurance or other), the customer (new ones are
  added on the spot), what the customer pays and what you pay the supplier.
  The profit appears as you type. Passenger names, PNR and travel dates sit on
  the same screen; the booking date, sales agent and notes fold away. Each
  booking shows **Paid**, **Part paid** or **Not paid yet**.
- **Several items in one booking**: two tickets on different routes, a hotel
  and a visa, each with its own supplier, price and cost (**Add another
  item**). The customer owes the total; each supplier is owed its part; profit
  by service counts each item as what it is. The invoice has a line per item,
  the booking page offers an itinerary and a voucher per stay, and a refund
  is for one item. Each item has its own
  currencies: a ticket in dollars and a visa in dinars share a booking. The
  customer then owes each currency on its own; the invoice, what is left to
  pay and the reports keep them apart, and a payment settles one at a time.
- **Quantity**: sell three of the same ticket on one line. You type the price
  and cost of one; the invoice shows the quantity, the price each and the
  amount.
- **Flights**: on a flight or ticket change, type each flight: number (TK
  789), date, from and to (EBL, IST) and, if known, the times. They print on
  the itinerary; left empty, the description becomes the route and airline
  and the departure date the first flight's. On the iPhone, **Add a flight**.
- **Passports**: number and expiry for each passenger. A booking warns when
  one ends before the trip or less than six months after it starts, in the
  list and on the booking, and the first screen lists the trips in the next
  four months that need a look.
- **Visa stages**: a visa booking moves from received to submitted, approved
  or rejected, and delivered, with one tap on the booking (anyone who sells).
  The list filters by stage; the first screen counts those still in hand.
- **An exchange rate per sale**: one quiet line under the price shows today's
  dollar rate, and **Change** sets the rate agreed with the customer. The
  booking's profit, any refund on it, and a later dinar payment for it all use
  that rate. The agency-wide rate in Settings stays as it is.
- **Customer paid**: the form already knows what the customer owes and in which
  currency. If a dollar ticket is paid in dinars, it asks only for the rate
  ("1 USD = 1,460 IQD") and shows "219,000 IQD pays off $150.00".
- **Refunds** for cancelled trips: what the supplier gives back and what goes
  back to the customer. When the supplier returns more than the customer gets
  (the agency keeps a refund fee, or its penalty is lower than the one it
  charges), the form shows "You keep $25 from this refund", the booking's
  profit grows by that much, and the profit report shows how much of the
  month's profit came from refunds. Start one from the booking, or pick
  **Refund** on the new-booking screen and find the booking by passenger, PNR,
  customer or B-number. Sales agents record refunds too; whoever handles cash
  hands the money back, from **Customers you owe** on their home screen (or in
  the same step, when they record the refund themselves).
- **Delete** for anything entered by mistake. It comes out of every balance
  and report, and a crossed-out copy stays in the history.
- **Customers and suppliers** with what they owe in each currency, and
  statements that read "They bought / They paid / They owe". Starting balances
  bring over what was owed before the agency started using the app.
- **Cash & bank**: cash boxes, bank accounts and FIB / FastPay / ZainCash
  wallets, supplier payments, office expenses, and exchanging dollars and dinars.
- **Profit report** in plain terms: sales, minus what you paid suppliers, minus
  office expenses, equals profit, with a breakdown by service. Plus **who owes
  what**, and **how long it's owed**: each customer's debt in 0–30, 31–60,
  61–90 and over 90 days (payments settle the oldest first), with a WhatsApp
  reminder for each.
- **Invoices, receipts and statements** that print or save as PDF, with the
  agency's own logo (Settings → Company). For the travellers, with no prices:
  an **itinerary** for flights (passengers and tickets, flights, PNR) and a
  **hotel voucher**, or a voucher for packages, Umrah, transport and cover.
- **Export to Excel** (Settings, for the owner and accountant): bookings,
  customers, suppliers and every money movement as CSV files, with headers in
  the reader's language, amounts as plain numbers and the currency beside them
  (the journal too, on Pro). Sales agents can't export, and every export shows
  in "Who did what".
- **Staff** with roles, a setup checklist on the first screen, and the dollar
  rate front and centre. A password the owner sets for someone is temporary:
  they choose their own the first time they sign in.

### Pro: the accountant's tools

- **Detailed profit & loss** with a column for each currency, and the exchange
  gain or loss on its own line.
- **Sales analysis** by sales agent, customer, supplier or month, with margins.
- **Journal** of every entry, with manual entries for capital, loans and
  corrections, and reversals.
- **Trial balance**, and the history of any account.
- **Accounting entries** (debits and credits) shown on every booking and payment.

## Roles

| | Owner | Accountant | Sales agent |
|---|:-:|:-:|:-:|
| Create bookings, customers, suppliers | ✓ | ✓ | ✓ |
| Take payments from customers | ✓ | ✓ | ✓ |
| See costs, profit, supplier balances, cash balances | ✓ | ✓ | — |
| Record refunds | ✓ | ✓ | ✓ |
| Edit, delete bookings | ✓ | ✓ | — |
| Pay suppliers, expenses, transfers; hand refunds back in cash | ✓ | ✓ | — |
| Reports and starting balances | ✓ | ✓ | — |
| Accountant tools (Pro plan only) | ✓ | ✓ | — |
| Exchange rates, accounts, categories | ✓ | ✓ | — |
| Users, company details, subscription | ✓ | — | — |

Sales agents don't get the Cash & bank section. Their Home screen shows the
money they took in today, per currency, for handing over at the end of the
day, and they can list only the payments they recorded themselves.

Restrictions are enforced by the API, not just hidden in the interface: an
agent's requests never return cost, profit, supplier balances or other
people's payments.

## Running it as a business

### Deploying

**[deploy/README.md](deploy/README.md)** walks through putting Folio on an
Ubuntu 24.04 server: one script (`deploy/setup-server.sh`) installs it behind
Caddy for HTTPS, runs it with systemd, schedules nightly encrypted off-site
backups and turns on the firewall; then a `folio` command handles status,
backups, restores, updates (with automatic rollback) and settings.

By hand, it is:

```bash
npm ci
npm run build                      # web app into dist/
NODE_ENV=production npm start      # serves the app and API on PORT (default 3000)
```

behind a reverse proxy that terminates HTTPS. With Caddy, the whole config is:

```
ledger.example.com {
    reverse_proxy localhost:3000
}
```

| Variable | Default | |
|---|---|---|
| `PORT` | `3000` | |
| `DATABASE_FILE` | `data/ledger.db` | One SQLite file holds every agency. |
| `APP_NAME` | `Folio` | Product name. Leave it as Folio to get the Folio logo; any other name is shown as plain text instead (white label). |
| `PRICE_USD` | `20` | Monthly price of the Basic plan. |
| `PRO_PRICE_USD` | `40` | Monthly price of the Pro plan. |
| `TRIAL_DAYS` | `14` | |
| `PAYMENT_INSTRUCTIONS` | generic text | Shown on the Subscription page: your FIB / FastPay number, bank details, office address. Newlines are kept; on one line, write `\n`. |
| `SUPPORT_CONTACT` | — | e.g. a WhatsApp number. |
| `ALLOW_SIGNUP` | `true` | `false` to close self-service sign-up. |
| `COOKIE_SECURE` | `true` in production | Requires HTTPS. |
| `TRUST_PROXY` | `false` | `true` behind your own proxy, so sign-in rate limiting sees real client IPs. |
| `HOST` | `0.0.0.0` | `127.0.0.1` behind a proxy on the same server, so only the proxy reaches the app. |
| `MIN_IOS_BUILD` | `0` | iPhone app builds below this number are asked to update from the App Store. Raise it after a change the old app can't handle. |
| `APNS_KEY_FILE`, `APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_BUNDLE_ID` | — | Push notifications to the iPhone app (a customer paid, a refund to hand back): an APNs key from your Apple developer account. Off without them. See `ios/README.md`. |

### Collecting payment

Card processors like Stripe do not operate in Iraq, so payment is recorded by
hand. The agency pays you by FIB, FastPay, ZainCash, bank transfer or cash, and
you record it:

1. Sign up for your own account in the app, then make yourself the platform admin:
   `npm run make-admin -- you@example.com`
2. **Platform admin** lists every agency: trial / active / expired, staff,
   bookings, last sign-in, monthly recurring revenue and money collected.
3. **Record payment** extends the subscription by the months paid, starting the
   day after the current period ends (or today if it already has), and sets the
   plan they paid for. You can also switch an agency between Basic and Pro,
   extend a trial, or suspend an account. New agencies start on Basic.
4. **Reset password** helps someone who is locked out, the owner included
   (there is no email reset). Pick the person, and the app makes a temporary
   password such as `k7mp-3xq9-hdw2`, shown to you once. Check who is asking
   (call back on the agency's number), then send it to them. Their sessions
   end, the old password stops working, and they choose their own the next
   time they sign in.
5. **More → Price…** gives an agency its own monthly price, two prices and
   the date they're kept until. After that date the list price applies by
   itself; **Back to the list price** ends it sooner. **Record payment** fills
   in the agency's price, and 12 months as ten.
6. **Delete** closes an agency for good when its owner asks (the privacy
   policy promises it within 30 days): its bookings, customers, suppliers,
   money, reports, activity log and every staff account. You type the agency's
   name to confirm. Their emails can then sign up again. It can't be undone;
   backups made before still hold it until they're replaced. Your own agency
   can't be deleted this way.

Owners free a single email themselves: **Settings → Staff → Remove** signs that
person out everywhere and frees their email for a new account, while their
name stays on the bookings and payments they recorded. (Unticking **Can sign
in** instead stops them for a while and keeps the email theirs.)

When a subscription lapses the agency's account becomes **read-only**: they can
still see, print and export everything (Settings → Export to Excel), but can't
save anything new until they renew. Their data is never locked away or deleted.

### Backups

```bash
npm run backup        # consistent copy into backups/, safe while the server runs
npm run check-backup -- backups/ledger-….db   # opens it read-only: sound? every entry balanced?
```

A backup is a complete SQLite database. The server kit in `deploy/` runs
both every night, keeps 14 days on the server and sends an encrypted copy
off it (35 days of dailies, monthlies for good), and `sudo folio
restore-drill` proves the newest off-site copy can be restored. By hand: stop
the server, put the file back at `DATABASE_FILE`, and delete any
`-wal` / `-shm` files beside it.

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
  corrected one; deleting (voiding) posts an exact reversal dated on the original day. The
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

## Try-it-in-the-browser demo

```bash
npm run build:demo   # dist-demo/agency-ledger-demo.html
```

This builds one self-contained page that runs the real server code inside the
browser (SQLite via sql.js), seeded with the demo agency. Nothing to install:
publish the page anywhere, or send the file. It opens in Kurdish. Visitors can
switch between Kurdish and English, between Basic and Pro and between the owner,
accountant and sales agent, and their changes stay in their own browser. The few Node-only modules are swapped for browser
stand-ins in `web/demo/` by `vite.demo.config.ts`; `dist-demo/test.html` is the
same page under a strict Content-Security-Policy, for testing.

## One agency's books in a claude.ai page

```bash
npm run build:office   # dist-office/agency-ledger.html
```

The same in-page server, for an agency to use for real before (or instead of)
a hosted server: it starts empty on the Pro plan with one owner login
(`owner@agency.test`, password `erbil2026`, to be changed on first sign-in),
without the sample data, the role switcher or the subscription pages.

Published as a claude.ai artifact with the `db` and `user` capabilities, it
keeps the books in that artifact's storage, so they open on any device and for
any member of staff the page is shared with (as Contributor or above; people
who can only view it can't read the books). The SQLite file is gzipped and
stored in chunks; each change takes a short lease, loads the newest copy if
someone else saved first, then uploads; open copies follow along and refresh.
A failed upload undoes the change and says so. Opened anywhere else it keeps
the books in that browser only and shows a warning. See `web/demo/office.tsx`.

The app's own logins and roles decide what each person sees on screen, but
the page's sharing settings are the real lock: anyone who can open the page
with edit rights could read the stored file directly.

## iPhone app

`ios/` holds a native iPhone app for the same server: same sign-in, same
books, English and Kurdish. It does the everyday work: new bookings, customer
payments (dinars against dollar bookings too), refunds, paying suppliers and
expenses, who owes what, the profit report, and invoices, receipts and
statements as PDFs to send on WhatsApp. Owners and accountants get a push
notification when a customer pays, and the app can lock with Face ID.

While it's open it checks for changes every 15 seconds, like the website does,
so a payment taken on a phone shows on the website within seconds, and the
other way round. Saves can be retried safely on a bad connection without
recording anything twice, and the app shows the last saved copy when offline.

The engine (`ios/FolioKit`) is tested, including every call the screens make
against a live server. The whole app is built on a Mac by GitHub
(`.github/workflows/folio-ios.yml`) for every change to `ios/`. How to open
it, the API rules for apps, turning on push notifications, and what the App
Store needs from you are in [`ios/README.md`](ios/README.md).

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
  bookings.ts        bookings, refunds, deletions (voids)
  vouchers.ts        money in, money out, expenses, transfers
  parties.ts         customers, suppliers, statements, opening balances
  reports.ts         dashboard, P&L, trial balance, sales analysis, journal
  export.ts          the whole book as rows, for Export to Excel
  push.ts            push notifications to the iPhone app (Apple's APNs)
  company.ts         new-company setup, chart of accounts, subscription state
  demo-seed.ts       the demo agency (npm run seed-demo and the browser demo)
  auth.ts            passwords, sessions, rate limiting
  app.ts             HTTP API (Hono), roles, Pro gate, read-only gate
web/                 React app (no UI framework; styles in web/styles.css)
web/brand/           Folio fonts (Manrope, Noto Kufi Arabic) and theme tokens
web/components/brand.tsx  the Folio logo and the folded corner
brand-kit/           the Folio brand kit as delivered: logos, icons, tokens, BRAND.md
public/              app icons and the web app manifest, served at the site root
site/                the public home page (folioiraq.com, English, Kurdish and Arabic), made by
                     npm run site from scripts/site.ts; served by Caddy (deploy/README.md)
legal/               the Terms of Service and Privacy Policy; npm run legal turns
                     them into public/terms and public/privacy (/terms, /privacy)
web/lib/i18n.tsx     t() and the language switch; English text is the key
web/lib/ckb.ts       the Kurdish (Sorani) dictionary
web/lib/ar.ts        the Arabic dictionary (as written in Iraq)
web/lib/labels.ts    Kurdish and Arabic for text the server writes (account names, errors)
web/demo/            browser stand-ins and entry point for the demo build
scripts/             dev runner, demo seed, backups and backup checks, platform admin
deploy/              server setup, the folio command, systemd units, nightly backups
ios/                 the iPhone app: FolioKit (API client, tested on Linux) and the SwiftUI app; see ios/README.md
test/                accounting, multi-tenant, translation, CSV, brand, app-API and push tests (node:test)
```

Schema changes go in `MIGRATIONS` in `server/db.ts`: append, never edit one
that has shipped.

### Text on screen

Write interface text in English inside `t()`: `t('New booking')`,
`t('Paid so far: {paid}', { paid })`, `tp(one, other, n)` for plurals, and
`tn()` when a placeholder is an element. Then add the Kurdish to
`web/lib/ckb.ts` and the Arabic to `web/lib/ar.ts`, and run
`npm run ios:strings` for the iPhone app. `npm test` fails while any text is missing a translation;
`node test/i18n-keys.ts` lists what is missing. Names, notes and anything else
people type are shown as typed.

### Brand

The look comes from the Folio brand kit in `brand-kit/` (read
`brand-kit/BRAND.md`). Use its files as they are: don't redraw the logo or
invent colours.

- Colours are the kit's `--folio-*` tokens (`brand-kit/tokens/tokens.css`);
  `web/styles.css` maps its own names (`--accent`, `--good`, …) onto them.
- Dark mode follows the kit's dark theme with three changes, in
  `web/brand/theme.css`: surfaces keep the brand's teal undertone at about
  half the kit's saturation (so it reads as Folio ink, not green), buttons are
  solid Folio Teal with white text as in light mode, and links use the kit's
  light teal. Money states are the kit's dark values. It follows the device
  setting and a host page's `data-theme`; `test/brand.test.ts` checks both
  copies match and that every other colour is one of the kit's.
- Apricot is a small accent, always a fill or a mark, never text: the folded
  corner (sign-in panel, invoices and statements, and the home screen's
  "Profit this month" card, one per screen), the mark on the current menu
  item, the underline of the current tab, and the ticks on the sign-in panel
  (on teal or Deep, never on white).
- Money states always carry a word or a sign: profit is teal with a `+`
  (`profitText()` / `profitTone()` in `web/lib/format.ts`), what a customer
  still owes is "to collect" (`.badge.warn`), "Paid" is teal on mint.
- Manrope for Latin text and every number (tabular figures), Noto Kufi Arabic
  for Kurdish, drawn 10% smaller (`size-adjust`) with tall lines. Digits stay
  Western in both languages. Inputs are 16 px so phones don't zoom.
- Invoices, receipts and statements lead with the agency's own logo (if it
  uploaded one; PNG, JPEG or WebP, shrunk in the browser, see
  `server/logo.ts`) and name. Folio
  adds the folded corner (top-right, also in Kurdish), the final total on a
  soft apricot fill under a thin apricot rule, and "Made with folioiraq.com" at the
  foot. They never show cost or profit, and print light even in dark mode.
- App icons and the manifest are in `public/`, copied byte for byte from
  `brand-kit/app-icons/`.

## Not built yet

Likely next steps, roughly in order of what agencies ask for first:

- **A native speaker's pass over the Kurdish and Arabic wording**. The
  translations were written for this release and have not yet been reviewed
  by Kurdish or Arabic-speaking agents.
- **Sign in with a phone number** instead of an email address.
- **Online subscription payment** through FIB or FastPay merchant APIs, so
  renewals don't need you to record them.
- **Email**: password reset by email (today the owner, or you as platform
  admin, give a temporary password), sending invoices and statements.
- **Receivables aging** (30 / 60 / 90 days) and credit limits for corporate
  customers and sub-agents.
- **Period closing** (lock a month once it's reported) and multiple branches.
- **Unrealised exchange revaluation** of open foreign-currency balances at
  month end.
- **PostgreSQL**, when one SQLite file on one server is no longer enough. The
  SQL is plain and portable.

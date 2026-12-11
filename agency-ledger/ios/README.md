# Folio for iPhone

A native SwiftUI app for the same Folio server the website uses. People sign in
with the same email and password and see the same books. A payment taken on
the phone shows on the website within about 15 seconds, and the other way round.

## Where it stands

| Part | State |
|---|---|
| **Server API for apps** (`server/app.ts`, `server/push.ts`) | Done and tested: `test/apps.test.ts` covers tokens, devices, retry-safe writes, the change counter and the version gate; `test/push.test.ts` covers push notifications against a stand-in for Apple's service. |
| **FolioKit** (`FolioKit/`, the app's engine, with no screens) | Done and tested with Swift 6.1. Its 36 unit tests pass, including the exchange-rate maths checked against the website's own figures. Its 2 live tests ran every call the screens make against a real Folio server: a new booking and an edit, a dinar payment for a dollar booking, a refund handed back, a supplier payment, an expense, statements, reports, notifications on and off, and a deletion. |
| **The app** (`Folio/`, SwiftUI) | Builds with Xcode: GitHub builds it on a Mac for the iPhone Simulator for every change to `ios/` and runs FolioKit's tests there too (`.github/workflows/folio-ios.yml`). Nobody has used it on a phone yet: tapping through every screen, in both languages, is the next step. |

### What the app does

- **First start**: four short pages on what Folio does (bookings, who owes you with WhatsApp reminders, invoices and receipts), each pictured with the app's own cards, with a language switch and Skip. Shown once, before signing in; never to someone already signed in.
- **Sign in**, plus choosing your own password after an admin gives you a temporary one.
- **Home**: the day's actions up top (**New booking**, then **Customer paid** and **Pay supplier**, each shown only to those whose role allows it); the month's sales, profit, what customers owe, and cash on hand (sales agents see their own day instead); the **customers who owe you most**, each with a WhatsApp reminder; the latest bookings.
- **WhatsApp reminders**: a tap opens WhatsApp itself on the customer's chat with a polite message already typed (name, agency, what they owe; on a booking, which booking). Nothing is sent until they press send. Touch and hold to write it in English, Kurdish or Arabic instead of the app's language. On the home screen, a customer's page, a booking that still has money to collect, and by swiping a customer in the list.
- **Bookings**: search; a **new booking** with the website's form (service, customer, passengers, dates, price, cost, supplier, profit as you type, the sale's exchange rate); open one to see what's paid and what's left.
- **On a booking**: **Customer paid** (dinars can pay off a dollar booking, at the agreed or today's rate), **Refund** (handed back on the spot, or left for whoever holds the cash), **Edit**, **Delete**, the **invoice as a PDF**, a WhatsApp reminder while money is left to collect, and a call button.
- **People**: customers, and for owners and accountants suppliers, with who owes what. Swipe right to call, left for a WhatsApp reminder, or touch and hold for both. Each has their balance, a call and WhatsApp button, **Customer paid** or **Pay a supplier**, a new booking for them, and their **statement as a PDF** for any period.
- **Money** (owners and accountants): the **profit report** at the top, cash boxes and their balances, **Pay a supplier**, **Pay an expense**, and the latest money in and out, each with its receipt or voucher as a PDF.
- **Profit report**: sales, what they cost, office expenses and profit for this or last month or year, and each service's share.
- **Notifications**: owners and accountants are told when a customer pays, and whoever holds the cash when a refund is waiting to be handed back. A tap opens the booking.
- **Settings**: language, notifications, **Face ID lock**, the devices you're signed in on, the server address, and sign out.

PDFs are A4 and look like the website's printouts: the agency's name first, the
folded corner, the final total on the soft apricot fill, "Made with folioiraq.com" at
the foot. The share sheet sends them by WhatsApp, Mail or anything else.

Every screen opens at once on what it showed last time (kept on the phone)
and updates a moment later when the server answers; the app itself opens
straight onto the books it had, and fetches the other tabs in the background
as soon as it opens, so tapping a tab never shows an empty screen. What's kept
is wiped on sign-out and on every new sign-in.

It behaves like an iPhone app should: a short confirmation and a tap of the
haptics after each save, a light tap when switching tabs or opening a form,
figures that roll to their new value after a refresh, buttons that give under
the finger, and a swipe down on any form to put the keyboard away.

It uses English, Kurdish and Arabic (both laid out right to left) and the Folio fonts,
colours and folded corner, and it supports dark mode. Offline, each screen shows
the last copy it saved, with a note; saving anything needs a connection.

Cost, profit and suppliers' balances appear only for owners and accountants,
because the server leaves them out for sales agents.

**Still on the website only:** moving or exchanging money between cash boxes,
starting balances, exchange rates, users, company settings and subscriptions,
and the Pro accountant's tools (journal, trial balance, detailed profit and
loss). Not planned: saving payments offline to send later (see "The phone holds
no books of its own" below). The app is iPhone only for now.

## Opening it on a Mac

You need Xcode 16 or later (free from the App Store) and [Homebrew](https://brew.sh).

```bash
brew install xcodegen
```

```bash
cd agency-ledger/ios && xcodegen
```

```bash
open Folio.xcodeproj
```

`xcodegen` builds `Folio.xcodeproj` from `project.yml`. The project file is
generated and not committed, so change `project.yml` and run `xcodegen` again.

Run `xcodegen` again after every `git pull` too: the project file lists the
app's Swift files one by one, so a file added since it was made is missing
from it, and the build fails with "cannot find … in scope". (Files in
FolioKit are picked up by themselves.) Regenerating forgets a team picked in
Xcode, so put yours in `DEVELOPMENT_TEAM` in `project.yml` once.

In Xcode, pick your team under **Signing & Capabilities** (or put your team ID
in `DEVELOPMENT_TEAM` in `project.yml`), choose an iPhone simulator, and press Run.

### On your own iPhone

A free Apple ID is enough. Without the paid Apple Developer Program the app
stops opening after 7 days (press Run again to renew it), and there are no
notifications.

1. In Xcode, **Settings → Accounts → +**, and sign in with your Apple ID.
2. Plug the iPhone in with a cable, unlock it and tap **Trust**.
3. Click **Folio** at the top of the file list, then the **Folio** target →
   **Signing & Capabilities** → **Team**: your name (Personal Team). If Xcode
   says the bundle identifier isn't available, change `com.folioiraq.app` to
   something of your own for now, such as `com.folioiraq.app.yourname` (the
   App Store build needs `com.folioiraq.app` itself, under the paid account).
4. In the bar at the top of the window, pick your iPhone as the destination and
   press **Run** (▶ or ⌘R). The first time, the iPhone asks you to turn on
   **Developer Mode** (Settings → Privacy & Security → Developer Mode, then it
   restarts); press Run again afterwards.
5. If the iPhone says **Untrusted Developer**: Settings → General → **VPN &
   Device Management** → your Apple ID → **Trust**.

The app opens on the live server (`FolioServerURL`); sign in with your Folio
account.

**Against your own computer:** start the server and load the demo agency from
`agency-ledger`:

```bash
npm run seed-demo
```

```bash
npm run dev
```

Then, on the app's sign-in screen, open **Server** and enter
`http://localhost:3000`. Sign in as `demo@agencyledger.test` / `demo-password`.

**FolioKit's tests** run on a Mac or on Linux:

```bash
cd agency-ledger/ios/FolioKit && swift test
```

To also run the live tests against a running server:

```bash
FOLIO_TEST_URL=http://127.0.0.1:3000 FOLIO_TEST_EMAIL=demo@agencyledger.test FOLIO_TEST_PASSWORD=demo-password swift test
```

Without Swift installed, use Docker:

```bash
docker run --rm --network host -v "$PWD":/pkg -w /pkg swift:6.1-noble swift test
```

## How it fits together

```
FolioKit/                Swift package: no screens; tested on Linux too
  APIClient.swift        requests, the sign-in token, safe retries, falling back to saved copies offline
  APIError.swift         server errors turned into cases the app acts on
  Endpoints.swift        every call the app makes
  Models.swift           the JSON the server sends
  Money.swift            amounts and dates, formatted exactly as the website does
  Exchange.swift         exchange rates: pairs, conversion and rounding, as the website does them
  Drafts.swift           the forms' rules: booking, payment and refund drafts, report periods
  Documents.swift        invoices, receipts and statements, worded and laid out for printing
  Labels.swift           built-in account names and entry descriptions in Kurdish and Arabic
  Localization.swift     t() and tp() over ckb.json and ar.json, the website's own dictionaries
  Storage.swift          Keychain token store; saved copies of recent answers
  SyncMonitor.swift      watches /api/sync and says when the books have changed
Folio/                   the SwiftUI app (iOS 17)
  AppModel.swift         who is signed in, language, server, sync, notifications, Face ID lock
  AppDelegate.swift      push notifications: registering, and opening a tapped one
  Theme.swift            Folio colours (light and dark), fonts, the folded corner
  Views/                 the screens; DocumentPDF.swift draws the PDFs
  Resources/             icon, logos, Manrope and Noto Kufi Arabic
project.yml              XcodeGen spec
```

**One set of words.** Text in the app is written in English inside `t()`, like
the website. `FolioKit/Sources/FolioKit/Resources/ckb.json` is a copy of
`web/lib/ckb.ts`, so a translation fixed once fixes both. After you change
`ckb.ts`, run `npm run ios:strings`. `npm test` fails if the two differ, or if
any `t("…")` in the Swift code has no Kurdish.

**Rules live in FolioKit, screens stay thin.** What a form does with what
people type (the profit as you type, a dinar payment against a dollar
balance, what a refund leaves you) is in `Drafts.swift`, ported from the
website's forms and tested on any machine. The screens only show it.

**The phone holds no books of its own.** The server is the only copy. The app
asks it for each screen and keeps the last answer for offline viewing. So
there is nothing to merge and no conflicts. The cost is that you can't save
offline, which suits an app about money.

**Staying in step.** While the app is open, it checks `GET /api/sync` every
15 seconds (a tiny request) and when it comes back to the foreground. When the
number has moved, the screen on show reloads. The website does the same, which
is why changes appear on both within seconds.

## The API for apps

The app uses the same `/api/…` routes as the website. The server added these
for apps, and any future app (Android, say) should follow them too.

| | |
|---|---|
| **Sign in** | `POST /api/auth/token` with `{email, password, device}` returns `{token, expiresAt}`. Send `Authorization: Bearer <token>` on every request after that. App sign-ins last 90 days. The token goes in the Keychain. |
| **Sign out** | `POST /api/auth/logout` with the token. |
| **Devices** | `GET /api/me/devices` lists where you're signed in (website and app). `DELETE /api/me/devices/:id` signs out one of them; `DELETE /api/me/devices` signs out all but this one. |
| **Retry-safe saving** | Send `Idempotency-Key: <a new UUID>` with each save. If it's sent again with the same key, the server returns the first answer (marked `idempotent-replayed: true`) instead of saving twice. It answers 409 while the first attempt is still running, and 422 if the key is reused for a different request. Keys are kept for at least 2 days. The app keeps one key for each form, from opening to saving. |
| **Changes** | `GET /api/sync` returns `{version, changedAt}`. `version` goes up whenever anyone in the company changes anything. |
| **Versions** | Send `X-Folio-Client: ios/<version> (<build>)`. Builds below the server's `MIN_IOS_BUILD` get `426` with code `upgrade_required`, and the app asks people to update. `/api/public-config` includes `apiVersion` (now `1`) and `minIosBuild`. |
| **Errors** | `{error, code?}`. `401` means signed out. The codes are `read_only` (402: the subscription has ended), `password_change_required` and `upgrade_required`. `error` is English and the app translates it. |
| **Notifications** | `PUT /api/me/push` with `{token, environment, language}` turns them on for this app sign-in (`environment` is `sandbox` for builds run from Xcode, `production` otherwise); `DELETE /api/me/push` turns them off. Signing out drops them. `/api/public-config` says whether the server can send (`push`). |
| **Money** | Whole numbers in hundredths of the currency: `1250` is $12.50, and `1500000` is 15,000 IQD. Never floating point. |
| **Dates** | `YYYY-MM-DD` in the agency's time zone. `me.today` gives today's date there. |

## Push notifications: turning them on

The server sends them through Apple's push service, and needs a key from your
Apple developer account for that (a paid account):

1. At developer.apple.com, open **Certificates, Identifiers & Profiles → Keys**,
   add a key with **Apple Push Notifications service (APNs)**, and download the
   `.p8` file. Note its **Key ID**, and your **Team ID** (top right).
2. Copy the file to the server as `/etc/folio/apns.p8`, readable by Folio and
   nobody else:

   ```bash
   sudo chown root:folio /etc/folio/apns.p8 && sudo chmod 640 /etc/folio/apns.p8
   ```

3. Open the server's settings with `sudo folio env`, fill in the four `APNS_`
   lines (they're there, commented out, on servers set up from now on) and
   save; Folio restarts with them:

   ```
   APNS_KEY_FILE=/etc/folio/apns.p8
   APNS_KEY_ID=ABC123DEFG
   APNS_TEAM_ID=XYZ987TEAM
   APNS_BUNDLE_ID=com.folioiraq.app
   ```

Until then the app hides the notifications switch, and everything else works
the same. Notifications are worded on the server in each phone's language.

## Before it goes on the App Store: what needs you

1. **Apple Developer Program**: US$99 a year, at developer.apple.com. Enrol as
   an organisation if you can, so the store lists your company as the seller
   and not your own name. That needs a D-U-N-S number, which is free but can
   take one to two weeks.
2. **A Mac with Xcode**, to build, test on a real iPhone, and upload.
3. **Your team ID**: put it in `DEVELOPMENT_TEAM` in `project.yml`.
4. **The bundle ID**: `com.folioiraq.app`, from the domain. It can't be
   changed after the first upload.
5. **The server address**: `FolioServerURL` in `project.yml` is the live
   address, `https://app.folioiraq.com`. Change it there if the address changes.
6. **The push key** on the server (above), and **Push Notifications** turned on
   for the app's identifier in your developer account (Xcode does this when it
   signs with your team).
7. **The store listing**:
   - a privacy policy URL, `https://app.folioiraq.com/privacy` (the app's
     Settings and sign-in screens link to it and to `/terms`), and a support URL
   - iPhone screenshots
   - the App Privacy form: the app collects name, email and financial
     records, all linked to the user, with no tracking
   - a demo sign-in for Apple's reviewers (a demo agency on your live server
     works well)
8. **Keep payments out of the app.** Apple doesn't let apps send people to pay
   outside the App Store. Folio is sold to agencies for their staff, which
   Apple's rules allow (guideline 3.1.3(c)), as long as the app sells nothing
   and points nowhere to pay. So the app shows no prices, plans or payment
   details. When an agency's subscription has ended, it says only that the
   account is read-only for now. Keep it that way, and keep sign-up and
   subscriptions on the website. If sign-up ever moves into the app, Apple
   also requires a way to delete the account in the app.

Raise `CURRENT_PROJECT_VERSION` in `project.yml` with every upload. To make
everyone update, for example after an API change, set `MIN_IOS_BUILD` on the
server to the new build number.

## Next steps

Roughly in order:

1. Open it in Xcode on a Mac and run it in the Simulator against `npm run dev`.
2. Try it on a real iPhone, in both languages and in dark mode, with
   notifications (they don't arrive in the Simulator without extra setup).
3. Upload to TestFlight and give it to the pilot agency's staff.
4. Then, as agencies ask: moving money between cash boxes, an iPad layout,
   and the Pro accountant's tools.

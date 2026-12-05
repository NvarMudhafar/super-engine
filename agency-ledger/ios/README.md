# Folio for iPhone

A native SwiftUI app for the same Folio server the website uses. People sign in
with the same email and password and see the same books. A payment taken on
the phone shows on the website within about 15 seconds, and the other way round.

## Where it stands

| Part | State |
|---|---|
| **Server API for apps** (`server/app.ts`) | Done and tested: `test/apps.test.ts` covers tokens, devices, retry-safe writes, the change counter and the version gate. |
| **FolioKit** (`FolioKit/`, the app's engine, with no screens) | Done and tested with Swift 6.1. Its 17 unit tests pass, and 2 live tests ran against a real Folio server: sign in, record a payment twice with one key (it's recorded once), see the change counter move, sign out. |
| **The app** (`Folio/`, SwiftUI) | Written and passes Swift's syntax check. It has **not been compiled yet**: that needs Xcode on a Mac. Expect a few small fixes on the first build. |

### What the first version does

- **Sign in**, plus choosing your own password after an admin gives you a temporary one.
- **Home**: the month's sales, profit, what customers owe, and cash on hand. Sales agents see their own day instead.
- **Bookings**: search, then open a booking for the customer, prices, what has been paid, and what is left.
- **Customer paid**: record a payment into a cash box in the booking's currency.
- **Customers**: search the list and see who owes you.
- **Settings**: language, the devices you're signed in on, the server address, and sign out.

It uses English and Kurdish (laid out right to left) and the Folio fonts,
colours and folded corner, and it supports dark mode. Offline, each screen shows
the last copy it saved, with a note; saving anything needs a connection.

Cost and profit appear only for owners and accountants, because the server
leaves them out for sales agents.

**Not in the app yet** (people use the website for these): new bookings,
refunds, supplier payments and expenses, reports, sharing an invoice or
statement as a PDF, push notifications, Face ID lock, iPad layout, and saving
payments offline to send later.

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

In Xcode, pick your team under **Signing & Capabilities** (or put your team ID
in `DEVELOPMENT_TEAM` in `project.yml`), choose an iPhone simulator, and press Run.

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
  Localization.swift     t() and tp() over ckb.json, the website's own Kurdish dictionary
  Storage.swift          Keychain token store; saved copies of recent answers
  SyncMonitor.swift      watches /api/sync and says when the books have changed
Folio/                   the SwiftUI app (iOS 17)
  AppModel.swift         who is signed in, language, server address, staying in sync
  Theme.swift            Folio colours (light and dark), fonts, the folded corner
  Views/                 the screens
  Resources/             icon, logos, Manrope and Noto Kufi Arabic
project.yml              XcodeGen spec
```

**One set of words.** Text in the app is written in English inside `t()`, like
the website. `FolioKit/Sources/FolioKit/Resources/ckb.json` is a copy of
`web/lib/ckb.ts`, so a translation fixed once fixes both. After you change
`ckb.ts`, run `npm run ios:strings`. `npm test` fails if the two differ, or if
any `t("…")` in the Swift code has no Kurdish.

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
| **Money** | Whole numbers in hundredths of the currency: `1250` is $12.50, and `1500000` is 15,000 IQD. Never floating point. |
| **Dates** | `YYYY-MM-DD` in the agency's time zone. `me.today` gives today's date there. |

## Before it goes on the App Store: what needs you

1. **Apple Developer Program**: US$99 a year, at developer.apple.com. Enrol as
   an organisation if you can, so the store lists your company as the seller
   and not your own name. That needs a D-U-N-S number, which is free but can
   take one to two weeks.
2. **A Mac with Xcode**, to build, test on a real iPhone, and upload.
3. **Your team ID**: put it in `DEVELOPMENT_TEAM` in `project.yml`.
4. **The bundle ID**: `iq.folio.app` for now. Change it to match the domain you
   register. It can't be changed after the first upload.
5. **The server address**: set `FolioServerURL` in `project.yml` to your live
   address, e.g. `https://app.<your domain>`.
6. **The store listing**:
   - a privacy policy URL and a support URL
   - iPhone screenshots
   - the App Privacy form: the app collects name, email and financial
     records, all linked to the user, with no tracking
   - a demo sign-in for Apple's reviewers (a demo agency on your live server
     works well)
7. **Keep payments out of the app.** Apple doesn't let apps send people to pay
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

1. First build in Xcode; fix whatever the compiler finds.
2. Try it on a real iPhone, in both languages and in dark mode.
3. Upload to TestFlight and give it to the pilot agency's staff.
4. Add new bookings, then refunds, then share an invoice as a PDF.
5. Add push notifications when a customer pays (this needs an Apple push key
   on the server).

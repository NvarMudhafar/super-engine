# Putting Folio on the App Store

Everything for the first release, in order: what only you can do, the store
listing to paste (English and Arabic), the answers to Apple's questions, and
how to upload and submit. Each box below has a copy button on GitHub.

The app side is ready: privacy manifest, Face ID wording in all three
languages, bundle ID `com.folioiraq.app`, no payments or sign-up in the app,
and a demo account for Apple's reviewers (`sudo folio review-account`).
`test/ios.test.ts` checks the app's settings, and every box below against
Apple's length limits.

## 1. What needs you first

1. **Join the Apple Developer Program** (US$99 a year) at
   developer.apple.com/programs, with the Apple ID you use in Xcode.
   - *As an organisation* if Folio is a registered company: the store then
     shows the company as the seller. It needs a free D-U-N-S number, which
     can take a week or two.
   - *As an individual* otherwise: the store shows your own name as the
     seller. You can move to an organisation later.
2. **Your Team ID**: developer.apple.com → Account → Membership details (10
   letters and digits). Put it in `DEVELOPMENT_TEAM` in `project.yml`, or
   send it to me and I'll put it there.
3. **On the server**, update, then make the reviewers' sign-in:

```bash
sudo folio update
```

```bash
sudo folio review-account
```

   It prints an email (`demo@review.folioiraq.com`) and a password for the
   App Review section below. Running it again makes a new password (the old
   one stops working); `--fresh` also remakes its books, dated up to today.
4. **Notifications (optional for the first release)**: the push key on the
   server, as in README.md → "Push notifications: turning them on". Without
   it the app works fully; it just doesn't send notifications, and its
   Settings don't offer them.

## 2. Create the app in App Store Connect

appstoreconnect.apple.com → **Apps → + → New App**:

| Field | Value |
|---|---|
| Platforms | iOS |
| Name | the English name below |
| Primary language | English (U.S.) |
| Bundle ID | `com.folioiraq.app` (it appears once the first build is uploaded, or add it at developer.apple.com → Identifiers) |
| SKU | `folio-ios` |
| User access | Full access |

Then, under **App Information**, add **Arabic** as a localisation
(Localizable Information → the language menu at the top right) and fill both
from section 3. Apple has no Kurdish store listing; Kurdish speakers see the
English or Arabic one, and the app itself is in Kurdish.

## 3. The store listing

If the name is already taken, Apple says so when you save. Other names that
fit: `Folio: Agency Accounting`, `Folio Iraq: Agency Books`.

### English

**Name** (30 characters at most)
<!-- field: en.name max: 30 -->
```text
Folio: Travel Agency Books
```

**Subtitle** (30)
<!-- field: en.subtitle max: 30 -->
```text
Bookings, payments and profit
```

**Promotional text** (170; can change any time without a new version)
<!-- field: en.promo max: 170 -->
```text
Record a booking once and see your profit, who owes you and what you owe suppliers, in dollars and dinars. Now with WhatsApp payment reminders.
```

**Keywords** (100 bytes, commas, no spaces after them; words already in the name and subtitle count without being repeated)
<!-- field: en.keywords max: 100 bytes -->
```text
accounting,invoice,receipt,ledger,dinar,IQD,Iraq,Kurdistan,Erbil,umrah,tickets,visa,debts,cash
```

**Description** (4000)
<!-- field: en.description max: 4000 -->
```text
Folio is the account book built for travel agencies in Kurdistan and Iraq. Record a booking once and see your profit, who owes you and what you owe your suppliers, in US dollars and Iraqi dinars, in Kurdish (Sorani), Arabic or English.

The same books as the Folio website, in your pocket:

• Bookings: flights, hotels, visas, Umrah and Hajj, packages and more, with price, cost and profit as you type.
• Customer paid: take dollars or dinars against any booking, at the agreed rate or today's.
• Who owes you: every customer's balance at a glance, and a polite WhatsApp reminder in one tap, written in English, Kurdish or Arabic.
• Suppliers and expenses: pay suppliers and record office costs from any cash box, bank account or wallet (FIB, FastPay, ZainCash).
• Refunds: hand money back on the spot, or leave it for whoever holds the cash.
• Invoices, receipts and statements: A4 PDFs with your agency's logo, ready to share on WhatsApp.
• Profit report: sales, costs, office expenses and profit for this or last month or year, and each service's share.
• For the whole team: owners, accountants and sales agents each see what their role allows.
• Private: lock the app with Face ID. With no internet, it shows your books as they were last saved.

Folio works with a Folio agency account: your agency's owner sets it up and adds the staff who use this app.

Questions? Write to folioiqapp@gmail.com or on WhatsApp to +964 771 771 9191.
```

### Arabic

**Name** (30)
<!-- field: ar.name max: 30 -->
```text
فوليو: حسابات مكاتب السفر
```

**Subtitle** (30)
<!-- field: ar.subtitle max: 30 -->
```text
الحجوزات والدفعات والأرباح
```

**Promotional text** (170)
<!-- field: ar.promo max: 170 -->
```text
سجّل الحجز مرة واحدة واعرف ربحك، وديونك على الزبائن، وما عليك للمجهّزين، بالدولار والدينار. والآن مع تذكير الزبائن بالدفع عبر الواتساب.
```

**Keywords** (100 bytes: an Arabic letter takes two)
<!-- field: ar.keywords max: 100 bytes -->
```text
حسابات,سياحة,فواتير,ديون,دينار,عمرة,تذاكر,فيزا,وصل
```

**Description** (4000)
<!-- field: ar.description max: 4000 -->
```text
فوليو دفتر حسابات مصمَّم لمكاتب السفر والسياحة في العراق. سجّل الحجز مرة واحدة واعرف ربحك، وما لك على الزبائن، وما عليك للمجهّزين، بالدولار والدينار، بالعربية أو الكوردية أو الإنجليزية.

نفس حسابات موقع فوليو، في جيبك:

• الحجوزات: تذاكر طيران، فنادق، فيزا، عمرة وحج، بكجات وغيرها، مع السعر والكلفة والربح وأنت تكتب.
• قبض من الزبون: استلم بالدولار أو بالدينار عن أي حجز، بالسعر المتفق عليه أو بسعر اليوم.
• ديونك على الزبائن: رصيد كل زبون بنظرة واحدة، وتذكير لطيف بالواتساب بلمسة واحدة، بالعربية أو الكوردية أو الإنجليزية.
• المجهّزون والمصاريف: ادفع للمجهّزين وسجّل مصاريف المكتب من أي قاصة أو حساب مصرفي أو محفظة إلكترونية: FIB أو FastPay أو ZainCash.
• الاسترجاع: أرجع المبلغ للزبون فوراً، أو اتركه لمن يمسك القاصة.
• الفواتير ووصولات القبض وكشوف الحساب: ملفات PDF بحجم A4 مع شعار مكتبك، جاهزة للمشاركة بالواتساب.
• تقرير الأرباح: المبيعات والكلفة ومصاريف المكتب والربح لهذا الشهر أو الشهر الماضي أو هذه السنة أو السنة الماضية، وحصة كل خدمة.
• للفريق كله: المالك والمحاسب وموظف المبيعات، كلٌّ يرى ما يسمح به دوره.
• خصوصية: اقفل التطبيق ببصمة الوجه. وبلا إنترنت، يعرض حساباتك كما حُفظت آخر مرة.

يعمل فوليو مع حساب مكتب في فوليو: مالك المكتب يُنشئه ويضيف الموظفين الذين يستخدمون هذا التطبيق.

للاستفسار راسلنا على folioiqapp@gmail.com أو على الواتساب:
+964 771 771 9191
```

### The same in both languages

| Field | Value |
|---|---|
| Support URL | `https://folioiraq.com` (English) · `https://folioiraq.com/ar/` (Arabic) |
| Marketing URL | the same |
| Privacy Policy URL | `https://app.folioiraq.com/privacy` |
| Category | Primary **Business**, secondary **Finance** |
| Copyright | `2026 Folio` (or your company's legal name) |
| Price | Free (agencies subscribe on the website; the app sells nothing) |
| Availability | All countries and regions |
| Age rating | answer **No / None** to every question: Folio rates **4+** |
| Content rights | No, it doesn't contain third-party content |

## 4. Screenshots

App Store Connect needs the **6.9-inch iPhone** size, 1320 × 2868 pixels, and
uses them for the smaller phones too. GitHub's Mac takes them from a demo
agency whenever `screenshots.sh` changes (or by hand: GitHub → Actions →
Folio iPhone screenshots → Run workflow) and saves them in this repository:

- English: `agency-ledger/marketing/screenshots/appstore/en/`
- Arabic: `agency-ledger/marketing/screenshots/appstore/ar/`

Upload all seven of each, in their numbered order, under **iPhone 6.9"
Display** in the matching language. (iPad: none needed; the app is iPhone only.)

## 5. App Privacy

App Store Connect → your app → **App Privacy → Get Started**. "Do you or your
third-party partners collect data from this app?" **Yes**. Then tick:

| Data type | Linked to the user | Used for tracking | Purpose |
|---|---|---|---|
| Contact Info → Name | Yes | No | App Functionality |
| Contact Info → Email Address | Yes | No | App Functionality |
| Contact Info → Phone Number | Yes | No | App Functionality |
| Financial Info → Other Financial Info | Yes | No | App Functionality |
| User Content → Other User Content | Yes | No | App Functionality |
| Identifiers → User ID | Yes | No | App Functionality |

Nothing else (no location, no contacts, no browsing, no diagnostics, no ads).
This matches the app's privacy manifest and the privacy policy.

## 6. App Review information

Under the version (**1.0 Prepare for Submission → App Review Information**):

- **Sign-in required**: on. User name `demo@review.folioiraq.com`, and the
  password from `sudo folio review-account`.
- **Contact**: your name, phone and email.
- **Notes** (paste):

<!-- field: review.notes max: 4000 -->
```text
Folio is the accounting app for travel agencies in Iraq and the Kurdistan Region. It is a business tool: an agency's owner sets up the agency on our website and adds staff accounts, and the staff sign in to this app. The app has no sign-up and no purchases; it shows no prices and links to no payment. Subscriptions are sold to agencies (organisations) for their staff, as guideline 3.1.3(c) allows.

The demo account above is the owner of a sample agency with three months of bookings and payments. Things to try:
- Home: New booking (price, cost and profit as you type), Customer paid, Pay supplier.
- Bookings: open one that is part paid, then Customer paid: pay a dollar booking in Iraqi dinars.
- People: swipe a customer who owes to the left for a WhatsApp reminder (it opens WhatsApp with the message typed in, or wa.me if WhatsApp isn't installed). Home also lists the customers who owe the most, each with a reminder button.
- Money: the Profit report.
- Settings: Language (English, Kurdish Sorani, Arabic; the last two read right to left), Appearance, and Lock with Face ID (Face ID is used only for that).

Accounts and deletion: accounts are created by the agency's owner, not in the app. Owners remove a staff member's account in Settings → Staff on the website, and an agency's whole account is deleted on request (folioiqapp@gmail.com), as the privacy policy says.
```

- **Version release**: "Manually release this version", so you choose the day.

## 7. Build and upload (on your Mac)

1. Pull the latest code and make the project:

```bash
git pull
```

```bash
cd agency-ledger/ios && xcodegen
```

2. Open `Folio.xcodeproj`. In **Signing & Capabilities**, Team: your paid
   team (not "Personal Team").
3. At the top, choose the destination **Any iOS Device (arm64)**.
4. **Product → Archive**. When it's done, the Organizer opens: **Distribute
   App → App Store Connect → Upload**, and accept the defaults.
5. Ten to thirty minutes later the build appears in App Store Connect under
   **TestFlight**. Answer the export question if asked (it isn't: the app
   declares it uses only standard encryption).
6. **Test it first with TestFlight**: TestFlight → Internal Testing → add
   yourself, install the TestFlight app on your iPhone and try it there.
7. In the 1.0 version page, under **Build**, choose that build, then **Add for
   Review → Submit**.

Review usually takes one to three days. For every later upload, raise
`CURRENT_PROJECT_VERSION` in `project.yml` (2, 3, …) and, for a new store
version, `MARKETING_VERSION` (1.1, …).

## 8. If Apple pushes back

- **"Users can't sign up in the app"**: it's a business tool; accounts are made
  by the agency for its staff (the notes above say so). Reply in Resolution
  Center with the same.
- **"Payments outside the App Store" (3.1.1)**: the app sells nothing and
  shows no prices; agencies, not individuals, subscribe (3.1.3(c)). Keep it
  that way: no prices, plans or "subscribe" links in the app.
- **"Account deletion" (5.1.1(v))**: it applies to apps that create accounts;
  this one doesn't. If they insist, I can add a "Delete my account" request in
  Settings.
- **"Demo account doesn't work"**: run `sudo folio review-account` again and
  update the password in App Review Information.

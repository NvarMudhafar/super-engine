# 07 · Voice and tone

## Voice in one sentence

**Folio speaks like a good agency accountant: calm, exact and local — the number
first, the currency always, the next step obvious.**

The voice is the same in Sorani, Arabic and English; the tone shifts with the
moment. Folio is never cute about money, never alarmed, never in a hurry to impress.

## Five voice qualities

| Be | Not | In practice | Example |
| --- | --- | --- | --- |
| **Calm** | Alarmed, slick | State facts, offer the next step. No exclamation marks in the product. | "Shilan owes $412.00. Send a reminder?" — not "Uh-oh! Payment alert!" |
| **Exact** | Vague, clever | Real figures with their currency; dates and names, not "recently" and "someone". | "Profit today: +$186.00 · +75,000 IQD" — not "You're crushing it today" |
| **Local** | Exotic, translated | Erbil, Duhok, EBL → IST, FIB, Newroz; Sorani and Iraqi office Arabic, not translations of English. | "Erbil → Istanbul, 12 Dec" — not "Your journey awaits" |
| **Plain** | Technical | The counter's words. One idea per sentence. | "Who owes you" — not "Accounts receivable aging report" |
| **Courteous** | Matey, cold | Respect seniority; thank people; never blame. | "This booking was deleted by Lana at 14:20. It stays in the history." — not "Lana deleted your booking!" |

## Tone map

| Moment | Tone | Dial (calm ↔ warm, brief ↔ full) | Example |
| --- | --- | --- | --- |
| **Everyday screens** | Neutral, terse | calm · brief | "Bookings" · "New booking" · "Part paid · $120.00 left" |
| **Success** | Quiet confirmation | calm · brief | "Saved. Invoice B-1042 is ready to print." |
| **Empty states** | Helpful, inviting | warm · brief | "No bookings yet today. New booking" |
| **Errors** | Calm, specific, fixable | calm · full | "The rate is missing. Enter today's dollar rate, for example 1,460." |
| **Warnings about money** | Serious, never scary | calm · full | "Deleting this payment changes Karwan's balance to $412.00. It stays crossed out in the history." |
| **Onboarding** | Warm, step by step | warm · full | "Three things to start: your company name, today's dollar rate, your first booking." |
| **Selling (site, ads)** | Confident, concrete | warm · brief | "Know the profit before the customer leaves." |
| **WhatsApp support** | Personal, fast, polite | warm · brief | «سڵاو خاتوو ئاوان، ئێستا سەیری دەکەم و لە ماوەی 10 خولەکدا وەڵامت دەدەمەوە.» |
| **Billing** | Transparent, unpushy | calm · full | "Your trial ends on 25 Dec. Basic is $15 a month. Pay by FIB, FastPay, ZainCash, bank or cash." |
| **Documents and reminders to the agency's customers** | The agency's voice, formal-warm; Folio is silent | calm · brief | "Hello Karwan, a friendly reminder from [AGENCY]: $412.00 is still outstanding on your account. Thank you." |
| **Social (seasonal)** | Human, respectful | warm · brief | "Newroz piroz be. May your books balance as well as your spring trips sell." |

## Writing rules

### All languages

1. **Number first.** "$412.00 owed by Shilan", "+$44.00 profit on EBL → IST".
2. **Every amount carries its currency.** `$412.00` · `150,000 IQD`. Code after the
   number for IQD, symbol before for USD. A thin space-dot between pairs:
   `$412.00 · 150,000 IQD`. Never added, never converted.
3. **Western digits (0–9)** for money, dates, PNRs, ticket and passport numbers in
   every language.
4. **Buttons are verbs**, one to three words: "New booking", "Send reminder",
   "Print invoice".
5. **Sentence case** in English headings and buttons. No ALL CAPS except IATA codes
   and PNRs.
6. **No exclamation marks** in the product. One is allowed in a seasonal greeting.
7. **Status words, not just colours**: Paid, Part paid, Not paid yet, Overdue.
8. **Name people**, not roles, where the screen knows them: "Lana recorded this".
9. **Customer-facing text never mentions net price, cost, profit or margin.**
10. **No invented proof**: no client counts, ratings or testimonials until real.

### Sorani

- Address the reader as **تۆ** in the app (as the app already does); use **ئێوە** /
  plural politeness in reminders to the agency's customers ("بیرتان دەخاتەوە").
- Honorifics in conversation: **کاک** before men's names, **خاتوو** before women's.
- Write Sorani as Sorani: ۆ ێ ڵ ڕ ە, not Arabic substitutes. Never Latin-script
  Kurdish in Sorani material.
- Use the trade words agencies already use, even when they are Arabic loans:
  **حجز**, **پسووڵە**, **کەشف حساب**, **قاسە**.
- Dates: `4/12/2026` in tables and documents; month names (کانوونی یەکەم) in running
  text; digits stay Western.

### Arabic (Iraqi office Arabic)

- Formal written Arabic as Iraqi offices write it, with their words: **قاصة**،
  **زبون**، **مجهّز**، **وصل قبض**، **سند صرف**، **كشف حساب**. Not Gulf, not Egyptian.
- Address the reader as **أنت** in the app; plural politeness (**حسابكم**،
  **شكراً لكم**) in reminders to customers.
- Iraqi month names in running text (**كانون الأول**، **تشرين الثاني**); digits stay
  Western.
- Dialect (**شكد، منو، اكو**) is allowed in WhatsApp chat and social video voice-overs,
  never in the product or on documents.

### English

- International plain English; British spelling where it differs (colour, cheque,
  organise) to match the existing product.
- Dates `4 Dec 2026`; times `14:20`.

## Vocabulary

The product's own strings are the source of truth. These are the words to use.

| English | Sorani | Arabic | Never |
| --- | --- | --- | --- |
| Booking | حجز | الحجز | Sale order, transaction, reservation (in UI) |
| New booking | حجزی نوێ | حجز جديد | Add transaction |
| Customer | کڕیار | الزبون | Client account, debtor |
| Supplier | دابینکەر | المجهّز | Vendor, creditor |
| Invoice | پسووڵە | فاتورة | Bill (for customers) |
| Receipt | وەسڵ | وصل قبض | |
| Statement | کەشف حساب | كشف حساب | Ledger extract |
| Cash & bank | قاسە و بانک | النقد والمصارف | Treasury |
| Profit | قازانج | الربح | Margin (outside Pro reports) |
| Owes you | قەرزارتە | مدين لك | Receivable |
| You owe | قەرزاریت | بذمّتك | Payable |
| Paid | دراوە | مدفوع | Settled (in chips) |
| Part paid | بەشێکی دراوە | مدفوع جزئياً | Partially settled |
| Not paid yet | هێشتا نەدراوە | غير مدفوع بعد | Unpaid / outstanding (in chips) |
| Refund | گەڕاندنەوەی پارە | استرجاع | Chargeback, reversal (outside Pro) |
| Dollar rate | نرخی دۆلار | سعر الدولار | FX, conversion |
| Who did what | کێ چی کرد | سجل النشاطات | Audit log (outside Pro) |

*Every word above matches the app's own strings (`web/lib/ckb.ts`, `web/lib/ar.ts`);
a native reviewer should still read them before print.* "Invoice" in Sorani is
**پسووڵە**, chosen in the owner's review of the pilot posts (December 2026); the app,
website and kit were changed to match. The older design-system voice page uses
"Sale / فرۆشتن"; the shipped product says "Booking / حجز". Follow the product.

## Before and after

| Before | After |
| --- | --- |
| "Welcome to Folio! 🎉 Let's get your journey started!" | "Welcome. Three things to start: company name, today's dollar rate, your first booking." |
| "Error 422: Invalid FX rate value." | "The rate looks wrong: 14.60. Did you mean 1,460?" |
| "Your total balance is $1,240 (converted)." | "Customers owe you $1,240.00 · 3,450,000 IQD." |
| "Revolutionize your agency with our all-in-one ERP!" | "Know the profit before the customer leaves." |
| "Overdue!!" (red text only) | "Overdue · 12 days" (red chip with the word and the days) |
| "Dear valued customer, kindly remit the outstanding amount immediately." | "Hello Karwan, a friendly reminder from [AGENCY]: $412.00 is still due for booking B-1042. Thank you." |
| "Trusted by 500+ agencies." | (Nothing, until it is true. Then: "Used by 52 agencies in Erbil, Sulaymaniyah and Duhok", with the date.) |

## Channel adaptations

- **App:** shortest form; verbs on buttons; status words in chips; no marketing.
- **Website:** the selling tone; one idea per section; screens from the demo agency.
- **WhatsApp:** a person, with a name, writing in the customer's language and
  dialect; reply within business hours; voice notes are fine in Sorani and Arabic.
- **Social:** product truths with real screens; seasonal greetings in the reader's
  language; no memes about money troubles.
- **Documents:** the agency speaks; Folio only in the foot credit.
- **Email:** rare, plain, signed by a person, bilingual subject lines where useful.

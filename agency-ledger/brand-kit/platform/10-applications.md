# 10 · Applications

Where the brand meets people, ordered by how often each is seen. Files live in
`../applications/` unless noted.

| # | Touchpoint | Seen by | Frequency | Spec |
| --- | --- | --- | --- | --- |
| 1 | Agency invoices, receipts, statements | Agency customers, suppliers, banks | Every booking | Agency leads; Folio foot credit; fold top-right; A4; always light |
| 2 | WhatsApp reminders sent by agencies | Agency customers | Daily | Agency's voice; no Folio branding in the message |
| 3 | The app (web, iPhone) | Owners, accountants, agents | All day | `../../web/brand/theme.css`, the design system |
| 4 | App icon and splash | Staff | Daily | `../app-icons/` |
| 5 | Folio's WhatsApp Business profile | Prospects, customers | Every enquiry | See below |
| 6 | Social posts and stories | Prospects | Weekly | `png/social-*`, `png/story-*` |
| 7 | Website folioiraq.com | Prospects | Constant | `../../site/` |
| 8 | Sales one-pager (A4) | Prospects at demos | Every demo | `pdf/one-pager-{en,ckb,ar}.pdf` |
| 9 | Business card | Prospects, partners | Every visit | `pdf/business-card.pdf` |
| 10 | Email signature | Everyone we email | Every email | `email-signature.html` |
| 11 | Partner badge | Partner accountants | On their materials | `png/partner-badge-*` |
| 12 | The notebook (gift at demos) | Owners | Once | Spec below |
| 13 | Roll-up banner / fair stand | Fair visitors | Seasonal | Spec below |
| 14 | Office window sticker for customers | Passers-by | Permanent | Spec below |

## Agency documents (the most-seen surface)

- A4 portrait, 16 mm margins, 12-column grid.
- Top: agency logo (left in LTR, right in RTL), agency name and contact; document
  title and number (`Invoice B-1042`) in Code style.
- Fold: 14 mm at the top-right corner in the agency's highlight colour.
- Table: description, passengers, route string, PNR, amount — amounts right-aligned
  on the decimal, currency on every line; totals per currency on a double rule.
- Never: net price, cost, profit, margin, Folio's logo or colours.
- Foot: page x of y, and the credit "Made with folioiraq.com" in 7 pt muted ink.

## WhatsApp Business profile (Folio's own)

| Field | Content |
| --- | --- |
| Name | Folio · فۆلیۆ |
| Photo | `../app-icons/folio-avatar-800.png` (symbol, white on teal, apricot fold) |
| Category | Software |
| Description (139 chars max) | دەفتەری حساب بۆ نووسینگەکانی گەشت و گوزار · Accounting for travel agencies · 14 days free |
| Hours | Sat–Thu 9:00–18:00 (set to the real hours) |
| Greeting (auto) | سڵاو، سوپاس بۆ پەیوەندیکردن بە فۆلیۆ. ناوت و ناوی نووسینگەکەت بنووسە و لە ماوەیەکی کورتدا وەڵامت دەدەینەوە. · Hello, thanks for contacting Folio. Send your name and your agency's name and we'll reply shortly. |
| Away (auto) | We're closed now and will reply from 9:00. · ئێستا داخراوین، لە کاتژمێر 9:00 وەڵامت دەدەینەوە. |
| Quick replies | /demo (book a 20-minute demo), /price (Basic $20, Pro $40 a month; a year for the price of ten months; 14 days free), /pay (FIB, FastPay, ZainCash, bank, cash), /start (sign-up link) |
| Catalogue | Two items: Basic, Pro, each with a screenshot from `../../marketing/screenshots/` |

## Social templates

Four templates, each in English, Sorani and Arabic. Sources are HTML in `src/`, rendered by `render.cjs` to `png/` (and `pdf/` for print):

1. **Figure post (1080 × 1080):** one hero figure on a double rule, a one-line
   claim, the fold at top-right, folio number bottom-start. E.g. "+$44.00 ·
   profit known at the counter".
2. **Quote / manifesto post (1080 × 1080):** one manifesto line on teal with ledger
   ruling, white type.
3. **Story (1080 × 1920):** screen recording area (phone frame) with a headline above
   and the call to action below ("Book a free demo · WhatsApp").
4. **Facebook cover (1640 × 624; safe area centre 1640 × 464):** tagline in two
   languages, ledger ruling, logo at the reading-start side.

Rules: Sorani posts are fully Sorani (one English line allowed only as a
signature); figures always Western digits; screenshots only from the demo agency.

## Business card (85 × 55 mm)

- **Front (Sorani side):** bilingual lockup, name, role, phone in Western digits,
  WhatsApp icon. Cloud ground, fold 6 mm.
- **Back (English side):** teal, symbol in reverse at 18 mm, "Every ticket, every
  dinar, in balance.", folioiraq.com.
- 400 gsm uncoated, matte; optional apricot foil on the fold only.

## Email signature

Name · role, phone, WhatsApp link, folioiraq.com; the symbol at 24 px; tagline in
the sender's language. No banners, no quotes, no social icons beyond WhatsApp.

## Partner badge

For partner accountants: the symbol plus "Folio partner accountant" ·
«ژمێریاری هاوبەشی فۆلیۆ» · «محاسب شريك لفوليو», in a 1-px border pill. Use on
their cards, office door and posts. Never larger than their own logo.

## The notebook (gift)

A5 hardbound notebook, teal cloth cover, symbol blind-debossed with the fold
printed in apricot, ledger-ruled pages with a margin rule, a ribbon bookmark.
First page: «بۆ تێبینییەکانت. ژمارەکانت لە فۆلیۆدان.» / "For your notes. Your
numbers live in Folio." A respectful nod to the daftar — given at the end of a
demo, not as bait before it.

## Roll-up banner and fair stand (850 × 2000 mm)

Top third: bilingual lockup and tagline. Middle: one giant money pair on a double
rule (`+$44.00 · +25,000 IQD`) and "Profit at the counter". Bottom: QR to a
WhatsApp chat, the phone number, "Book a free demo". Fold 72 mm top-right.

## Window sticker for customer agencies (optional, opt-in)

A small cling for the agency's door: «پسووڵەکانمان بە فۆلیۆ ڕێکخراون» / "Our books
are kept in Folio". Only for agencies who ask for it; it is their door.

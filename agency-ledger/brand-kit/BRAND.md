# Folio brand kit

Folio (فۆلیۆ · فوليو) is the account book built for Iraqi travel agencies. This kit holds everything needed to apply the brand: logos, app icons, fonts, colour and type tokens, and the rules below.

- **Brand book** (strategy, story, messaging, voice, identity, applications, launch, measurement): https://claude.ai/artifact/1CjVNw6PxjQ6gFzec8TtqV · source `brand-book.html`
- **Design system** with live components: https://claude.ai/artifact/2ec2mmFrb5hn68NpqjcPS8
- **Brand platform** in text, chapter by chapter: [`platform/`](platform/README.md)

## Contents

| Folder | What |
| --- | --- |
| `logo/svg/` | 36 outlined logo files: 9 lockups × 4 inks |
| `logo/png/` | Main lockups as 1200-px-wide PNGs |
| `app-icons/` | App icon 1024 / 512 / 192 / 180, maskable 512, favicon SVG / 32 / 16, avatar 800, splash 2732, plus SVG sources |
| `fonts/` | Manrope and Noto Kufi Arabic (variable TTF, OFL licence) |
| `tokens/tokens.css` | 85 CSS variables (`--folio-*`), light by default, dark under `[data-theme="dark"]` or `.dark` |
| `tokens/tokens.json` | The same tokens as data, with a usage note on each |
| `platform/` | The brand platform: 12 chapters, F·01 strategy to F·12 measurement |
| `icons/` | 16 service and money icons, 24-px grid, 1.75-px stroke, `currentColor` |
| `patterns/` | Ledger ruling and fold tessellation, light and dark |
| `applications/` | Social posts, story, Facebook cover, partner badge (EN · CKB · AR), A4 one-pager, business card, email signature, WhatsApp QR. Re-render with `node brand-kit/applications/render.cjs` |
| `brand-book.html` | The brand book page, published as the artifact above; open it next to these folders |

## Name

- Write **Folio** in English, **فۆلیۆ** in Sorani, **فوليو** in Arabic. The lowercase `folio` appears only inside the logo; never type the logo.
- Tagline: *Every ticket, every dinar, in balance.* · *هەموو بلیتێک، هەموو دینارێک، لە جێی خۆیدا.* · *كل تذكرة، كل دينار، في مكانه.*
- Descriptor: *Accounting for travel agencies* · *ژمێریاری بۆ نووسینگەکانی گەشت و گوزار* · *محاسبة لشركات السفر والسياحة*

## Logo

The symbol is an F whose top arm ends in a folded page corner. The fold is always apricot.

| Lockup | Use it for |
| --- | --- |
| `horizontal` | Default: app header, sign-in, website, email |
| `bilingual` (folio · فۆلیۆ) | KRI material, business cards, Sorani app header |
| `sorani-first`, `arabic-first` | Sorani or Arabic layouts; the symbol sits on the right |
| `stacked` | Square spaces, splash, social |
| `symbol` | Icons and small marks where the name is nearby |
| `wordmark-*` | Only where the symbol is already nearby |

- Inks: `positive` on white, cloud or mint · `reverse` on teal or deep · `black` / `white` for single colour (stamps, foil, knock-outs).
- Clear space is built into every file. Minimum: symbol 24 px, horizontal lockup 88 px wide.
- Never recolour the fold, mirror the symbol (also in RTL), stretch, rotate, outline, shadow, or put the logo on a busy photo.

## Colour

| Name | Hex | Role |
| --- | --- | --- |
| Folio Teal | `#0C5E57` | Brand, primary buttons, links, profit |
| Deep | `#0B2A27` | Text, dark panels |
| Apricot | `#F0956A` | The fold only, plus small highlights as a fill (never text on white) |
| Mint | `#DCEFE9` | Tints, selected rows, "paid" chips |
| Cloud | `#F5F7F6` | Page background |
| White | `#FFFFFF` | Cards, documents |
| Muted text | `#4E6461` | Labels, dates, secondary text |
| Border | `#D5DEDB` | Card edges |
| Input border | `#7D8F8B` | Inputs and checkboxes |

**Money states** always carry a word or a sign as well as the colour:

| State | Text | Background |
| --- | --- | --- |
| Profit / received | `#0C5E57` with `+` | — |
| To collect (customer owes) | `#A6532C` | `#FDECE3` |
| Overdue | `#B42318` + "Overdue / دواکەوتوو" | `#FDECEA` |
| Paid | `#0C5E57` + "Paid / دراوە" | `#DCEFE9` |

Dark theme values are in `tokens.css`. Printed documents always use the light values.

## Type

- **Manrope** for Latin text, UI and every number (tabular figures: `font-variant-numeric: tabular-nums`).
- **Noto Kufi Arabic** for Sorani and Arabic, including the فۆلیۆ / فوليو wordmarks; it has every Sorani letter (ۆ ێ ڵ ڕ ە). It runs large and wide: set it about 10% smaller than you would a naskh face (same pixel size as the Latin text), with 1.75–1.9 line height, no letter-spacing or uppercase.
- **Western digits (0–9)** for all money, dates, PNR and ticket numbers in every language. USD and IQD are shown side by side and never added or converted: `$412.00 · 150,000 IQD`.
- Inputs at 16 px on phones.
- Google Fonts: `https://fonts.googleapis.com/css2?family=Manrope:wght@500;600;700;800&family=Noto+Kufi+Arabic:wght@400;500;700&display=swap`

## Shape

- Radii: 8 px inputs, 14 px cards, 20 px sheets, pill buttons and chips.
- Flat: no gradients or glows; cards get a 1-px `#D5DEDB` border. Only sheets and menus get a shadow.
- **The folded corner:** once per screen or page, cut the top-right corner at 45° and lay an apricot triangle in it (24 px on screens, 72 px on posters, 14 mm on A4). It stays top-right in RTL.
- Icons: 24-px grid, 1.75-px stroke, round caps.

## Applying it to the app

1. App name: **Folio** (home screen label), with **فۆلیۆ** in Sorani.
2. App icon: `app-icons/folio-app-icon-1024.png` (iOS), `-512.png` (Android / Play), `-192.png`, `-512.png` and `-maskable-512.png` (PWA manifest), `-180.png` (Apple touch icon), `folio-favicon.svg` / `-32.png` (browser).
3. Splash: `app-icons/folio-splash-2732.png`, background `#0C5E57`.
4. Theme / status-bar colour: `#0C5E57`.
5. Primary colour: swap the current accent for Folio Teal `#0C5E57`. Use the money-state colours above for balances and chips.
6. Fonts: Manrope + Noto Kufi Arabic.
7. Header logo: `logo/svg/folio-horizontal-positive.svg` (English) or `folio-bilingual-positive.svg` / `folio-sorani-first-positive.svg` (Sorani). Use the `reverse` files on teal.
8. Invoices and statements belong to the agency: the agency's own name and logo lead. Folio supplies the layout and the folded corner, plus a small footer credit exactly as the app prints it ("Made with folioiraq.com" · «بە folioiraq.com دروستکراوە» · «صُنع بواسطة folioiraq.com»). Never show net price or profit on them.

## Still open

- Native-speaker review of the Sorani and Arabic lines, the Arabic tagline above all.
- Trademark and `.iq` domain checks for Folio; nothing is registered yet.
- Native-speaker review of every Sorani and Arabic line in `platform/` and `applications/`.
- Sorani and Arabic words for "Overdue" and "To collect" (not in the app yet).
- Vocabulary drift: the design-system artifact's voice page says "Sale / فرۆشتن"; the app says "Booking / حجز". Follow the app. "Invoice" in Sorani is «پسووڵە» everywhere since the owner's review in December 2026.
- Arabic descriptor: the site says «حسابات مكاتب السفر والسياحة», this file «محاسبة لشركات السفر والسياحة». Pick one.

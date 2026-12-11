# 08 · Visual identity system

The existing kit (`../BRAND.md`, `../tokens/`, `../logo/`) defines the logo,
colours, fonts and the folded corner. This chapter explains why they look the way
they do and adds the rest of the system: the grid behind the symbol, the graphic
devices, the type scale, icons, photography, charts, motion and layout in two
directions.

## Identity strategy

**Paper, numbers and one folded corner.** Folio should look like the best-kept
account book in the trade: white paper, dark green ink, ruled lines, figures in
neat columns, and a single warm corner folded down to mark the page. Calm enough
to sit on an invoice from any agency, distinctive enough to be known from across
the room by its fold.

Design principles:

1. **Numbers are the hero.** Big, tabular, with their currency. Pictures support.
2. **One fold per surface.** The apricot corner is the signature; scarcity keeps it
   strong.
3. **Flat and ruled.** No gradients, glows, glass or 3D. Lines and fills only.
4. **Two directions, one book.** Every layout works in RTL and LTR; only the symbol,
   the fold and the figures refuse to mirror.
5. **Printed first.** If it doesn't work on A4 in black and white, it doesn't work.

## The symbol

A capital **F** whose top arm ends in a page corner folded down. The F is for
Folio; the fold is the bookmark; the 45° cut is the page edge.

### Construction grid

The symbol is drawn on a grid of **u = 1/8 of the stem width** (3.75 units in the
master SVG, where the stem is 30).

| Part | Size (u) | Master units |
| --- | --- | --- |
| Stem | 8 × 32 | 30 × 120 |
| Top arm (incl. fold) | 23 long × 8 tall | 86.25 × 30 |
| Fold (right triangle, legs) | 8 × 8 | 30 × 30, right angle at bottom-left |
| 45° cut | 8 | from (56.25, 0) to (86.25, 30) |
| Gap below top arm | 5 | 18.75 |
| Middle arm | 10 beyond the stem × 7 tall | to x 67.5, y 48.75–75 |
| Overall | 23 × 32 | 86.25 × 120 |
| Clear space | 8 on every side (one stem width) | built into every file's viewBox |

The middle arm is 7u, not 8u: a deliberate optical thinning so the lower half
doesn't look heavier than the top. The fold's legs equal the stem width, which is
why the same 8u triangle can be reused as the folded corner on cards, invoices
and posters at any scale.

### Sizes

| Asset | Minimum on screen | Minimum in print |
| --- | --- | --- |
| Symbol | 24 px (favicon file only at 16 px) | 6 mm |
| Horizontal lockup | 88 px wide | 22 mm |
| Bilingual lockup | 140 px wide | 35 mm |
| Stacked lockup | 72 px wide | 18 mm |

### Lockup choice by context

| Context | Lockup | Ink |
| --- | --- | --- |
| English website, app header, email | horizontal | positive |
| Sorani app header, KRI print, business card | bilingual or sorani-first | positive |
| Arabic material in federal Iraq | arabic-first | positive |
| Splash, social avatar, stickers | stacked or symbol | reverse on teal |
| Single-colour jobs (stamp, foil, engraving) | any | black / white; the fold is cut free by a hairline gap |

### Misuse

Never: recolour the fold; mirror the symbol (also in RTL); rotate; stretch; outline;
add shadows, gradients or bevels; put the logo on a busy photo without a solid
panel; type the wordmark in a font; add a second apricot element beside it;
animate the F itself (only the fold may move); place it inside a circle or
rounded square except as the app icon.

## Colour

Folio is teal and white with one warm spot.

| Name | Hex | RGB | Lab (D65) | Role |
| --- | --- | --- | --- | --- |
| Folio Teal | `#0C5E57` | 12 94 87 | 36 / −24 / −3 | Brand, primary actions, links, profit |
| Deep | `#0B2A27` | 11 42 39 | 15 / −12 / −1 | Text, dark panels |
| Apricot | `#F0956A` | 240 149 106 | 70 / 30 / 37 | The fold; small highlight fills |
| Mint | `#DCEFE9` | 220 239 233 | 93 / −7 / 1 | Tints, selected rows, "paid" chips |
| Cloud | `#F5F7F6` | 245 247 246 | 97 / −1 / 0 | Page background |
| White | `#FFFFFF` | 255 255 255 | 100 / 0 / 0 | Cards, documents |
| Muted ink | `#4E6461` | 78 100 97 | 41 / −9 / −1 | Labels, dates |
| Apricot 700 | `#A6532C` | 166 83 44 | 45 / 31 / 38 | Readable apricot; "to collect" |
| Overdue | `#B42318` | 180 35 24 | 40 / 56 / 43 | Overdue only, always with the word |

For print, match the Lab values on press; choose and record a Pantone reference at
the first offset job. Digital printing from the hex values is fine for
short runs.

### Proportion

About **60%** white or cloud · **30%** teal or deep · **under 10%** mint ·
**one spot** of apricot. On dark surfaces invert: 60% deep, 30% teal, white text,
one apricot fold.

### Pairings (WCAG contrast, computed)

| Text on ground | Ratio | Use |
| --- | --- | --- |
| Deep on white | 15.28 : 1 | Body text |
| Deep on cloud | 14.20 : 1 | Body text |
| Teal on white | 7.62 : 1 | Links, headings, profit |
| Teal on mint | 6.38 : 1 | Paid chip |
| White on teal | 7.62 : 1 | Primary button, reverse panels |
| Mint on teal | 6.38 : 1 | Secondary text on teal |
| Muted ink on white | 6.33 : 1 | Labels, dates |
| Apricot 700 on white | 5.39 : 1 | Readable apricot |
| Apricot 700 on apricot 100 | 4.69 : 1 | "To collect" chip |
| Overdue on overdue-soft | 5.75 : 1 | "Overdue" chip |
| Apricot on deep | 6.70 : 1 | Apricot large text on dark (rare) |
| Apricot on teal | 3.34 : 1 | Shapes only (the fold), never text |
| Apricot on white | 2.28 : 1 | **Never text** |
| Input border `#7D8F8B` on white | 3.40 : 1 | Control edges (≥ 3:1) |

Dark theme (on `#15211F`): ink `#E6F0ED` 14.22 : 1 · muted `#9FB5AF` 7.64 : 1 ·
action `#5CC7B1` 8.08 : 1. Printed documents are always light.

### Money states (fixed)

| State | Text | Ground | Always with |
| --- | --- | --- | --- |
| Profit, received | teal `#0C5E57` | — | `+` sign or the word |
| To collect | `#A6532C` | `#FDECE3` | "To collect" · پارەی داواکراو · مبالغ للتحصيل |
| Overdue | `#B42318` | `#FDECEA` | "Overdue · 12 days" |
| Paid | teal `#0C5E57` | mint `#DCEFE9` | "Paid" · دراوە · مدفوع |
| Part paid | `#A6532C` | `#FDECE3` | "Part paid · $120.00 left" |

## Typography

| Script | Family | Weights used | Role |
| --- | --- | --- | --- |
| Latin and all figures | **Manrope** (variable, OFL) | 500, 600, 700, 800 | UI, display, every number |
| Sorani and Arabic | **Noto Kufi Arabic** (variable, OFL) | 400, 500, 700 | UI, display, the فۆلیۆ / فوليو wordmarks |

### Scale

Noto Kufi Arabic is wide and tall: set it at the same pixel size as the Latin
(slightly smaller at display sizes) with much more line height. Never letter-space
or "uppercase" Arabic script.

| Style | Manrope | Noto Kufi Arabic | Use |
| --- | --- | --- | --- |
| Display XL | 800 · 64/68 · −2% | 700 · 56/96 | Posters, hero |
| Display | 800 · 48/52 · −1.5% | 700 · 42/74 | Section openers, social |
| Headline | 800 · 32/38 · −1% | 700 · 28/50 | Page titles |
| Title | 700 · 22/28 | 700 · 20/36 | Card titles |
| Body L | 500 · 18/28 | 400 · 17/32 | Website body |
| Body | 500 · 16/24 | 400 · 15/28 | App body, inputs (16 px on phones) |
| Small | 500 · 14/20 | 400 · 13/24 | Secondary text |
| Label | 700 · 12/16 · +4% caps | 500 · 12/22 | Table heads, chips |
| Figure hero | 800 · 56/60 · tabular | — (figures are always Manrope) | Hero numbers |
| Code | 700 · 14/20 · +6% caps · tabular | — | PNR, IATA, B-numbers |

**Figures:** `font-variant-numeric: tabular-nums lining-nums` everywhere money
appears. Western digits (0–9) in every language. Align amount columns on the
decimal point; currency symbol before USD, ISO code after IQD.

## Graphic devices

Five devices, all from the account book. Use at most two per surface, and the
fold only once.

### 1 · The fold

A 45° cut at the top-right corner with a right triangle of apricot whose right
angle points down-left, exactly as on the symbol. Sizes: **24 px** on screen cards,
**72 px** on posters and social, **14 mm** on A4. Stays top-right in RTL. One per
surface. The triangle's legs equal ~0.348 of the card's top padding unit
(`--folio-fold-ratio`).

### 2 · The double rule

The bookkeeper's sign for a final total: a single rule above the sum, a double
rule below it. Folio uses the double rule under the one figure that matters on a
surface — today's profit on a post, the balance on a statement, the price on a
poster.

| Medium | Rule | Gap | Colour |
| --- | --- | --- | --- |
| Screen | 1 px + 1 px | 2 px | teal (or ink on documents) |
| A4 | 0.5 pt + 0.5 pt | 1.5 pt | ink |
| Poster / social | 1/40 of the figure's cap height each | 1/25 | teal or white on teal |

Never under text that is not a figure; never in apricot.

### 3 · Folio numbers

Every chapter, slide, post series and form gets a page number in the system's
own form: **F·01**, **F·02**. Manrope 700, tabular, +6% tracking, teal on light /
mint on dark, always LTR (in RTL layouts it sits at the reading-start side but its
characters stay Latin). Use it for series ("Agency maths · F·07"), brand book
chapters, and slide footers.

### 4 · Money pairs and route strings

Typography as graphics, taken from real data.

- **Money pair:** `$412.00 · 150,000 IQD` — two amounts, a middle dot, never a plus
  sign. Never broken across lines.
- **Route string:** `EBL → IST` — IATA codes in Code style with a true arrow
  (U+2192). Use the agencies' real airports (EBL Erbil, ISU Sulaymaniyah,
  BGW Baghdad, BSR Basra, NJF Najaf) and real destinations. In RTL text, isolate
  route strings and PNRs as LTR (`<bdi dir="ltr">`) so the arrow points the right
  way.

### 5 · Ledger ruling

Fine horizontal rules on the type's baseline grid with a single vertical margin
rule, like an account-book page. Teal at 8% on cloud, or `#0A4A45` on teal. Used as
a background for posters, slide masters, packaging and the notebook — never
behind figures that must be read, never with a second pattern.

**Fold tessellation** (alternative texture): the 8u fold triangle repeated on a
square grid at 45°, tonal only (teal 600 on teal 700, or mint on white at 50%).
Never in apricot — apricot appears once.

Assets: `../patterns/`.

## Iconography

- 24-px grid, 2 px padding, **1.75-px stroke**, round caps and joins, no fills;
  every icon is a single ink.
- Drawn in `ink` or `ink-muted`; teal when selected; never apricot.
- One family. No mixing with filled or third-party icon sets.
- Service icons are the core set; each maps to a booking type in the app:

| Service | Icon idea | File |
| --- | --- | --- |
| Flight ticket | Plane in plan view, nose up-right | `icon-flight.svg` |
| Ticket change | Ticket with a curved re-route arrow | `icon-ticket-change.svg` |
| Hotel | Bed | `icon-hotel.svg` |
| Visa | Passport page with a stamp circle | `icon-visa.svg` |
| Umrah & Hajj | Cube with a band (simple, respectful, no figures) | `icon-umrah.svg` |
| Package | Box with a tag | `icon-package.svg` |
| Transport | Bus front | `icon-transport.svg` |
| Insurance | Shield with a check | `icon-insurance.svg` |
| Other | Folded page | `icon-other.svg` |

Plus the money icons: cash, bank, wallet, exchange (two opposed arrows), reminder
(speech bubble with a clock), invoice (page with the fold), statement (page with
rules). Assets: `../icons/`.

## Photography

**Real Iraqi agency life, or nothing.** Folio's photographs are documentary,
daylight, eye-level and unposed.

| Shoot | Not |
| --- | --- |
| A counter in Erbil at 11:00, a printed invoice on it | Airplanes in the sky, globes, beaches |
| An agent's hands entering a booking on a phone | Passports with sunglasses and maps |
| An owner reading the home screen at closing | Models in suits pointing at charts |
| A statement handed across the counter | Stock "diverse team" in a glass office |
| The street outside an agency at dusk, its sign lit | Flags, landmarks as decoration |

- Natural light, warm but true colour; no teal filters or duotones over faces.
- Screens in photos show the demo agency ("Demo Travel & Tourism", Erbil) — never
  a real customer's data.
- Always ask permission; written releases for anyone recognisable; never photograph
  customers' documents or passports.
- Shot list for the first shoot: counter (wide), counter (hands, phone),
  printed invoice in Sorani, owner at closing, accountant with a statement, the
  agency sign, the WhatsApp reminder on a phone, a stack of receipts beside a closed
  daftar.

## Illustration

Folio does not use character illustration. When a diagram or spot image is needed
(onboarding, empty states, explainers), draw it from the system: pages, rules,
the fold, money pairs and route strings, in teal and mint, flat, on the 8u grid,
at 45° and 90° only.

## Charts and data

Charts follow the data-viz method used across the kit (one axis, fixed hue order,
legend plus direct labels, table view). Folio's parameters:

| Slot | Light (on white) | Dark (on `#15211F`) |
| --- | --- | --- |
| 1 · Teal | `#008C7C` | `#26AE9B` |
| 2 · Apricot | `#D9733F` | `#DD7840` |
| 3 · Indigo | `#4F5FB8` | `#7D8DE3` |
| 4 · Ochre | `#B08A1E` | `#B8932C` |
| 5 · Plum | `#A2508A` | `#C973B0` |

Validated (light / dark): every slot inside the lightness band and above the
chroma floor; worst adjacent colour-blind ΔE 8.3 / 12.5; worst adjacent
normal-vision ΔE 22.9 / 20.9; all ≥ 3:1 against the surface. For scatter or small
multiples where every pair can touch, use **slots 1–3 only** (all-pairs CVD ΔE 8.3 /
12.4). Past five series, fold into "Other" or facet.

- **Sequential** (magnitude, one currency): teal ramp `#EEF7F5 → #B7DDD3 → #4FA593 →
  #0C5E57 → #0B2A27`.
- **Diverging** (gain vs loss): `#A6532C` ↔ `#D5DEDB` (neutral) ↔ `#0C5E57`.
- **Status colours** (overdue, to collect, paid) are reserved for chips and text,
  never chart series.
- **Never put USD and IQD on one axis or in one stack.** Two currencies = two charts
  side by side (small multiples), each labelled with its currency.
- Values, labels and legends in ink colours, never in the series colour.

## Motion

| Element | Motion | Timing |
| --- | --- | --- |
| The fold | Folds down from flat (scaleY 0 → 1 from the cut edge) on first appearance of a card | 240 ms, ease-out `cubic-bezier(.2,.8,.2,1)` |
| Figures | Settle into place (fade + 4 px rise). **Never** count up or spin like a slot machine | 160 ms |
| Sheets | Slide from the reading-end edge | 280 ms ease-out |
| Saved | A teal tick draws in 1.75-px stroke | 300 ms |
| Splash / loading | The fold flaps once, then rests | 600 ms, once |

Respect `prefers-reduced-motion`: replace all with a 120-ms fade.

## Layout and grids

| Surface | Grid | Margins | Notes |
| --- | --- | --- | --- |
| Phone app | 4 columns, 16 px gutters | 16 px | Touch targets ≥ 44 px |
| Desktop app | 12 columns, 24 px gutters | 32 px | Max content width 1200 px |
| Website | 12 columns | 24–64 px fluid | Section rhythm 96 px |
| A4 documents | 12 columns, 4 mm gutters | 16 mm | Fold 14 mm at top-right |
| Social 1080 × 1080 | 6 × 6 modules of 160 px | 80 px | Fold 72 px |
| Story 1080 × 1920 | 6 columns | 80 px sides, 240 px top/bottom safe | |

Spacing is on a 4-px scale (`--folio-space-*`). Radii: 8 px inputs, 14 px cards,
20 px sheets, pill buttons and chips.

### Right-to-left

| Mirrors in RTL | Never mirrors |
| --- | --- |
| Layout, navigation, reading order, chevrons, progress, sheet direction | The symbol and wordmarks |
| Alignment of text and labels | The fold (always top-right) |
| Icon with direction (back arrow, send) | Figures, money pairs, dates in digits |
| | Route strings and PNRs (isolate as LTR) |
| | Charts' time axis (time runs left to right in every language) |

## Accessibility

- Every text pairing ≥ 4.5 : 1 (table above); controls and focus rings ≥ 3 : 1.
- Status always carries a word or sign, so it reads in black-and-white print and
  for colour-blind users.
- Inputs 16 px on phones; touch targets 44 px.
- Charts have a table view and direct labels.
- Motion respects reduced-motion settings.

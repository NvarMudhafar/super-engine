# Marketing screenshots

Clean pictures of Folio for posts and the website, all from the demo agency
("Demo Travel & Tourism", Erbil). The demo has no phone numbers or emails, so
nothing on screen could be a real person's.

| Folder | What |
|---|---|
| `screenshots/desktop/en`, `ckb` | The website at 1440 × 900 (2880 × 1800 pixels), English and Kurdish |
| `screenshots/desktop/en-dark`, `ckb-dark` | Home, a booking and a dinar payment in dark mode |
| `screenshots/iphone/en`, `ckb` | The iPhone app on an iPhone 16 Pro, English and Kurdish |
| `screenshots/iphone/en-dark`, `ckb-dark` | The same three screens in dark mode |

Each folder has the same pictures, numbered in the same order:

| File | Shows |
|---|---|
| `00-sign-in` | Sign in (iPhone) |
| `01-home` | The home screen: this month's sales, profit, who owes you, cash |
| `02-bookings` | The bookings list |
| `03-booking-part-paid` | A flight booking, half paid |
| `04-new-booking` | A new flight booking being entered, profit worked out as you type |
| `05-customer-paid-in-dinars` | A dollar ticket paid in dinars: 1,173,840 IQD pays off $804.00 |
| `06-customers` | Customers and what each owes |
| `07-money` / `08-cash-and-bank` | Cash boxes and the latest money in and out |
| `07-profit-report` / `08-profit-report` | Last month's profit, and profit by service |
| `09-invoice` | A printed invoice with the folded corner (website) |

## Taking them again

After a screen changes:

- **iPhone:** GitHub → Actions → **Folio iPhone screenshots** → Run workflow.
  It builds the app, takes the pictures in the iOS Simulator
  (`ios/screenshots.sh`) and commits them here.
- **Website:** see the top of `desktop-screenshots.cjs` (needs Playwright).

Both start from `scripts/marketing-demo.ts`: the demo agency on a paid plan
(no trial banner or prices), with this month's office expenses dated at the
month's end and three bookings made today.

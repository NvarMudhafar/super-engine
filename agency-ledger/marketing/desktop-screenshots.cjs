// Desktop screenshots of the Folio website for marketing, from the demo
// agency, in English and Kurdish, light and dark. Needs Playwright
// (npm install --no-save playwright && npx playwright install chromium).
//
//   npm run build
//   DATABASE_FILE=/tmp/marketing.db node scripts/marketing-demo.ts      # prints the booking ids
//   DATABASE_FILE=/tmp/marketing.db PORT=3100 node server/index.ts &
//   BOOKING=61 UNPAID=101 INVOICE=99 node marketing/desktop-screenshots.cjs
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const BASE = process.env.BASE || 'http://127.0.0.1:3100';
const OUT = process.env.OUT || path.join(__dirname, 'screenshots', 'desktop');
const ONLY = process.argv[2];
const need = (name) => process.env[name] || (console.error(`Set ${name} (see the top of this file).`), process.exit(1));
const BOOKING = need('BOOKING');
const UNPAID = need('UNPAID');
const INVOICE = need('INVOICE');

async function signedIn(browser, lang, scheme) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: scheme, locale: 'en-GB' });
  await ctx.addInitScript((l) => localStorage.setItem('agency-ledger:lang', l), lang);
  const r = await ctx.request.post(`${BASE}/api/auth/login`, { data: { email: 'demo@agencyledger.test', password: 'demo-password' } });
  if (!r.ok()) throw new Error('login ' + r.status());
  return ctx;
}

async function settle(page) {
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
}

function lastMonth() {
  const now = new Date();
  const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const last = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0));
  return { from: first.toISOString().slice(0, 10), to: last.toISOString().slice(0, 10) };
}

const shots = [
  { name: '01-home', url: '/' },
  { name: '02-bookings', url: '/bookings' },
  { name: '03-booking-part-paid', url: `/bookings/${BOOKING}` },
  {
    name: '04-new-booking',
    url: '/bookings/new?service=flight',
    viewport: { width: 1440, height: 1240 },
    async act(page) {
      await page.fill('#bf-customer', 'Hawre');
      await page.click('[role=option]:has-text("Hawre Abdullah")');
      await page.fill('#bf-desc', 'EBL → IST → EBL, Turkish Airlines');
      await page.fill('#bf-pax', 'Hawre Abdullah\nShno Abdullah');
      await page.fill('#bf-ref', 'K7PQ2M');
      await page.fill('#bf-travel', '2026-12-20');
      await page.fill('#bf-return', '2026-12-27');
      await page.fill('#bf-price', '900');
      await page.fill('#bf-cost', '790');
      await page.fill('#bf-supplier', 'Erbil');
      await page.click('[role=option]:has-text("Erbil Ticketing Center")');
      await page.mouse.click(1300, 1200);
      await page.evaluate(() => window.scrollTo(0, 0));
    },
  },
  {
    name: '05-customer-paid-in-dinars',
    url: `/bookings/${UNPAID}`,
    async act(page) {
      await page.locator('main button.btn.primary, .page button.btn.primary').first().click();
      await page.waitForSelector('#v-acct');
      await page.waitForTimeout(500);
      const value = await page.$eval('#v-acct', (s) => [...s.options].find((o) => o.text.includes('(IQD)'))?.value);
      await page.selectOption('#v-acct', value);
      await page.fill('#v-amount', '1,173,840');
      await page.locator('#v-amount').blur();
    },
  },
  { name: '06-customers', url: '/customers' },
  { name: '07-profit-report', url: `/reports?from=${lastMonth().from}&to=${lastMonth().to}` },
  { name: '08-cash-and-bank', url: '/cash' },
  { name: '09-invoice', url: `/print/booking/${INVOICE}`, viewport: { width: 1100, height: 780 } },
];

(async () => {
  const browser = await chromium.launch({ args: ['--lang=en-GB'] });
  for (const lang of ['en', 'ckb']) {
    for (const scheme of ['light', 'dark']) {
      const ctx = await signedIn(browser, lang, scheme);
      for (const s of shots) {
        // Dark mode: the home screen and a booking are enough; documents always print light.
        if (scheme === 'dark' && !['01-home', '03-booking-part-paid', '05-customer-paid-in-dinars'].includes(s.name)) continue;
        if (ONLY && s.name !== ONLY) continue;
        const page = await ctx.newPage();
        if (s.viewport) await page.setViewportSize(s.viewport);
        await page.goto(BASE + s.url);
        await settle(page);
        if (s.act) {
          await s.act(page);
          await settle(page);
        }
        const dir = path.join(OUT, lang + (scheme === 'dark' ? '-dark' : ''));
        fs.mkdirSync(dir, { recursive: true });
        const file = path.join(dir, `${s.name}.png`);
        await page.screenshot({ path: file });
        console.log(file);
        await page.close();
      }
      await ctx.close();
    }
  }
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

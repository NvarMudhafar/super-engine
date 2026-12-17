import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { COPIED, PRICES, TRIAL_DAYS, siteFiles } from '../scripts/site.ts';

const root = join(import.meta.dirname, '..');
const site = (p: string) => join(root, 'site', p);
const PAGES = ['index.html', 'ckb/index.html', 'ar/index.html', '404.html'];

test('site/ is what scripts/site.ts makes', () => {
  for (const [path, text] of Object.entries(siteFiles())) {
    assert.equal(readFileSync(site(path), 'utf8'), text, `site/${path} is out of date: run npm run site`);
  }
  for (const [path, src] of Object.entries(COPIED)) {
    assert.ok(readFileSync(site(path)).equals(readFileSync(join(root, src))), `site/${path} differs from ${src}: run npm run site`);
  }
  // The link preview: a 1200×630 PNG (width and height are bytes 16–23 of the header).
  const png = readFileSync(site('og.png'));
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);
});

test('the prices and the free trial are the app’s', () => {
  const app = readFileSync(join(root, 'server/app.ts'), 'utf8');
  const setup = readFileSync(join(root, 'deploy/setup-server.sh'), 'utf8');
  const both = (name: string, value: number) => {
    assert.match(app, new RegExp(`env\\.${name} \\|\\| ${value}\\)`), `server/app.ts default for ${name}`);
    assert.match(setup, new RegExp(`^${name}=${value}$`, 'm'), `deploy/setup-server.sh value for ${name}`);
  };
  both('PRICE_USD', PRICES.basic);
  both('PRO_PRICE_USD', PRICES.pro);
  both('TRIAL_DAYS', TRIAL_DAYS);
  for (const page of ['index.html', 'ckb/index.html', 'ar/index.html']) {
    const html = readFileSync(site(page), 'utf8');
    assert.ok(html.includes(`$${PRICES.basic}`) && html.includes(`$${PRICES.pro}`), page);
  }
});

test('nothing left from the mock-up: placeholders, the sample domain', () => {
  for (const page of PAGES) {
    const html = readFileSync(site(page), 'utf8');
    assert.doesNotMatch(html, /\[[A-Z][A-Z ]{2,}\]/, `${page} has a placeholder`);
    assert.doesNotMatch(html, /folio\.iq\b/, `${page} names the sample domain`);
  }
});

test('every link on the site goes somewhere', () => {
  for (const page of PAGES) {
    const html = readFileSync(site(page), 'utf8');
    const ids = new Set([...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
    for (const [, url] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
      if (url.startsWith('#')) assert.ok(ids.has(url.slice(1)), `${page}: no #${url.slice(1)} on the page`);
      else if (url.startsWith('/')) {
        const path = url.split('?')[0];
        const file = site(path.endsWith('/') ? `${path}index.html` : path);
        assert.ok(existsSync(file) && statSync(file).isFile(), `${page}: ${url} is not in site/`);
      } else assert.match(url, /^(https:\/\/(folioiraq\.com|app\.folioiraq\.com|wa\.me)\/|mailto:|tel:)/, `${page}: unexpected link ${url}`);
    }
  }
});

test('the English, Kurdish and Arabic pages have the same sections', () => {
  const shape = (page: string) => {
    const html = readFileSync(site(page), 'utf8');
    return {
      ids: [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]),
      tiles: html.split('class="tile"').length,
      steps: html.split('class="num"').length,
      plans: html.split('<li>').length,
    };
  };
  // Kurdish and Arabic share the classic design; English has the new one, with the same sections.
  assert.deepEqual(shape('ar/index.html'), shape('ckb/index.html'));
  assert.deepEqual(shape('index.html').ids, shape('ckb/index.html').ids);
  assert.equal(shape('index.html').tiles, shape('ckb/index.html').tiles);
  assert.equal(shape('index.html').steps, shape('ckb/index.html').steps);
  const ckb = readFileSync(site('ckb/index.html'), 'utf8');
  assert.match(ckb, /<html lang="ckb" dir="rtl">/);
  assert.match(ckb, /app\.folioiraq\.com\/signup\?lang=ckb/, 'the Kurdish page opens the app in Kurdish');
  const ar = readFileSync(site('ar/index.html'), 'utf8');
  assert.match(ar, /<html lang="ar" dir="rtl">/);
  assert.match(ar, /app\.folioiraq\.com\/signup\?lang=ar/, 'the Arabic page opens the app in Arabic');
  // (Except the language switch's own "کوردی".)
  assert.doesNotMatch(ar.replace(/<a [^>]*lang="ckb"[^>]*>[^<]*<\/a>/g, ''), /[ەۆێڕڵڤگچپژیک]/, 'no Kurdish letters on the Arabic page');
});

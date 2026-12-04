/**
 * Turns an in-browser build into one self-contained page fragment for
 * publishing (the host adds <!doctype>, <head> and <body>), plus a full test
 * page with a strict Content-Security-Policy that mimics the host's.
 *
 *   npm run build:demo     (node scripts/build-demo.mjs)
 *   npm run build:office   (node scripts/build-demo.mjs office)
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const office = process.argv[2] === 'office';
const dist = join(import.meta.dirname, '..', office ? 'dist-office' : 'dist-demo');
const outName = office ? 'agency-ledger.html' : 'agency-ledger-demo.html';
const head = office
  ? `<title>Folio</title>
<meta name="description" content="Folio: accounting for a travel agency in the Kurdistan Region.">`
  : `<title>Folio Demo</title>
<meta name="description" content="A working demo of Folio, accounting for travel agencies in the Kurdistan Region.">`;
const assets = readdirSync(join(dist, 'assets'));
const read = (ext) => {
  const f = assets.find((a) => a.endsWith(ext));
  if (!f) throw new Error(`No ${ext} in dist-demo/assets — run vite build first.`);
  return readFileSync(join(dist, 'assets', f), 'utf8');
};

let css = read('.css');
// The host sets data-theme="light" | "dark" when the viewer picks a theme, and
// nothing for "system". The Folio tokens already follow both (web/brand/theme.css).
if (!css.includes('data-theme=dark')) throw new Error('Dark theme for data-theme="dark" missing from the CSS.');
// Fonts and logos must be inline: the page may load nothing but the database engine.
if (/url\((?!["']?data:)/.test(css)) throw new Error('The CSS points at a file; raise assetsInlineLimit.');

const js = read('.js').replace(/<\/script/gi, '<\\/script');
css = css.replace(/<\/style/gi, '<\\/style');

const SQLJS = 'https://cdn.jsdelivr.net/npm/sql.js@1.13.0/dist/sql-asm.js';
const fragment = `${head}
<style>
${css}
</style>
<div id="root"></div>
<script src="${SQLJS}"></script>
<script type="module">
${js}
</script>
`;
writeFileSync(join(dist, outName), fragment);

const csp = `default-src 'none'; script-src 'unsafe-inline' https://cdn.jsdelivr.net; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'`;
writeFileSync(
  join(dist, 'test.html'),
  `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta http-equiv="Content-Security-Policy" content="${csp}"></head><body>${fragment}</body></html>`,
);
const kb = (s) => `${(s.length / 1024).toFixed(0)} kB`;
console.log(`${office ? 'dist-office' : 'dist-demo'}/${outName}  css ${kb(css)} · js ${kb(js)} · total ${kb(fragment)}`);

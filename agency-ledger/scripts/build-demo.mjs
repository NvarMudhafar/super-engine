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
  ? `<title>Agency Ledger</title>
<meta name="description" content="Agency Ledger: accounting for a travel agency in the Kurdistan Region.">`
  : `<title>Agency Ledger Demo</title>
<meta name="description" content="A working demo of Agency Ledger, accounting for travel agencies in the Kurdistan Region.">`;
const assets = readdirSync(join(dist, 'assets'));
const read = (ext) => {
  const f = assets.find((a) => a.endsWith(ext));
  if (!f) throw new Error(`No ${ext} in dist-demo/assets — run vite build first.`);
  return readFileSync(join(dist, 'assets', f), 'utf8');
};

let css = read('.css');
// The host sets data-theme="light" | "dark" when the viewer picks a theme, and
// nothing for "system". Dark tokens must follow both.
const dark = /@media \(prefers-color-scheme: ?dark\)\s*\{\s*:root\s*\{([^}]*)\}/.exec(css);
if (!dark) throw new Error('Dark-mode token block not found in the CSS.');
css = css.replace(dark[0], `@media (prefers-color-scheme:dark){:root:not([data-theme=light]){${dark[1]}}`);
css += `:root[data-theme=dark]{${dark[1]}}`;

const js = read('.js').replace(/<\/script/gi, '<\\/script');
css = css.replace(/<\/style/gi, '<\\/style');

const SQLJS = 'https://cdn.jsdelivr.net/npm/sql.js@1.13.0/dist/sql-asm.js';
// The installed app ships its own Kurdish font (web/fonts.css); the demo page
// takes the same typeface from Google Fonts rather than embedding 170 kB.
const FONT = 'https://fonts.googleapis.com/css2?family=Noto+Sans+Arabic:wght@400..700&display=swap';
const fragment = `${head}
<link rel="stylesheet" href="${FONT}">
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

const csp = `default-src 'none'; script-src 'unsafe-inline' https://cdn.jsdelivr.net; style-src 'unsafe-inline' https://fonts.googleapis.com; img-src data:; font-src https://fonts.gstatic.com; connect-src 'none'`;
writeFileSync(
  join(dist, 'test.html'),
  `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta http-equiv="Content-Security-Policy" content="${csp}"></head><body>${fragment}</body></html>`,
);
const kb = (s) => `${(s.length / 1024).toFixed(0)} kB`;
console.log(`${office ? 'dist-office' : 'dist-demo'}/${outName}  css ${kb(css)} · js ${kb(js)} · total ${kb(fragment)}`);

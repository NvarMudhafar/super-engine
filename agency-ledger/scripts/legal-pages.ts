/**
 * Folio's Terms of Service and Privacy Policy as web pages, from the texts in
 * legal/terms.md and legal/privacy.md:
 *
 *   npm run legal      → public/terms/index.html and public/privacy/index.html
 *
 * The server serves them at /terms and /privacy. Edit the .md files, never the
 * HTML; test/legal.test.ts fails while the two disagree.
 *
 * The pages stand on their own (no app code), so they open for anyone, signed
 * in or not, and from the App Store listing. Folio's font is served beside
 * them, as the site's content security policy allows only its own files.
 */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');

export const LEGAL_PAGES = [
  { source: 'legal/terms.md', out: 'public/terms/index.html', path: '/terms' },
  { source: 'legal/privacy.md', out: 'public/privacy/index.html', path: '/privacy' },
];

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Bold, and the contact details and the other document as links. */
function inline(text: string): string {
  return esc(text)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/folioiqapp@gmail\.com/g, '<a href="mailto:folioiqapp@gmail.com">folioiqapp@gmail.com</a>')
    .replace(/\+964 771 771 9191/g, '<a href="https://wa.me/9647717719191">+964&nbsp;771&nbsp;771&nbsp;9191</a>')
    .replace(/the Privacy Policy/g, 'the <a href="/privacy">Privacy Policy</a>')
    .replace(/(\d+) (days|months)\b/g, '$1&nbsp;$2');
}

/** The small Markdown these texts use: headings, paragraphs, lists, tables, bold. */
export function renderMarkdown(md: string): { title: string; updated: string; body: string } {
  let title = '';
  let updated = '';
  const out: string[] = [];
  for (const block of md.trim().split(/\n\s*\n/)) {
    const lines = block.split('\n');
    if (block.startsWith('# ')) title = block.slice(2).trim();
    else if (block.startsWith('Last updated:')) updated = block.trim();
    else if (block.startsWith('## ')) {
      const text = block.slice(3).trim();
      const n = /^(\d+)\./.exec(text)?.[1];
      out.push(`<h2${n ? ` id="s${n}"` : ''}>${inline(text)}</h2>`);
    } else if (lines.every((l) => l.startsWith('- '))) {
      out.push(`<ul>${lines.map((l) => `<li>${inline(l.slice(2))}</li>`).join('')}</ul>`);
    } else if (lines.every((l) => l.startsWith('|'))) {
      const cells = (l: string) => l.replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const [head, , ...rows] = lines;
      const names = cells(head);
      // data-label: on a phone each row becomes a small card, its cells labelled.
      out.push(
        `<table><thead><tr>${names.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead>` +
          `<tbody>${rows.map((r) => `<tr>${cells(r).map((c, i) => `<td data-label="${esc(names[i])}">${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`,
      );
    } else {
      out.push(`<p>${inline(lines.join(' '))}</p>`);
    }
  }
  return { title, updated, body: out.join('\n') };
}

const logo = (ink: 'positive' | 'reverse') =>
  readFileSync(join(root, 'brand-kit/logo/svg', `folio-horizontal-${ink}.svg`), 'utf8')
    .replace(/<\?xml[^>]*>\s*/, '')
    .replace('<svg ', `<svg class="logo ${ink}" aria-hidden="true" `)
    .replace(/<title>[^<]*<\/title>/, '');

const STYLE = `
@font-face{font-family:Manrope;src:url('/legal/manrope.woff2') format('woff2');font-weight:200 800;font-display:swap}
:root{color-scheme:light dark;--bg:#F5F7F6;--sheet:#FFFFFF;--ink:#0B2A27;--muted:#4E6461;--line:#E6ECEA;--border:#D5DEDB;--link:#0C5E57;--tint:#EEF7F5}
@media (prefers-color-scheme:dark){:root{--bg:#0E1312;--sheet:#151B1A;--ink:#E6F0ED;--muted:#9DAEAA;--line:#222B29;--border:#2C3735;--link:#86D8C6;--tint:#1C2523}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 Manrope,"Helvetica Neue",Arial,sans-serif;font-variant-numeric:tabular-nums}
.wrap{max-width:820px;margin:0 auto;padding:28px max(4vw,16px) 48px}
header{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:20px}
.logo{height:34px;width:auto;display:block}
.logo.reverse{display:none}
@media (prefers-color-scheme:dark){.logo.positive{display:none}.logo.reverse{display:block}}
header nav a{margin-left:16px}
a{color:var(--link);text-underline-offset:2px}
.sheet{position:relative;background:var(--sheet);border:1px solid var(--border);border-radius:20px;padding:clamp(22px,5vw,48px);clip-path:polygon(0 0,calc(100% - 28px) 0,100% 28px,100% 100%,0 100%)}
.fold{position:absolute;top:0;right:0;width:28px;height:28px}
h1{font-size:clamp(30px,5vw,40px);line-height:1.1;letter-spacing:-.02em;margin:0;font-weight:800}
.updated{color:var(--muted);margin:8px 0 28px;font-size:15px}
h2{font-size:19px;line-height:1.3;margin:32px 0 8px;font-weight:700;scroll-margin-top:16px}
p,li{max-width:68ch}
ul{padding-left:1.2em;margin:8px 0}
li{margin:6px 0}
table{border-collapse:collapse;width:100%;font-size:15px;margin:12px 0}
th,td{text-align:left;vertical-align:top;padding:10px 12px;border-bottom:1px solid var(--line)}
th{background:var(--tint);font-weight:700}
@media (max-width:600px){
thead{display:none}
table,tbody,tr,td{display:block}
tr{border:1px solid var(--line);border-radius:12px;padding:6px 14px;margin:10px 0}
td{border:0;padding:6px 0}
td::before{content:attr(data-label);display:block;color:var(--muted);font-size:13px;font-weight:700}
}
footer{color:var(--muted);font-size:14px;margin-top:24px;display:flex;flex-wrap:wrap;gap:6px 18px}
`;

export function pageHtml(md: string, path: string): string {
  const { title, updated, body } = renderMarkdown(md);
  const other = path === '/terms' ? { href: '/privacy', label: 'Privacy Policy' } : { href: '/terms', label: 'Terms of Service' };
  return `<!doctype html>
<!-- Written by scripts/legal-pages.ts from legal/*.md: edit those, then npm run legal. -->
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Folio</title>
<meta name="description" content="${esc(title)} for Folio, accounting software for travel agencies.">
<link rel="icon" href="/icons/folio-favicon.svg" type="image/svg+xml">
<style>${STYLE}</style>
</head>
<body>
<div class="wrap">
<header><a href="/" aria-label="Folio">${logo('positive')}${logo('reverse')}</a><nav><a href="${other.href}">${other.label}</a></nav></header>
<main class="sheet">
<svg class="fold" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0L1 1H0z" fill="#F0956A"/></svg>
<h1>${esc(title)}</h1>
<p class="updated">${esc(updated)}</p>
${body}
</main>
<footer><a href="/terms">Terms of Service</a><a href="/privacy">Privacy Policy</a><a href="/">Open Folio</a><span>Nvar Karim · folioiqapp@gmail.com</span></footer>
</div>
</body>
</html>
`;
}

export function legalPages(): { out: string; html: string }[] {
  return LEGAL_PAGES.map((p) => ({ out: p.out, html: pageHtml(readFileSync(join(root, p.source), 'utf8'), p.path) }));
}

if (import.meta.main) {
  for (const { out, html } of legalPages()) {
    mkdirSync(join(root, out, '..'), { recursive: true });
    writeFileSync(join(root, out), html);
    console.log(`Wrote ${out}`);
  }
  mkdirSync(join(root, 'public/legal'), { recursive: true });
  copyFileSync(join(root, 'web/brand/fonts/manrope-variable.woff2'), join(root, 'public/legal/manrope.woff2'));
  console.log('Copied the Manrope font to public/legal/');
}

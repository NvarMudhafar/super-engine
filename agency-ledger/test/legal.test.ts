import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { legalPages, renderMarkdown } from '../scripts/legal-pages.ts';

const root = join(import.meta.dirname, '..');

test('the published terms and privacy pages match legal/*.md', () => {
  for (const { out, html } of legalPages()) {
    assert.equal(readFileSync(join(root, out), 'utf8'), html, `${out} is out of date: run npm run legal`);
  }
  assert.ok(existsSync(join(root, 'public/legal/manrope.woff2')), 'the pages need their font: run npm run legal');
});

test('the legal texts are final: no placeholders or notes left in', () => {
  for (const file of ['legal/terms.md', 'legal/privacy.md']) {
    const md = readFileSync(join(root, file), 'utf8');
    assert.doesNotMatch(md, /\[(Operator|address|email|number|date|city|Lawyer|Decide)[^\]]*\]/, `${file} still has a placeholder`);
    assert.match(md, /^Last updated: \d{1,2} \w+ \d{4}$/m);
  }
});

test('markdown to HTML: escaping, lists, tables and links', () => {
  const { title, body } = renderMarkdown('# T\n\nLast updated: 1 May 2027\n\n## 2. A <b>\n\n- one **two**\n- three\n\n| A | B |\n| --- | --- |\n| x & y | the Privacy Policy |\n\nMail folioiqapp@gmail.com.');
  assert.equal(title, 'T');
  assert.match(body, /<h2 id="s2">2\. A &lt;b&gt;<\/h2>/);
  assert.match(body, /<li>one <strong>two<\/strong><\/li><li>three<\/li>/);
  assert.match(body, /<td data-label="A">x &amp; y<\/td><td data-label="B">the <a href="\/privacy">Privacy Policy<\/a><\/td>/);
  assert.match(body, /<a href="mailto:folioiqapp@gmail.com">/);
});

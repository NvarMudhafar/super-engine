/**
 * The Folio brand is applied from the kit's own files. These checks keep the
 * app's copies in line with the kit and catch the old name coming back.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

/** "--folio-x: value;" lines of the first block opened by `selector`. */
function block(css: string, selector: string): Map<string, string> {
  const start = css.indexOf(selector);
  assert.ok(start >= 0, `${selector} not found`);
  const open = css.indexOf('{', start);
  const body = css.slice(open + 1, css.indexOf('}', open));
  return new Map([...body.matchAll(/(--folio-[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

const kit = read('brand-kit/tokens/tokens.css');
const theme = read('web/brand/theme.css');

test('the dark theme is the same for the device setting and a host page, and replaces all of the kit’s dark values', () => {
  const system = block(theme, ":root:not([data-theme='light'])");
  const host = block(theme, ":root[data-theme='dark']");
  assert.deepEqual(host, system);
  // The kit's green-tinted dark values must not show through anywhere.
  assert.deepEqual([...system.keys()].sort(), [...block(kit, '[data-theme="dark"], .dark').keys()].sort());
  // Only the surfaces, lines and muted text are the app's own (less green
  // than the kit's); every other colour is one of the kit's.
  const OWN = new Set(['--folio-surface', '--folio-surface-raised', '--folio-surface-tint', '--folio-ink-muted', '--folio-line', '--folio-border', '--folio-control']);
  const kitHexes = new Set([...kit.matchAll(/#[0-9A-F]{6}/gi)].map((m) => m[0].toUpperCase()));
  for (const [name, value] of system) {
    if (OWN.has(name)) continue;
    for (const hex of value.match(/#[0-9A-F]{6}/gi) ?? []) assert.ok(kitHexes.has(hex.toUpperCase()), `${name} ${hex} is not a brand colour`);
  }
  // Money states read the same as the kit's dark theme.
  const kitDark = block(kit, '[data-theme="dark"], .dark');
  for (const k of ['--folio-profit', '--folio-collect', '--folio-collect-soft', '--folio-overdue', '--folio-overdue-soft', '--folio-paid', '--folio-paid-soft', '--folio-focus']) {
    assert.equal(system.get(k), kitDark.get(k), k);
  }
});

test('documents stay light: .folio-light repeats the kit’s light values', () => {
  const kitLight = block(kit, ':root');
  const ours = block(theme, '.folio-light');
  for (const [name, value] of ours) assert.equal(value, kitLight.get(name), name);
  // Every value the dark theme changes is put back.
  assert.deepEqual([...ours.keys()].sort(), [...block(kit, '[data-theme="dark"], .dark').keys()].sort());
});

test('the app takes its colours from the kit', () => {
  const css = read('web/styles.css');
  assert.match(css, /@import '\.\/brand\/theme\.css'/);
  assert.match(theme, /@import '\.\.\/\.\.\/brand-kit\/tokens\/tokens\.css'/);
  assert.match(kit, /--folio-teal: #0C5E57;/);
  assert.match(css, /--accent: var\(--folio-action\)/);
});

test('icons, manifest and page heads point at files that exist', () => {
  const manifest = JSON.parse(read('public/manifest.webmanifest'));
  assert.equal(manifest.name, 'Folio');
  assert.equal(manifest.theme_color, '#0C5E57');
  const html = read('index.html');
  const refs = [...manifest.icons.map((i: { src: string }) => i.src), ...[...html.matchAll(/href="(\/[^"]+)"/g)].map((m) => m[1])];
  for (const ref of refs) assert.ok(existsSync(join(root, 'public', ref)), `missing public${ref}`);
  assert.match(html, /<title>Folio<\/title>/);
  assert.match(html, /name="theme-color" content="#0C5E57"/);
  // The app icons are the kit's, byte for byte.
  for (const f of readdirSync(join(root, 'public/icons'))) {
    assert.deepEqual(readFileSync(join(root, 'public/icons', f)), readFileSync(join(root, 'brand-kit/app-icons', f)), f);
  }
});

test('nothing users see still says Agency Ledger', () => {
  const files = ['index.html', 'office.html', 'demo.html', 'scripts/build-demo.mjs', 'server/app.ts', 'web/lib/ckb.ts'];
  const walk = (dir: string): string[] =>
    readdirSync(join(root, dir), { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : [],
    );
  for (const f of [...files, ...walk('web')]) assert.doesNotMatch(read(f), /Agency Ledger|TravelOS|Geshtyar/, f);
});

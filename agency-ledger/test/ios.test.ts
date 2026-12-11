import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { IOS_STRINGS, IOS_STRINGS_AR, iosStrings, iosStringsArabic } from '../scripts/export-ios-strings.ts';

test('the iPhone app uses the same Kurdish dictionary as the website', () => {
  assert.equal(readFileSync(IOS_STRINGS, 'utf8'), iosStrings(), 'web/lib/ckb.ts changed: run npm run ios:strings');
  assert.equal(readFileSync(IOS_STRINGS_AR, 'utf8'), iosStringsArabic(), 'web/lib/ar.ts changed: run npm run ios:strings');
});

test('the iPhone app has what the App Store asks for', () => {
  const ios = (path: string) => readFileSync(new URL(`../ios/${path}`, import.meta.url), 'utf8');
  const project = ios('project.yml');
  // One bundle ID everywhere: the project, the screenshots, the server's push topic.
  const bundle = /PRODUCT_BUNDLE_IDENTIFIER: (\S+)/.exec(project)?.[1];
  assert.equal(bundle, 'com.folioiraq.app');
  assert.match(ios('screenshots.sh'), new RegExp(`BUNDLE=${bundle!.replace(/\./g, '\\.')}\\n`));
  assert.match(readFileSync(new URL('../server/push.ts', import.meta.url), 'utf8'), new RegExp(`'${bundle!.replace(/\./g, '\\.')}'`));
  // The languages the store lists, each with its own permission wording.
  assert.match(project, /CFBundleLocalizations: \[en, ckb, ar\]/);
  for (const lang of ['en', 'ckb', 'ar']) {
    const strings = ios(`Folio/Resources/${lang}.lproj/InfoPlist.strings`);
    assert.match(strings, /^"NSFaceIDUsageDescription" = ".+";$/m, `${lang}: Face ID wording`);
    assert.match(strings, /^"CFBundleDisplayName" = "Folio";$/m, `${lang}: name under the icon`);
  }
  // Apple's privacy manifest: no tracking, and a reason for each API that needs one.
  const manifest = ios('Folio/Resources/PrivacyInfo.xcprivacy');
  assert.match(manifest, /<key>NSPrivacyTracking<\/key>\s*<false\/>/);
  assert.match(manifest, /NSPrivacyAccessedAPICategoryUserDefaults<\/string>\s*<key>NSPrivacyAccessedAPITypeReasons<\/key>\s*<array>\s*<string>CA92\.1/);
  assert.match(manifest, /NSPrivacyAccessedAPICategoryFileTimestamp<\/string>\s*<key>NSPrivacyAccessedAPITypeReasons<\/key>\s*<array>\s*<string>C617\.1/);
  // No export-compliance question on every upload.
  assert.match(project, /ITSAppUsesNonExemptEncryption: false/);
});

test('the App Store listing fits Apple’s limits', () => {
  const doc = readFileSync(new URL('../ios/APP_STORE.md', import.meta.url), 'utf8');
  const fields = [...doc.matchAll(/<!-- field: (\S+) max: (\d+)( bytes)? -->\n```text\n([\s\S]*?)\n```/g)];
  const names = fields.map((f) => f[1]);
  for (const want of ['en.name', 'en.subtitle', 'en.promo', 'en.keywords', 'en.description', 'ar.name', 'ar.subtitle', 'ar.promo', 'ar.keywords', 'ar.description', 'review.notes']) {
    assert.ok(names.includes(want), `${want} is in ios/APP_STORE.md`);
  }
  for (const [, name, max, bytes, text] of fields) {
    const size = bytes ? Buffer.byteLength(text, 'utf8') : [...text].length;
    assert.ok(size <= Number(max), `${name}: ${size} ${bytes ? 'bytes' : 'characters'}, at most ${max}`);
    assert.ok(text.trim().length > 0, `${name} is filled in`);
  }
  // Keywords: commas only, no spaces around them, no word twice.
  for (const name of ['en.keywords', 'ar.keywords']) {
    const words = fields.find((f) => f[1] === name)![4].split(',');
    assert.ok(words.every((w) => w === w.trim() && w.length > 0), `${name}: no spaces around commas`);
    assert.equal(new Set(words.map((w) => w.toLowerCase())).size, words.length, `${name}: no repeats`);
  }
  // The store copy never points anyone to pay (guideline 3.1.1).
  for (const [, name, , , text] of fields) {
    if (name === 'review.notes') continue;
    assert.doesNotMatch(text, /\$\s?\d|price per|subscribe|free trial|sign up|folioiraq\.com\/(?!privacy)/i, `${name} mentions paying or signing up`);
  }
});

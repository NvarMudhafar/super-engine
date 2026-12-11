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

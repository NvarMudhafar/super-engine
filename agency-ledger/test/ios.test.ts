import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { IOS_STRINGS, IOS_STRINGS_AR, iosStrings, iosStringsArabic } from '../scripts/export-ios-strings.ts';

test('the iPhone app uses the same Kurdish dictionary as the website', () => {
  assert.equal(readFileSync(IOS_STRINGS, 'utf8'), iosStrings(), 'web/lib/ckb.ts changed: run npm run ios:strings');
  assert.equal(readFileSync(IOS_STRINGS_AR, 'utf8'), iosStringsArabic(), 'web/lib/ar.ts changed: run npm run ios:strings');
});

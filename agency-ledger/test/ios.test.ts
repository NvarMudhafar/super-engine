import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { IOS_STRINGS, iosStrings } from '../scripts/export-ios-strings.ts';

test('the iPhone app uses the same Kurdish dictionary as the website', () => {
  assert.equal(readFileSync(IOS_STRINGS, 'utf8'), iosStrings(), 'web/lib/ckb.ts changed: run npm run ios:strings');
});

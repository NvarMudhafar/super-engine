import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CKB } from '../web/lib/ckb.ts';
import { collectKeys } from './i18n-keys.ts';

const placeholders = (s: string) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort();

/** Names that read the same in both languages. */
const SAME = new Set(['FIB', 'FastPay', 'ZainCash']);

test('every text in the interface has a Kurdish translation', () => {
  const missing = [...collectKeys()].filter((k) => !(k in CKB)).sort();
  assert.deepEqual(missing, [], `Add these to web/lib/ckb.ts (run "node test/i18n-keys.ts" to list them):\n${missing.join('\n')}`);
});

test('translations keep their placeholders and are really translated', () => {
  for (const [en, ku] of Object.entries(CKB)) {
    assert.ok(ku.trim(), `empty translation for ${JSON.stringify(en)}`);
    assert.deepEqual(placeholders(ku), placeholders(en), `placeholders differ in ${JSON.stringify(en)}`);
    if (!SAME.has(en)) assert.match(ku, /[؀-ۿ]/, `not in Kurdish script: ${JSON.stringify(en)}`);
  }
});

/* ------------------------------------------------------------- Arabic */

import { AR } from '../web/lib/ar.ts';

test('every text in the interface has an Arabic translation', () => {
  const missing = [...collectKeys()].filter((k) => !(k in AR)).sort();
  assert.deepEqual(missing, [], `Add these to web/lib/ar.ts:\n${missing.join('\n')}`);
});

test('Arabic keeps its placeholders, is in Arabic script, and is not Kurdish', () => {
  for (const [en, ar] of Object.entries(AR)) {
    assert.ok(ar.trim(), `empty translation for ${JSON.stringify(en)}`);
    assert.deepEqual(placeholders(ar), placeholders(en), `placeholders differ in ${JSON.stringify(en)}`);
    if (!SAME.has(en)) assert.match(ar, /[؀-ۿ]/, `not in Arabic script: ${JSON.stringify(en)}`);
    // Letters Arabic doesn't use: Sorani ە ۆ ێ ڕ ڵ ڤ گ چ پ ژ, and the Persian/Kurdish yeh and kaf.
    assert.doesNotMatch(ar, /[ەۆێڕڵڤگچپژیک]/, `Kurdish letters in the Arabic for ${JSON.stringify(en)}: ${ar}`);
  }
  // The same keys as Kurdish: one list of texts, three languages.
  assert.deepEqual(Object.keys(AR).sort(), Object.keys(CKB).sort());
});

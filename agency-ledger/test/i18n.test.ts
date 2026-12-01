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

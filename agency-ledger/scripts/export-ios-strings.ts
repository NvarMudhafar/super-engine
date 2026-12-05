/**
 * Write the website's Kurdish dictionary (web/lib/ckb.ts) for the iPhone app,
 * so both use one translation. Run after changing ckb.ts:
 *
 *   npm run ios:strings
 *
 * test/ios.test.ts fails while the two differ.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CKB } from '../web/lib/ckb.ts';

export const IOS_STRINGS = join(import.meta.dirname, '..', 'ios', 'FolioKit', 'Sources', 'FolioKit', 'Resources', 'ckb.json');

export function iosStrings(): string {
  const sorted = Object.fromEntries(Object.entries(CKB).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  return JSON.stringify(sorted, null, 1) + '\n';
}

if (import.meta.main) {
  writeFileSync(IOS_STRINGS, iosStrings());
  console.log(`Wrote ${Object.keys(CKB).length} Kurdish texts to ${IOS_STRINGS}`);
}

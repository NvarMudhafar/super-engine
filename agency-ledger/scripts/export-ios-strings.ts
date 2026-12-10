/**
 * Write the website's Kurdish and Arabic dictionaries (web/lib/ckb.ts,
 * web/lib/ar.ts) for the iPhone app, so both use one translation. Run after
 * changing either:
 *
 *   npm run ios:strings
 *
 * test/ios.test.ts fails while they differ.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CKB } from '../web/lib/ckb.ts';
import { AR } from '../web/lib/ar.ts';

const RESOURCES = join(import.meta.dirname, '..', 'ios', 'FolioKit', 'Sources', 'FolioKit', 'Resources');
export const IOS_STRINGS = join(RESOURCES, 'ckb.json');
export const IOS_STRINGS_AR = join(RESOURCES, 'ar.json');

function sortedJson(table: Record<string, string>): string {
  const sorted = Object.fromEntries(Object.entries(table).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  return JSON.stringify(sorted, null, 1) + '\n';
}

export function iosStrings(): string {
  return sortedJson(CKB);
}

export function iosStringsArabic(): string {
  return sortedJson(AR);
}

if (import.meta.main) {
  writeFileSync(IOS_STRINGS, iosStrings());
  writeFileSync(IOS_STRINGS_AR, iosStringsArabic());
  console.log(`Wrote ${Object.keys(CKB).length} Kurdish and ${Object.keys(AR).length} Arabic texts to ${RESOURCES}`);
}

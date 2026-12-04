import { test } from 'node:test';
import assert from 'node:assert/strict';
import { csvAmount, csvCell, toCsv } from '../web/lib/csv.ts';

test('CSV opens cleanly in Excel: BOM, quoting, CRLF', () => {
  const text = toCsv(
    [
      { label: 'Name', value: (r: { name: string; n: number }) => r.name, typed: true },
      { label: 'Amount', value: (r: { name: string; n: number }) => r.n },
    ],
    [
      { name: 'Sami, Co.', n: 12 },
      { name: 'He said "hi"\nthen left', n: -3 },
      { name: 'هاوڕێ', n: 0 },
    ],
  );
  assert.ok(text.startsWith('﻿Name,Amount\r\n'));
  assert.equal(
    text.slice(1),
    'Name,Amount\r\n"Sami, Co.",12\r\n"He said ""hi""\nthen left",-3\r\nهاوڕێ,0\r\n',
  );
});

test('typed text cannot run as a spreadsheet formula; numbers stay numbers', () => {
  assert.equal(csvCell('=HYPERLINK("http://x","click")', true), `"'=HYPERLINK(""http://x"",""click"")"`);
  assert.equal(csvCell('+964 750 000 0000', true), "'+964 750 000 0000");
  assert.equal(csvCell('@SUM(A1)', true), "'@SUM(A1)");
  assert.equal(csvCell('-12.50', false), '-12.50');
  assert.equal(csvCell('Hawre', true), 'Hawre');
  assert.equal(csvCell(null), '');
  // Direction marks used on screen are not written into cells.
  assert.equal(csvCell('قاسە – ⁦USD⁩'), 'قاسە – USD');
});

test('amounts are plain numbers with the currency’s decimals', () => {
  assert.equal(csvAmount(119600, 'USD'), '1196.00');
  assert.equal(csvAmount(-5050, 'USD'), '-50.50');
  assert.equal(csvAmount(43000000, 'IQD'), '430000');
  assert.equal(csvAmount(null, 'USD'), '');
});

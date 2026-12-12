import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePnr, pnrDates, pnrDescription, readableName, routeText } from '../shared/pnr.ts';

// Displays as agents copy them from each system (names and numbers made up).
const AMADEUS = `RP/EBLIQ2100/EBLIQ2100            AA/SU  12DEC26/0915Z   7XQK2L
  1.ALI/MOHAMMAD MR   2.ALI/FATIMA MRS   3.ALI/OMAR MSTR(CHD/05MAR18)
  4  TK 789 Y 15JAN 4 EBLIST HK3  0310 0530  15JAN  E  TK/SFMQ2P
  5  TK 788 Y 25JAN 7 ISTEBL HK3  2050 0050  26JAN  E  TK/SFMQ2P
  6 AP EBL 0750 123 4567
  7 TK OK03 15JAN/EBLIQ2100
  8 SSR DOCS TK HK1 P/IRQ/A12345678/IRQ/12JAN85/M/15MAR27/ALI/MOHAMMAD/P1
  9 SSR DOCS TK HK1 P/IRQ/A87654321/IRQ/03FEB88/F/02AUG26/ALI/FATIMA/P2
 10 FA PAX 235-2401234567/ETTK/USD540.00/12DEC26/EBLIQ2100/12345678/S4-5/P1
 11 FA PAX 235-2401234568/ETTK/USD540.00/12DEC26/EBLIQ2100/12345678/S4-5/P2
 12 FA PAX 235-2401234569/ETTK/USD410.00/12DEC26/EBLIQ2100/12345678/S4-5/P3`;

const GALILEO = `SFMQ2P/LB EBLOU AG 99999992 12DEC
  1.1ALI/MOHAMMAD MR  2.1ALI/FATIMA MRS
 1 QR 451Y 03FEB EBLDOH HK2   355A  555A O*         TU
 2 QR 001Y 03FEB DOHLHR HK2   740A 1250P O*         TU
 3 QR 006Y 18FEB LHRDOH HK2   935P  715A#1 O*      TU
 4 QR 450Y 19FEB DOHEBL HK2   920A 1135A O*         WE
FONE-EBLT*0750 123 4567
TKTG-TAU/12DEC
*** TKT: 1572401230001 ALI/MOHAMMAD MR
*** TKT: 1572401230002 ALI/FATIMA MRS
SI.P1/SSRDOCSQRHK1/P/IRQ/A12345678/IRQ/12JAN85/M/15MAR27/ALI/MOHAMMAD`;

const SABRE = ` 1.1AL HASHIMI/AHMED ALI MR
 1 FZ 214Y 10MAR 2 EBLDXB HK1   230A  505A  /DCFZ*K9XJ3P /E
 2 FZ 215Y 17MAR 2 DXBEBL HK1   910P 1150P  /DCFZ*K9XJ3P /E
TKT/TIME LIMIT
  1.TAW12DEC/
PHONES
  1.EBL07501234567-H
TICKET RECORD - NOT PRICED
  1.TE 1412401230055-AT AL HASHIMI/A
GENERAL FACTS
  1.SSR DOCS FZ HK1/P/IRQ/B98765432/IRQ/01JUN90/M/09SEP26/AL HASHIMI/AHMED ALI-1.1AL HASHIMI/AHMED ALI MR
RECEIVED FROM - PAX
EBLX.EBLX*AXX 0915/12DEC26 RTQPLM`;

const TODAY = '2026-12-12';

test('Amadeus: locator, names, flights, tickets and passports', () => {
  const p = parsePnr(AMADEUS, TODAY);
  assert.equal(p.locator, '7XQK2L');
  assert.deepEqual(p.passengers, ['MOHAMMAD ALI', 'FATIMA ALI', 'OMAR ALI']);
  assert.deepEqual(
    p.segments.map((s) => [s.airline, s.flight, s.cls, s.date, s.from, s.to, s.depart, s.arrive, s.nextDay]),
    [
      ['TK', '789', 'Y', '2027-01-15', 'EBL', 'IST', '03:10', '05:30', false],
      ['TK', '788', 'Y', '2027-01-25', 'IST', 'EBL', '20:50', '00:50', true],
    ],
  );
  assert.deepEqual(p.tickets, [
    { number: '235-2401234567', passenger: 'MOHAMMAD ALI' },
    { number: '235-2401234568', passenger: 'FATIMA ALI' },
    { number: '235-2401234569', passenger: 'OMAR ALI' },
  ]);
  assert.deepEqual(p.passports, [
    { name: 'MOHAMMAD ALI', number: 'A12345678', nationality: 'IRQ', expiry: '2027-03-15' },
    { name: 'FATIMA ALI', number: 'A87654321', nationality: 'IRQ', expiry: '2026-08-02' },
  ]);
  assert.equal(pnrDescription(p.segments), 'EBL → IST → EBL, Turkish Airlines');
  assert.deepEqual(pnrDates(p.segments), { travelDate: '2027-01-15', returnDate: '2027-01-25' });
});

test('Galileo: twelve-hour times, a connection and an overnight flight', () => {
  const p = parsePnr(GALILEO, TODAY);
  assert.equal(p.locator, 'SFMQ2P');
  assert.deepEqual(p.passengers, ['MOHAMMAD ALI', 'FATIMA ALI']);
  assert.deepEqual(
    p.segments.map((s) => [s.flight, s.date, s.from, s.to, s.depart, s.arrive, s.nextDay]),
    [
      ['451', '2027-02-03', 'EBL', 'DOH', '03:55', '05:55', false],
      ['1', '2027-02-03', 'DOH', 'LHR', '07:40', '12:50', false],
      ['6', '2027-02-18', 'LHR', 'DOH', '21:35', '07:15', true],
      ['450', '2027-02-19', 'DOH', 'EBL', '09:20', '11:35', false],
    ],
  );
  assert.deepEqual(p.tickets, [
    { number: '157-2401230001', passenger: 'MOHAMMAD ALI' },
    { number: '157-2401230002', passenger: 'FATIMA ALI' },
  ]);
  assert.equal(p.passports[0].number, 'A12345678');
  assert.equal(routeText(p.segments), 'EBL → DOH → LHR → DOH → EBL');
  assert.equal(pnrDescription(p.segments), 'EBL → DOH → LHR → DOH → EBL, Qatar Airways');
  assert.deepEqual(pnrDates(p.segments), { travelDate: '2027-02-03', returnDate: '2027-02-19' });
});

test('Sabre: a two-word surname, its ticket and passport, the locator from the signature', () => {
  const p = parsePnr(SABRE, TODAY);
  assert.equal(p.locator, 'RTQPLM');
  assert.deepEqual(p.passengers, ['AHMED ALI AL HASHIMI']);
  assert.deepEqual(
    p.segments.map((s) => [s.airline, s.flight, s.date, s.from, s.to, s.depart, s.arrive]),
    [
      ['FZ', '214', '2027-03-10', 'EBL', 'DXB', '02:30', '05:05'],
      ['FZ', '215', '2027-03-17', 'DXB', 'EBL', '21:10', '23:50'],
    ],
  );
  assert.deepEqual(p.tickets, [{ number: '141-2401230055', passenger: 'AHMED ALI AL HASHIMI' }]);
  assert.deepEqual(p.passports, [{ name: 'AHMED ALI AL HASHIMI', number: 'B98765432', nationality: 'IRQ', expiry: '2026-09-09' }]);
  assert.equal(pnrDescription(p.segments), 'EBL → DXB → EBL, flydubai');
});

test('years roll over in date order, and a one-way trip has no return', () => {
  const p = parsePnr(` 1.1KARIM/SARA MS\n 1 IA 231Y 28DEC EBLBGW HK1  0800 0900\n 2 IA 117Y 02JAN BGWAMM HK1  1000 1200`, TODAY);
  assert.deepEqual(p.segments.map((s) => s.date), ['2026-12-28', '2027-01-02']);
  assert.deepEqual(pnrDates(p.segments), { travelDate: '2026-12-28', returnDate: null });
  assert.equal(pnrDescription(p.segments), 'EBL → BGW → AMM, Iraqi Airways');
  // The airline's locator stands in when the GDS's isn't in the paste.
  assert.equal(parsePnr(AMADEUS.split('\n').slice(1).join('\n'), TODAY).locator, 'SFMQ2P');
});

test('what isn’t there is left out, never guessed', () => {
  const p = parsePnr('Hello, please book me to Istanbul next week', TODAY);
  assert.deepEqual(p, { locator: null, passengers: [], segments: [], tickets: [], passports: [] });
  assert.equal(readableName('ALI/MOHAMMAD MR'), 'MOHAMMAD ALI');
  assert.equal(readableName('AL HASHIMI/AHMED ALI MR'), 'AHMED ALI AL HASHIMI');
});

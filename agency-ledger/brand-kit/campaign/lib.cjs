// Shared helpers for the pilot posts and their overview page.
'use strict';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Escape text, then keep every figure, route, reference, phone number and the
// domain as an isolated left-to-right run, so "219,000 IQD" never flips in RTL.
const RUN = /([A-Z]{3} → [A-Z]{3})|(B-\d{4})|(\+964 \d{3} \d{3} \d{4})|(folioiraq\.com)|(\d{1,2}\/\d{1,2}\/\d{4})|([+−-]?\$?\d[\d,]*(?:\.\d+)?(?: IQD)?)/g;
const fmt = (s) => esc(s)
  .replace(RUN, (m, route, ref) => `<span class="${route || ref ? 'code' : 'num'}">${m}</span>`)
  .replace(/\n/g, '<br>');

const LANGS = ['en', 'ckb', 'ar'];
const DIR = { en: 'ltr', ckb: 'rtl', ar: 'rtl' };
const LANG_NAME = { en: 'English', ckb: 'Sorani', ar: 'Arabic' };

module.exports = { esc, fmt, LANGS, DIR, LANG_NAME };

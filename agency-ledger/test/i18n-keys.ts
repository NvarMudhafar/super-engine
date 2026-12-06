/**
 * Collects every English text that must have a Kurdish translation:
 *   - literal keys passed to t(), tp() and tn() in the web app,
 *   - labels in lists that are translated where they are shown (service
 *     names, roles, plan features, report groupings…),
 *   - messages and names the server produces that the app translates
 *     (errors, built-in account names, entry descriptions).
 *
 * Used by test/i18n.test.ts, and runnable to list what is missing:
 *   node test/i18n-keys.ts
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');

function files(dir: string, ext: RegExp): string[] {
  return readdirSync(join(root, dir), { recursive: true, withFileTypes: true })
    .filter((d) => d.isFile() && ext.test(d.name))
    .map((d) => join(d.parentPath, d.name));
}

const unescape = (s: string) => s.replace(/\\'/g, "'").replace(/\\"/g, '"').replace(/\\n/g, '\n');

/** Not interface text: CSS selectors, the product name, and similar. */
const IGNORE = new Set(['English', 'کوردی', 'Language / زمان', 'Asia/Baghdad', 'My Travel Agency']);
const textLike = (s: string) =>
  /\p{L}{2,}/u.test(s) && !IGNORE.has(s) && !/^[.#/]/.test(s) && !/^M[\d.]+ [\d.]/.test(s); // SVG icon paths

/** For each t( or tp( call in Swift source, the string literals at the top
 *  level of its first argument that aren't compared against (== "app"). */
function swiftFirstArgs(src: string): string[][] {
  const out: string[][] = [];
  for (const m of src.matchAll(/\bt\(/g)) {
    const lits: string[] = [];
    let depth = 0;
    let i = m.index! + m[0].length;
    for (; i < src.length; i++) {
      const ch = src[i];
      if (ch === '"') {
        let j = i + 1;
        while (j < src.length && src[j] !== '"') j += src[j] === '\\' ? 2 : 1;
        const before = src.slice(Math.max(0, i - 4), i);
        if (depth === 0 && !/[=!]=\s*$/.test(before)) lits.push(src.slice(i + 1, j));
        i = j;
      } else if (ch === '(' || ch === '[') depth++;
      else if (ch === ')' || ch === ']') {
        if (depth === 0) break;
        depth--;
      } else if (ch === ',' && depth === 0) break;
    }
    out.push(lits.filter((l) => !l.includes('\\(')));
  }
  return out;
}

export function collectKeys(): Set<string> {
  const keys = new Set<string>();
  const add = (s: string) => {
    if (textLike(s)) keys.add(unescape(s));
  };

  for (const file of files('web', /\.(tsx|ts)$/)) {
    // The demo's own entry and stand-ins speak English to developers only; the
    // office page's messages reach its users.
    if ((file.includes('/demo/') && !file.endsWith('office.tsx')) || file.endsWith('ckb.ts')) continue;
    const src = readFileSync(file, 'utf8');
    // t('…'), t("…"), tn('…'), tp('one', 'other', …)
    for (const m of src.matchAll(/\b(?:t|tn)\(\s*(['"])((?:\\.|(?!\1).)*)\1/g)) add(m[2]);
    for (const m of src.matchAll(/\bt\(\s*`((?:[^`$\\]|\\.)*)`\s*[,)]/g)) add(m[1]);
    for (const m of src.matchAll(/\btp\(\s*(['"])((?:\\.|(?!\1).)*)\1\s*,\s*(['"])((?:\\.|(?!\3).)*)\3/g)) {
      add(m[2]);
      add(m[4]);
    }
    // t(cond ? 'A' : 'B') and similar: literals inside a t( … ) argument
    for (const m of src.matchAll(/\b(?:t|tn)\(\s*(?:[\w.!]+\s*===?\s*'[\w-]+'\s*\?\s*)?(?:'([^']+)'\s*:\s*)?[\w.!]+\s*===?\s*'[\w-]+'\s*\?\s*'([^']+)'\s*:\s*'([^']+)'/g)) {
      for (const v of [m[1], m[2], m[3]]) if (v) add(v);
    }
    // Lists of labels translated where they are shown: `label: 'Home'`, `receipt: 'Customer paid'`
    for (const m of src.matchAll(/\b\w+:\s*'([A-Z][^'\n]*[a-z][^'\n]*)'/g)) add(m[1]);
    for (const m of src.matchAll(/\b\w+:\s*"([A-Z][^"\n]*[a-z][^"\n]*)"/g)) add(m[1]);
    // Arrays of sentences (the sign-up pitch)
    for (const m of src.matchAll(/^\s*'([A-Z][^'\n]*\s[^'\n]*)',?$/gm)) add(m[1]);
    // Labels picked in one line: ['They bought', 'They paid', 'They owe']
    for (const m of src.matchAll(/\[((?:\s*'[^'\n]*'\s*,?)+)\]/g)) {
      for (const v of m[1].matchAll(/'([A-Z][^'\n]*[a-z][^'\n]*)'/g)) add(v[1]);
    }
    // Printed document titles: { receipt: 'RECEIPT', … }
    for (const m of src.matchAll(/:\s*'([A-Z]{4,}(?: [A-Z]+)*)'/g)) add(m[1]);
  }
  // "Print receipt" / "View receipt": the verb is "View" in the demo, where nothing prints.
  for (const verb of ['Print', 'View']) {
    add(verb);
    for (const what of ['receipt', 'voucher', 'statement']) add(`${verb} ${what}`);
  }
  // Report groupings the server names when nobody is set.
  add('No agent');
  add('No supplier');

  // Shared lists: service names, categories, roles, plans, voucher kinds.
  const domain = readFileSync(join(root, 'shared/domain.ts'), 'utf8');
  for (const m of domain.matchAll(/\b(?:label|short|name):\s*'([^']+)'/g)) add(m[1]);
  for (const m of domain.matchAll(/^\s*'([A-Z][^'\n]+)',$/gm)) add(m[1]);
  for (const m of domain.matchAll(/\b(?:owner|accountant|agent|basic|pro|receipt|payment|expense|transfer):\s*'([^']+)'/g)) add(m[1]);
  for (const m of domain.matchAll(/'(FIB|FastPay|ZainCash|Bank transfer|Cash|Other)'/g)) add(m[1]);

  // Error shapes and field names translated in web/lib/labels.ts, and the
  // two words that fill them.
  const labels = readFileSync(join(root, 'web/lib/labels.ts'), 'utf8');
  for (const m of labels.matchAll(/\/,\s*'((?:\\'|[^'])*)'\]/g)) add(m[1]);
  for (const m of labels.match(/const FIELDS = new Set\(\[([^\]]*)\]/)![1].matchAll(/'([^']+)'/g)) add(m[1]);
  add('customer');
  add('supplier');

  // The default "how to pay" text, shown line by line on the subscription page.
  for (const file of ['server/app.ts', 'web/demo/main.tsx']) {
    const src = readFileSync(join(root, file), 'utf8');
    for (const m of src.matchAll(/paymentInstructions:\s*(?:env\.\w+ \|\|\s*)?'((?:\\'|[^'])*)'/g)) {
      for (const line of unescape(m[1]).split('\n')) add(line);
    }
  }

  // Built-in account names the server creates.
  const company = readFileSync(join(root, 'server/company.ts'), 'utf8');
  for (const m of company.matchAll(/name: (['"])((?:(?!\1).)+)\1/g)) add(m[2]);
  for (const m of company.matchAll(/^\s*'([^']+)',$/gm)) add(m[1]);

  // The iPhone app (ios/): it reads the same dictionary, as ckb.json.
  for (const file of [...files('ios/Folio', /\.swift$/), ...files('ios/FolioKit/Sources', /\.swift$/)]) {
    const src = readFileSync(file, 'utf8').replace(/^\s*\/\/.*$/gm, ''); // not the examples in comments
    for (const m of src.matchAll(/\bt\(\s*"((?:\\.|[^"\\])*)"/g)) add(m[1]);
    for (const m of src.matchAll(/\btp\(\s*"((?:\\.|[^"\\])*)"\s*,\s*"((?:\\.|[^"\\])*)"/g)) (add(m[1]), add(m[2]));
    // t(cond ? "A" : "B"), however the condition is written: the literals at
    // the top level of t()'s first argument, except ones compared against.
    for (const arg of swiftFirstArgs(src)) for (const lit of arg) add(lit);
    // Messages the app shows through t(error.message), and the service names.
    if (file.endsWith('APIError.swift')) for (const m of src.matchAll(/return "([^"\\]+)"/g)) add(m[1]);
    if (file.endsWith('Models.swift')) for (const m of src.matchAll(/"\w+": "([A-Z][^"]+)"/g)) add(m[1]);
    // Form wording chosen in code: field names per service, report periods, what's missing.
    if (file.endsWith('Drafts.swift')) {
      for (const m of src.matchAll(/\b(?:description|reference|travel|ret|price|cost): "([^"]+)"/g)) add(m[1]);
      for (const m of src.matchAll(/case \.\w+: "([^"]+)"/g)) add(m[1]);
      for (const m of src.matchAll(/return "([A-Z][^"]+\.)"/g)) add(m[1]);
    }
    // Printed document titles picked from a list.
    if (file.endsWith('Documents.swift')) for (const m of src.matchAll(/"\w+": "([A-Z ]{4,})"/g)) add(m[1]);
  }

  // Push notifications, worded on the server in the reader's language.
  for (const m of readFileSync(join(root, 'server/push.ts'), 'utf8').matchAll(/\btr\(\s*'((?:\\'|[^'])*)'/g)) add(m[1]);

  // Error messages the server sends as fixed text.
  for (const file of files('server', /\.ts$/)) {
    const src = readFileSync(file, 'utf8');
    for (const m of src.matchAll(/(?:badRequest|forbidden|notFound)\(\s*'((?:\\'|[^'])*)'\s*\)/g)) add(m[1]);
    for (const m of src.matchAll(/new ApiError\(\s*\d+,\s*'((?:\\'|[^'])*)'/g)) add(m[1]);
    for (const m of src.matchAll(/\?\s*'([A-Z][^'\n]*\.)'\s*:\s*'([A-Z][^'\n]*\.)'/g)) (add(m[1]), add(m[2]));
  }
  return keys;
}

if (import.meta.main) {
  const { CKB } = await import('../web/lib/ckb.ts');
  const keys = [...collectKeys()].sort();
  const missing = keys.filter((k) => !(k in CKB));
  console.log(`${keys.length} keys, ${missing.length} without a Kurdish translation`);
  for (const k of missing) console.log(JSON.stringify(k));
}

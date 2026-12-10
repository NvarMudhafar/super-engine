/**
 * The interface in English, Kurdish (Sorani) or Arabic (as written in Iraq).
 *
 * English text is the key: `t('New booking')` returns the Kurdish or Arabic
 * when the interface is in that language and a translation exists, and the
 * English otherwise, so a missing translation never breaks a screen.
 * Placeholders are written `{name}`: `t('Paid so far: {paid}', { paid })`.
 *
 * Kurdish and Arabic switch the whole page to right-to-left. The choice is
 * kept per browser.
 */
import { Fragment, useSyncExternalStore, type ReactNode } from 'react';
import { CKB } from './ckb.ts';
import { AR } from './ar.ts';
import { DEMO } from './env.ts';

export type Lang = 'en' | 'ckb' | 'ar';

export const LANGS: { key: Lang; label: string }[] = [
  { key: 'en', label: 'English' },
  { key: 'ckb', label: 'کوردی' },
  { key: 'ar', label: 'عربي' },
];

const DICTIONARIES: Partial<Record<Lang, Record<string, string>>> = { ckb: CKB, ar: AR };
const isLang = (v: string | null): v is Lang => v === 'en' || v === 'ckb' || v === 'ar';

const STORAGE_KEY = 'agency-ledger:lang';

function initial(): Lang {
  // A link that names the language (the Kurdish home page sends ?lang=ckb) wins, and is remembered.
  const asked = DEMO ? null : new URLSearchParams(location.search).get('lang');
  if (isLang(asked)) {
    try {
      localStorage.setItem(STORAGE_KEY, asked);
    } catch {
      /* no storage */
    }
    return asked;
  }
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (isLang(saved)) return saved;
  } catch {
    /* no storage */
  }
  // The demo is mostly shown to Kurdish agencies.
  if (DEMO) return 'ckb';
  const wanted = (navigator.languages ?? [navigator.language]).join(',').toLowerCase();
  if (/(^|,)(ckb|ku)\b/.test(wanted)) return 'ckb';
  // The browser's first language, so an Arabic phone set to English stays English.
  return /^ar\b/.test(wanted) ? 'ar' : 'en';
}

let lang: Lang = initial();
const listeners = new Set<() => void>();

function apply() {
  const root = document.documentElement;
  root.lang = lang;
  root.dir = lang === 'en' ? 'ltr' : 'rtl';
}
apply();

export function getLang(): Lang {
  return lang;
}

export function isRtl(): boolean {
  return lang !== 'en';
}

export function setLang(next: Lang) {
  if (next === lang) return;
  lang = next;
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    /* ignore */
  }
  apply();
  for (const fn of listeners) fn();
}

/** Re-render when the language changes. */
export function useLang(): Lang {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => lang,
  );
}

type Vars = Record<string, string | number>;

/*
 * Right-to-left text and the Latin bits inside it.
 *
 * In a Kurdish sentence, "B-12" would show as "12-B" and "$15" as "15$":
 * the browser lays neutral characters out in the sentence's direction. Each
 * filled-in value is therefore isolated (it keeps its own direction), and so
 * are references written into the text itself, like "B-{n}".
 */
export const LRI = '\u2066';
export const FSI = '\u2068';
export const PDI = '\u2069';

function lookup(key: string): string {
  const dict = DICTIONARIES[lang];
  if (!dict) return key;
  const text = dict[key];
  // "B-{n}", "${price}", "{pct}%": after Kurdish or Arabic letters a number would come
  // apart from its prefix or sign, so each is kept in one left-to-right piece.
  return text === undefined ? key : text.replace(/\b[A-Z]-\{\w+\}|\$\{\w+\}|\{\w+\}%/g, (bit) => LRI + bit + PDI);
}

function fill(text: string, vars?: Vars): string {
  if (!vars) return text;
  const isolate = isRtl();
  return text.replace(/\{(\w+)\}/g, (m, k: string) => {
    if (!(k in vars)) return m;
    const v = String(vars[k]);
    return isolate && /[^\d\s]/.test(v) ? FSI + v + PDI : v;
  });
}

export function t(key: string, vars?: Vars): string {
  return fill(lookup(key), vars);
}

/** English needs a plural; Kurdish keeps the noun singular after a number,
 *  and the Arabic is worded to read right for any number. */
export function tp(one: string, other: string, n: number, vars?: Vars): string {
  return t(n === 1 ? one : other, { n, ...vars });
}

/** Like t(), but placeholders can be elements (a link, a bold amount). */
export function tn(key: string, vars: Record<string, ReactNode>): ReactNode {
  const parts = lookup(key).split(/\{(\w+)\}/);
  return parts.map((part, i) =>
    i % 2 ? isRtl() ? <bdi key={i}>{vars[part]}</bdi> : <Fragment key={i}>{vars[part]}</Fragment> : part,
  );
}

/** The arrow that points "back" in the current reading direction. */
export function backArrow(): string {
  return isRtl() ? '→' : '←';
}

/**
 * Text that must read left to right whatever surrounds it: phone numbers,
 * emails. In Kurdish, "0750 123 4567" would otherwise show as "4567 123 0750".
 */
export function ltr(text: string | null | undefined): string {
  if (!text) return '';
  return isRtl() ? LRI + text + PDI : text;
}

/** "From → to" reads the other way in Kurdish and Arabic. */
export function forwardArrow(): string {
  return isRtl() ? '←' : '→';
}

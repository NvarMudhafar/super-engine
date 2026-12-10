/**
 * Light or dark, chosen by hand, or "auto" to follow the device. The choice
 * is kept in this browser and set as data-theme on <html>, which the styles
 * already follow (web/brand/theme.css, styles.css). Printed documents stay
 * light whatever is chosen.
 */
import { useSyncExternalStore } from 'react';
import { DEMO } from './env.ts';

export type Theme = 'auto' | 'light' | 'dark';

const STORAGE_KEY = 'agency-ledger:theme';
const listeners = new Set<() => void>();

function saved(): Theme {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (v === 'light' || v === 'dark') return v;
  } catch {
    /* no storage */
  }
  return 'auto';
}

let theme: Theme = saved();

function apply() {
  // In the in-page demo the host page (claude.ai) sets data-theme itself.
  if (DEMO) return;
  const root = document.documentElement;
  if (theme === 'auto') delete root.dataset.theme;
  else root.dataset.theme = theme;
}
apply();

export function setTheme(next: Theme) {
  theme = next;
  try {
    if (next === 'auto') localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, next);
  } catch {
    /* ignore */
  }
  apply();
  for (const fn of listeners) fn();
}

export function useTheme(): Theme {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => theme,
  );
}

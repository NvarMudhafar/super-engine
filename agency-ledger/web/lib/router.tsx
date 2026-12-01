import { useEffect, useState, type AnchorHTMLAttributes, type MouseEvent } from 'react';
import { DEMO } from './env.ts';

/**
 * A tiny router: enough for an app with a couple of dozen screens.
 *
 * Normally routes live in the URL path (History API). In the demo build the
 * page may not change its URL, so the current route is kept in memory and in
 * each history entry's state instead: the browser's back button still works.
 */

const EVENT = 'app:navigate';
let memory = { path: '/', search: '' };

function split(to: string) {
  const i = to.indexOf('?');
  return i < 0 ? { path: to, search: '' } : { path: to.slice(0, i), search: to.slice(i) };
}

function current() {
  return DEMO ? memory : { path: location.pathname, search: location.search };
}

if (DEMO) {
  try {
    history.replaceState({ to: '/' }, '');
  } catch {
    /* history may be unavailable in some frames; navigation still works in memory */
  }
  window.addEventListener('popstate', (e) => {
    memory = split((e.state as { to?: string } | null)?.to ?? '/');
  });
}

export function navigate(to: string, opts: { replace?: boolean } = {}) {
  if (DEMO) {
    memory = split(to);
    try {
      if (opts.replace) history.replaceState({ to }, '');
      else history.pushState({ to }, '');
    } catch {
      /* ignore */
    }
  } else if (opts.replace) history.replaceState(null, '', to);
  else history.pushState(null, '', to);
  window.dispatchEvent(new Event(EVENT));
  if (!opts.replace) window.scrollTo(0, 0);
}

export function useLocation() {
  const [loc, setLoc] = useState(current);
  useEffect(() => {
    const update = () => setLoc({ ...current() });
    window.addEventListener('popstate', update);
    window.addEventListener(EVENT, update);
    return () => {
      window.removeEventListener('popstate', update);
      window.removeEventListener(EVENT, update);
    };
  }, []);
  return { path: loc.path, query: new URLSearchParams(loc.search), search: loc.search };
}

/** Match "/bookings/:id" against a path; returns the params or null. */
export function match(pattern: string, path: string): Record<string, string> | null {
  const p = pattern.split('/').filter(Boolean);
  const s = path.split('/').filter(Boolean);
  if (p.length !== s.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < p.length; i++) {
    if (p[i].startsWith(':')) params[p[i].slice(1)] = decodeURIComponent(s[i]);
    else if (p[i] !== s[i]) return null;
  }
  return params;
}

/** Replace the query string without adding a history entry (filters). */
export function setQuery(params: Record<string, string | number | null | undefined>) {
  const { path, search } = current();
  const sp = new URLSearchParams(search);
  for (const [k, v] of Object.entries(params)) {
    if (v === null || v === undefined || v === '') sp.delete(k);
    else sp.set(k, String(v));
  }
  const s = sp.toString();
  navigate(`${path}${s ? `?${s}` : ''}`, { replace: true });
}

export function Link({ to, onClick, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { to: string }) {
  const handle = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented || e.button !== 0) return;
    // A real URL for a new tab exists only outside the demo.
    if (!DEMO && (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || rest.target === '_blank')) return;
    e.preventDefault();
    navigate(to);
  };
  return <a href={to} onClick={handle} {...rest} />;
}

/**
 * Link to a printable page: a new tab in the real app, the same page in the
 * demo (which cannot open tabs).
 */
export function PrintLink({ to, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { to: string }) {
  return DEMO ? <Link to={to} {...rest} /> : <a href={to} target="_blank" rel="noreferrer" {...rest} />;
}

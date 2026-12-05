import { useCallback, useEffect, useRef, useState } from 'react';
import { t } from './i18n.tsx';
import { translateError } from './labels.ts';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** How a request reaches the API: the network normally, an in-page server in the demo. */
export type Transport = (path: string, init: RequestInit) => Promise<Response>;
let transport: Transport = (path, init) => fetch(`/api${path}`, init);
export function setTransport(t: Transport) {
  transport = t;
}

/**
 * Tell every screen to fetch its data again, e.g. after someone else's
 * changes arrive in the office build. Forms keep what is typed in them.
 */
const DATA_EVENT = 'app:data-changed';
export function dataChanged() {
  window.dispatchEvent(new Event(DATA_EVENT));
}

let onUnauthorized: (() => void) | null = null;
export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

export async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  const init: RequestInit = { method, credentials: 'same-origin', headers: {} };
  if (method !== 'GET') {
    init.headers = { 'content-type': 'application/json' };
    init.body = JSON.stringify(body ?? {});
  }
  let res: Response;
  try {
    res = await transport(path, init);
  } catch {
    throw new ApiError(0, t('Cannot reach the server. Check your internet connection and try again.'));
  }
  const data = await res.json().catch(() => null);
  if (res.status === 401 && !path.startsWith('/auth/')) onUnauthorized?.();
  if (!res.ok) throw new ApiError(res.status, translateError(data?.error ?? `Request failed (${res.status}).`));
  return data as T;
}

export const get = <T>(path: string) => api<T>('GET', path);
export const post = <T = { id: number }>(path: string, body?: unknown) => api<T>('POST', path, body);
export const put = <T = { ok: true }>(path: string, body?: unknown) => api<T>('PUT', path, body);
export const patch = <T = { ok: true }>(path: string, body?: unknown) => api<T>('PATCH', path, body);
export const del = <T = { ok: true }>(path: string) => api<T>('DELETE', path);

export interface Query<T> {
  data: T | undefined;
  error: string | undefined;
  loading: boolean;
  reload: () => void;
}

/**
 * Fetch `path` and keep the last good result on screen while refetching, so
 * changing a filter never blanks the page. Pass null to skip.
 */
export function useQuery<T>(path: string | null): Query<T> {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(!!path);
  const [tick, setTick] = useState(0);
  const latest = useRef(0);

  useEffect(() => {
    if (!path) return;
    const id = ++latest.current;
    setLoading(true);
    get<T>(path).then(
      (d) => {
        if (id !== latest.current) return;
        setData(d);
        setError(undefined);
        setLoading(false);
      },
      (e: Error) => {
        if (id !== latest.current) return;
        setError(e.message);
        setLoading(false);
      },
    );
  }, [path, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  useEffect(() => {
    window.addEventListener(DATA_EVENT, reload);
    return () => window.removeEventListener(DATA_EVENT, reload);
  }, [reload]);
  return { data, error, loading, reload };
}

export function qs(params: Record<string, string | number | boolean | null | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '' || v === false) continue;
    sp.set(k, v === true ? '1' : String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

/**
 * Refresh what's on screen when the books change somewhere else: another
 * person, another browser, or the iPhone app. Asks the server's change counter
 * every 15 seconds while the page is visible, and right away when it comes
 * back into view.
 */
export function useLiveSync(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    let last: number | null = null;
    const check = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const { version } = await get<{ version: number }>('/sync');
        if (last !== null && version !== last) dataChanged();
        last = version;
      } catch {
        /* offline or signed out: the next check tries again */
      }
    };
    void check();
    const timer = setInterval(check, 15_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [enabled]);
}

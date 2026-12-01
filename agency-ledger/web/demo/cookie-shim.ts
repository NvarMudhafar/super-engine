/**
 * Stands in for `hono/cookie` in the demo build. The server and the app share
 * one page, so the session "cookie" is a value in memory, kept in
 * localStorage when the browser allows it so a reload stays signed in.
 */
const KEY = 'agency-ledger-demo:cookies';
const jar = new Map<string, string>();

try {
  const saved = localStorage.getItem(KEY);
  if (saved) for (const [k, v] of Object.entries(JSON.parse(saved) as Record<string, string>)) jar.set(k, v);
} catch {
  /* no storage: the session lasts until the page closes */
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(jar)));
  } catch {
    /* ignore */
  }
}

export function getCookie(_c: unknown, name: string): string | undefined {
  return jar.get(name);
}

export function setCookie(_c: unknown, name: string, value: string, _opts?: unknown) {
  jar.set(name, value);
  save();
}

export function deleteCookie(_c: unknown, name: string, _opts?: unknown) {
  jar.delete(name);
  save();
}

export function hasCookie(name: string): boolean {
  return jar.has(name);
}

export function clearCookies() {
  jar.clear();
  save();
}

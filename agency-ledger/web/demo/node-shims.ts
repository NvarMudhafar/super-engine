/** Stand-ins for the two Node helpers server/db.ts imports; the demo database is in memory. */
export function mkdirSync(_path: string, _opts?: unknown) {}
export function dirname(path: string): string {
  const i = path.lastIndexOf('/');
  return i <= 0 ? '/' : path.slice(0, i);
}
export function getConnInfo() {
  return { remote: { address: 'this-browser' } };
}

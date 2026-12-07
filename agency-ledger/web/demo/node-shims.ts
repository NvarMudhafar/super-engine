/** Stand-ins for the two Node helpers server/db.ts imports; the demo database is in memory. */
export function mkdirSync(_path: string, _opts?: unknown) {}
export function dirname(path: string): string {
  const i = path.lastIndexOf('/');
  return i <= 0 ? '/' : path.slice(0, i);
}
export function getConnInfo() {
  return { remote: { address: 'this-browser' } };
}
/** server/push.ts reads the Apple key file only when push is set up, which it never is in the demo. */
export function readFileSync(_path: string, _enc?: unknown): string {
  throw new Error('No files in the in-browser demo.');
}

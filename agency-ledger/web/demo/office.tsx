/**
 * Entry point of the office build (npm run build:office): one agency's real
 * books in a single claude.ai page.
 *
 * Like the demo, the whole server runs inside the page over sql.js. Unlike
 * the demo it starts empty, with one owner login and the Pro plan, and it
 * keeps the database in the page's claude.ai storage (the `db` capability),
 * so the same books open on every device and for every member of staff the
 * page is shared with.
 *
 * How saving works. The database is one SQLite file. Every change (a POST,
 * PUT, PATCH or DELETE) runs under a short lease, so only one person saves
 * at a time: take the lease, load the newest copy if someone else saved
 * since, apply the change, then upload the file (gzipped, in chunks) to the
 * slot not in use and point `ledger/meta` at it. A failed upload undoes the
 * change on this screen and says so. Other open copies see `ledger/meta`
 * move and reload the newest file, and every screen fetches its data again.
 *
 * Opened outside claude.ai (or where storage is unavailable), it falls back
 * to the browser's own storage and says so on screen.
 */
import './zod-config.ts';
import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '../App.tsx';
import '../styles.css';
import { openDatabase, type Sql } from '../../server/db.ts';
import { createApp, type Config } from '../../server/app.ts';
import { createCompany } from '../../server/company.ts';
import { nowIso } from '../../server/util.ts';
import { dataChanged, setTransport } from '../lib/api.ts';
import { SESSION_EVENT } from '../lib/env.ts';
import { t } from '../lib/i18n.tsx';
import { Logo, PRODUCT } from '../components/brand.tsx';
import { hashPassword } from './auth-shim.ts';
import { provideSqlJs, type DatabaseSync, type SqlJs } from './sqlite-shim.ts';

/* ------------------------------------------------- the claude.ai runtime */

interface DocSnap {
  exists: boolean;
  data(): Record<string, unknown> | undefined;
}
interface DocRef {
  get(): Promise<DocSnap>;
  set(data: Record<string, unknown>): Promise<void>;
  acquire(opts: { holder: string; ttlMs?: number }): Promise<{ acquired: boolean }>;
  onSnapshot(next: (s: DocSnap) => void, error?: (e: { code: string }) => void): () => void;
}
interface Store {
  doc(path: string): DocRef;
}
interface UserCap {
  can(name: string): Promise<boolean | null>;
}

declare global {
  interface Window {
    initSqlJs?: () => Promise<SqlJs>;
    claude?: { use(name: string): Promise<unknown> };
  }
}

/* ---------------------------------------------------------- the agency */

/** The one login the page starts with. Change the password after signing in. */
export const OWNER_EMAIL = 'owner@agency.test';
const OWNER_PASSWORD = 'erbil2026';

const CONFIG: Config = {
  appName: PRODUCT,
  priceUsd: 20,
  proPriceUsd: 40,
  trialDays: 14,
  paymentInstructions: '',
  supportContact: '',
  secureCookies: false,
  allowSignup: false,
  trustProxy: false,
};

async function setUpBooks(sql: Sql) {
  const hash = await hashPassword(OWNER_PASSWORD);
  sql.tx(() => {
    const companyId = createCompany(sql, { name: 'My Travel Agency', baseCurrency: 'USD', currencies: ['USD', 'IQD'], trialDays: 14 });
    // The full version: every feature, no trial, no subscription to renew.
    sql.run(`UPDATE companies SET plan = 'pro', paid_until = '2099-12-31' WHERE id = ?`, companyId);
    sql.run(
      `INSERT INTO users (company_id, email, name, password_hash, role, created_at) VALUES (?, ?, 'Owner', ?, 'owner', ?)`,
      companyId,
      OWNER_EMAIL,
      hash,
      nowIso(),
    );
  });
}

/* ------------------------------------------------------------ database */

let engine: SqlJs;
let sql: Sql | undefined;
let app: ReturnType<typeof createApp>;

/** Open a database (a saved file, or a new empty one) and put the server on it. */
function open(bytes: Uint8Array | null) {
  provideSqlJs(engine, bytes);
  const next = openDatabase(':memory:');
  try {
    sql?.db.close();
  } catch {
    /* already closed */
  }
  sql = next;
  app = createApp(next, CONFIG);
}

const fileBytes = () => (sql!.db as unknown as DatabaseSync).export();

/* -------------------------------------------------------------- helpers */

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);
}

function toB64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}
const gzip = (b: Uint8Array) => pipe(b, new CompressionStream('gzip'));
const gunzip = (b: Uint8Array) => pipe(b, new DecompressionStream('gzip'));

function json(status: number, error: string): Response {
  return new Response(JSON.stringify({ error }), { status, headers: { 'content-type': 'application/json' } });
}

/** Run one thing at a time: saves and reloads never overlap on this screen. */
let chain: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const p = chain.then(fn, fn);
  chain = p.catch(() => {});
  return p;
}

/* ------------------------------------------------- claude.ai storage */

const META = 'ledger/meta';
const LOCK = 'ledger/lock';
/** Base64 characters per document; documents hold at most 256 KiB. */
const CHUNK = 180_000;
const HOLDER = crypto.randomUUID();

interface Meta {
  version: number;
  slot: 'a' | 'b';
  chunks: number;
  size: number;
}

let store: Store | null = null;
/** The version of the books this screen has open. */
let version = 0;

async function readMeta(db: Store): Promise<Meta | null> {
  const snap = await db.doc(META).get();
  return snap.exists ? (snap.data() as unknown as Meta) : null;
}

async function loadFrom(db: Store, meta: Meta) {
  const parts = await Promise.all(Array.from({ length: meta.chunks }, (_, i) => db.doc(`ledger/${meta.slot}-${i}`).get()));
  const gz = fromB64(parts.map((p) => String(p.data()?.d ?? '')).join(''));
  if (gz.length !== meta.size) throw new Error('The saved books are incomplete.');
  open(await gunzip(gz));
  version = meta.version;
}

async function saveTo(db: Store, next: number) {
  const gz = await gzip(fileBytes());
  const b64 = toB64(gz);
  const slot = next % 2 ? 'a' : 'b';
  const chunks = Math.max(1, Math.ceil(b64.length / CHUNK));
  for (let i = 0; i < chunks; i++) {
    await db.doc(`ledger/${slot}-${i}`).set({ d: b64.slice(i * CHUNK, (i + 1) * CHUNK) });
  }
  const meta: Meta = { version: next, slot, chunks, size: gz.length };
  await db.doc(META).set({ ...meta, savedAt: new Date().toISOString() });
  version = next;
}

/** Take the saving lease (it lapses by itself; `unlock` shortens it). */
async function lock(db: Store): Promise<boolean> {
  const until = Date.now() + 15_000;
  while (Date.now() < until) {
    const r = await db.doc(LOCK).acquire({ holder: HOLDER, ttlMs: 10_000 });
    if (r.acquired) return true;
    await sleep(250 + Math.random() * 250);
  }
  return false;
}
async function unlock(db: Store) {
  try {
    await db.doc(LOCK).acquire({ holder: HOLDER, ttlMs: 1_000 });
  } catch {
    /* it lapses on its own */
  }
}

/** Someone else saved: open their copy and refresh every screen. */
function follow(db: Store) {
  db.doc(META).onSnapshot(
    (snap) => {
      const v = Number(snap.data()?.version ?? 0);
      if (!snap.exists || v <= version) return;
      void serial(async () => {
        const meta = await readMeta(db);
        if (!meta || meta.version <= version) return;
        await loadFrom(db, meta);
        dataChanged();
        window.dispatchEvent(new Event(SESSION_EVENT));
      }).catch((e) => console.error(e));
    },
    () => {},
  );
}

/* ----------------------------------------------- the browser's storage */

const LOCAL_KEY = 'agency-ledger-office:db:v1';

function loadLocal(): Uint8Array | null {
  try {
    const b64 = localStorage.getItem(LOCAL_KEY);
    return b64 ? fromB64(b64) : null;
  } catch {
    return null;
  }
}
function saveLocal() {
  try {
    localStorage.setItem(LOCAL_KEY, toB64(fileBytes()));
  } catch {
    /* storage blocked or full: changes last until the page closes */
  }
}

/* ------------------------------------------------------------- requests */

type Mode = 'online' | 'local' | 'readonly';
let mode: Mode = 'online';

async function handle(path: string, init: RequestInit): Promise<Response> {
  const method = (init.method ?? 'GET').toUpperCase();
  const call = () => app.fetch(new Request(`https://office.invalid/api${path}`, init));
  if (method === 'GET') return call();

  if (mode === 'local') {
    const res = await call();
    if (res.status < 400) saveLocal();
    return res;
  }
  if (mode === 'readonly') {
    // Signing in and out works on this screen only; nothing else can change.
    return path.startsWith('/auth/') ? call() : json(403, t('You can view these books but not change them. Ask the owner for edit access.'));
  }

  const db = store!;
  return serial(async () => {
    if (!(await lock(db).catch(() => false))) return json(503, t('Someone else is saving right now. Try again in a moment.'));
    try {
      const meta = await withTimeout(readMeta(db), 15_000);
      if (meta && meta.version !== version) await loadFrom(db, meta);
      const before = fileBytes();
      const res = await call();
      if (res.status >= 400) return res;
      try {
        const still = await db.doc(LOCK).acquire({ holder: HOLDER, ttlMs: 10_000 });
        if (!still.acquired) throw new Error('lease lost');
        await withTimeout(saveTo(db, version + 1), 30_000);
        return res;
      } catch (e) {
        console.error(e);
        open(before); // not saved: undo it on this screen too
        return json(503, t('Could not save. Check your internet connection and try again.'));
      }
    } catch (e) {
      console.error(e);
      return json(503, t('Could not save. Check your internet connection and try again.'));
    } finally {
      void unlock(db);
    }
  });
}

/* ----------------------------------------------------------------- boot */

const root = createRoot(document.getElementById('root')!);

function Splash({ children }: { children: ReactNode }) {
  return (
    <div className="empty" style={{ paddingTop: 96 }}>
      <Logo stacked className="splash-logo" />
      {children}
    </div>
  );
}

function stop(message: string) {
  root.render(
    <Splash>
      <p>{message}</p>
      <button className="btn" onClick={() => location.reload()}>
        {t('Reload')}
      </button>
    </Splash>,
  );
}

function Notice() {
  if (mode === 'local') {
    return (
      <div className="banner warn" role="status">
        {t('Saving only in this browser: open this page on claude.ai while signed in to keep your books online.')}
      </div>
    );
  }
  if (mode === 'readonly') {
    return (
      <div className="banner info" role="status">
        {t('You can view these books but not change them. Ask the owner for edit access.')}
      </div>
    );
  }
  return null;
}

function run() {
  setTransport(handle);
  root.render(
    <StrictMode>
      <Notice />
      <App />
    </StrictMode>,
  );
}

async function startOnline(db: Store, canWrite: boolean | null) {
  store = db;
  let meta = await withTimeout(readMeta(db), 12_000);
  if (!meta) {
    if (canWrite === false) return stop(t('These books have not been shared with you. Ask the owner to give you access to this page.'));
    // First open ever: set up the empty agency, once, even if two people open it together.
    root.render(<Splash><p>{t('Setting up your agency…')}</p></Splash>);
    if (!(await lock(db))) throw new Error('busy');
    try {
      meta = await readMeta(db);
      if (!meta) {
        open(null);
        await setUpBooks(sql!);
        await saveTo(db, 1);
      }
    } finally {
      void unlock(db);
    }
  }
  if (meta) await loadFrom(db, meta);
  mode = canWrite === false ? 'readonly' : 'online';
  follow(db);
  run();
}

async function startLocal() {
  mode = 'local';
  const saved = loadLocal();
  try {
    open(saved);
  } catch {
    open(null);
  }
  if (!saved) {
    await setUpBooks(sql!);
    saveLocal();
  }
  run();
}

async function boot() {
  root.render(<Splash><p>{t('Opening your books…')}</p></Splash>);
  if (!window.initSqlJs) return stop(t('The database engine did not load. Check your internet connection and reload the page.'));
  try {
    engine = await window.initSqlJs();
    const db = window.claude ? ((await window.claude.use('db').catch(() => null)) as Store | null) : null;
    if (!db) return await startLocal();
    const user = (await window.claude!.use('user').catch(() => null)) as UserCap | null;
    const canWrite = user ? await user.can('data.write').catch(() => null) : null;
    await startOnline(db, canWrite);
  } catch (err) {
    console.error(err);
    stop(t("Can't reach your saved books. Check your internet connection and reload the page."));
  }
}

void boot();

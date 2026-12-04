/**
 * Entry point of the in-browser demo (npm run build:demo).
 *
 * The real server code (server/app.ts and everything it uses) runs inside
 * this page over sql.js, and the app talks to it through an in-page
 * transport instead of the network. The database is saved to localStorage
 * when the browser allows it, so a visitor's changes survive a reload.
 */
import './zod-config.ts';
import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '../App.tsx';
import '../styles.css';
import { openDatabase, type Sql } from '../../server/db.ts';
import { createApp } from '../../server/app.ts';
import { DEMO_OWNER, DEMO_PASSWORD, demoExists, seedDemo } from '../../server/demo-seed.ts';
import { setTransport } from '../lib/api.ts';
import { demoHooks } from '../lib/env.ts';
import { navigate } from '../lib/router.tsx';
import { Logo, PRODUCT } from '../components/brand.tsx';
import { hashPassword, SESSION_COOKIE } from './auth-shim.ts';
import { clearCookies, hasCookie } from './cookie-shim.ts';
import { provideSqlJs, type DatabaseSync, type SqlJs } from './sqlite-shim.ts';

declare global {
  interface Window {
    initSqlJs?: () => Promise<SqlJs>;
  }
}

const DB_KEY = 'agency-ledger-demo:db:v1';
const root = createRoot(document.getElementById('root')!);

function Splash({ children }: { children: ReactNode }) {
  return (
    <div className="empty" style={{ paddingTop: 96 }}>
      <Logo stacked className="splash-logo" />
      <p>{children}</p>
    </div>
  );
}

/* ------------------------------------------------------------- storage */

function loadSaved(): Uint8Array | null {
  try {
    const b64 = localStorage.getItem(DB_KEY);
    if (!b64) return null;
    return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

function save(sql: Sql) {
  try {
    const bytes = (sql.db as unknown as DatabaseSync).export();
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    localStorage.setItem(DB_KEY, btoa(s));
  } catch {
    /* storage blocked or full: the demo keeps working for this visit */
  }
}

function forget() {
  try {
    localStorage.removeItem(DB_KEY);
  } catch {
    /* ignore */
  }
  clearCookies();
}

/* ---------------------------------------------------------------- boot */

let generation = 0;

async function start(engine: SqlJs, saved: Uint8Array | null) {
  provideSqlJs(engine, saved);
  let sql: Sql;
  try {
    sql = openDatabase(':memory:');
  } catch {
    // A saved database from an incompatible version: start over.
    forget();
    provideSqlJs(engine, null);
    sql = openDatabase(':memory:');
  }

  if (!demoExists(sql)) {
    root.render(<Splash>Setting up the sample agency…</Splash>);
    await new Promise((r) => setTimeout(r, 30)); // let the message paint
    await seedDemo(sql, hashPassword);
    // The demo owner also sees the seller's side: the platform admin console.
    sql.run(`UPDATE users SET is_platform_admin = 1 WHERE email = ?`, DEMO_OWNER);
    clearCookies();
  }

  const app = createApp(sql, {
    appName: PRODUCT,
    priceUsd: 15,
    proPriceUsd: 35,
    trialDays: 14,
    paymentInstructions:
      'Pay by FIB, FastPay, ZainCash, bank transfer or cash, then send us the reference and your company name.\n(This is a demo: nothing is charged.)',
    supportContact: '',
    secureCookies: false,
    allowSignup: true,
    trustProxy: false,
  });

  let timer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
    save(sql);
  };
  setTransport(async (path, init) => {
    const res = await app.fetch(new Request(`https://demo.invalid/api${path}`, init));
    if (init.method && init.method !== 'GET') {
      clearTimeout(timer);
      timer = setTimeout(flush, 400);
    }
    return res;
  });
  // A reload or a closed tab right after a change must not lose it.
  addEventListener('pagehide', flush);

  // First visit: open straight into the owner's dashboard.
  if (!hasCookie(SESSION_COOKIE)) {
    await app.fetch(
      new Request('https://demo.invalid/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: DEMO_OWNER, password: DEMO_PASSWORD }),
      }),
    );
  }
  save(sql);

  generation++;
  navigate('/', { replace: true });
  root.render(
    <StrictMode>
      <App key={generation} />
    </StrictMode>,
  );

  demoHooks.reset = () => {
    removeEventListener('pagehide', flush);
    clearTimeout(timer);
    timer = undefined;
    forget();
    sql.db.close();
    void start(engine, null);
  };
}

async function boot() {
  root.render(<Splash>Opening the demo…</Splash>);
  if (!window.initSqlJs) {
    root.render(<Splash>The demo's database engine did not load. Check your internet connection and reload the page.</Splash>);
    return;
  }
  try {
    const engine = await window.initSqlJs();
    await start(engine, loadSaved());
  } catch (err) {
    console.error(err);
    forget();
    root.render(<Splash>Something went wrong while opening the demo. Reload the page to start fresh.</Splash>);
  }
}

void boot();

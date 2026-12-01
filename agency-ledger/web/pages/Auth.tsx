import { useEffect, useState, type FormEvent } from 'react';
import { get, post } from '../lib/api.ts';
import { ErrorNote, Field, Icon } from '../components/ui.tsx';
import { DEMO, DEMO_ACCOUNTS, DEMO_PASSWORD } from '../lib/env.ts';

/** The demo cannot change its own URL; the real app keeps /signup bookmarkable. */
function setUrl(path: string) {
  if (!DEMO) history.replaceState(null, '', path);
}

interface PublicConfig {
  appName: string;
  priceUsd: number;
  trialDays: number;
  allowSignup: boolean;
}

export function AuthScreen({ onSignedIn }: { onSignedIn: () => Promise<void> }) {
  const [cfg, setCfg] = useState<PublicConfig>({ appName: 'Agency Ledger', priceUsd: 15, trialDays: 14, allowSignup: true });
  const [mode, setMode] = useState<'login' | 'signup'>(!DEMO && location.pathname === '/signup' ? 'signup' : 'login');
  useEffect(() => {
    get<PublicConfig>('/public-config').then(setCfg, () => {});
  }, []);
  useEffect(() => {
    document.title = mode === 'login' ? `Sign in · ${cfg.appName}` : `Start your free trial · ${cfg.appName}`;
  }, [mode, cfg.appName]);

  return (
    <div className="auth">
      <div className="auth-pitch">
        <div style={{ fontWeight: 700, fontSize: 16, opacity: 0.95 }}>{cfg.appName}</div>
        <h1>Know who owes you, what you owe, and what you earned.</h1>
        <p style={{ margin: 0, opacity: 0.9, maxWidth: 520, fontSize: 15 }}>
          Simple bookkeeping for travel agencies in Kurdistan. No accounting knowledge needed.
        </p>
        <ul>
          {[
            'Tickets, hotels, visas, Umrah & Hajj and packages — with the profit on every booking.',
            'Dollars and dinars side by side, at the exchange rate you actually use.',
            'Customer and supplier statements, ready to print or save as PDF.',
            'Cash boxes, bank accounts and FIB / FastPay / ZainCash wallets in one place.',
            'Staff logins with roles: sales agents can’t open reports, cash balances or other bookings’ costs.',
          ].map((t) => (
            <li key={t}>
              <Icon name="check" size={18} />
              <span>{t}</span>
            </li>
          ))}
        </ul>
        <div className="price">
          From <strong>${cfg.priceUsd}</strong> a month per agency · unlimited staff
          <br />
          {cfg.trialDays}-day free trial, no card needed.
        </div>
      </div>
      <div className="auth-form">
        <div className="auth-card">
          {mode === 'login' ? (
            <Login onSignedIn={onSignedIn} />
          ) : (
            <Signup onSignedIn={onSignedIn} trialDays={cfg.trialDays} />
          )}
          {cfg.allowSignup && (
            <p className="muted" style={{ marginTop: 18, textAlign: 'center' }}>
              {mode === 'login' ? 'New here? ' : 'Already have an account? '}
              <a
                href={mode === 'login' ? '/signup' : '/'}
                onClick={(e) => {
                  e.preventDefault();
                  const next = mode === 'login' ? 'signup' : 'login';
                  setUrl(next === 'signup' ? '/signup' : '/');
                  setMode(next);
                }}
              >
                {mode === 'login' ? `Start a free trial` : 'Sign in'}
              </a>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function useSubmit(fn: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(undefined);
    try {
      await fn();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };
  return { busy, error, submit };
}

function Login({ onSignedIn }: { onSignedIn: () => Promise<void> }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { busy, error, submit } = useSubmit(async () => {
    await post('/auth/login', { email, password });
    setUrl('/');
    await onSignedIn();
  });
  return (
    <form onSubmit={submit} className="stack">
      <div>
        <h1>Sign in</h1>
        <p className="muted" style={{ marginTop: 6 }}>
          Welcome back.
        </p>
      </div>
      {DEMO && <DemoSignIn onSignedIn={onSignedIn} />}
      <Field label="Email" htmlFor="login-email">
        <input id="login-email" className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
      </Field>
      <Field label="Password" htmlFor="login-password">
        <input id="login-password" className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
      </Field>
      <ErrorNote error={error} />
      <button className="btn primary" type="submit" disabled={busy} style={{ height: 40 }}>
        {busy ? 'Signing in…' : 'Sign in'}
      </button>
      <p className="faint small" style={{ textAlign: 'center' }}>
        Forgot your password? Ask your company owner to set a new one from Settings → Users.
      </p>
    </form>
  );
}

function Signup({ onSignedIn, trialDays }: { onSignedIn: () => Promise<void>; trialDays: number }) {
  const [companyName, setCompanyName] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { busy, error, submit } = useSubmit(async () => {
    await post('/auth/signup', {
      companyName,
      name,
      email,
      password,
      // Dollars and dinars to start with; other currencies are a setting.
      baseCurrency: 'USD',
      currencies: ['USD', 'IQD'],
    });
    setUrl('/');
    await onSignedIn();
  });
  return (
    <form onSubmit={submit} className="stack">
      <div>
        <h1>Start your free trial</h1>
        <p className="muted" style={{ marginTop: 6 }}>
          {trialDays} days free. No card, nothing to install.
        </p>
      </div>
      <Field label="Agency name" htmlFor="su-company">
        <input id="su-company" className="input" value={companyName} onChange={(e) => setCompanyName(e.target.value)} required autoFocus placeholder="e.g. Hawler Star Travel" />
      </Field>
      <Field label="Your name" htmlFor="su-name">
        <input id="su-name" className="input" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required />
      </Field>
      <Field label="Email" htmlFor="su-email">
        <input id="su-email" className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      </Field>
      <Field label="Choose a password" htmlFor="su-password" hint="At least 8 characters.">
        <input id="su-password" className="input" type="password" autoComplete="new-password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required />
      </Field>
      <ErrorNote error={error} />
      <button className="btn primary" type="submit" disabled={busy} style={{ height: 40 }}>
        {busy ? 'Creating your account…' : 'Create account'}
      </button>
    </form>
  );
}

function DemoSignIn({ onSignedIn }: { onSignedIn: () => Promise<void> }) {
  const [error, setError] = useState<string>();
  const signIn = async (email: string) => {
    try {
      await post('/auth/login', { email, password: DEMO_PASSWORD });
      await onSignedIn();
    } catch (err) {
      setError((err as Error).message);
    }
  };
  return (
    <div className="callout stack" style={{ gap: 10 }}>
      <div>
        <strong>Live demo.</strong> A sample agency is loaded, and everything you do stays in this browser. Pick who to sign in
        as:
      </div>
      <div className="row">
        {DEMO_ACCOUNTS.map((a) => (
          <button key={a.email} type="button" className="btn sm" onClick={() => signIn(a.email)}>
            {a.role}
          </button>
        ))}
      </div>
      <ErrorNote error={error} />
    </div>
  );
}

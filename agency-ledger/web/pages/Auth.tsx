import { useEffect, useState, type FormEvent } from 'react';
import { get, post } from '../lib/api.ts';
import { ErrorNote, Field, Icon, LanguageSwitch, ThemeSwitch } from '../components/ui.tsx';
import { DEMO, DEMO_ACCOUNTS, DEMO_PASSWORD, SAMPLE } from '../lib/env.ts';
import { t, tn } from '../lib/i18n.tsx';
import { Fold, LegalLink, LegalLinks, Logo, PRODUCT, tabTitle } from '../components/brand.tsx';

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
  const [cfg, setCfg] = useState<PublicConfig>({ appName: PRODUCT, priceUsd: 20, trialDays: 14, allowSignup: true });
  const [mode, setMode] = useState<'login' | 'signup'>(!DEMO && location.pathname === '/signup' ? 'signup' : 'login');
  useEffect(() => {
    get<PublicConfig>('/public-config').then(setCfg, () => {});
  }, []);
  useEffect(() => {
    document.title = tabTitle(mode === 'login' ? t('Sign in') : t('Start your free trial'), cfg.appName);
  }, [mode, cfg.appName]);

  return (
    <div className="auth">
      <div className="auth-pitch">
        <Fold />
        {cfg.appName === PRODUCT ? (
          <Logo ink="reverse" className="auth-logo" />
        ) : (
          <div style={{ fontWeight: 700, fontSize: 16, opacity: 0.95 }}>{cfg.appName}</div>
        )}
        <h1>{t("Know who owes you, what you owe, and what you earned.")}</h1>
        <p style={{ margin: 0, opacity: 0.9, maxWidth: 520, fontSize: 15 }}>
          {t("Simple bookkeeping for travel agencies in Kurdistan. No accounting knowledge needed.")}
        </p>
        <ul>
          {[
            'Tickets, hotels, visas, Umrah & Hajj and packages — with the profit on every booking.',
            'Dollars and dinars side by side, at the exchange rate you actually use.',
            'Customer and supplier statements, ready to print or save as PDF.',
            'Cash boxes, bank accounts and FIB / FastPay / ZainCash wallets in one place.',
            'Staff logins with roles: sales agents can’t open reports, cash balances or other bookings’ costs.',
          ].map((line) => (
            <li key={line}>
              <Icon name="check" size={18} />
              <span>{t(line)}</span>
            </li>
          ))}
        </ul>
        <div className="price">
          {tn('From {price} a month per agency · unlimited staff', { price: <strong>${cfg.priceUsd}</strong> })}
          <br />
          {t('{n}-day free trial, no card needed.', { n: cfg.trialDays })}
        </div>
      </div>
      <div className="auth-form">
        <div className="auth-lang">
          <ThemeSwitch />
          <LanguageSwitch />
        </div>
        <div className="auth-card">
          {mode === 'login' ? (
            <Login onSignedIn={onSignedIn} />
          ) : (
            <Signup onSignedIn={onSignedIn} trialDays={cfg.trialDays} />
          )}
          {cfg.allowSignup && (
            <p className="muted" style={{ marginTop: 18, textAlign: 'center' }}>
              {mode === 'login' ? t("New here? ") : t("Already have an account? ")}
              <a
                href={mode === 'login' ? '/signup' : '/'}
                onClick={(e) => {
                  e.preventDefault();
                  const next = mode === 'login' ? 'signup' : 'login';
                  setUrl(next === 'signup' ? '/signup' : '/');
                  setMode(next);
                }}
              >
                {mode === 'login' ? t("Start a free trial") : t("Sign in")}
              </a>
            </p>
          )}
          {mode === 'login' && <LegalLinks className="faint small" />}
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
        <h1>{t("Sign in")}</h1>
        <p className="muted" style={{ marginTop: 6 }}>
          {t("Welcome back.")}
        </p>
      </div>
      {SAMPLE && <DemoSignIn onSignedIn={onSignedIn} />}
      <Field label={t("Email")} htmlFor="login-email">
        <input id="login-email" className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
      </Field>
      <Field label={t("Password")} htmlFor="login-password">
        <input id="login-password" className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
      </Field>
      <ErrorNote error={error} />
      <button className="btn primary" type="submit" disabled={busy} style={{ height: 40 }}>
        {busy ? t("Signing in…") : t("Sign in")}
      </button>
      <p className="faint small" style={{ textAlign: 'center' }}>
        {t("Forgot your password? Ask your agency’s owner to set a new one in Settings → Users. Owners can ask us for a temporary one.")}
      </p>
    </form>
  );
}

/**
 * After signing in with a password someone else chose (a new login, or a
 * reset): pick your own before anything else. The server allows nothing else
 * until this is done.
 */
export function ChoosePasswordScreen({ name, onDone }: { name: string; onDone: () => Promise<void> }) {
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const { busy, error, submit } = useSubmit(async () => {
    if (password !== again) throw new Error(t("The two passwords are not the same."));
    await post('/me/password', { newPassword: password });
    await onDone();
  });
  const signOut = async () => {
    await post('/auth/logout').catch(() => {});
    await onDone();
  };
  return (
    <div className="solo">
      <div className="auth-lang">
        <ThemeSwitch />
        <LanguageSwitch />
      </div>
      <form onSubmit={submit} className="auth-card stack">
        <Logo className="solo-logo" />
        <div>
          <h1>{t("Choose your own password")}</h1>
          <p className="muted" style={{ marginTop: 6 }}>
            {t("Hello {name}. You signed in with a temporary password. Choose your own to continue: only you will know it.", { name })}
          </p>
        </div>
        <Field label={t("New password")} htmlFor="cp-new" hint={t("At least 8 characters.")}>
          <input id="cp-new" className="input" type="password" autoComplete="new-password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus />
        </Field>
        <Field label={t("Type it again")} htmlFor="cp-again">
          <input id="cp-again" className="input" type="password" autoComplete="new-password" minLength={8} value={again} onChange={(e) => setAgain(e.target.value)} required />
        </Field>
        <ErrorNote error={error} />
        <button className="btn primary" type="submit" disabled={busy} style={{ height: 40 }}>
          {busy ? t("Saving…") : t("Save and continue")}
        </button>
        <button className="btn ghost" type="button" onClick={signOut}>
          {t("Sign out")}
        </button>
      </form>
    </div>
  );
}

function Signup({ onSignedIn, trialDays }: { onSignedIn: () => Promise<void>; trialDays: number }) {
  const [companyName, setCompanyName] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { busy, error, submit } = useSubmit(async () => {
    await post('/auth/signup', {
      companyName,
      name,
      phone,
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
        <h1>{t("Start your free trial")}</h1>
        <p className="muted" style={{ marginTop: 6 }}>
          {t('{n} days free. No card, nothing to install.', { n: trialDays })}
        </p>
      </div>
      <Field label={t("Agency name")} htmlFor="su-company">
        <input id="su-company" className="input" value={companyName} onChange={(e) => setCompanyName(e.target.value)} required autoFocus placeholder={t("e.g. Hawler Star Travel")} />
      </Field>
      <Field label={t("Your name")} htmlFor="su-name">
        <input id="su-name" className="input" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required />
      </Field>
      <Field label={t("Phone number")} htmlFor="su-phone" hint={t("We use it only to help you get started.")}>
        <input
          id="su-phone"
          className="input"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          dir="ltr"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          required
          pattern="[+]?[0-9 ()\-]{7,30}"
          title={t("e.g. 0750 123 4567")}
          placeholder="0750 123 4567"
        />
      </Field>
      <Field label={t("Email")} htmlFor="su-email">
        <input id="su-email" className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      </Field>
      <Field label={t("Choose a password")} htmlFor="su-password" hint={t("At least 8 characters.")}>
        <input id="su-password" className="input" type="password" autoComplete="new-password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required />
      </Field>
      <ErrorNote error={error} />
      <button className="btn primary" type="submit" disabled={busy} style={{ height: 40 }}>
        {busy ? t("Creating your account…") : t("Create account")}
      </button>
      <p className="faint small" style={{ textAlign: 'center', margin: 0 }}>
        {tn('By creating an account you agree to the {terms} and the {privacy}.', {
          terms: <LegalLink page="terms" />,
          privacy: <LegalLink page="privacy" />,
        })}
      </p>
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
        <strong>{t("Live demo.")}</strong> {t("A sample agency is loaded, and everything you do stays in this browser. Pick who to sign in as:")}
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

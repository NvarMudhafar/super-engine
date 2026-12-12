import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { PLAN_LABELS, ROLE_LABELS, type Permission, type Plan } from '../shared/domain.ts';
import { ApiError, get, post, setUnauthorizedHandler, useLiveSync } from './lib/api.ts';
import { date } from './lib/format.ts';
import { Link, match, navigate, useLocation } from './lib/router.tsx';
import { SessionProvider, ToastProvider, useSession } from './lib/session.tsx';
import type { Me } from './lib/types.ts';
import { DEMO, DEMO_ACCOUNTS, DEMO_PASSWORD, OFFICE, SAMPLE, SESSION_EVENT, demoHooks } from './lib/env.ts';
import { Icon, LanguageSwitch, ThemeSwitch } from './components/ui.tsx';
import { LegalLinks, Logo, PRODUCT } from './components/brand.tsx';
import { AuthScreen, ChoosePasswordScreen } from './pages/Auth.tsx';
import { Dashboard } from './pages/Dashboard.tsx';
import { BookingsPage } from './pages/Bookings.tsx';
import { BookingFormPage } from './pages/BookingForm.tsx';
import { BookingPage } from './pages/BookingDetail.tsx';
import { PartiesPage, PartyPage } from './pages/Parties.tsx';
import { AccountLedgerPage, CashPage, VoucherPage } from './pages/Cash.tsx';
import { ReportsPage } from './pages/Reports.tsx';
import { JournalPage } from './pages/Journal.tsx';
import { SettingsPage } from './pages/Settings.tsx';
import { BillingPage } from './pages/Billing.tsx';
import { AdminPage } from './pages/Admin.tsx';
import { PrintBooking, PrintStatement, PrintVoucher, PrintItinerary, PrintTravelVoucher } from './pages/Print.tsx';
import { t, tp, useLang } from './lib/i18n.tsx';

export function App() {
  // Re-render everything when the language changes.
  const lang = useLang();
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [fatal, setFatal] = useState<string>();

  const load = useCallback(async () => {
    try {
      setMe(await get<Me>('/me'));
      setFatal(undefined);
    } catch (e) {
      if ((e as ApiError).status === 401) setMe(null);
      else setFatal((e as Error).message);
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => setMe(null));
    void load();
    const reload = () => void load();
    window.addEventListener(SESSION_EVENT, reload);
    return () => window.removeEventListener(SESSION_EVENT, reload);
  }, [load]);

  if (fatal && me === undefined) {
    return (
      <div className="empty">
        <h3>{t("Could not load the app")}</h3>
        <p>{fatal}</p>
        <button className="btn" onClick={() => void load()}>
          {t("Try again")}
        </button>
      </div>
    );
  }
  if (me === undefined) return <div className="empty faint">{t("Loading…")}</div>;
  if (me === null) return <AuthScreen key={lang} onSignedIn={load} />;
  if (me.user.mustChangePassword) return <ChoosePasswordScreen key={lang} name={me.user.name} onDone={load} />;
  return (
    <ToastProvider>
      <SessionProvider me={me} reload={load}>
        <Routes key={lang} />
      </SessionProvider>
    </ToastProvider>
  );
}

function Routes() {
  const { path } = useLocation();
  let m: Record<string, string> | null;
  if ((m = match('/print/booking/:id', path))) return <PrintBooking id={Number(m.id)} />;
  if ((m = match('/print/voucher/:id', path))) return <PrintVoucher id={Number(m.id)} />;
  if ((m = match('/print/itinerary/:id', path))) return <PrintItinerary id={Number(m.id)} />;
  if ((m = match('/print/travel-voucher/:id', path))) return <PrintTravelVoucher id={Number(m.id)} />;
  if ((m = match('/print/statement/:id', path))) return <PrintStatement id={Number(m.id)} />;
  return <Shell>{screen(path)}</Shell>;
}

function screen(path: string): ReactNode {
  let m: Record<string, string> | null;
  if (path === '/') return <Dashboard />;
  if (path === '/bookings') return <BookingsPage />;
  if (path === '/bookings/new') return <BookingFormPage />;
  if ((m = match('/bookings/:id/edit', path))) return <BookingFormPage id={Number(m.id)} />;
  if ((m = match('/bookings/:id', path))) return <BookingPage key={m.id} id={Number(m.id)} />;
  if (path === '/customers') return <PartiesPage kind="customer" />;
  if ((m = match('/customers/:id', path))) return <PartyPage key={m.id} kind="customer" id={Number(m.id)} />;
  if (path === '/suppliers') return <PartiesPage kind="supplier" />;
  if ((m = match('/suppliers/:id', path))) return <PartyPage key={m.id} kind="supplier" id={Number(m.id)} />;
  if (path === '/cash') return <CashPage />;
  if ((m = match('/cash/accounts/:id', path))) return <AccountLedgerPage key={m.id} id={Number(m.id)} />;
  if ((m = match('/cash/vouchers/:id', path))) return <VoucherPage key={m.id} id={Number(m.id)} />;
  if (path === '/reports') return <ReportsPage />;
  if (path === '/journal') return <JournalPage />;
  if (path === '/settings') return <SettingsPage />;
  if (path === '/billing') return <BillingPage />;
  if (path === '/admin') return <AdminPage />;
  return (
    <div className="empty">
      <h3>{t("Page not found")}</h3>
      <Link to="/">{t("Back to the dashboard")}</Link>
    </div>
  );
}

interface NavItem {
  to: string;
  label: string;
  icon: string;
  show?: (s: { can: (p: Permission) => boolean; me: Me; tools: boolean }) => boolean;
}

const NAV: { section?: string; items: NavItem[] }[] = [
  {
    items: [
      { to: '/', label: 'Home', icon: 'dashboard' },
      { to: '/bookings', label: 'Bookings', icon: 'ticket' },
      { to: '/customers', label: 'Customers', icon: 'users' },
      { to: '/suppliers', label: 'Suppliers', icon: 'truck' },
      { to: '/cash', label: 'Cash & bank', icon: 'wallet', show: ({ can }) => can('finance.view') },
      { to: '/reports', label: 'Reports', icon: 'chart', show: ({ can }) => can('finance.view') },
    ],
  },
  {
    section: 'Accountant tools',
    items: [{ to: '/journal', label: 'Journal', icon: 'book', show: ({ tools }) => tools }],
  },
  {
    section: 'Your agency',
    items: [
      { to: '/settings', label: 'Settings', icon: 'gear' },
      { to: '/billing', label: 'Subscription', icon: 'card', show: ({ can }) => can('company.manage') && !OFFICE },
      { to: '/admin', label: 'Platform admin', icon: 'shield', show: ({ me }) => me.user.isPlatformAdmin },
    ],
  },
];

function isActive(to: string, path: string) {
  return to === '/' ? path === '/' : path === to || path.startsWith(`${to}/`);
}

function Shell({ children }: { children: ReactNode }) {
  const { me, can, tools } = useSession();
  const { path } = useLocation();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  // Changes made on another device show up here without a reload.
  useLiveSync(true);

  const signOut = async () => {
    await post('/auth/logout').catch(() => {});
    navigate('/', { replace: true });
    if (DEMO) window.dispatchEvent(new Event(SESSION_EVENT));
    else location.reload();
  };

  const initials = me.user.name
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <div className={`shell ${open ? 'nav-open' : ''}`}>
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      <aside className="sidebar" aria-label={t("Main navigation")}>
        <div className="brand">
          {me.product.appName === PRODUCT ? <Logo className="brand-logo" /> : <div className="brand-name">{me.product.appName}</div>}
          <div className="brand-company" title={me.company.name}>
            {me.company.name}
          </div>
        </div>
        <nav className="nav">
          {NAV.map((group, i) => {
            const items = group.items.filter((it) => !it.show || it.show({ can, me, tools }));
            if (items.length === 0) return null;
            return (
              <div key={i} style={{ display: 'contents' }}>
                {group.section && <div className="nav-section">{t(group.section)}</div>}
                {items.map((it) => (
                  <Link key={it.to} to={it.to} className={isActive(it.to, path) ? 'active' : ''} aria-current={isActive(it.to, path) ? 'page' : undefined}>
                    <Icon name={it.icon} />
                    {t(it.label)}
                  </Link>
                ))}
              </div>
            );
          })}
        </nav>
        <div className="sidebar-foot">
          <div className="foot-switches">
            <LanguageSwitch />
            <ThemeSwitch />
          </div>
          <div className="user-chip">
            <div className="avatar" aria-hidden="true">
              {initials}
            </div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="cell-main" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {me.user.name}
              </div>
              <div className="cell-sub">{t(ROLE_LABELS[me.user.role])}</div>
            </div>
            <button className="btn ghost icon" onClick={signOut} title={t("Sign out")} aria-label={t("Sign out")}>
              <Icon name="logout" />
            </button>
          </div>
          <LegalLinks className="faint small" />
        </div>
      </aside>
      <div className="main">
        <div className="topbar">
          <button className="btn ghost icon" onClick={() => setOpen(true)} aria-label={t("Open menu")}>
            <Icon name="menu" />
          </button>
          <strong style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{me.company.name}</strong>
        </div>
        {SAMPLE && <DemoBanner />}
        <SubscriptionBanner />
        <main className="content">{children}</main>
      </div>
    </div>
  );
}

function SubscriptionBanner() {
  const { me, can } = useSession();
  const s = me.subscription;
  const link = can('company.manage') ? (
    <Link to="/billing">{t("See subscription")}</Link>
  ) : null;
  if (s.state === 'suspended') {
    return (
      <div className="banner bad" role="status">
        <Icon name="alert" size={16} />
        <span>{t("This account is suspended and read-only. Your data is safe — contact us to restore it.")}</span> {link}
      </div>
    );
  }
  if (s.state === 'expired') {
    return (
      <div className="banner bad" role="status">
        <Icon name="alert" size={16} />
        <span>
          {t('Your subscription ended on {date}. Everything is still readable, but nothing new can be saved until it is renewed.', {
            date: date(s.accessUntil),
          })}
        </span>{' '}
        {link}
      </div>
    );
  }
  if (s.state === 'trial') {
    return (
      <div className="banner info" role="status">
        <span>
          {s.daysLeft <= 0
            ? t('Free trial: last day today. After that, ${price} a month.', { price: me.product.prices[me.company.plan] })
            : tp(
                'Free trial: {n} day left (until {date}). After that, ${price} a month.',
                'Free trial: {n} days left (until {date}). After that, ${price} a month.',
                s.daysLeft,
                { date: date(s.trialEndsAt), price: me.product.prices[me.company.plan] },
              )}
        </span>{' '}
        {link}
      </div>
    );
  }
  if (s.state === 'active' && s.daysLeft <= 5) {
    return (
      <div className="banner warn" role="status">
        <Icon name="alert" size={16} />
        <span>{t('Your subscription is paid until {date}. Renew soon to avoid interruption.', { date: date(s.accessUntil) })}</span> {link}
      </div>
    );
  }
  return null;
}

/** Demo only: switch between the three roles, or start the demo agency again. */
function DemoBanner() {
  const { me } = useSession();
  const [confirmReset, setConfirmReset] = useState(false);
  const switchTo = async (email: string) => {
    await post('/auth/login', { email, password: DEMO_PASSWORD });
    navigate('/', { replace: true });
    window.dispatchEvent(new Event(SESSION_EVENT));
  };
  // The demo agency's owner is also the platform admin, so it can flip its own plan.
  const setPlan = async (plan: Plan) => {
    const owner = DEMO_ACCOUNTS[0].email;
    if (me.user.email !== owner) await post('/auth/login', { email: owner, password: DEMO_PASSWORD });
    await post(`/admin/companies/${me.company.id}/plan`, { plan });
    if (me.user.email !== owner) await post('/auth/login', { email: me.user.email, password: DEMO_PASSWORD });
    window.dispatchEvent(new Event(SESSION_EVENT));
  };
  return (
    <div className="banner demo" role="region" aria-label={t("Demo controls")}>
      <strong>{t("Live demo")}</strong>
      <LanguageSwitch compact />
      <span className="demo-note">{t("Sample agency · your changes stay in this browser.")}</span>
      <span className="spacer" />
      <span className="demo-note">{t("Plan")}</span>
      <div className="segmented" role="radiogroup" aria-label={t("Plan")}>
        {(['basic', 'pro'] as const).map((plan) => (
          <button
            key={plan}
            type="button"
            role="radio"
            aria-checked={me.company.plan === plan}
            className={me.company.plan === plan ? 'on' : ''}
            onClick={() => setPlan(plan)}
          >
            {t(PLAN_LABELS[plan])}
          </button>
        ))}
      </div>
      <span className="demo-note">{t("View as")}</span>
      <div className="segmented" role="radiogroup" aria-label={t("View as")}>
        {DEMO_ACCOUNTS.map((a) => (
          <button
            key={a.email}
            type="button"
            role="radio"
            aria-checked={me.user.email === a.email}
            className={me.user.email === a.email ? 'on' : ''}
            onClick={() => switchTo(a.email)}
          >
            {t(a.role)}
          </button>
        ))}
      </div>
      {confirmReset ? (
        <span className="row">
          <span className="demo-note">{t("Start over with fresh sample data?")}</span>
          <button type="button" className="btn sm danger solid" onClick={() => demoHooks.reset?.()}>
            {t("Reset")}
          </button>
          <button type="button" className="btn sm" onClick={() => setConfirmReset(false)}>
            {t("Keep")}
          </button>
        </span>
      ) : (
        <button type="button" className="btn sm ghost" onClick={() => setConfirmReset(true)}>
          {t("Reset demo")}
        </button>
      )}
    </div>
  );
}

/** English / کوردی, kept per browser. */

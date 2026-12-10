import { useEffect, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { CURRENCIES, CURRENCY_CODES, MONEY_KINDS, ROLE_LABELS, ROLES, type Currency, type MoneyKind, type Role } from '../../shared/domain.ts';
import { del, patch, post, put, useQuery } from '../lib/api.ts';
import { dateTime, money, rateText } from '../lib/format.ts';
import { setQuery, useLocation } from '../lib/router.tsx';
import { useSession, useToast } from '../lib/session.tsx';
import type { Account, UserRow } from '../lib/types.ts';
import { Badge, Card, ErrorNote, Field, FormModal, Icon, Loading, Page } from '../components/ui.tsx';
import { accountName } from '../lib/labels.ts';
import { t } from '../lib/i18n.tsx';
import { ExportSettings } from './Export.tsx';
import { shrinkLogo, useAgencyLogo } from '../lib/logo.ts';
import { APRICOT, Fold } from '../components/brand.tsx';

type Tab = 'company' | 'rates' | 'accounts' | 'users' | 'activity' | 'export' | 'me';

export function SettingsPage() {
  const { can } = useSession();
  const { query } = useLocation();
  const tabs: { key: Tab; label: string; show: boolean }[] = [
    { key: 'company', label: t("Company"), show: can('company.manage') },
    { key: 'rates', label: t("Dollar rate"), show: can('settings.manage') },
    { key: 'accounts', label: t("Cash boxes & expense types"), show: can('settings.manage') },
    { key: 'users', label: t("Staff"), show: can('users.manage') },
    { key: 'activity', label: t("Who did what"), show: can('users.manage') },
    { key: 'export', label: t("Export to Excel"), show: can('finance.view') },
    { key: 'me', label: t("My account"), show: true },
  ];
  const visible = tabs.filter((tb) => tb.show);
  const tab = visible.find((tb) => tb.key === query.get('tab'))?.key ?? visible[0].key;
  // On a phone the tabs scroll sideways: keep the open one in view.
  useEffect(() => {
    document.querySelector('.tabs .on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [tab]);
  return (
    <Page title={t("Settings")}>
      <div className="tabs" role="tablist">
        {visible.map((tb) => (
          <button key={tb.key} role="tab" aria-selected={tab === tb.key} className={tab === tb.key ? 'on' : ''} onClick={() => setQuery({ tab: tb.key })}>
            {tb.label}
          </button>
        ))}
      </div>
      {tab === 'company' && <CompanySettings />}
      {tab === 'rates' && <RatesSettings />}
      {tab === 'accounts' && <AccountsSettings />}
      {tab === 'users' && <UsersSettings />}
      {tab === 'activity' && <Activity />}
      {tab === 'export' && <ExportSettings />}
      {tab === 'me' && <MyAccount />}
    </Page>
  );
}

function SaveBar({ busy, error, label }: { busy: boolean; error?: string; label?: string }) {
  return (
    <div className="stack" style={{ gap: 10 }}>
      <ErrorNote error={error} />
      <div>
        <button className="btn primary" type="submit" disabled={busy}>
          {busy ? t("Saving…") : (label ?? t('Save'))}
        </button>
      </div>
    </div>
  );
}

function useSave(fn: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await fn();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, submit };
}

/* --------------------------------------------------------------- company */

function CompanySettings() {
  const { me, reload } = useSession();
  const toast = useToast();
  const c = me.company;
  const [f, setF] = useState({
    name: c.name,
    phone: c.phone ?? '',
    email: c.email ?? '',
    address: c.address ?? '',
    city: c.city ?? '',
    invoiceNote: c.invoiceNote ?? '',
    baseCurrency: c.baseCurrency,
    currencies: c.currencies,
    docAccent: c.docAccent,
    docFold: c.docFold,
  });
  const set = (k: keyof typeof f, v: (typeof f)[keyof typeof f]) => setF((x) => ({ ...x, [k]: v }));
  const save = useSave(async () => {
    await patch('/company', f);
    await reload();
    toast(t("Company details saved"));
  });
  return (
    <div className="stack" style={{ maxWidth: 760 }}>
    <LogoSettings />
    <form onSubmit={save.submit} className="stack">
      <Card title={t("Details on your invoices and statements")}>
        <div className="form-grid">
          <Field label={t("Company name")} className="full" htmlFor="c-name">
            <input id="c-name" className="input" value={f.name} onChange={(e) => set('name', e.target.value)} required />
          </Field>
          <Field label={t("Phone")} htmlFor="c-phone">
            <input id="c-phone" className="input" value={f.phone} onChange={(e) => set('phone', e.target.value)} />
          </Field>
          <Field label={t("Email")} htmlFor="c-email">
            <input id="c-email" className="input" type="email" value={f.email} onChange={(e) => set('email', e.target.value)} />
          </Field>
          <Field label={t("Address")} htmlFor="c-address">
            <input id="c-address" className="input" value={f.address} onChange={(e) => set('address', e.target.value)} placeholder={t("Street, building")} />
          </Field>
          <Field label={t("City")} htmlFor="c-city">
            <input id="c-city" className="input" value={f.city} onChange={(e) => set('city', e.target.value)} placeholder={t("Erbil")} />
          </Field>
          <Field label={t("Note printed on invoices")} className="full" htmlFor="c-note" hint={t("Bank details, cancellation terms, a thank-you.")}>
            <textarea id="c-note" className="textarea" value={f.invoiceNote} onChange={(e) => set('invoiceNote', e.target.value)} />
          </Field>
        </div>
      </Card>
      <DocumentLook accent={f.docAccent} fold={f.docFold} onAccent={(v) => set('docAccent', v)} onFold={(v) => set('docFold', v)} />
      <Card title={t("Currencies")}>
        <div className="form-grid">
          <Field label={t("Show totals in")} htmlFor="c-base" hint={t("Can't change once you have bookings or payments.")}>
            <select id="c-base" className="select" value={f.baseCurrency} onChange={(e) => set('baseCurrency', e.target.value as Currency)}>
              {f.currencies.map((cur) => (
                <option key={cur} value={cur}>
                  {cur} — {t(CURRENCIES[cur].name)}
                </option>
              ))}
            </select>
          </Field>
          <div className="field">
            <span className="label" style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink-2)' }}>
              {t("Currencies you deal in")}
            </span>
            <div className="row" style={{ gap: 14 }}>
              {CURRENCY_CODES.map((cur) => (
                <label key={cur} className="check" title={t(CURRENCIES[cur].name)}>
                  <input
                    type="checkbox"
                    checked={f.currencies.includes(cur)}
                    disabled={cur === f.baseCurrency}
                    onChange={(e) =>
                      set('currencies', e.target.checked ? [...f.currencies, cur] : f.currencies.filter((x) => x !== cur))
                    }
                  />
                  {cur}
                </label>
              ))}
            </div>
          </div>
        </div>
      </Card>
      <SaveBar busy={save.busy} error={save.error} />
    </form>
    </div>
  );
}

/** Suggested highlight colours; null is Folio's own apricot. Any other colour can be picked too. */
const DOC_COLOURS: { hex: string | null; name: string }[] = [
  { hex: null, name: 'Folio apricot' },
  { hex: '#0C5E57', name: 'Teal' },
  { hex: '#1C3A78', name: 'Navy' },
  { hex: '#2B7BB9', name: 'Blue' },
  { hex: '#C0392B', name: 'Red' },
  { hex: '#E8AA28', name: 'Gold' },
  { hex: '#2E7D32', name: 'Green' },
  { hex: '#6B4FA0', name: 'Purple' },
  { hex: '#6B7280', name: 'Grey' },
];

/** How invoices, receipts and statements look: the highlight colour and the folded corner, with a preview. */
function DocumentLook({
  accent,
  fold,
  onAccent,
  onFold,
}: {
  accent: string | null;
  fold: boolean;
  onAccent: (hex: string | null) => void;
  onFold: (on: boolean) => void;
}) {
  const { me } = useSession();
  const logo = useAgencyLogo();
  const shown = accent ?? APRICOT;
  const custom = accent != null && !DOC_COLOURS.some((c) => c.hex === accent);
  return (
    <Card title={t("How your documents look")}>
      <div className="doc-look">
        <div className="stack" style={{ gap: 18, flex: '1 1 300px' }}>
          <div className="field">
            <span className="label" id="doc-accent-label" style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink-2)' }}>
              {t("Highlight colour")}
            </span>
            <div className="swatches" role="group" aria-labelledby="doc-accent-label">
              {DOC_COLOURS.map((c) => (
                <button
                  key={c.name}
                  type="button"
                  className="swatch"
                  style={{ background: c.hex ?? APRICOT }}
                  aria-pressed={accent === c.hex}
                  aria-label={t(c.name)}
                  title={t(c.name)}
                  onClick={() => onAccent(c.hex)}
                />
              ))}
              <label className={`swatch custom${custom ? ' on' : ''}`} title={t("Your own colour")} style={custom ? { background: shown } : undefined}>
                {!custom && <Icon name="plus" size={14} />}
                <input
                  type="color"
                  className="sr-only"
                  value={shown.toLowerCase()}
                  onChange={(e) => onAccent(e.target.value.toUpperCase())}
                  aria-label={t("Your own colour")}
                />
              </label>
            </div>
            <div className="hint">{t("Used for the total on invoices, receipts and statements, and for the folded corner.")}</div>
          </div>
          <label className="check">
            <input type="checkbox" checked={fold} onChange={(e) => onFold(e.target.checked)} />
            {t("Folded corner at the top of the page")}
          </label>
        </div>
        <div className={`doc-preview${fold ? '' : ' no-fold'}`} style={{ '--doc-accent': shown } as CSSProperties} aria-hidden="true">
          {fold && <Fold color={shown} />}
          <div className="dp-head">
            {logo ? <img src={logo} alt="" /> : <strong>{me.company.name}</strong>}
            <strong className="dp-title">{t("INVOICE")}</strong>
          </div>
          <div className="dp-line" />
          <div className="dp-line" />
          <div className="dp-line short" />
          <div className="dp-total">
            <span>{t("Total")}</span>
            <strong className="num">$412.00</strong>
          </div>
        </div>
      </div>
    </Card>
  );
}

/** The agency's logo: uploaded at once (no Save), shrunk in the browser first. */
function LogoSettings() {
  const { me, reload } = useSession();
  const toast = useToast();
  const logo = useAgencyLogo();
  const has = me.company.logoVersion != null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(undefined);
    try {
      await fn();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const upload = (file: File | undefined) =>
    file &&
    run(async () => {
      await put('/company/logo', { logo: await shrinkLogo(file) });
      await reload();
      toast(t("Logo saved"));
    });
  const remove = () =>
    run(async () => {
      await del('/company/logo');
      await reload();
      toast(t("Logo removed"));
    });
  return (
    <Card title={t("Your logo")}>
      <div className="logo-setting">
        <div className="logo-preview" aria-live="polite">
          {logo ? <img src={logo} alt={t("Your logo")} /> : <span className="faint small">{has ? t("Loading…") : t("No logo yet")}</span>}
        </div>
        <div className="stack" style={{ gap: 10 }}>
          <p className="muted" style={{ margin: 0 }}>
            {t("Printed at the top of your invoices, receipts and statements. A wide logo on a white or clear background looks best.")}
          </p>
          <div className="row">
            <label className={`btn ${busy ? 'disabled' : ''}`}>
              <Icon name="plus" size={16} /> {has ? t("Change logo") : t("Upload logo")}
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                disabled={busy}
                onChange={(e) => {
                  upload(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
            {has && (
              <button type="button" className="btn ghost" onClick={remove} disabled={busy}>
                {t("Remove")}
              </button>
            )}
          </div>
          <ErrorNote error={error} />
        </div>
      </div>
    </Card>
  );
}

/* ----------------------------------------------------------------- rates */

function RatesSettings() {
  const { me, reload } = useSession();
  const toast = useToast();
  const others = me.company.currencies.filter((c) => c !== 'USD');
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(others.map((c) => [c, String(me.rates[c] ?? '')])),
  );
  const save = useSave(async () => {
    const rates: Record<string, number> = {};
    for (const c of others) {
      const n = Number(values[c].replace(/,/g, ''));
      if (!Number.isFinite(n) || n <= 0) throw new Error(t('Enter a rate for {currency}.', { currency: c }));
      rates[c] = n;
    }
    await put('/rates', { rates });
    await reload();
    toast(t("Exchange rates saved"));
  });
  return (
    <form onSubmit={save.submit} className="stack" style={{ maxWidth: 620 }}>
      <Card title={t("Today's rate")}>
        <p className="muted">
          {t("How many dinars you get for one dollar today: the market rate you actually use, not the official one. Change it whenever the rate moves. Past bookings and payments keep the rate of their own day.")}
        </p>
        {others.length === 0 ? (
          <p className="faint">{t("Only US dollars are switched on. Add currencies under Company.")}</p>
        ) : (
          <div className="stack" style={{ gap: 12 }}>
            {others.map((c) => (
              <div key={c} className="row" style={{ gap: 12 }}>
                <span className="num" style={{ width: 70 }}>
                  {t("1 USD =")}
                </span>
                <div className="input-group" style={{ maxWidth: 260, flex: 1 }}>
                  <input
                    className="input num"
                    inputMode="decimal"
                    aria-label={t('{currency} per US dollar', { currency: c })}
                    value={values[c]}
                    onChange={(e) => setValues((v) => ({ ...v, [c]: e.target.value }))}
                  />
                  <span className="addon">{c}</span>
                </div>
                <span className="faint small">{t(CURRENCIES[c].name)}</span>
              </div>
            ))}
          </div>
        )}
        <p className="faint small" style={{ marginTop: 14, marginBottom: 0 }}>
          {t('Last updated: {when}.', { when: me.company.ratesUpdatedAt ? dateTime(me.company.ratesUpdatedAt) : t('never (still the starting defaults)') })}
          {me.rates.IQD ? ` ${t('Currently 1 USD = {rate} IQD.', { rate: rateText(me.rates.IQD) })}` : ''}
        </p>
      </Card>
      {others.length > 0 && <SaveBar busy={save.busy} error={save.error} label={t("Save rates")} />}
    </form>
  );
}

/* -------------------------------------------------------------- accounts */

function AccountsSettings() {
  const { tools } = useSession();
  const { me } = useSession();
  const toast = useToast();
  const q = useQuery<{ accounts: Account[] }>('/accounts');
  const [modal, setModal] = useState<'money' | 'expense' | { rename: Account } | null>(null);
  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <Loading />;
  const money_ = q.data.accounts.filter((a) => a.role === 'money');
  const expenses = q.data.accounts.filter((a) => a.role === 'expense');

  const toggleArchive = async (a: Account) => {
    try {
      await patch(`/accounts/${a.id}`, { archived: !a.archived });
      toast(a.archived ? t('{name} restored', { name: accountName(a.name) }) : t('{name} archived', { name: accountName(a.name) }));
      q.reload();
    } catch (err) {
      toast((err as Error).message, 'bad');
    }
  };

  const row = (a: Account, extra?: ReactNode) => (
    <tr key={a.id} className={a.archived ? 'void' : ''}>
      <td>
        {tools && <span className="faint">{a.code} </span>}
        {accountName(a.name)}
      </td>
      {extra}
      <td className="right nowrap">
        <button className="btn sm ghost" onClick={() => setModal({ rename: a })}>
          {t("Rename")}
        </button>
        {!a.system && (
          <button className="btn sm ghost" onClick={() => toggleArchive(a)}>
            {a.archived ? t("Restore") : t("Archive")}
          </button>
        )}
      </td>
    </tr>
  );

  return (
    <div className="stack" style={{ maxWidth: 860 }}>
      <Card
        title={t("Cash boxes, bank accounts and wallets")}
        actions={
          <button className="btn sm" onClick={() => setModal('money')}>
            <Icon name="plus" size={14} /> {t("Add")}
          </button>
        }
        flush
      >
        <table className="table">
          <thead>
            <tr>
              <th>{t("Name")}</th>
              <th>{t("Kind")}</th>
              <th className="num">{t("Balance")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {money_.map((a) =>
              row(
                a,
                <>
                  <td>{t(MONEY_KINDS.find((k) => k.key === a.moneyKind)?.label.split(' (')[0] ?? a.moneyKind ?? '')}</td>
                  <td className="num">{a.currency ? money(a.balances?.[a.currency] ?? 0, a.currency) : ''}</td>
                </>,
              ),
            )}
          </tbody>
        </table>
      </Card>
      <Card
        title={t("Expense types")}
        actions={
          <button className="btn sm" onClick={() => setModal('expense')}>
            <Icon name="plus" size={14} /> {t("Add")}
          </button>
        }
        flush
      >
        <table className="table">
          <tbody>{expenses.map((a) => row(a))}</tbody>
        </table>
      </Card>
      <p className="faint small">
        {t("Archive anything you no longer use: its history stays, but nothing new can go into it.")}
        {tools && t(" Sales and cost accounts for each service, customer and supplier balances and the currency exchange account are built in.")}
      </p>

      {modal === 'money' && (
        <NewMoneyAccount
          currencies={me.company.currencies}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            toast(t("Account added"));
            q.reload();
          }}
        />
      )}
      {modal === 'expense' && (
        <SimpleNameForm
          title={t("New expense type")}
          onClose={() => setModal(null)}
          onSubmit={async (name) => {
            await post('/accounts', { role: 'expense', name });
            setModal(null);
            toast(t("Expense type added"));
            q.reload();
          }}
        />
      )}
      {modal && typeof modal === 'object' && (
        <SimpleNameForm
          title={t('Rename {name}', { name: accountName(modal.rename.name) })}
          initial={modal.rename.name}
          onClose={() => setModal(null)}
          onSubmit={async (name) => {
            await patch(`/accounts/${modal.rename.id}`, { name });
            setModal(null);
            toast(t("Renamed"));
            q.reload();
          }}
        />
      )}
    </div>
  );
}

function NewMoneyAccount({ currencies, onClose, onSaved }: { currencies: Currency[]; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState<Currency>(currencies[0]);
  const [kind, setKind] = useState<MoneyKind>('bank');
  return (
    <FormModal
      title={t("Add a cash box, bank account or wallet")}
      onClose={onClose}
      onSubmit={async () => {
        await post('/accounts', { role: 'money', name, currency, moneyKind: kind });
        onSaved();
      }}
    >
      <div className="form-grid">
        <Field label={t("Name")} className="full" htmlFor="ma-name">
          <input id="ma-name" className="input" value={name} onChange={(e) => setName(e.target.value)} required autoFocus placeholder={t("e.g. FIB – USD, Cihan Bank IQD")} />
        </Field>
        <Field label={t("Kind")} htmlFor="ma-kind">
          <select id="ma-kind" className="select" value={kind} onChange={(e) => setKind(e.target.value as MoneyKind)}>
            {MONEY_KINDS.map((k) => (
              <option key={k.key} value={k.key}>
                {t(k.label)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("Currency")} htmlFor="ma-cur" hint={t("An account holds one currency.")}>
          <select id="ma-cur" className="select" value={currency} onChange={(e) => setCurrency(e.target.value as Currency)}>
            {currencies.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
      </div>
    </FormModal>
  );
}

function SimpleNameForm({ title, initial = '', onClose, onSubmit }: { title: string; initial?: string; onClose: () => void; onSubmit: (name: string) => Promise<void> }) {
  const [name, setName] = useState(initial);
  return (
    <FormModal title={title} onClose={onClose} onSubmit={() => onSubmit(name)}>
      <Field label={t("Name")} htmlFor="sn-name">
        <input id="sn-name" className="input" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
      </Field>
    </FormModal>
  );
}

/* ----------------------------------------------------------------- users */

const ROLE_HELP: Record<Role, string> = {
  owner: 'Everything, including users, company details and the subscription.',
  accountant: 'All bookings, money and reports. Cannot manage users or the subscription.',
  agent: 'Creates bookings, takes customer payments and records refunds. Can’t see reports, cash balances or costs.',
};

function UsersSettings() {
  const { me } = useSession();
  const toast = useToast();
  const q = useQuery<{ users: UserRow[] }>('/users');
  const [modal, setModal] = useState<'new' | UserRow | null>(null);
  const [removing, setRemoving] = useState<UserRow | null>(null);
  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <Loading />;
  return (
    <div className="stack" style={{ maxWidth: 900 }}>
      <Card
        title={t("Staff")}
        actions={
          <button className="btn sm primary" onClick={() => setModal('new')}>
            <Icon name="plus" size={14} /> {t("Add user")}
          </button>
        }
        flush
      >
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>{t("Name")}</th>
                <th>{t("Role")}</th>
                <th>{t("Last sign-in")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {q.data.users.map((u) => (
                <tr key={u.id} className={u.active ? '' : 'void'}>
                  <td>
                    <div className="cell-main">
                      {u.name} {u.id === me.user.id && <Badge>{t("You")}</Badge>}
                    </div>
                    <div className="cell-sub">{u.email}</div>
                  </td>
                  <td>
                    {t(ROLE_LABELS[u.role])} {!u.active && <Badge>{t("Switched off")}</Badge>}
                  </td>
                  <td className="nowrap">{u.lastLoginAt ? dateTime(u.lastLoginAt) : t("Never")}</td>
                  <td className="right nowrap">
                    <button className="btn sm ghost" onClick={() => setModal(u)}>
                      {t("Edit")}
                    </button>
                    {u.id !== me.user.id && (
                      <>
                        {' '}
                        <button className="btn sm ghost danger" onClick={() => setRemoving(u)}>
                          {t("Remove")}
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <Card title={t("What each role can do")}>
        <dl className="dl">
          {ROLES.map((r) => (
            <div key={r} style={{ display: 'contents' }}>
              <dt>{t(ROLE_LABELS[r])}</dt>
              <dd>{t(ROLE_HELP[r])}</dd>
            </div>
          ))}
        </dl>
      </Card>
      {removing && (
        <FormModal
          title={t('Remove {name} from the team?', { name: removing.name })}
          submitLabel={t("Remove")}
          danger
          onClose={() => setRemoving(null)}
          onSubmit={async () => {
            await del(`/users/${removing.id}`);
            setRemoving(null);
            toast(t('{name} removed', { name: removing.name }));
            q.reload();
          }}
        >
          <p className="muted">
            {t("They are signed out everywhere and can't sign in again. Their email is freed, so it can be used for a new account. Their name stays on the bookings and payments they recorded. This can't be undone.")}
          </p>
          <p className="muted">{t("To stop someone signing in for a while instead, edit them and untick “Can sign in”.")}</p>
        </FormModal>
      )}
      {modal && (
        <UserForm
          user={modal === 'new' ? undefined : modal}
          onClose={() => setModal(null)}
          onSaved={(msg) => {
            setModal(null);
            toast(msg);
            q.reload();
          }}
        />
      )}
    </div>
  );
}

function UserForm({ user, onClose, onSaved }: { user?: UserRow; onClose: () => void; onSaved: (msg: string) => void }) {
  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [role, setRole] = useState<Role>(user?.role ?? 'agent');
  const [password, setPassword] = useState('');
  const [active, setActive] = useState(user?.active ?? true);
  return (
    <FormModal
      title={user ? t('Edit {name}', { name: user.name }) : t("Add a user")}
      onClose={onClose}
      onSubmit={async () => {
        if (user) {
          await patch(`/users/${user.id}`, { name, role, active, password: password || undefined });
          onSaved(t('User updated'));
        } else {
          await post('/users', { name, email, role, password });
          onSaved(t('{name} can now sign in', { name }));
        }
      }}
    >
      <div className="form-grid">
        <Field label={t("Name")} htmlFor="u-name">
          <input id="u-name" className="input" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
        </Field>
        <Field label={t("Email (their sign-in)")} htmlFor="u-email">
          <input id="u-email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required disabled={!!user} />
        </Field>
        <Field label={t("Role")} htmlFor="u-role" hint={t(ROLE_HELP[role])} className="full">
          <select id="u-role" className="select" value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {t(ROLE_LABELS[r])}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label={user ? t("New password") : t("Temporary password")}
          htmlFor="u-pw"
          hint={user ? t("Leave empty to keep their password. Setting one signs them out everywhere, and they choose their own when they next sign in.") : t("At least 8 characters. Give it to them in person; they choose their own the first time they sign in.")}
          className="full"
        >
          <input id="u-pw" className="input" type="text" autoComplete="new-password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required={!user} />
        </Field>
        {user && (
          <label className="check full">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
            {t("Can sign in (untick when someone leaves — their history stays)")}
          </label>
        )}
      </div>
    </FormModal>
  );
}

/* -------------------------------------------------------------- activity */

function Activity() {
  const q = useQuery<{ rows: { id: number; action: string; detail: string | null; createdAt: string; userName: string | null }[] }>('/audit');
  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <Loading />;
  return (
    <Card title={t("Recent activity")} flush>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>{t("When")}</th>
              <th>{t("Who")}</th>
              <th>{t("What")}</th>
            </tr>
          </thead>
          <tbody>
            {q.data.rows.map((r) => (
              <tr key={r.id}>
                <td className="nowrap">{dateTime(r.createdAt)}</td>
                <td>{r.userName ?? t("System")}</td>
                <td>
                  <span className="cell-main">{r.action.replace(/[._]/g, ' ')}</span>
                  {r.detail && <div className="cell-sub">{r.detail}</div>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

/* ---------------------------------------------------------------- my account */

function MyAccount() {
  const { me } = useSession();
  const toast = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const save = useSave(async () => {
    await post('/me/password', { currentPassword: current, newPassword: next });
    setCurrent('');
    setNext('');
    toast(t("Password changed. Other devices have been signed out."));
  });
  return (
    <div className="stack" style={{ maxWidth: 560 }}>
    <form onSubmit={save.submit} className="stack">
      <Card title={t("Change password")}>
        <p className="muted">
          {t('Signed in as {name} ({email}), {role}.', { name: me.user.name, email: me.user.email, role: t(ROLE_LABELS[me.user.role]) })}
        </p>
        <div className="stack" style={{ gap: 12 }}>
          <Field label={t("Current password")} htmlFor="pw-cur">
            <input id="pw-cur" className="input" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
          </Field>
          <Field label={t("New password")} htmlFor="pw-new" hint={t("At least 8 characters.")}>
            <input id="pw-new" className="input" type="password" autoComplete="new-password" minLength={8} value={next} onChange={(e) => setNext(e.target.value)} required />
          </Field>
        </div>
      </Card>
      <SaveBar busy={save.busy} error={save.error} label={t("Change password")} />
    </form>
    <Devices />
    </div>
  );
}

interface Device {
  id: number;
  kind: 'web' | 'app';
  device: string | null;
  createdAt: string;
  lastUsedAt: string | null;
  current: boolean;
}

/** Where this person is signed in: browsers and the iPhone app. A lost phone is signed out here. */
function Devices() {
  const q = useQuery<{ devices: Device[] }>('/me/devices');
  const toast = useToast();
  const [busy, setBusy] = useState<number | 'all' | null>(null);
  const [error, setError] = useState<string>();
  const [all, setAll] = useState(false);
  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <Loading />;
  const label = (d: Device) => d.device ?? (d.kind === 'app' ? t('Folio app') : t('A web browser'));
  const run = async (which: number | 'all', fn: () => Promise<unknown>, done: string) => {
    setBusy(which);
    setError(undefined);
    try {
      await fn();
      toast(done);
      q.reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const devices = q.data.devices;
  const others = devices.filter((d) => !d.current).length;
  const shown = all ? devices : devices.slice(0, 8);
  return (
    <Card title={t('Where you are signed in')} flush>
      <div className="list">
        {shown.map((d) => (
          <div key={d.id} className="list-item">
            <Icon name={d.kind === 'app' ? 'phone' : 'monitor'} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="cell-main">
                {label(d)} {d.current && <Badge tone="info">{t('This device')}</Badge>}
              </div>
              <div className="cell-sub">{t('Last used {when}', { when: dateTime(d.lastUsedAt ?? d.createdAt) })}</div>
            </div>
            {!d.current && (
              <button
                className="btn sm"
                disabled={busy !== null}
                onClick={() => void run(d.id, () => del(`/me/devices/${d.id}`), t('Signed out on {device}', { device: label(d) }))}
              >
                {t('Sign out')}
              </button>
            )}
          </div>
        ))}
      </div>
      {error && (
        <div style={{ margin: '0 16px 12px' }}>
          <ErrorNote error={error} />
        </div>
      )}
      <div className="row" style={{ margin: '12px 16px 0' }}>
        {devices.length > shown.length && (
          <button className="btn sm ghost" onClick={() => setAll(true)}>
            {t('Show all ({n})', { n: devices.length })}
          </button>
        )}
        <span className="spacer" />
        {others > 0 && (
          <button className="btn sm" disabled={busy !== null} onClick={() => void run('all', () => del('/me/devices'), t('Signed out everywhere else'))}>
            {t('Sign out everywhere else')}
          </button>
        )}
      </div>
      <p className="muted small" style={{ margin: '10px 16px 14px' }}>
        {t('Lost a phone? Sign it out here. Changing your password signs out every other device too.')}
      </p>
    </Card>
  );
}

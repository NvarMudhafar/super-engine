import { useState } from 'react';
import { PLAN_LABELS, PLANS, ROLE_LABELS, SUBSCRIPTION_METHODS, type Plan, type Role } from '../../shared/domain.ts';
import { api, post, useQuery } from '../lib/api.ts';
import { date, dateTime, money } from '../lib/format.ts';
import { useSession, useToast } from '../lib/session.tsx';
import type { Subscription } from '../lib/types.ts';
import { Badge, Card, ErrorNote, Field, FormModal, Loading, MoneyField, Page } from '../components/ui.tsx';
import { STATE_LABEL } from './Billing.tsx';
import { ltr, t, tp } from '../lib/i18n.tsx';

interface AdminCompany {
  id: number;
  name: string;
  city: string | null;
  phone: string | null;
  createdAt: string;
  users: number;
  bookings: number;
  lastActivity: string | null;
  lastLogin: string | null;
  ownerName: string | null;
  ownerEmail: string | null;
  subscription: Subscription;
  plan: Plan;
}

interface AdminData {
  companies: AdminCompany[];
  summary: {
    companies: number;
    paying: number;
    trial: number;
    expired: number;
    pro: number;
    mrrUsd: number;
    collectedThisMonth: number;
    collectedTotal: number;
  };
  prices: Record<Plan, number>;
}

export function AdminPage() {
  const { me } = useSession();
  const toast = useToast();
  const q = useQuery<AdminData>(me.user.isPlatformAdmin ? '/admin/companies' : null);
  const [filter, setFilter] = useState('');
  const [modal, setModal] = useState<{ kind: 'pay' | 'trial' | 'suspend' | 'password' | 'delete'; company: AdminCompany } | null>(null);
  if (!me.user.isPlatformAdmin) return <ErrorNote error={t("Not found.")} />;
  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <Loading />;
  const { summary: s } = q.data;
  const f = filter.trim().toLowerCase();
  const rows = q.data.companies.filter(
    (c) => !f || c.name.toLowerCase().includes(f) || (c.ownerEmail ?? '').toLowerCase().includes(f) || (c.city ?? '').toLowerCase().includes(f),
  );

  const setPlan = async (c: AdminCompany, plan: Plan) => {
    await post(`/admin/companies/${c.id}/plan`, { plan });
    toast(t('{name} is now on {plan}', { name: c.name, plan: t(PLAN_LABELS[plan]) }));
    q.reload();
  };

  const setSuspended = async (c: AdminCompany, suspended: boolean) => {
    await post(`/admin/companies/${c.id}/suspend`, { suspended });
    toast(suspended ? `${c.name} suspended` : `${c.name} restored`);
    q.reload();
  };

  return (
    <Page title={t("Platform admin")} sub={t("Every agency on the platform and their subscriptions.")}>
      <div className="kpis">
        <Tile label={t("Agencies")} value={String(s.companies)} sub={t('{trial} in trial · {expired} expired', { trial: s.trial, expired: s.expired })} />
        <Tile label={t("Paying")} value={String(s.paying)} sub={t('{pro} on Pro · Basic ${basic}, Pro ${proPrice}', { pro: s.pro, basic: q.data.prices.basic, proPrice: q.data.prices.pro })} />
        <Tile label={t("Monthly recurring revenue")} value={`$${s.mrrUsd.toLocaleString('en-US')}`} sub={t("Paying agencies × their plan price")} />
        <Tile label={t("Collected this month")} value={money(s.collectedThisMonth, 'USD')} sub={t('{amount} all time', { amount: money(s.collectedTotal, 'USD') })} />
      </div>
      <div className="filters">
        <div className="field grow">
          <label htmlFor="adm-search">{t("Search")}</label>
          <input id="adm-search" className="input" type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={t("Agency, owner email or city")} />
        </div>
      </div>
      <Card flush>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>{t("Agency")}</th>
                <th>{t("Owner")}</th>
                <th>{t("Plan")}</th>
                <th>{t("Status")}</th>
                <th className="num">{t("Staff")}</th>
                <th className="num">{t("Bookings")}</th>
                <th>{t("Last active")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                const st = STATE_LABEL[c.subscription.state];
                return (
                  <tr key={c.id}>
                    <td>
                      <div className="cell-main">{c.name}</div>
                      <div className="cell-sub">
                        {[c.city, ltr(c.phone)].filter(Boolean).join(' · ') || '—'} · {t('joined {date}', { date: date(c.createdAt.slice(0, 10), true) })}
                      </div>
                    </td>
                    <td>
                      {c.ownerName ?? '—'}
                      <div className="cell-sub">{c.ownerEmail}</div>
                    </td>
                    <td>
                      <select
                        className="select"
                        style={{ height: 30, width: 'auto' }}
                        aria-label={t('Plan for {name}', { name: c.name })}
                        value={c.plan}
                        onChange={(e) => setPlan(c, e.target.value as Plan)}
                      >
                        {PLANS.map((p) => (
                          <option key={p} value={p}>
                            {t(PLAN_LABELS[p])}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <Badge tone={st.tone}>{t(st.label)}</Badge>
                      <div className="cell-sub">{t('until {date}', { date: date(c.subscription.accessUntil) })}</div>
                    </td>
                    <td className="num">{c.users}</td>
                    <td className="num">{c.bookings}</td>
                    <td className="nowrap">{c.lastLogin ? dateTime(c.lastLogin) : '—'}</td>
                    <td className="right nowrap">
                      <button className="btn sm primary" onClick={() => setModal({ kind: 'pay', company: c })}>
                        {t("Record payment")}
                      </button>{' '}
                      <button className="btn sm" onClick={() => setModal({ kind: 'trial', company: c })}>
                        {t("Extend trial")}
                      </button>{' '}
                      <button className="btn sm" onClick={() => setModal({ kind: 'password', company: c })}>
                        {t("Reset password")}
                      </button>{' '}
                      <button
                        className="btn sm ghost"
                        onClick={() => (c.subscription.state === 'suspended' ? setSuspended(c, false) : setModal({ kind: 'suspend', company: c }))}
                      >
                        {c.subscription.state === 'suspended' ? t("Restore") : t("Suspend")}
                      </button>{' '}
                      {c.id !== me.company.id && (
                        <button className="btn sm ghost danger" onClick={() => setModal({ kind: 'delete', company: c })}>
                          {t("Delete")}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
      {modal?.kind === 'pay' && (
        <PaymentForm
          company={modal.company}
          prices={q.data.prices}
          onClose={() => setModal(null)}
          onSaved={(until) => {
            setModal(null);
            toast(t('{name} paid until {date}', { name: modal.company.name, date: date(until) }));
            q.reload();
          }}
        />
      )}
      {modal?.kind === 'suspend' && (
        <FormModal
          title={t('Suspend {name}', { name: modal.company.name })}
          submitLabel={t("Suspend")}
          danger
          onClose={() => setModal(null)}
          onSubmit={async () => {
            await setSuspended(modal.company, true);
            setModal(null);
          }}
        >
          <p className="muted">
            {t("They keep read-only access to all their data, but can't save anything new until you restore the account or record a payment.")}
          </p>
        </FormModal>
      )}
      {modal?.kind === 'password' && <PasswordReset company={modal.company} onClose={() => setModal(null)} />}
      {modal?.kind === 'delete' && (
        <DeleteAgency
          company={modal.company}
          onClose={() => setModal(null)}
          onDeleted={() => {
            setModal(null);
            toast(t('{name} deleted', { name: modal.company.name }));
            q.reload();
          }}
        />
      )}
      {modal?.kind === 'trial' && (
        <TrialForm
          company={modal.company}
          onClose={() => setModal(null)}
          onSaved={(until) => {
            setModal(null);
            toast(t('Trial extended to {date}', { date: date(until) }));
            q.reload();
          }}
        />
      )}
    </Page>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="card stat">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      <div className="stat-sub">{sub}</div>
    </div>
  );
}

function PaymentForm({
  company,
  prices,
  onClose,
  onSaved,
}: {
  company: AdminCompany;
  prices: Record<Plan, number>;
  onClose: () => void;
  onSaved: (until: string) => void;
}) {
  const [plan, setPlan] = useState<Plan>(company.plan);
  const [months, setMonths] = useState(1);
  const [amount, setAmount] = useState<number | null>(prices[company.plan] * 100);
  const [method, setMethod] = useState<string>('FIB');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  return (
    <FormModal
      title={t('Record payment · {name}', { name: company.name })}
      submitLabel={t("Record payment")}
      onClose={onClose}
      onSubmit={async () => {
        const r = await post<{ periodFrom: string; periodTo: string }>(`/admin/companies/${company.id}/payments`, {
          plan,
          months,
          amount: amount ?? 0,
          method,
          reference,
          note,
        });
        onSaved(r.periodTo);
      }}
    >
      <p className="muted small">
        {t('Currently: {state} until {date}. The new period starts the day after that, or today if it has already ended.', {
          state: t(STATE_LABEL[company.subscription.state].label),
          date: date(company.subscription.accessUntil),
        })}
      </p>
      <div className="form-grid">
        <Field label={t("Plan")} htmlFor="pay-plan">
          <select
            id="pay-plan"
            className="select"
            value={plan}
            onChange={(e) => {
              const p = e.target.value as Plan;
              setPlan(p);
              setAmount(months * prices[p] * 100);
            }}
          >
            {PLANS.map((p) => (
              <option key={p} value={p}>
                {t('{plan} · ${price} a month', { plan: t(PLAN_LABELS[p]), price: prices[p] })}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("Months")} htmlFor="pay-months">
          <select
            id="pay-months"
            className="select"
            value={months}
            onChange={(e) => {
              const m = Number(e.target.value);
              setMonths(m);
              setAmount(m * prices[plan] * 100);
            }}
          >
            {[1, 2, 3, 6, 12].map((m) => (
              <option key={m} value={m}>
                {tp('{n} month', '{n} months', m)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("Amount received")} htmlFor="pay-amount">
          <MoneyField id="pay-amount" value={amount} currency="USD" onChange={setAmount} />
        </Field>
        <Field label={t("Paid by")} htmlFor="pay-method">
          <select id="pay-method" className="select" value={method} onChange={(e) => setMethod(e.target.value)}>
            {SUBSCRIPTION_METHODS.map((m) => (
              <option key={m} value={m}>
                {t(m)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("Reference")} htmlFor="pay-ref">
          <input id="pay-ref" className="input" value={reference} onChange={(e) => setReference(e.target.value)} placeholder={t("Transaction number")} />
        </Field>
        <Field label={t("Note")} className="full" htmlFor="pay-note">
          <input id="pay-note" className="input" value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </FormModal>
  );
}

/**
 * For someone locked out of their agency (there is no email reset): a
 * temporary password, shown here once, for you to pass on by phone or
 * WhatsApp. They choose their own the next time they sign in.
 */
function PasswordReset({ company, onClose }: { company: AdminCompany; onClose: () => void }) {
  const q = useQuery<{ users: { id: number; name: string; email: string; role: Role; lastLoginAt: string | null }[] }>(`/admin/companies/${company.id}/users`);
  const [userId, setUserId] = useState<number | null>(null);
  const [result, setResult] = useState<{ name: string; email: string; password: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const users = q.data?.users ?? [];
  const chosen = users.find((u) => u.id === (userId ?? users[0]?.id));

  if (result) {
    return (
      <FormModal key="result" title={t('New password for {name}', { name: result.name })} submitLabel={t("Done")} onClose={onClose} onSubmit={async () => onClose()}>
        <p>{t("Send this to them yourself, by phone or WhatsApp. It is shown only once.")}</p>
        <div className="secret">
          <code>{result.password}</code>
          <button
            type="button"
            className="btn sm"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(result.password);
                setCopied(true);
              } catch {
                /* clipboard blocked: they can still read it off the screen */
              }
            }}
          >
            {copied ? t("Copied") : t("Copy")}
          </button>
        </div>
        <p className="muted small" style={{ marginTop: 12 }}>
          {t("They sign in as {email} with this password, then choose their own. They have been signed out everywhere.", { email: ltr(result.email) })}
        </p>
      </FormModal>
    );
  }

  return (
    <FormModal
      key="choose"
      title={t('Reset a password · {name}', { name: company.name })}
      submitLabel={t("Make a temporary password")}
      danger
      onClose={onClose}
      onSubmit={async () => {
        if (!chosen) return;
        const r = await post<{ password: string }>(`/admin/companies/${company.id}/users/${chosen.id}/password`);
        setResult({ name: chosen.name, email: chosen.email, password: r.password });
      }}
    >
      {q.error ? (
        <ErrorNote error={q.error} />
      ) : !q.data ? (
        <Loading />
      ) : (
        <>
          <Field label={t("Whose password?")} htmlFor="reset-user">
            <select id="reset-user" className="select" value={chosen?.id ?? ''} onChange={(e) => setUserId(Number(e.target.value))}>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {`${u.name} · ${t(ROLE_LABELS[u.role])} · ${u.email}`}
                </option>
              ))}
            </select>
          </Field>
          <p className="muted small" style={{ marginTop: 12 }}>
            {t("Only do this once you are sure who is asking: call them back on the agency's number. Their current password stops working and they are signed out everywhere.")}
          </p>
        </>
      )}
    </FormModal>
  );
}

function TrialForm({ company, onClose, onSaved }: { company: AdminCompany; onClose: () => void; onSaved: (until: string) => void }) {
  const [days, setDays] = useState(7);
  return (
    <FormModal
      title={t('Extend trial · {name}', { name: company.name })}
      submitLabel={t("Extend")}
      onClose={onClose}
      onSubmit={async () => {
        const r = await post<{ trialEndsAt: string }>(`/admin/companies/${company.id}/trial`, { days });
        onSaved(r.trialEndsAt);
      }}
    >
      <Field label={t("Extra days")} htmlFor="trial-days" hint={t('Trial currently ends {date}.', { date: date(company.subscription.trialEndsAt) })}>
        <input id="trial-days" className="input" type="number" min={1} max={365} value={days} onChange={(e) => setDays(Number(e.target.value))} />
      </Field>
    </FormModal>
  );
}

/** Closing an agency for good, its name typed out so it can't happen by a slip. */
function DeleteAgency({ company, onClose, onDeleted }: { company: AdminCompany; onClose: () => void; onDeleted: () => void }) {
  const [typed, setTyped] = useState('');
  return (
    <FormModal
      title={t('Delete {name} for good?', { name: company.name })}
      submitLabel={t("Delete for good")}
      danger
      onClose={onClose}
      onSubmit={async () => {
        await api('DELETE', `/admin/companies/${company.id}`, { confirm: typed });
        onDeleted();
      }}
    >
      <p className="muted">
        {t("This deletes the agency and everything in it: bookings, customers, suppliers, money, reports, its activity log and every staff account. Their emails can then sign up again. It can't be undone; only backups made before today still hold it.")}
      </p>
      <p className="muted">{t("If they want a copy, the owner can download everything first from Settings → Export to Excel.")}</p>
      <Field label={t('Type {name} to confirm', { name: company.name })} htmlFor="del-confirm">
        <input id="del-confirm" className="input" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" required autoFocus />
      </Field>
    </FormModal>
  );
}

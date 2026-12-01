import { useState } from 'react';
import { PLAN_LABELS, PLANS, SUBSCRIPTION_METHODS, type Plan } from '../../shared/domain.ts';
import { post, useQuery } from '../lib/api.ts';
import { date, dateTime, money } from '../lib/format.ts';
import { useSession, useToast } from '../lib/session.tsx';
import type { Subscription } from '../lib/types.ts';
import { Badge, Card, ErrorNote, Field, FormModal, Loading, MoneyField, Page } from '../components/ui.tsx';
import { STATE_LABEL } from './Billing.tsx';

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
  const [modal, setModal] = useState<{ kind: 'pay' | 'trial' | 'suspend'; company: AdminCompany } | null>(null);
  if (!me.user.isPlatformAdmin) return <ErrorNote error="Not found." />;
  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <Loading />;
  const { summary: s } = q.data;
  const f = filter.trim().toLowerCase();
  const rows = q.data.companies.filter(
    (c) => !f || c.name.toLowerCase().includes(f) || (c.ownerEmail ?? '').toLowerCase().includes(f) || (c.city ?? '').toLowerCase().includes(f),
  );

  const setPlan = async (c: AdminCompany, plan: Plan) => {
    await post(`/admin/companies/${c.id}/plan`, { plan });
    toast(`${c.name} is now on ${PLAN_LABELS[plan]}`);
    q.reload();
  };

  const setSuspended = async (c: AdminCompany, suspended: boolean) => {
    await post(`/admin/companies/${c.id}/suspend`, { suspended });
    toast(suspended ? `${c.name} suspended` : `${c.name} restored`);
    q.reload();
  };

  return (
    <Page title="Platform admin" sub="Every agency on the platform and their subscriptions.">
      <div className="kpis">
        <Tile label="Agencies" value={String(s.companies)} sub={`${s.trial} in trial · ${s.expired} expired`} />
        <Tile label="Paying" value={String(s.paying)} sub={`${s.pro} on Pro · Basic $${q.data.prices.basic}, Pro $${q.data.prices.pro}`} />
        <Tile label="Monthly recurring revenue" value={`$${s.mrrUsd.toLocaleString('en-US')}`} sub="Paying agencies × their plan price" />
        <Tile label="Collected this month" value={money(s.collectedThisMonth, 'USD')} sub={`${money(s.collectedTotal, 'USD')} all time`} />
      </div>
      <div className="filters">
        <div className="field grow">
          <label htmlFor="adm-search">Search</label>
          <input id="adm-search" className="input" type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Agency, owner email or city" />
        </div>
      </div>
      <Card flush>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Agency</th>
                <th>Owner</th>
                <th>Plan</th>
                <th>Status</th>
                <th className="num">Staff</th>
                <th className="num">Bookings</th>
                <th>Last active</th>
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
                        {[c.city, c.phone].filter(Boolean).join(' · ') || '—'} · joined {date(c.createdAt.slice(0, 10), true)}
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
                        aria-label={`Plan for ${c.name}`}
                        value={c.plan}
                        onChange={(e) => setPlan(c, e.target.value as Plan)}
                      >
                        {PLANS.map((p) => (
                          <option key={p} value={p}>
                            {PLAN_LABELS[p]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <Badge tone={st.tone}>{st.label}</Badge>
                      <div className="cell-sub">until {date(c.subscription.accessUntil)}</div>
                    </td>
                    <td className="num">{c.users}</td>
                    <td className="num">{c.bookings}</td>
                    <td className="nowrap">{c.lastLogin ? dateTime(c.lastLogin) : '—'}</td>
                    <td className="right nowrap">
                      <button className="btn sm primary" onClick={() => setModal({ kind: 'pay', company: c })}>
                        Record payment
                      </button>{' '}
                      <button className="btn sm" onClick={() => setModal({ kind: 'trial', company: c })}>
                        Extend trial
                      </button>{' '}
                      <button
                        className="btn sm ghost"
                        onClick={() => (c.subscription.state === 'suspended' ? setSuspended(c, false) : setModal({ kind: 'suspend', company: c }))}
                      >
                        {c.subscription.state === 'suspended' ? 'Restore' : 'Suspend'}
                      </button>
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
            toast(`${modal.company.name} paid until ${date(until)}`);
            q.reload();
          }}
        />
      )}
      {modal?.kind === 'suspend' && (
        <FormModal
          title={`Suspend ${modal.company.name}`}
          submitLabel="Suspend"
          danger
          onClose={() => setModal(null)}
          onSubmit={async () => {
            await setSuspended(modal.company, true);
            setModal(null);
          }}
        >
          <p className="muted">
            They keep read-only access to all their data, but can't save anything new until you restore the account or record a
            payment.
          </p>
        </FormModal>
      )}
      {modal?.kind === 'trial' && (
        <TrialForm
          company={modal.company}
          onClose={() => setModal(null)}
          onSaved={(until) => {
            setModal(null);
            toast(`Trial extended to ${date(until)}`);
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
      title={`Record payment · ${company.name}`}
      submitLabel="Record payment"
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
        Currently {STATE_LABEL[company.subscription.state].label.toLowerCase()} until {date(company.subscription.accessUntil)}. The new
        period starts the day after that, or today if it has already ended.
      </p>
      <div className="form-grid">
        <Field label="Plan" htmlFor="pay-plan">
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
                {PLAN_LABELS[p]} · ${prices[p]} a month
              </option>
            ))}
          </select>
        </Field>
        <Field label="Months" htmlFor="pay-months">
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
                {m} month{m === 1 ? '' : 's'}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Amount received" htmlFor="pay-amount">
          <MoneyField id="pay-amount" value={amount} currency="USD" onChange={setAmount} />
        </Field>
        <Field label="Paid by" htmlFor="pay-method">
          <select id="pay-method" className="select" value={method} onChange={(e) => setMethod(e.target.value)}>
            {SUBSCRIPTION_METHODS.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </Field>
        <Field label="Reference" htmlFor="pay-ref">
          <input id="pay-ref" className="input" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Transaction number" />
        </Field>
        <Field label="Note" className="full" htmlFor="pay-note">
          <input id="pay-note" className="input" value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </FormModal>
  );
}

function TrialForm({ company, onClose, onSaved }: { company: AdminCompany; onClose: () => void; onSaved: (until: string) => void }) {
  const [days, setDays] = useState(7);
  return (
    <FormModal
      title={`Extend trial · ${company.name}`}
      submitLabel="Extend"
      onClose={onClose}
      onSubmit={async () => {
        const r = await post<{ trialEndsAt: string }>(`/admin/companies/${company.id}/trial`, { days });
        onSaved(r.trialEndsAt);
      }}
    >
      <Field label="Extra days" htmlFor="trial-days" hint={`Trial currently ends ${date(company.subscription.trialEndsAt)}.`}>
        <input id="trial-days" className="input" type="number" min={1} max={365} value={days} onChange={(e) => setDays(Number(e.target.value))} />
      </Field>
    </FormModal>
  );
}

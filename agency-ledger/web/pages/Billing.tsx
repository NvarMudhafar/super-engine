import { useQuery } from '../lib/api.ts';
import { date, money } from '../lib/format.ts';
import { useSession } from '../lib/session.tsx';
import type { Subscription } from '../lib/types.ts';
import { Badge, Card, Empty, ErrorNote, Loading, Page } from '../components/ui.tsx';

interface Billing {
  subscription: Subscription;
  priceUsd: number;
  paymentInstructions: string;
  supportContact: string;
  payments: { date: string; months: number; amount: number; method: string; reference: string | null; periodFrom: string; periodTo: string }[];
}

export const STATE_LABEL: Record<Subscription['state'], { label: string; tone: 'good' | 'warn' | 'bad' | 'info' }> = {
  trial: { label: 'Free trial', tone: 'info' },
  active: { label: 'Active', tone: 'good' },
  expired: { label: 'Expired — read-only', tone: 'bad' },
  suspended: { label: 'Suspended', tone: 'bad' },
};

export function BillingPage() {
  const { can, me } = useSession();
  const q = useQuery<Billing>(can('company.manage') ? '/billing' : null);
  if (!can('company.manage')) return <ErrorNote error="Only the company owner can see the subscription." />;
  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <Loading />;
  const { subscription: s, priceUsd, paymentInstructions, supportContact, payments } = q.data;
  const st = STATE_LABEL[s.state];

  return (
    <Page title="Subscription" sub={me.company.name}>
      <div className="grid-2" style={{ alignItems: 'start' }}>
        <Card title="Your plan" actions={<Badge tone={st.tone}>{st.label}</Badge>}>
          <div className="stat-value" style={{ marginTop: 0 }}>
            ${priceUsd} <span className="muted" style={{ fontSize: 14, fontWeight: 500 }}>/ month</span>
          </div>
          <p className="muted" style={{ marginTop: 6 }}>
            Everything included · unlimited staff, bookings and customers.
          </p>
          <dl className="dl" style={{ marginTop: 14 }}>
            {s.state === 'trial' && (
              <>
                <dt>Trial ends</dt>
                <dd>
                  {date(s.trialEndsAt)} ({s.daysLeft <= 0 ? 'today' : `${s.daysLeft} days left`})
                </dd>
              </>
            )}
            {s.paidUntil && (
              <>
                <dt>Paid until</dt>
                <dd>{date(s.paidUntil)}</dd>
              </>
            )}
            <dt>Access until</dt>
            <dd>{date(s.accessUntil)}</dd>
          </dl>
          {!s.writable && (
            <div className="callout bad" style={{ marginTop: 14 }}>
              The account is read-only. All your data is still here and can be viewed, printed and exported — renew to start
              saving again.
            </div>
          )}
        </Card>
        <Card title="How to pay">
          <p style={{ whiteSpace: 'pre-line' }}>{paymentInstructions}</p>
          {supportContact && <p className="muted">Contact: {supportContact}</p>}
          <p className="faint small">Your subscription is extended as soon as the payment is confirmed. Pay several months at once if you prefer.</p>
        </Card>
      </div>
      <div style={{ marginTop: 16 }}>
        <Card title="Payment history" flush>
          {payments.length === 0 ? (
            <Empty title="No payments yet" />
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Period</th>
                  <th>Method</th>
                  <th className="num">Amount</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((p, i) => (
                  <tr key={i}>
                    <td className="nowrap">{date(p.date)}</td>
                    <td>
                      {date(p.periodFrom)} – {date(p.periodTo)} <span className="faint">({p.months} mo)</span>
                    </td>
                    <td>
                      {p.method}
                      {p.reference && <div className="cell-sub">{p.reference}</div>}
                    </td>
                    <td className="num">{money(p.amount, 'USD')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>
    </Page>
  );
}

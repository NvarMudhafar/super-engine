import { PLAN_FEATURES, PLAN_LABELS, PLANS, isFoundingPrice, periodPrice, type Plan, type PriceLock } from '../../shared/domain.ts';
import { useQuery } from '../lib/api.ts';
import { date, money } from '../lib/format.ts';
import { useSession } from '../lib/session.tsx';
import type { Subscription } from '../lib/types.ts';
import { Badge, Card, Empty, ErrorNote, Loading, Page } from '../components/ui.tsx';
import { t, tp } from '../lib/i18n.tsx';

interface Billing {
  subscription: Subscription;
  plan: Plan;
  /** This agency's own monthly prices (a founding agency's while they last). */
  prices: Record<Plan, number>;
  priceLock: PriceLock | null;
  paymentInstructions: string;
  supportContact: string;
  payments: { date: string; plan: Plan; months: number; amount: number; method: string; reference: string | null; periodFrom: string; periodTo: string }[];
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
  if (!can('company.manage')) return <ErrorNote error={t("Only the company owner can see the subscription.")} />;
  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <Loading />;
  const { subscription: s, plan, prices, priceLock, paymentInstructions, supportContact, payments } = q.data;
  const st = STATE_LABEL[s.state];

  return (
    <Page title={t("Subscription")} sub={me.company.name}>
      <div className="grid-2" style={{ alignItems: 'start' }}>
        <Card title={t("Your subscription")} actions={<Badge tone={st.tone}>{t(st.label)}</Badge>}>
          <div className="stat-value" style={{ marginTop: 0 }}>
            {t(PLAN_LABELS[plan])}{' '}
            <span className="muted" style={{ fontSize: 14, fontWeight: 500 }}>
              {t('${price} a month', { price: prices[plan] })}
            </span>
          </div>
          {priceLock && (
            <p className="muted small" style={{ margin: '6px 0 0' }}>
              {isFoundingPrice(priceLock)
                ? t('Founding agency price, kept until {date}', { date: date(priceLock.until) })
                : t('Your own price, kept until {date}', { date: date(priceLock.until) })}
            </p>
          )}
          <dl className="dl" style={{ marginTop: 14 }}>
            {s.state === 'trial' && (
              <>
                <dt>{t("Free trial ends")}</dt>
                <dd>
                  {date(s.trialEndsAt)} ({s.daysLeft <= 0 ? t('today') : tp('{n} day left', '{n} days left', s.daysLeft)})
                </dd>
              </>
            )}
            {s.paidUntil && (
              <>
                <dt>{t("Paid until")}</dt>
                <dd>{date(s.paidUntil)}</dd>
              </>
            )}
          </dl>
          {!s.writable && (
            <div className="callout bad" style={{ marginTop: 14 }}>
              {t("The account is read-only. All your data is still here and can be viewed and printed. Pay to start saving again.")}
            </div>
          )}
        </Card>
        <Card title={t("How to pay")}>
          <p style={{ whiteSpace: 'pre-line' }}>{paymentInstructions.split('\n').map((line) => t(line)).join('\n')}</p>
          {supportContact && <p className="muted">{t('Contact: {who}', { who: supportContact })}</p>}
          <p className="faint small">{t("Your subscription is extended as soon as the payment is confirmed. Pay several months at once if you prefer.")}</p>
        </Card>
      </div>
      <div className="grid-2" style={{ marginTop: 16, alignItems: 'start' }}>
        {PLANS.map((p) => (
          <Card key={p} title={t('{plan} · ${price} a month', { plan: t(PLAN_LABELS[p]), price: prices[p] })} actions={p === plan ? <Badge tone="info">{t("Your plan")}</Badge> : undefined}>
            <p className="plan-year">{yearLine(prices[p])}</p>
            <p className="muted" style={{ marginTop: 0 }}>
              {p === 'basic' ? t("Everything a travel agency needs day to day.") : t("For agencies with an accountant.")}
            </p>
            <ul className="plan-list">
              {PLAN_FEATURES[p].map((f) => (
                <li key={f}>{t(f)}</li>
              ))}
            </ul>
            {p !== plan && (
              <p className="faint small" style={{ marginBottom: 0 }}>
                {t('To switch, pay the {plan} price as shown under “How to pay” and tell us. We switch you the same day.', { plan: t(PLAN_LABELS[p]) })}
              </p>
            )}
          </Card>
        ))}
      </div>
      <div style={{ marginTop: 16 }}>
        <Card title={t("Payment history")} flush>
          {payments.length === 0 ? (
            <Empty title={t("No payments yet")} />
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>{t("Date")}</th>
                  <th>{t("Period")}</th>
                  <th>{t("Method")}</th>
                  <th className="num">{t("Amount")}</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((p, i) => (
                  <tr key={i}>
                    <td className="nowrap">{date(p.date)}</td>
                    <td>
                      {date(p.periodFrom)} – {date(p.periodTo)} <span className="faint">({tp('{n} month', '{n} months', p.months)})</span>
                    </td>
                    <td>
                      {t(PLAN_LABELS[p.plan])} · {t(p.method)}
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

/** "or $200 a year: two months free", the website's line, at this agency's price. */
export function yearLine(monthly: number): string {
  return t('or {amount} a year: two months free', { amount: '$' + periodPrice(monthly, 12) });
}

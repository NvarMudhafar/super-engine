import { useState } from 'react';
import type { Currency } from '../../shared/domain.ts';
import { post, qs, useQuery } from '../lib/api.ts';
import { date, money, monthStartIso } from '../lib/format.ts';
import { Link, setQuery, useLocation } from '../lib/router.tsx';
import { useSession, useToast } from '../lib/session.tsx';
import type { Account } from '../lib/types.ts';
import { PartyPicker } from '../components/parties.tsx';
import { Badge, Card, DateRange, Empty, ErrorNote, Field, FormModal, Icon, Loading, MoneyInput, Page } from '../components/ui.tsx';
import { accountName, memoText } from '../lib/labels.ts';
import { t } from '../lib/i18n.tsx';

interface Entry {
  id: number;
  number: number;
  date: string;
  kind: string;
  memo: string | null;
  ref: string | null;
  link: string | null;
  reversesId: number | null;
  reversedById: number | null;
  createdBy: string | null;
  lines: { code: string; account: string; party: string | null; currency: Currency; debit: number; credit: number; memo: string | null }[];
}

export const ENTRY_KINDS: Record<string, string> = {
  booking: 'Booking',
  refund: 'Refund',
  receipt: 'Money received',
  payment: 'Money paid',
  expense: 'Expense',
  transfer: 'Transfer',
  opening: 'Opening balance',
  journal: 'Manual entry',
  reversal: 'Reversal',
};

export function JournalPage() {
  const { tools } = useSession();
  if (!tools) {
    return (
      <Page title={t("Journal")}>
        <div className="callout">{t("The journal is one of the accountant tools in the Pro plan. Ask the owner to upgrade under Subscription.")}</div>
      </Page>
    );
  }
  return <Journal />;
}

function Journal() {
  const { me, can } = useSession();
  const toast = useToast();
  const { query } = useLocation();
  const from = query.get('from') ?? monthStartIso(me.today);
  const to = query.get('to') ?? me.today;
  const kind = query.get('kind') ?? '';
  const [limit, setLimit] = useState(50);
  const [creating, setCreating] = useState(false);
  const q = useQuery<{ count: number; entries: Entry[] }>(`/journal${qs({ from, to, kind, limit })}`);

  const [reversing, setReversing] = useState<Entry | null>(null);

  return (
    <Page
      title={t("Journal")}
      sub={t("Every accounting entry, newest first. Bookings and vouchers post here automatically.")}
      actions={
        can('journal.write') && (
          <button className="btn primary" onClick={() => setCreating(true)}>
            <Icon name="plus" size={16} /> {t("Manual entry")}
          </button>
        )
      }
    >
      <div className="filters">
        <DateRange today={me.today} value={{ from, to }} onChange={(r) => setQuery({ from: r.from, to: r.to })} />
        <div className="field">
          <label htmlFor="j-kind">{t("Kind")}</label>
          <select id="j-kind" className="select" value={kind} onChange={(e) => setQuery({ kind: e.target.value || null })}>
            <option value="">{t("All")}</option>
            {Object.entries(ENTRY_KINDS).map(([k, label]) => (
              <option key={k} value={k}>
                {t(label)}
              </option>
            ))}
          </select>
        </div>
      </div>
      <ErrorNote error={q.error} />
      {!q.data ? (
        <Loading />
      ) : q.data.entries.length === 0 ? (
        <Card>
          <Empty title={t("No entries in this period")} />
        </Card>
      ) : (
        <div className="stack" style={{ opacity: q.loading ? 0.6 : 1 }}>
          {q.data.entries.map((e) => (
            <Card
              key={e.id}
              title={
                <span className="row" style={{ fontSize: 14 }}>
                  <span>J-{e.number}</span>
                  <span className="muted" style={{ fontWeight: 400 }}>
                    {date(e.date)} · {t(ENTRY_KINDS[e.kind] ?? e.kind)}
                  </span>
                  {e.ref && e.link && <Link to={e.link}>{e.ref}</Link>}
                  {e.reversedById && <Badge tone="warn">{t("Reversed")}</Badge>}
                </span>
              }
              actions={
                can('journal.write') &&
                (e.kind === 'journal' || e.kind === 'opening') &&
                !e.reversedById && (
                  <button className="btn sm ghost" onClick={() => setReversing(e)}>
                    {t("Reverse")}
                  </button>
                )
              }
              flush
            >
              {e.memo && (
                <p className="muted small" style={{ padding: '0 16px', margin: '0 0 8px' }}>
                  {memoText(e.memo)}
                  {e.createdBy && <span className="faint"> · {t('by {name}', { name: e.createdBy })}</span>}
                </p>
              )}
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{t("Account")}</th>
                      <th className="num">{t("Debit")}</th>
                      <th className="num">{t("Credit")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {e.lines.map((l, i) => (
                      <tr key={i}>
                        <td>
                          <span className="faint">{l.code}</span> {accountName(l.account)}
                          {l.party && <span className="muted"> · {l.party}</span>}
                        </td>
                        <td className="num">{l.debit ? money(l.debit, l.currency) : ''}</td>
                        <td className="num">{l.credit ? money(l.credit, l.currency) : ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          ))}
          {q.data.count > q.data.entries.length && (
            <div className="row" style={{ justifyContent: 'center' }}>
              <button className="btn" onClick={() => setLimit((l) => l + 50)}>
                {t("Show more")}
              </button>
            </div>
          )}
        </div>
      )}
      {reversing && (
        <FormModal
          title={t('Reverse J-{n}', { n: reversing.number })}
          submitLabel={t("Reverse entry")}
          danger
          onClose={() => setReversing(null)}
          onSubmit={async () => {
            await post(`/journal/${reversing.id}/reverse`);
            toast(`J-${reversing.number} reversed`);
            setReversing(null);
            q.reload();
          }}
        >
          <p className="muted">
            {t("This posts an equal and opposite entry on the same date, so the pair cancels out in every report. Both stay in the journal.")}
          </p>
        </FormModal>
      )}
      {creating && (
        <JournalForm
          onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false);
            toast(t("Entry posted"));
            q.reload();
          }}
        />
      )}
    </Page>
  );
}

interface Line {
  accountId: number | null;
  partyId: number | null;
  currency: Currency;
  debit: number | null;
  credit: number | null;
}

function JournalForm({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { me, base, currencies } = useSession();
  const accounts = useQuery<{ accounts: Account[] }>('/accounts');
  const [date_, setDate] = useState(me.today);
  const [memo, setMemo] = useState('');
  const blank = (): Line => ({ accountId: null, partyId: null, currency: base, debit: null, credit: null });
  const [lines, setLines] = useState<Line[]>([blank(), blank()]);
  const list = (accounts.data?.accounts ?? []).filter((a) => !a.archived);
  const byId = new Map(list.map((a) => [a.id, a]));

  const update = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  const sums = new Map<Currency, number>();
  for (const l of lines) sums.set(l.currency, (sums.get(l.currency) ?? 0) + (l.debit ?? 0) - (l.credit ?? 0));
  const off = [...sums.entries()].filter(([, v]) => v !== 0);

  return (
    <FormModal
      title={t("Manual journal entry")}
      submitLabel={t("Post entry")}
      wide
      onClose={onClose}
      onSubmit={async () => {
        await post('/journal', {
          date: date_,
          memo,
          lines: lines
            .filter((l) => l.accountId && ((l.debit ?? 0) > 0 || (l.credit ?? 0) > 0))
            .map((l) => ({ accountId: l.accountId, partyId: l.partyId, currency: l.currency, debit: l.debit ?? 0, credit: l.credit ?? 0 })),
        });
        onSaved();
      }}
    >
      <p className="muted small">
        {t("For things no other screen covers: owner's capital or drawings, loans, corrections. Each currency must balance on its own — to move value between currencies, use Cash & bank → Transfer / exchange.")}
      </p>
      <div className="form-grid">
        <Field label={t("Date")} htmlFor="j-date">
          <input id="j-date" type="date" className="input" value={date_} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label={t("Description")} htmlFor="j-memo">
          <input id="j-memo" className="input" value={memo} onChange={(e) => setMemo(e.target.value)} required placeholder={t("e.g. Owner adds capital")} />
        </Field>
      </div>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th style={{ minWidth: 200 }}>{t("Account")}</th>
              <th style={{ minWidth: 80 }}>{t("Currency")}</th>
              <th className="num" style={{ minWidth: 120 }}>
                {t("Debit")}
              </th>
              <th className="num" style={{ minWidth: 120 }}>
                {t("Credit")}
              </th>
              <th />
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => {
              const acct = l.accountId ? byId.get(l.accountId) : undefined;
              const control = acct?.role === 'receivable' ? 'customer' : acct?.role === 'payable' ? 'supplier' : null;
              return (
                <tr key={i}>
                  <td>
                    <select
                      className="select"
                      aria-label={t('Line {n} account', { n: i + 1 })}
                      value={l.accountId ?? ''}
                      onChange={(e) => {
                        const a = byId.get(Number(e.target.value));
                        update(i, { accountId: a?.id ?? null, partyId: null, currency: (a?.currency as Currency) ?? l.currency });
                      }}
                    >
                      <option value="">{t("Choose…")}</option>
                      {list.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.code} · {accountName(a.name)}
                        </option>
                      ))}
                    </select>
                    {control && (
                      <div style={{ marginTop: 6 }}>
                        <PartyPicker kind={control} value={l.partyId} onChange={(id) => update(i, { partyId: id })} allowCreate={false} />
                      </div>
                    )}
                  </td>
                  <td>
                    <select
                      className="select"
                      aria-label={t('Line {n} currency', { n: i + 1 })}
                      value={l.currency}
                      disabled={acct?.role === 'money'}
                      onChange={(e) => update(i, { currency: e.target.value as Currency })}
                    >
                      {currencies.map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <MoneyInput value={l.debit} currency={l.currency} onChange={(v) => update(i, { debit: v, credit: v ? null : l.credit })} />
                  </td>
                  <td>
                    <MoneyInput value={l.credit} currency={l.currency} onChange={(v) => update(i, { credit: v, debit: v ? null : l.debit })} />
                  </td>
                  <td>
                    {lines.length > 2 && (
                      <button type="button" className="btn ghost icon" aria-label={t("Remove line")} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>
                        <Icon name="x" size={16} />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="row">
        <button type="button" className="btn sm" onClick={() => setLines((ls) => [...ls, blank()])}>
          <Icon name="plus" size={14} /> {t("Add line")}
        </button>
        <span className="spacer" />
        {off.length === 0 ? (
          <Badge tone="good">{t("Balanced")}</Badge>
        ) : (
          off.map(([c, v]) => (
            <Badge key={c} tone="warn">
              {t('{currency} off by {amount}', { currency: c, amount: money(Math.abs(v), c) })}
            </Badge>
          ))
        )}
      </div>
    </FormModal>
  );
}

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CURRENCIES, type Currency } from '../../shared/domain.ts';
import { balancesText, money, parseMoney, plain, type Balances } from '../lib/format.ts';
import { Link } from '../lib/router.tsx';
import { backArrow, LANGS, setLang, t, useLang } from '../lib/i18n.tsx';
import { tabTitle } from './brand.tsx';
import { setTheme, useTheme, type Theme } from '../lib/theme.ts';
import { DEMO } from '../lib/env.ts';

/* ------------------------------------------------------------------ icons */

const PATHS: Record<string, string> = {
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  moon: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8',
  contrast: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 3v18',
  dashboard: 'M3 13h8V3H3zm0 8h8v-6H3zm10 0h8V11h-8zm0-18v6h8V3z',
  ticket: 'M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v3a2 2 0 0 0 0 4v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3a2 2 0 0 0 0-4zM9 5v14',
  users: 'M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M21 19v-1a4 4 0 0 0-3-3.87M16 3.13a3.5 3.5 0 0 1 0 6.75',
  truck: 'M3 6h11v10H3zM14 9h4l3 3v4h-7M7.5 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3M17.5 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3',
  wallet: 'M3 7a2 2 0 0 1 2-2h13v4M3 7v10a2 2 0 0 0 2 2h15V9H5a2 2 0 0 1-2-2M16 14h1',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  book: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1',
  card: 'M2 7a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2zM2 10h20',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10',
  menu: 'M3 6h18M3 12h18M3 18h18',
  plus: 'M12 5v14M5 12h14',
  print: 'M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6z',
  x: 'M18 6 6 18M6 6l12 12',
  back: 'M15 18l-6-6 6-6',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  check: 'M20 6 9 17l-5-5',
  alert: 'M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0',
  swap: 'M7 16V4M7 4 3 8M7 4l4 4M17 8v12M17 20l4-4M17 20l-4-4',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  phone: 'M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2M11 18h2',
  monitor: 'M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM8 21h8M12 17v4',
};

/** Icons that point somewhere, mirrored when the page reads right to left. */
const DIRECTIONAL = new Set(['back', 'logout']);

export function Icon({ name, size = 18 }: { name: keyof typeof PATHS | string; size?: number }) {
  return (
    <svg
      className={DIRECTIONAL.has(name) ? 'icon-directional' : undefined}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name] ?? ''} />
    </svg>
  );
}

/* ------------------------------------------------------------------ layout */

export function Page({
  title,
  sub,
  crumb,
  actions,
  children,
}: {
  title: ReactNode;
  sub?: ReactNode;
  crumb?: { to: string; label: string };
  actions?: ReactNode;
  children: ReactNode;
}) {
  useEffect(() => {
    if (typeof title === 'string') document.title = tabTitle(title);
  }, [title]);
  return (
    <>
      <div className="page-head">
        <div className="titles">
          {crumb && (
            <Link to={crumb.to} className="crumb">
              {backArrow()} {crumb.label}
            </Link>
          )}
          <h1>{title}</h1>
          {sub && <div className="sub">{sub}</div>}
        </div>
        {actions && <div className="row">{actions}</div>}
      </div>
      {children}
    </>
  );
}

export function Card({ title, actions, children, flush }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; flush?: boolean }) {
  return (
    <section className="card">
      {(title || actions) && (
        <div className="card-head">
          {title && <h2>{title}</h2>}
          {actions}
        </div>
      )}
      <div className={`card-body ${flush ? 'flush' : ''}`}>{children}</div>
    </section>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      {children}
    </div>
  );
}

export function Loading() {
  return <div className="empty faint">{t("Loading…")}</div>;
}

export function ErrorNote({ error }: { error?: string | null }) {
  if (!error) return null;
  return (
    <div className="callout bad" role="alert">
      {error}
    </div>
  );
}

export function Badge({ tone, children }: { tone?: 'good' | 'warn' | 'bad' | 'info'; children: ReactNode }) {
  return <span className={`badge ${tone ?? ''}`}>{children}</span>;
}

/* ------------------------------------------------------------------- money */

export function Amount({ value, currency, sign, className }: { value: number | null | undefined; currency: Currency; sign?: boolean; className?: string }) {
  return <span className={`num ${value != null && value < 0 ? 'neg' : ''} ${className ?? ''}`}>{money(value, currency, { sign })}</span>;
}

/** One line per currency. Empty balances read "Settled". */
export function BalanceList({ balances, empty = '—' }: { balances: Balances | undefined; empty?: string }) {
  const entries = Object.entries(balances ?? {}).filter(([, v]) => v) as [Currency, number][];
  if (entries.length === 0) return <span className="faint">{empty}</span>;
  return (
    <span className="num" style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-end' }}>
      {entries.map(([cur, v]) => (
        <span key={cur}>{money(v, cur)}</span>
      ))}
    </span>
  );
}

export { balancesText };

/* ------------------------------------------------------------------- forms */

export function Field({
  label,
  hint,
  error,
  className,
  children,
  htmlFor,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: string;
  className?: string;
  children: ReactNode;
  htmlFor?: string;
}) {
  return (
    <div className={`field ${className ?? ''}`}>
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {hint && !error && <div className="hint">{hint}</div>}
      {error && <div className="error">{error}</div>}
    </div>
  );
}

export function MoneyInput({
  value,
  currency,
  onChange,
  id,
  autoFocus,
  disabled,
}: {
  value: number | null;
  currency: Currency;
  onChange: (v: number | null) => void;
  id?: string;
  autoFocus?: boolean;
  disabled?: boolean;
}) {
  const [text, setText] = useState(value != null ? plain(value, currency) : '');
  const focused = useRef(false);
  // Follow outside changes (another field computed this one), but never
  // rewrite what the person is typing.
  useEffect(() => {
    if (focused.current) return;
    setText(value != null ? plain(value, currency) : '');
  }, [value, currency]);
  return (
    <input
      id={id}
      className="input num"
      inputMode="decimal"
      autoComplete="off"
      autoFocus={autoFocus}
      disabled={disabled}
      placeholder={CURRENCIES[currency].decimals ? '0.00' : '0'}
      value={text}
      onFocus={() => (focused.current = true)}
      onChange={(e) => {
        setText(e.target.value);
        onChange(parseMoney(e.target.value, currency));
      }}
      onBlur={() => {
        focused.current = false;
        setText(value != null ? plain(value, currency) : '');
      }}
    />
  );
}

/** Amount input with the currency as an attached picker (or a fixed label). */
export function MoneyField({
  value,
  currency,
  currencies,
  onChange,
  onCurrency,
  id,
  autoFocus,
}: {
  value: number | null;
  currency: Currency;
  currencies?: Currency[];
  onChange: (v: number | null) => void;
  onCurrency?: (c: Currency) => void;
  id?: string;
  autoFocus?: boolean;
}) {
  return (
    <div className="input-group">
      <MoneyInput id={id} value={value} currency={currency} onChange={onChange} autoFocus={autoFocus} />
      {onCurrency && currencies && currencies.length > 1 ? (
        <select className="select" value={currency} onChange={(e) => onCurrency(e.target.value as Currency)} aria-label={t("Currency")}>
          {currencies.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      ) : (
        <span className="addon">{currency}</span>
      )}
    </div>
  );
}

/** Totals in each currency, one under the other: dollars and dinars are never added together. */
export function Amounts({ list, gross, minus }: { list: { currency: Currency; amount: number; refunded?: number }[]; gross?: boolean; minus?: boolean }) {
  return (
    <>
      {list.map((s) => (
        <div key={s.currency} className="nowrap">
          {minus ? '−' : ''}
          {money(s.amount - (gross ? 0 : (s.refunded ?? 0)), s.currency)}
        </div>
      ))}
    </>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
  label?: string;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          className={o.value === value ? 'on' : ''}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------- modal */

/** Open modals, innermost last: Escape closes only the top one. */
const openModals: number[] = [];
let modalSeq = 0;

/**
 * Rendered into <body> through a portal, so a modal opened from inside a form
 * (a "new customer" dialog inside the booking form) never nests one form in
 * another. Focus moves into the modal once and returns when it closes.
 */
export function Modal({
  title,
  onClose,
  children,
  footer,
  wide,
}: {
  title: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const titleId = useId();
  const ref = useRef<HTMLDivElement>(null);
  // Whatever had focus when the modal opened — captured during the first
  // render, before any autoFocus inside the modal moves it.
  const [returnFocus] = useState(() => document.activeElement as HTMLElement | null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    const id = ++modalSeq;
    openModals.push(id);
    const prevOverflow = document.body.style.overflow;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && openModals[openModals.length - 1] === id) closeRef.current();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    const root = ref.current;
    if (root && !root.contains(document.activeElement)) {
      const field = root.querySelector<HTMLElement>('.modal-body input:not([disabled]), .modal-body select, .modal-body textarea');
      (field ?? root.querySelector<HTMLElement>('.modal-foot button'))?.focus();
    }
    return () => {
      openModals.splice(openModals.indexOf(id), 1);
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      if (returnFocus && document.contains(returnFocus)) returnFocus.focus();
    };
  }, [returnFocus]);
  return createPortal(
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={titleId} ref={ref}>
        <div className="modal-head">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="btn ghost icon" onClick={onClose} aria-label={t("Close")}>
            <Icon name="x" />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/** A modal form: submit runs `onSubmit`; errors show inline; the button disables while saving. */
export function FormModal({
  title,
  submitLabel,
  danger,
  onClose,
  onSubmit,
  children,
  wide,
}: {
  title: ReactNode;
  submitLabel?: string;
  danger?: boolean;
  onClose: () => void;
  onSubmit: () => Promise<void>;
  children: ReactNode;
  wide?: boolean;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const formId = useId();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    // React bubbles events through portals to the component tree: without this,
    // saving a dialog opened from a form would also submit that form.
    e.stopPropagation();
    if (saving) return;
    setSaving(true);
    setError(undefined);
    try {
      await onSubmit();
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  };
  return (
    <Modal
      title={title}
      onClose={onClose}
      wide={wide}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {t("Cancel")}
          </button>
          <button type="submit" form={formId} className={`btn ${danger ? 'danger solid' : 'primary'}`} disabled={saving}>
            {saving ? t("Saving…") : (submitLabel ?? t("Save"))}
          </button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="stack">
        {children}
        <ErrorNote error={error} />
      </form>
    </Modal>
  );
}

/* ---------------------------------------------------------------- filters */

export interface Range {
  from: string;
  to: string;
}

export function DateRange({ value, onChange, today }: { value: Range; onChange: (r: Range) => void; today: string }) {
  const presets = rangePresets(today);
  const current = presets.find((p) => p.from === value.from && p.to === value.to)?.key ?? 'custom';
  return (
    <>
      <div className="field">
        <label>{t("Period")}</label>
        <select
          className="select"
          value={current}
          onChange={(e) => {
            const p = presets.find((x) => x.key === e.target.value);
            if (p) onChange({ from: p.from, to: p.to });
          }}
        >
          {presets.map((p) => (
            <option key={p.key} value={p.key}>
              {p.label}
            </option>
          ))}
          <option value="custom" disabled>
            {t("Custom range")}
          </option>
        </select>
      </div>
      <div className="field">
        <label>{t("From")}</label>
        <input type="date" className="input" value={value.from} max={value.to} onChange={(e) => e.target.value && onChange({ ...value, from: e.target.value })} />
      </div>
      <div className="field">
        <label>{t("To")}</label>
        <input type="date" className="input" value={value.to} min={value.from} onChange={(e) => e.target.value && onChange({ ...value, to: e.target.value })} />
      </div>
    </>
  );
}

export function rangePresets(today: string) {
  const [y, m] = today.split('-').map(Number);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const monthStart = new Date(Date.UTC(y, m - 1, 1));
  const lastMonthStart = new Date(Date.UTC(y, m - 2, 1));
  const lastMonthEnd = new Date(Date.UTC(y, m - 1, 0));
  const quarterStart = new Date(Date.UTC(y, Math.floor((m - 1) / 3) * 3, 1));
  const thirty = new Date(Date.UTC(y, m - 1, Number(today.slice(8, 10)) - 29));
  return [
    { key: 'today', label: t("Today"), from: today, to: today },
    { key: 'month', label: t("This month"), from: iso(monthStart), to: today },
    { key: 'last30', label: t("Last 30 days"), from: iso(thirty), to: today },
    { key: 'lastMonth', label: t("Last month"), from: iso(lastMonthStart), to: iso(lastMonthEnd) },
    { key: 'quarter', label: t("This quarter"), from: iso(quarterStart), to: today },
    { key: 'year', label: t("This year"), from: `${y}-01-01`, to: today },
    { key: 'lastYear', label: t("Last year"), from: `${y - 1}-01-01`, to: `${y - 1}-12-31` },
  ];
}

/** Automatic (follow the device) / light / dark. The choice is kept in this browser. */
export function ThemeSwitch({ compact, wide }: { compact?: boolean; wide?: boolean }) {
  const theme = useTheme();
  const options: { key: Theme; icon: string; label: string }[] = [
    { key: 'auto', icon: 'contrast', label: t("Automatic") },
    { key: 'light', icon: 'sun', label: t("Light") },
    { key: 'dark', icon: 'moon', label: t("Dark") },
  ];
  if (DEMO) return null; // the host page decides there
  return (
    <div className={`segmented theme-switch ${compact ? 'compact' : ''} ${wide ? 'wide' : ''}`} role="radiogroup" aria-label={t("Appearance")}>
      {options.map((o) => (
        <button key={o.key} type="button" role="radio" aria-checked={theme === o.key} className={theme === o.key ? 'on' : ''} onClick={() => setTheme(o.key)} title={o.label} aria-label={o.label}>
          <Icon name={o.icon} size={compact ? 14 : 16} />
        </button>
      ))}
    </div>
  );
}

/** English / کوردی. The choice is kept in this browser. */
export function LanguageSwitch({ compact }: { compact?: boolean }) {
  const lang = useLang();
  return (
    <div className={`segmented lang-switch ${compact ? 'compact' : ''}`} role="radiogroup" aria-label={t("Language / زمان")}>
      {LANGS.map((l) => (
        <button key={l.key} type="button" role="radio" aria-checked={lang === l.key} className={lang === l.key ? 'on' : ''} onClick={() => setLang(l.key)} lang={l.key}>
          {l.label}
        </button>
      ))}
    </div>
  );
}

/**
 * A short menu of a row's less common actions ("More ▾"). It opens in the
 * browser's top layer (the popover API), so a table's scroll area can't cut
 * it off; a click outside or Escape closes it, and so does scrolling.
 */
export function RowMenu({
  label,
  ariaLabel,
  items,
}: {
  label: string;
  ariaLabel?: string;
  items: { label: string; onSelect: () => void; danger?: boolean }[];
}) {
  const id = useId();
  const menu = useRef<HTMLDivElement>(null);
  // Under the button, lined up with its end so it opens towards the page.
  const place = (button: HTMLElement) => {
    const el = menu.current;
    if (!el) return;
    const r = button.getBoundingClientRect();
    el.style.top = `${r.bottom + 4}px`;
    if (getComputedStyle(button).direction === 'rtl') {
      el.style.left = `${r.left}px`;
      el.style.right = 'auto';
    } else {
      el.style.right = `${document.documentElement.clientWidth - r.right}px`;
      el.style.left = 'auto';
    }
  };
  useEffect(() => {
    const close = () => {
      if (menu.current?.matches(':popover-open')) menu.current.hidePopover();
    };
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, []);
  return (
    <>
      <button type="button" className="btn sm" popoverTarget={id} aria-label={ariaLabel} aria-haspopup="menu" onClick={(e) => place(e.currentTarget)}>
        {label} <span aria-hidden="true">▾</span>
      </button>
      <div ref={menu} id={id} popover="auto" className="row-menu" role="menu">
        {items.map((item) => (
          <button
            key={item.label}
            type="button"
            role="menuitem"
            className={item.danger ? 'danger' : undefined}
            onClick={() => {
              menu.current?.hidePopover();
              item.onSelect();
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
    </>
  );
}

import { useEffect, useRef, useState } from 'react';
import { CUSTOMER_CATEGORIES, SUPPLIER_CATEGORIES } from '../../shared/domain.ts';
import { get, patch, post } from '../lib/api.ts';
import { balancesText } from '../lib/format.ts';
import type { PartyDetail, PartySummary } from '../lib/types.ts';
import { Field, FormModal } from './ui.tsx';

type Kind = 'customer' | 'supplier';

export const kindLabel = (k: Kind) => (k === 'customer' ? 'customer' : 'supplier');

/** Search-as-you-type picker for a customer or supplier, with "add new" built in. */
export function PartyPicker({
  kind,
  value,
  onChange,
  id,
  autoFocus,
  allowCreate = true,
  placeholder,
}: {
  kind: Kind;
  value: number | null;
  onChange: (id: number | null, party?: { id: number; name: string }) => void;
  id?: string;
  autoFocus?: boolean;
  allowCreate?: boolean;
  placeholder?: string;
}) {
  const [text, setText] = useState('');
  const [selectedName, setSelectedName] = useState('');
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<PartySummary[]>([]);
  const [hi, setHi] = useState(0);
  const [creating, setCreating] = useState<string | null>(null);
  const seq = useRef(0);
  const blurTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(blurTimer.current), []);

  // Show the name of a party chosen elsewhere (editing a booking, coming from a customer page).
  const selected = useRef<{ id: number; name: string } | null>(null);
  useEffect(() => {
    if (!value) {
      selected.current = null;
      setSelectedName('');
      setText('');
      return;
    }
    if (selected.current?.id === value) return;
    let alive = true;
    get<PartyDetail>(`/parties/${value}`).then(
      (p) => {
        if (!alive) return;
        selected.current = { id: p.id, name: p.name };
        setSelectedName(p.name);
        setText(p.name);
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [value]);

  useEffect(() => {
    if (!open) return;
    const q = text === selectedName ? '' : text.trim();
    const id = ++seq.current;
    const t = setTimeout(() => {
      get<{ parties: PartySummary[] }>(`/parties?kind=${kind}&limit=30${q ? `&q=${encodeURIComponent(q)}` : ''}`).then(
        (r) => {
          if (id === seq.current) {
            setOptions(r.parties);
            setHi(0);
          }
        },
        () => {},
      );
    }, 150);
    return () => clearTimeout(t);
  }, [text, open, kind, selectedName]);

  const typed = text.trim();
  const exact = options.some((o) => o.name.toLowerCase() === typed.toLowerCase());
  const showCreate = allowCreate && typed.length > 0 && typed !== selectedName && !exact;
  const total = options.length + (showCreate ? 1 : 0);

  const choose = (p: { id: number; name: string }) => {
    clearTimeout(blurTimer.current);
    selected.current = p;
    setSelectedName(p.name);
    setText(p.name);
    setOpen(false);
    onChange(p.id, p);
  };

  const pick = (i: number) => {
    if (i < options.length) choose(options[i]);
    else if (showCreate) {
      setOpen(false);
      setCreating(typed);
    }
  };

  return (
    <div className="combo">
      <input
        id={id}
        className="input"
        autoFocus={autoFocus}
        autoComplete="off"
        role="combobox"
        aria-expanded={open}
        aria-autocomplete="list"
        placeholder={placeholder ?? `Search ${kindLabel(kind)}s…`}
        value={text}
        onFocus={(e) => {
          e.target.select();
          // Focus coming back after a dialog shouldn't pop the list over a choice already made.
          if (!selected.current) setOpen(true);
        }}
        onClick={() => setOpen(true)}
        onBlur={() => {
          clearTimeout(blurTimer.current);
          blurTimer.current = setTimeout(() => {
            setOpen(false);
            // Typed something but never chose: put the real selection back.
            // Read the ref, not state — a choice may have landed since the blur.
            const name = selected.current?.name ?? '';
            setText((t) => (t !== name ? name : t));
          }, 150);
        }}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
          if (!e.target.value) onChange(null);
        }}
        onKeyDown={(e) => {
          if (!open && (e.key === 'ArrowDown' || e.key === 'Enter')) {
            setOpen(true);
            return;
          }
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setHi((h) => Math.min(h + 1, total - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setHi((h) => Math.max(h - 1, 0));
          } else if (e.key === 'Enter' && open && total > 0) {
            e.preventDefault();
            pick(hi);
          } else if (e.key === 'Escape') {
            setOpen(false);
          }
        }}
      />
      {open && total > 0 && (
        <div className="combo-list" role="listbox">
          {options.map((o, i) => (
            <div
              key={o.id}
              role="option"
              aria-selected={i === hi}
              className={`combo-option ${i === hi ? 'hi' : ''}`}
              onMouseEnter={() => setHi(i)}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(o);
              }}
            >
              <span>{o.name}</span>
              <span className="sub num">{Object.keys(o.balances).length ? balancesText(o.balances) : o.phone ?? ''}</span>
            </div>
          ))}
          {showCreate && (
            <div
              role="option"
              aria-selected={hi === options.length}
              className={`combo-option ${hi === options.length ? 'hi' : ''}`}
              onMouseEnter={() => setHi(options.length)}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(options.length);
              }}
            >
              <strong>+ Add “{typed}”</strong>
              <span className="sub">new {kindLabel(kind)}</span>
            </div>
          )}
        </div>
      )}
      {creating !== null && (
        <PartyForm
          kind={kind}
          initialName={creating}
          onClose={() => setCreating(null)}
          onSaved={(p) => {
            setCreating(null);
            choose(p);
          }}
        />
      )}
    </div>
  );
}

export function PartyForm({
  kind,
  party,
  initialName,
  onClose,
  onSaved,
}: {
  kind: Kind;
  party?: PartyDetail;
  initialName?: string;
  onClose: () => void;
  onSaved: (p: { id: number; name: string }) => void;
}) {
  const [name, setName] = useState(party?.name ?? initialName ?? '');
  const [category, setCategory] = useState(party?.category ?? (kind === 'customer' ? 'individual' : 'consolidator'));
  const [phone, setPhone] = useState(party?.phone ?? '');
  const [email, setEmail] = useState(party?.email ?? '');
  const [notes, setNotes] = useState(party?.notes ?? '');
  const categories = kind === 'customer' ? CUSTOMER_CATEGORIES : SUPPLIER_CATEGORIES;

  return (
    <FormModal
      title={party ? `Edit ${kindLabel(kind)}` : `New ${kindLabel(kind)}`}
      onClose={onClose}
      onSubmit={async () => {
        const body = { name, category, phone, email, notes };
        if (party) {
          await patch(`/parties/${party.id}`, body);
          onSaved({ id: party.id, name });
        } else {
          const { id } = await post('/parties', { kind, ...body });
          onSaved({ id, name });
        }
      }}
    >
      <div className="form-grid">
        <Field label="Name" className="full" htmlFor="party-name">
          <input id="party-name" className="input" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
        </Field>
        <Field label="Type" htmlFor="party-cat">
          <select id="party-cat" className="select" value={category} onChange={(e) => setCategory(e.target.value)}>
            {categories.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Phone" htmlFor="party-phone">
          <input id="party-phone" className="input" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0750 123 4567" />
        </Field>
        <Field label="Email" className="full" htmlFor="party-email">
          <input id="party-email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Notes" className="full" htmlFor="party-notes">
          <textarea id="party-notes" className="textarea" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Passport details stay out of here — notes are visible to all staff." />
        </Field>
      </div>
    </FormModal>
  );
}

/**
 * Date fields close their calendar once a day is picked: the browser's own
 * picker otherwise stays open on some (Safari, some Chrome versions) until a
 * click elsewhere. A date being typed with the keyboard is left alone, since
 * typing the year changes the value one digit at a time.
 */
const typedAt = new WeakMap<HTMLInputElement, number>();

const isDate = (t: EventTarget | null): t is HTMLInputElement =>
  t instanceof HTMLInputElement && (t.type === 'date' || t.type === 'month' || t.type === 'datetime-local');

document.addEventListener('keydown', (e) => isDate(e.target) && typedAt.set(e.target, Date.now()), true);
document.addEventListener(
  'change',
  (e) => {
    if (!isDate(e.target)) return;
    if (Date.now() - (typedAt.get(e.target) ?? 0) < 1500) return;
    e.target.blur();
  },
  true,
);

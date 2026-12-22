/**
 * Splits a document into pages, so each one can carry its own footer. Browsers
 * can't be asked to: Safari repeats neither fixed elements nor a table's foot on
 * printed pages. The document is laid out once, out of sight, at the
 * narrowest printed width; its parts are copied into pages that hold no more than fits.
 */

/** What a page holds above its footer, in CSS pixels: 212 mm, with room to spare on A4 and US Letter, margins of up to 25 mm included. */
export const PAGE_CONTENT = (212 / 25.4) * 96;

/** Tables may go over from one page to the next, row by row; anything else moves as a whole. */
const canSplit = (el: Element) => el.matches('table, tbody, tfoot') || (!el.matches('.print-end') && !!el.querySelector('table'));

/** The containers copied empty, to tell one that got nothing. */
const shells = new WeakSet<Element>();

/** An empty copy of a container, to carry on in; a table brings its headings along. */
function shell(el: Element): Element {
  const copy = el.cloneNode(false) as Element;
  shells.add(copy);
  if (el.tagName === 'TABLE') for (const c of el.children) if (c.matches('colgroup, thead')) copy.append(c.cloneNode(true));
  return copy;
}

/** Whether a container got anything besides its headings. */
const isEmpty = (el: Element): boolean => shells.has(el) && [...el.children].every((c) => c.matches('colgroup, thead') || isEmpty(c));

/**
 * The pages of `source`, each a list of nodes. `bench` is an empty element with
 * the same width and styles, used to measure.
 */
export function paginate(source: Element, bench: HTMLElement, height = PAGE_CONTENT): Node[][] {
  const pages: Node[][] = [];
  /** The containers being filled, outermost first: the original, and its copy on this page. */
  let open: { from: Element; to: Element }[] = [];
  const target = () => open[open.length - 1]?.to ?? bench;
  const fits = (spare = 0) => bench.scrollHeight + spare <= height;

  const turn = () => {
    // A table that got only its headings starts on the next page instead.
    for (const { to } of [...open].reverse()) if (isEmpty(to)) to.remove();
    pages.push([...bench.childNodes]);
    bench.replaceChildren();
    let into: Element = bench;
    open = open.map(({ from }) => {
      const to = shell(from);
      into.append(to);
      into = to;
      return { from, to };
    });
  };

  const place = (el: Element) => {
    const copy = el.cloneNode(true) as Element;
    target().append(copy);
    // A heading stays with what follows it.
    if (fits(/^H\d$/.test(el.tagName) ? 100 : 0)) return;
    copy.remove();
    if (canSplit(el)) {
      const to = shell(el);
      target().append(to);
      open.push({ from: el, to });
      for (const child of el.children) if (!child.matches('colgroup, thead')) place(child);
      open.pop();
      return;
    }
    if ([...bench.children].every(isEmpty)) {
      // Taller than a page by itself: nothing to gain from a new one.
      target().append(copy);
      return;
    }
    // The ending (a total, a note) takes the last line of the table with it.
    const table = el.matches('.print-end') ? bench.lastElementChild : null;
    const rows = table?.tagName === 'TABLE' ? table.querySelectorAll('tbody > tr') : [];
    turn();
    if (table && rows.length > 1) {
      const last = rows[rows.length - 1];
      const again = shell(table);
      const body = shell(last.parentElement!);
      body.append(last);
      again.append(body);
      bench.append(again);
    }
    target().append(copy);
  };

  bench.replaceChildren();
  for (const child of source.children) place(child);
  if (bench.childNodes.length) pages.push([...bench.childNodes]);
  bench.replaceChildren();
  return pages;
}

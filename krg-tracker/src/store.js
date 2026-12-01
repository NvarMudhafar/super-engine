import { tokens, jaccard } from './text.js';

const SIMILAR_WINDOW_MS = 12 * 3600e3;
const SIMILAR_THRESHOLD = 0.6;

/** Newest-first item list with cross-source de-duplication. */
export class Store {
  constructor(max = 4000) {
    this.max = max;
    this.items = []; // sorted by ts desc
    this.byId = new Map();
    this.seen = new Set(); // every id ever ingested (incl. merged duplicates)
    this.links = new Set();
    this.tok = new Map(); // id -> token set of the normalized title
    this.titleKeys = new Map(); // normalized title -> item
  }

  markSeen(id) {
    if (this.seen.size > 200000) this.seen.clear();
    this.seen.add(id);
  }

  findSimilar(item, key, tk) {
    const hit = this.titleKeys.get(key);
    if (hit) return hit;
    if (tk.size < 4) return null;
    for (const o of this.items) {
      if (Math.abs(o.ts - item.ts) > SIMILAR_WINDOW_MS) continue;
      if (o.lang !== item.lang) continue;
      const ot = this.tok.get(o.id);
      if (ot && ot.size >= 4 && jaccard(ot, tk) >= SIMILAR_THRESHOLD) return o;
    }
    return null;
  }

  /**
   * Add an item. Returns {added} for a new story, {merged} when another outlet
   * already carried the same story (the earlier item gains an "also" entry),
   * or null for exact repeats.
   */
  add(item, titleN) {
    if (this.byId.has(item.id)) return null;
    if (item.link && this.links.has(item.link)) return null;
    const key = titleN.trim();
    const tk = tokens(titleN);
    let dup = this.findSimilar(item, key, tk);
    // Never fold new meeting information (a different status or a clock time) into an older card.
    if (dup && item.meeting && (item.meeting !== dup.meeting || (item.meetingTime && item.meetingTime !== dup.meetingTime))) dup = null;
    if (dup) {
      // An undated story (Rudaw homepage) borrows the publication time of a dated copy.
      const adoptDate = dup.undated && item.published != null;
      if (adoptDate) {
        dup.published = item.published;
        dup.undated = false;
        this.reposition(dup, item.published);
      }
      const sameOutlet = dup.src === item.src || dup.sourceName === item.sourceName || dup.also.some((a) => a.source === item.sourceName);
      if (sameOutlet) return adoptDate ? { merged: dup } : null;
      dup.also.push({ source: item.sourceName, link: item.link, seen: item.seen });
      if (item.breaking && !dup.breaking) dup.breaking = true;
      return { merged: dup };
    }
    this.insert(item);
    this.byId.set(item.id, item);
    if (item.link) this.links.add(item.link);
    this.tok.set(item.id, tk);
    if (key) this.titleKeys.set(key, item);
    while (this.items.length > this.max) this.evict(this.items.pop());
    return { added: item, tokens: tk };
  }

  insert(item) {
    // keep ts-desc order (binary search)
    let lo = 0;
    let hi = this.items.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.items[mid].ts > item.ts) lo = mid + 1; else hi = mid;
    }
    this.items.splice(lo, 0, item);
  }

  reposition(item, ts) {
    const i = this.items.indexOf(item);
    if (i !== -1) this.items.splice(i, 1);
    item.ts = ts;
    this.insert(item);
  }

  evict(it) {
    this.byId.delete(it.id);
    this.links.delete(it.link);
    this.tok.delete(it.id);
    for (const [k, v] of this.titleKeys) if (v === it) { this.titleKeys.delete(k); break; }
  }

  /** What a newly connected dashboard receives. */
  snapshot({ relevant = 900, other = 400 } = {}) {
    const out = [];
    let r = 0;
    let o = 0;
    for (const it of this.items) {
      if (it.relevant || it.priority) { if (r < relevant) { out.push(it); r++; } } else if (o < other) { out.push(it); o++; }
      if (r >= relevant && o >= other) break;
    }
    return out;
  }
}

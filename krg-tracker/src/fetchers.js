import { XMLParser } from 'fast-xml-parser';
import { stripHtml, decodeEntities, parseDate } from './text.js';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';

const xml = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  processEntities: true,
  htmlEntities: true,
  trimValues: true,
  isArray: (name) => name === 'item' || name === 'entry' || name === 'link',
});

const txt = (v) => {
  if (v == null) return '';
  if (Array.isArray(v)) return txt(v[0]);
  if (typeof v === 'object') return String(v['#text'] ?? '');
  return String(v);
};

/** Fetch with timeout and conditional-GET (ETag / Last-Modified) support. */
export async function fetchText(url, cache = {}, timeoutMs = 20000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const headers = { 'User-Agent': UA, Accept: '*/*', 'Accept-Language': 'en,ar;q=0.8,ckb;q=0.7' };
  if (cache.etag) headers['If-None-Match'] = cache.etag;
  if (cache.lastModified) headers['If-Modified-Since'] = cache.lastModified;
  try {
    const res = await fetch(url, { headers, signal: ctrl.signal, redirect: 'follow' });
    if (res.status === 304) return { notModified: true };
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    cache.etag = res.headers.get('etag') || undefined;
    cache.lastModified = res.headers.get('last-modified') || undefined;
    return { body: await res.text() };
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('timeout');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

// ── RSS / Atom ───────────────────────────────────────────────────────────────

export function parseFeed(body) {
  const doc = xml.parse(body);
  let channel = doc?.rss?.channel;
  if (Array.isArray(channel)) channel = channel[0];
  const entries = channel?.item || doc?.feed?.entry || doc?.['rdf:RDF']?.item || [];
  return entries.map((e) => {
    let link = '';
    if (Array.isArray(e.link)) {
      const l = e.link.find((x) => typeof x === 'string')
        ?? e.link.find((x) => x?.['@_rel'] === 'alternate' || !x?.['@_rel'])
        ?? e.link[0];
      link = typeof l === 'string' ? l : l?.['@_href'] || txt(l);
    } else if (e.link) link = txt(e.link);
    const source = e.source ? txt(e.source) : e['News:Source'] ? txt(e['News:Source']) : '';
    return {
      guid: txt(e.guid) || txt(e.id) || link,
      title: stripHtml(txt(e.title)),
      link: link.trim(),
      published: parseDate(txt(e.pubDate) || txt(e.published) || txt(e.updated) || txt(e['dc:date'])),
      summary: stripHtml(txt(e.description) || txt(e.summary) || txt(e['content:encoded']) || txt(e.content)),
      via: source,
    };
  });
}

// Google News: titles end in " - Outlet"; description just repeats the title.
export function parseGoogleNews(body) {
  return parseFeed(body).map((it) => {
    let title = it.title;
    if (it.via && title.endsWith(` - ${it.via}`)) title = title.slice(0, -(it.via.length + 3));
    return { ...it, title, summary: '' };
  });
}

// Bing News: links are click-tracking redirects carrying the real URL in ?url=
export function parseBing(body) {
  return parseFeed(body).map((it) => {
    let link = it.link;
    try {
      const u = new URL(link);
      const real = u.searchParams.get('url');
      if (real) link = real;
    } catch { /* keep as is */ }
    return { ...it, link, guid: link };
  });
}

// ── Telegram public channel preview (https://t.me/s/<handle>) ────────────────

export function parseTelegram(body, handle) {
  const out = [];
  const parts = body.split('class="tgme_widget_message_wrap');
  for (const part of parts.slice(1)) {
    const post = part.match(/data-post="([^"]+)"/)?.[1];
    if (!post) continue;
    const m = part.match(/<div class="tgme_widget_message_text js-message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/);
    if (!m) continue; // media-only post
    // Drop bare links and "Read more:" lines that channels append to every post.
    const text = stripHtml(m[1])
      .replace(/(?:read more|المزيد|التفاصيل|زیاتر بخوێنەوە|زیاتر)\s*[:：]?\s*https?:\/\/\S+/gi, '')
      .replace(/https?:\/\/\S+/g, '')
      .replace(/[ \t]+\n/g, '\n')
      .trim();
    if (!text) continue;
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
    let title = lines[0] || text;
    let rest = lines.slice(1).join(' ');
    if (title.length > 240) { rest = `${title.slice(240)} ${rest}`; title = `${title.slice(0, 240)}…`; }
    const seq = Number(post.split('/').pop());
    out.push({
      guid: post,
      seq: Number.isFinite(seq) ? seq : undefined,
      title,
      summary: rest.slice(0, 500),
      link: `https://t.me/${post}`,
      published: parseDate(part.match(/<time datetime="([^"]+)"/)?.[1]),
      via: '',
    });
  }
  return out;
}

// ── Rudaw homepage (no RSS; article ids increase monotonically) ─────────────

export function parseRudaw(body, section) {
  // Stay inside one <a>…</a> so an image-less card never borrows the next card's title.
  const re = new RegExp(`<a[^>]+href="(/${section}/categories/[^"/]+/(\\d+))"[^>]*>\\s*<article(?:(?!</a>)[\\s\\S])*?<img[^>]+alt="([^"]+)"`, 'g');
  const byId = new Map();
  for (const m of body.matchAll(re)) {
    const id = Number(m[2]);
    if (!byId.has(id)) byId.set(id, { href: m[1], title: decodeEntities(m[3]).trim() });
  }
  return [...byId.entries()]
    .sort((a, b) => b[0] - a[0])
    .slice(0, 40)
    .map(([id, { href, title }]) => ({
      guid: `rudaw-${section}-${id}`,
      seq: id,
      title,
      summary: '',
      link: `https://www.rudaw.net${href}`,
      published: null,
      via: '',
    }));
}

// ── Dispatcher ───────────────────────────────────────────────────────────────

export async function fetchSource(src, cache) {
  const url = src.type === 'telegram' ? `https://t.me/s/${src.handle}` : src.url;
  const res = await fetchText(url, src.type === 'telegram' || src.type === 'rudaw' ? {} : cache);
  if (res.notModified) return null;
  switch (src.type) {
    case 'telegram': return parseTelegram(res.body, src.handle);
    case 'rudaw': return parseRudaw(res.body, src.section);
    case 'gnews': return parseGoogleNews(res.body);
    case 'bing': return parseBing(res.body);
    default: return parseFeed(res.body);
  }
}

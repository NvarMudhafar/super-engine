// KRG meeting tracker – polls Kurdish, Iraqi, international and Telegram sources,
// classifies every item, streams it to the dashboard (Server-Sent Events) the
// moment it is seen, and pushes breaking items to your phone via ntfy.

import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SOURCES as DEFAULT_SOURCES, NOTES } from './src/sources.js';
import { fetchSource } from './src/fetchers.js';
import { classify, ACTOR_INFO } from './src/classify.js';
import { detectLang } from './src/text.js';
import { Store } from './src/store.js';
import { Pusher } from './src/push.js';
import { TelegramPusher } from './src/telegram.js';
import { Translator } from './src/translate.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const PORT = Number(process.env.PORT) || 8080;
const PASSWORD = process.env.DASHBOARD_PASSWORD || '';
const PUBLIC_URL = (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/$/, '');
const STALE_MS = 60 * 60e3; // items first seen >60 min after publication are history, not news
// The day the dialogue takes place (Baghdad date). Meeting-status alerts and the dashboard's
// meeting card only consider items from this day.
const MEETING_DATE = process.env.MEETING_DATE || '2026-12-01';
const baghdadDate = (ms) => new Date(ms + 3 * 3600e3).toISOString().slice(0, 10);
// Scheduled start set by the user (not a reported time): drives the dashboard countdown.
// MEETING_START accepts an ISO time or "HH:MM" (Baghdad time on MEETING_DATE); default 6:00 p.m.
function parseStart(v) {
  if (!v) return null;
  const hm = String(v).trim().match(/^(\d{1,2}):(\d{2})$/);
  const t = hm ? Date.parse(`${MEETING_DATE}T${hm[1].padStart(2, '0')}:${hm[2]}:00+03:00`) : Date.parse(v);
  return Number.isFinite(t) ? t : null;
}
let meetingStart = parseStart(process.env.MEETING_START || '18:00');
// Optional: SOURCES_JSON=/path/to/sources.json replaces the built-in list (same fields as src/sources.js).
const SOURCES = process.env.SOURCES_JSON ? JSON.parse(readFileSync(process.env.SOURCES_JSON, 'utf8')) : DEFAULT_SOURCES;
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

// A stable, unguessable ntfy topic: derived from the dashboard password unless set explicitly.
const NTFY_TOPIC = process.env.NTFY_TOPIC
  || `krg-${PASSWORD ? sha(`ntfy:${PASSWORD}`).slice(0, 20) : crypto.randomBytes(10).toString('hex')}`;

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const store = new Store(5000);
const pusher = new Pusher({
  server: process.env.NTFY_SERVER || 'https://ntfy.sh',
  topic: NTFY_TOPIC,
  token: process.env.NTFY_TOKEN,
  dashboardUrl: PUBLIC_URL,
  mode: ['breaking', 'relevant', 'off'].includes(process.env.PUSH_MODE) ? process.env.PUSH_MODE : 'relevant',
  dailyLimit: Number(process.env.NTFY_DAILY_LIMIT) || 240,
  log,
});
const tg = new TelegramPusher({
  token: process.env.TELEGRAM_BOT_TOKEN,
  chatIds: (process.env.TELEGRAM_CHAT_ID || '').split(','),
  password: PASSWORD,
  apiBase: process.env.TELEGRAM_API_BASE || 'https://api.telegram.org',
  mode: pusher.mode,
  log,
});
const translator = new Translator({ log, langs: (process.env.TRANSLATE_LANGS || 'ar').split(',').map((x) => x.trim()) });
if (process.env.PUSH_LANGS) {
  pusher.langs = process.env.PUSH_LANGS.split(',').map((x) => x.trim());
  tg.langs = pusher.langs;
}
const startedAt = Date.now();

// ── Meeting status confirmation ─────────────────────────────────────────────
// "Started", "ended", "postponed" and arrivals are claims about the meeting, so they
// only alert once two independent outlets report them (on 1 Dec Kurdistan24 posted
// "Barzani arrived" at 12:40 and "Barzani arrives at 2" at 12:55). Language editions and Telegram
// channels of one outlet (Kurdistan24 Arabic/Sorani/English…) count as one.
const STRICT = new Set(['started', 'ended', 'postponed', 'arrival']);
const FAMILIES = [
  [/kurdistan ?24|كوردستان ?24|k24/i, 'Kurdistan24'], [/rudaw|رووداو|روداو/i, 'Rudaw'], [/shafaq|شفق/i, 'Shafaq'],
  [/baghdad ?today|بغداد اليوم/i, 'Baghdad Today'], [/pukmedia/i, 'PUKmedia'], [/964/, '964'], [/المعلومة|maalomah/i, 'Al-Maalomah'],
  [/الحدث|hadath/i, 'Al Hadath'], [/^العربية|al arabiya/i, 'Al Arabiya'], [/الجزيرة|jazeera/i, 'Al Jazeera'],
  [/الشرق للأخبار|asharq news/i, 'Asharq News'], [/الشرق الأوسط|aawsat|asharq al/i, 'Asharq Al-Awsat'],
  [/الأناضول|anadolu/i, 'Anadolu'], [/basnews|باسنیوز|باسنيوز/i, 'BasNews'], [/kurdistan watch/i, 'Kurdistan Watch'],
];
const outletOf = (name) => { for (const [re, f] of FAMILIES) if (re.test(name)) return f; return String(name).replace(/\s*\(TG\)\s*/i, '').trim(); };
const statusReports = new Map(); // kind -> Map(outlet -> sourceName)
const statusAlerted = new Set();

/** Record an outlet reporting a status; returns true when this report confirms it (2nd outlet, live). */
function confirmStatus(kind, sourceName, live) {
  if (!STRICT.has(kind)) return false;
  const m = statusReports.get(kind) || new Map();
  statusReports.set(kind, m);
  m.set(outletOf(sourceName), sourceName);
  if (m.size >= 2 && live && !statusAlerted.has(kind)) {
    statusAlerted.add(kind);
    log(`MEETING ${kind.toUpperCase()} CONFIRMED by ${[...m.keys()].join(', ')}`);
    return true;
  }
  return false;
}
const meetingStatus = () => Object.fromEntries([...statusReports].map(([k, m]) => [k, [...m.keys()]]));

// ── Polling ──────────────────────────────────────────────────────────────────

const states = SOURCES.map((src) => ({
  src, status: 'pending', lastCheck: null, lastOk: null, lastError: null, errors: 0,
  latency: null, primed: false, maxSeq: null, cache: {}, newToday: 0, lastNewAt: null, total: 0,
}));

function ingest(st, raws) {
  const now = Date.now();
  const added = [];
  const merged = [];
  let statusChanged = false;
  let maxSeq = st.maxSeq;
  raws.forEach((r, i) => {
    if (!r.title) return;
    const id = sha(`${st.src.id}|${r.guid || r.link || r.title}`).slice(0, 16);
    if (store.seen.has(id)) return;
    store.markSeen(id);
    if (r.seq != null && (maxSeq == null || r.seq > maxSeq)) maxSeq = r.seq;

    const published = r.published && r.published > now + 120e3 ? null : r.published; // ignore future dates (bad TZ)
    const stale = published != null && now - published > STALE_MS;
    const olderThanSeen = r.seq != null && st.maxSeq != null && r.seq <= st.maxSeq;
    const backlog = !st.primed || stale || olderThanSeen;
    // Undated history (Rudaw homepage at startup) sits below the last few hours of
    // dated news until a dated copy of the same story lends it a real time.
    const ts = backlog ? (published ?? startedAt - 6 * 3600e3 - (i + 1) * 1000) : now;

    const c = classify(r);
    const aggregated = st.src.type === 'gnews' || st.src.type === 'bing';
    const item = {
      id,
      src: st.src.id,
      sourceName: aggregated && r.via ? r.via : st.src.name,
      via: aggregated ? (st.src.type === 'gnews' ? 'Google News' : 'Bing') : null,
      group: st.src.group,
      lang: st.src.lang === 'auto' ? detectLang(`${r.title} ${r.summary}`) : st.src.lang,
      title: r.title,
      summary: (r.summary || '').slice(0, 320),
      link: r.link,
      published,
      seen: now,
      ts,
      backlog,
      undated: backlog && published == null,
      priority: !!st.src.priority,
      relevant: c.relevant,
      core: c.core,
      breaking: c.breaking,
      meeting: c.meeting && baghdadDate(published ?? now) === MEETING_DATE ? c.meeting : null,
      meetingTime: c.meetingTime,
      meetingTimeEn: c.meetingTimeEn,
      matched: c.matched,
      actors: c.actors,
      toneActor: c.toneActor,
      tone: c.tone,
      also: [],
    };
    const res = store.add(item, c.titleN);
    if (!res) return;
    if (item.meeting && STRICT.has(item.meeting)) {
      const target = res.merged && res.merged.meeting === item.meeting ? res.merged : item;
      if (confirmStatus(item.meeting, item.sourceName, !backlog)) {
        target.meetingConfirmed = [...statusReports.get(item.meeting).keys()];
        if (target !== item) { pusher.consider(target); tg.consider(target); }
      }
      statusChanged = true;
    }
    if (res.added) {
      added.push(item);
      const deliver = () => { if (!backlog) { pusher.consider(item, res.tokens); tg.consider(item); } };
      if (translator.wants(item)) {
        // Live items jump the queue; their push waits up to 10 s for the English version.
        const done = translator.request(item, { urgent: !backlog });
        done.then((ok) => { if (ok) broadcast('update', [item]); });
        if (backlog) deliver(); else Promise.race([done, new Promise((r) => setTimeout(r, 10000))]).then(deliver);
      } else deliver();
    } else if (res.merged) merged.push(res.merged);
  });
  st.maxSeq = maxSeq;
  if (!st.primed) {
    st.primed = true;
    log(`primed ${st.src.id}: ${added.length} items`);
  }
  const live = added.filter((a) => !a.backlog);
  if (live.length) {
    st.newToday += live.length;
    st.lastNewAt = now;
    for (const it of live) log(`NEW ${it.relevant ? (it.breaking ? '[BREAKING]' : '[relevant]') : '[other]'} ${it.sourceName}: ${it.title.slice(0, 100)}`);
  }
  // One greppable line per meeting-status item (live, or already published today when we started).
  for (const it of added) {
    if (it.meeting) log(`MEETING ${it.meeting.toUpperCase()}${it.meetingTime ? ` time="${it.meetingTime}"` : ''}${it.backlog ? ' (already published)' : ''} | ${it.sourceName} | ${it.title.slice(0, 160)} | ${it.link}`);
  }
  st.total += added.length;
  if (added.length) broadcast('items', added);
  if (merged.length) broadcast('update', merged);
  if (statusChanged) broadcast('settings', settings());
}

async function poll(st) {
  const t0 = Date.now();
  try {
    const raws = await fetchSource(st.src, st.cache);
    st.latency = Date.now() - t0;
    if (raws) ingest(st, raws);
    // Scrapers (Telegram, Rudaw) returning nothing usually means the page layout changed.
    if (raws && raws.length === 0 && (st.src.type === 'telegram' || st.src.type === 'rudaw')) st.lastError = 'page fetched but 0 posts found (layout change?)';
    else st.lastError = null;
    st.status = st.lastError ? 'warn' : 'ok';
    st.errors = 0;
    st.lastOk = Date.now();
  } catch (e) {
    st.errors++;
    st.status = 'error';
    st.lastError = e.message;
    if (st.errors === 1 || st.errors % 10 === 0) log(`error ${st.src.id} (#${st.errors}): ${e.message}`);
  }
  st.lastCheck = Date.now();
  let wait = st.src.every;
  if (st.errors) wait = Math.min(st.src.every * 2 ** Math.min(st.errors, 5), 600);
  wait *= 1 + Math.random() * 0.15;
  setTimeout(() => poll(st), wait * 1000);
}

function sourceStatus() {
  return states.map((st) => ({
    id: st.src.id, name: st.src.name, group: st.src.group, type: st.src.type, every: st.src.every,
    home: st.src.home || (st.src.type === 'telegram' ? `https://t.me/s/${st.src.handle}` : st.src.type === 'gnews' || st.src.type === 'bing' ? null : st.src.url),
    status: st.status, lastCheck: st.lastCheck, lastOk: st.lastOk, lastError: st.lastError, errors: st.errors,
    latency: st.latency, newToday: st.newToday, lastNewAt: st.lastNewAt, total: st.total,
  }));
}

// ── Live stream (SSE) ────────────────────────────────────────────────────────

const clients = new Set();

function send(res, event, data) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function broadcast(event, data) {
  for (const res of clients) send(res, event, data);
}

function settings() {
  return { push: pusher.status(), telegram: tg.status(), translate: translator.status(), meetingStatus: meetingStatus(), meetingStart, publicUrl: PUBLIC_URL, passwordProtected: !!PASSWORD };
}

function initPayload() {
  return { now: Date.now(), startedAt, items: store.snapshot(), sources: sourceStatus(), actors: ACTOR_INFO, notes: NOTES, settings: settings() };
}

setInterval(() => broadcast('sources', { now: Date.now(), sources: sourceStatus() }), 5000).unref();
setInterval(() => { for (const res of clients) res.write(': ping\n\n'); }, 20000).unref();

// ── HTTP ─────────────────────────────────────────────────────────────────────

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.ico': 'image/x-icon' };

function authorized(req) {
  if (!PASSWORD) return true;
  const h = req.headers.authorization || '';
  if (!h.startsWith('Basic ')) return false;
  const pass = Buffer.from(h.slice(6), 'base64').toString().split(':').slice(1).join(':');
  return crypto.timingSafeEqual(Buffer.from(sha(pass)), Buffer.from(sha(PASSWORD)));
}

function json(res, code, data) {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

async function readBody(req) {
  let body = '';
  for await (const chunk of req) { body += chunk; if (body.length > 10000) break; }
  try { return JSON.parse(body || '{}'); } catch { return {}; }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end('ok'); }
  if (!authorized(req)) {
    res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="KRG Tracker", charset="UTF-8"', 'Content-Type': 'text/plain' });
    return res.end('Password required (any username).');
  }

  if (url.pathname === '/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write('retry: 3000\n\n');
    send(res, 'init', initPayload());
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }
  if (url.pathname === '/api/state') return json(res, 200, initPayload());
  if (url.pathname === '/api/settings' && req.method === 'POST') {
    const body = await readBody(req);
    if (body.meetingStart !== undefined) {
      const t = body.meetingStart === null || body.meetingStart === '' ? null : parseStart(body.meetingStart);
      if (t !== null || body.meetingStart === null || body.meetingStart === '') {
        meetingStart = t;
        log(`scheduled start -> ${t ? new Date(t).toISOString() : 'none'}`);
      }
    }
    if (Array.isArray(body.pushLangs)) {
      const langs = body.pushLangs.filter((l) => ['en', 'ar', 'ku'].includes(l));
      pusher.langs = langs;
      tg.langs = langs;
      log(`push languages -> ${langs.join(',') || 'none (meeting status only)'}`);
    }
    if (['breaking', 'relevant', 'off'].includes(body.pushMode)) {
      pusher.mode = body.pushMode;
      tg.mode = body.pushMode;
      log(`push mode -> ${pusher.mode}`);
    }
    broadcast('settings', settings());
    return json(res, 200, settings());
  }
  if (url.pathname === '/api/test-push' && req.method === 'POST') {
    const ntfyOk = await pusher.publish({
      title: 'KRG Tracker · test',
      message: 'Push alerts are working. Start time, arrivals, meeting start/end and relevant news will arrive like this.',
      click: PUBLIC_URL || undefined,
      priority: 4,
      tags: ['white_check_mark'],
    });
    const telegram = tg.enabled ? await tg.test() : null;
    broadcast('settings', settings());
    const ok = ntfyOk || !!telegram?.ok;
    return json(res, ok ? 200 : 502, { ok, ntfy: { ok: ntfyOk, error: ntfyOk ? null : pusher.lastError }, telegram });
  }

  // static files
  let p = decodeURIComponent(url.pathname);
  if (p === '/') p = '/index.html';
  const file = path.normalize(path.join(PUBLIC, p));
  if (!file.startsWith(PUBLIC + path.sep)) { res.writeHead(403); return res.end(); }
  try {
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
  }
});

server.listen(PORT, () => {
  log(`KRG tracker on :${PORT}  sources=${SOURCES.length}  push=${pusher.mode}  ntfy topic=${NTFY_TOPIC}${PASSWORD ? '  (password protected)' : '  (NO password set)'}`);
  states.forEach((st, i) => setTimeout(() => poll(st), 300 + i * 250));
});

// Render's free plan sleeps after 15 min without inbound traffic; pinging our own
// public URL keeps the poller (and phone pushes) alive while no dashboard is open.
if (process.env.RENDER_EXTERNAL_URL) {
  setInterval(() => fetch(`${process.env.RENDER_EXTERNAL_URL}/healthz`).catch(() => {}), 9 * 60e3).unref();
}

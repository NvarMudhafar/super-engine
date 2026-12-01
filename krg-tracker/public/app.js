'use strict';

// ── Helpers ────────────────────────────────────────────────────────────────

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};

const GROUPS = [
  { id: 'telegram', label: 'Telegram' },
  { id: 'kurdish', label: 'Kurdish outlets' },
  { id: 'federal', label: 'Iraqi / Arabic' },
  { id: 'intl', label: 'International' },
  { id: 'search', label: 'Search' },
];
const GROUP_LABEL = Object.fromEntries(GROUPS.map((g) => [g.id, g.label]));
const LANGS = [{ id: 'en', label: 'English' }, { id: 'ar', label: 'عربي' }, { id: 'ku', label: 'کوردی' }];
const HTML_LANG = { en: 'en', ar: 'ar', ku: 'ckb' };
const LANG_SHORT = { en: 'EN', ar: 'AR', ku: 'KU' };

const TZ = 'Asia/Baghdad';
const fmtHMS = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
const fmtHM = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const fmtDay = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: 'numeric', month: 'short' });
const fmtDayKey = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const fmtLocal = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });

function ago(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${String(s % 60).padStart(2, '0')}s`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h ${m % 60}m`;
  return `${Math.floor(h / 24)}d`;
}
function agoShort(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  return h < 48 ? `${h}h ago` : `${Math.floor(h / 24)}d ago`;
}

// ── State ──────────────────────────────────────────────────────────────────

const defaultFilters = { view: 'dialogue', langs: LANGS.map((l) => l.id), groups: GROUPS.map((g) => g.id), q: '' };
const state = {
  items: [], // ts desc
  byId: new Map(),
  sources: [],
  actors: [],
  notes: [],
  settings: null,
  offset: 0, // server clock - local clock
  filters: { ...defaultFilters, ...LS.get('krg-filters', {}) },
  overrides: LS.get('krg-stance', {}),
  tab: LS.get('krg-tab', 'feed'),
  unseen: 0,
  newAbove: 0,
};
const now = () => Date.now() + state.offset;

function insertSorted(it) {
  let lo = 0;
  let hi = state.items.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (state.items[mid].ts > it.ts) lo = mid + 1; else hi = mid;
  }
  state.items.splice(lo, 0, it);
  state.byId.set(it.id, it);
}

function passes(it) {
  const f = state.filters;
  if (f.view === 'dialogue' && !(it.core || it.meeting)) return false;
  if (f.view === 'relevant' && !(it.relevant || it.priority)) return false;
  if (f.view === 'breaking' && !it.breaking && !it.meeting) return false;
  if (!f.langs.includes(it.lang)) return false;
  if (!f.groups.includes(it.group)) return false;
  if (f.q) {
    const q = f.q.trim().toLowerCase();
    if (q && !`${it.title} ${it.summary} ${it.sourceName} ${it.en ? `${it.en.title} ${it.en.summary}` : ''}`.toLowerCase().includes(q)) return false;
  }
  return true;
}

// ── Feed ───────────────────────────────────────────────────────────────────

const actorName = (id) => state.actors.find((a) => a.id === id)?.name || id;
const todayKey = () => fmtDayKey.format(now());

function timeLabel(it) {
  if (it.undated) return 'earlier';
  const day = fmtDayKey.format(it.ts) === todayKey() ? '' : `${fmtDay.format(it.ts)} `;
  return day + fmtHMS.format(it.ts);
}

function itemHTML(it) {
  const lang = HTML_LANG[it.lang] || 'en';
  const age = now() - it.seen;
  const fresh = !it.backlog && age < 120000;
  const cls = ['item', it.breaking ? 'breaking' : '', fresh ? 'fresh' : ''].join(' ').trim();
  const lag = !it.backlog && it.published && it.seen - it.published > 120000
    ? `<span title="Published ${esc(fmtHM.format(it.published))} Baghdad time; seen ${esc(agoShort(it.seen - it.published).replace(' ago', ''))} later">pub. ${esc(fmtHM.format(it.published))}</span>` : '';
  const actors = (it.actors || []).slice(0, 4).map((a) => `<span class="tag tag-actor">${esc(actorName(a))}</span>`).join('');
  const kws = (it.matched || []).slice(0, 3).map((k) => `<span class="tag tag-kw" dir="auto">${esc(k)}</span>`).join('');
  const also = it.also && it.also.length
    ? `<span class="also">also: ${it.also.slice(0, 5).map((a) => `<a href="${esc(a.link)}" target="_blank" rel="noopener">${esc(a.source)}</a>`).join(', ')}${it.also.length > 5 ? ` +${it.also.length - 5}` : ''}</span>` : '';
  const ageAttr = it.undated ? '' : ` data-ago="${it.ts}"`;
  return `<article class="${cls}" data-id="${it.id}" style="--gc: var(--g-${it.group});${fresh ? ` animation-delay:-${Math.round(age / 1000)}s` : ''}">
  <div class="meta">
    <span class="time">${esc(timeLabel(it))}</span><span class="ago"${ageAttr}>${it.undated ? '' : esc(agoShort(now() - it.ts))}</span>
    <span class="src"><span class="gdot" style="background:var(--g-${it.group})" aria-hidden="true"></span>${esc(it.sourceName)}</span>
    ${it.via ? `<span>via ${esc(it.via)}</span>` : ''}
    <span class="lang">${LANG_SHORT[it.lang] || ''}</span>
    ${it.meeting ? `<span class="flag-meet">${esc(MEETING_KIND[it.meeting].icon)} ${esc(MEETING_KIND[it.meeting].label.toUpperCase())}${['arrival', 'started', 'ended', 'postponed'].includes(it.meeting) && (state.settings?.meetingStatus?.[it.meeting] || []).length < 2 ? ' · UNCONFIRMED' : ''}${it.meetingTime ? ` · <bdi>${esc(it.meetingTimeEn || it.meetingTime)}</bdi>` : ''}</span>` : ''}
    ${it.breaking ? '<span class="flag">⚠ BREAKING</span>' : ''}
    ${it.priority ? '<span class="flag-prio">★ Priority source</span>' : ''}
    ${lag}
  </div>
  ${it.en
    ? `<a class="title" href="${esc(it.link)}" target="_blank" rel="noopener" lang="en">${esc(it.en.title)}</a>
  <p class="orig" dir="auto" lang="${lang}">${esc(it.title)}</p>
  ${it.en.summary ? `<p class="snip" lang="en">${esc(it.en.summary)}</p>` : ''}`
    : `<a class="title" href="${esc(it.link)}" target="_blank" rel="noopener" dir="auto" lang="${lang}">${esc(it.title)}</a>
  ${it.summary ? `<p class="snip" dir="auto" lang="${lang}">${esc(it.summary)}</p>` : ''}`}
  ${actors || kws || also || it.lang !== 'en' ? `<div class="foot">${translateLinks(it)}${actors}${kws}${also}</div>` : ''}
</article>`;
}

const MAX_RENDER = 300;
let renderQueued = false;
function scheduleRender() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => { renderQueued = false; renderFeed(); });
}

function topOffset() {
  return ($('.top')?.offsetHeight || 0) + ($('.tabs')?.offsetHeight || 0);
}

function renderFeed() {
  const feed = $('#feed');
  // Keep the item the reader is looking at in place while new items land above it.
  let anchorId = null;
  let anchorTop = 0;
  if (window.scrollY > 60) {
    const limit = topOffset();
    for (const el of feed.children) {
      const r = el.getBoundingClientRect();
      if (r.bottom > limit) { anchorId = el.dataset.id; anchorTop = r.top; break; }
    }
  }
  const list = [];
  let total = 0;
  for (const it of state.items) {
    if (!passes(it)) continue;
    total++;
    if (list.length < MAX_RENDER) list.push(it);
  }
  feed.innerHTML = list.length ? list.map(itemHTML).join('') : `<div class="empty">${state.items.length ? 'Nothing matches these filters yet.' : 'Waiting for the first sources to report…'}</div>`;
  $('#feed-count').textContent = `${total} item${total === 1 ? '' : 's'}${total > MAX_RENDER ? ` · showing newest ${MAX_RENDER}` : ''} · times are Baghdad time (UTC+3)`;
  if (anchorId) {
    const el = feed.querySelector(`[data-id="${anchorId}"]`);
    if (el) window.scrollBy(0, el.getBoundingClientRect().top - anchorTop);
  }
}

function showNewPill() {
  const pill = $('#newpill');
  if (state.newAbove > 0 && window.scrollY > 120 && state.tab === 'feed') {
    $('#newpill-n').textContent = state.newAbove;
    pill.hidden = false;
  } else {
    pill.hidden = true;
    if (window.scrollY <= 120) state.newAbove = 0;
  }
}

function updateTitle() {
  document.title = state.unseen > 0 ? `(${state.unseen}) KRG Tracker` : 'KRG Tracker';
}

// ── KPIs & clocks ──────────────────────────────────────────────────────────

function renderKpis() {
  const n = now();
  let c15 = 0;
  let c60 = 0;
  let brk = 0;
  let last = null;
  const tk = todayKey();
  for (const it of state.items) {
    if (!(it.relevant || it.priority) || it.undated) continue;
    if (last === null) last = it.ts;
    if (it.ts >= n - 15 * 60e3) c15++;
    if (it.ts >= n - 60 * 60e3) c60++;
    if (it.breaking && fmtDayKey.format(it.ts) === tk) brk++;
    if (it.ts < n - 36 * 3600e3) break;
  }
  $('#k-15').textContent = c15;
  $('#k-60').textContent = c60;
  $('#k-brk').textContent = brk;
  $('#k-last').textContent = last ? ago(n - last) : '—';
}

const fmtClock12 = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: true });
const startLabel = (t) => fmtClock12.format(t).replace('AM', 'a.m.').replace('PM', 'p.m.');
function hms(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  return `${h}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

// Countdown to the scheduled start the user set (not a reported time).
function tickCountdown() {
  const t = state.settings?.meetingStart;
  const box = $('#countdown');
  if (!t) { box.hidden = true; return; }
  box.hidden = false;
  const diff = t - now();
  const confirmedStart = (state.settings?.meetingStatus?.started || []).length >= 2;
  box.classList.toggle('passed', diff <= 0);
  if (diff > 0) {
    $('#cd-label').textContent = 'Meeting starts in';
    $('#cd-v').textContent = hms(diff);
    $('#cd-sub').textContent = `scheduled ${startLabel(t)} Baghdad (your setting)`;
  } else {
    $('#cd-label').textContent = confirmedStart ? 'Meeting underway (confirmed)' : 'Scheduled time passed';
    $('#cd-v').textContent = `+${hms(-diff)}`;
    $('#cd-sub').textContent = confirmedStart ? `since ${startLabel(t)} Baghdad` : `${startLabel(t)} Baghdad · start not yet confirmed by two outlets`;
  }
}

function tick() {
  const n = now();
  tickCountdown();
  $('#clock-bgw').textContent = fmtHMS.format(n);
  $('#clock-local').textContent = fmtLocal.format(n);
  for (const el of document.querySelectorAll('[data-ago]')) el.textContent = agoShort(n - Number(el.dataset.ago));
  renderKpis();
  renderSourceTimes();
  tickMeeting();
}

// Links that open an Arabic/Kurdish item in Google Translate (in the viewer's own browser).
function translateLinks(it) {
  if (it.lang === 'en') return '';
  const text = `${it.title}\n\n${it.summary || ''}`.slice(0, 1500);
  const textUrl = `https://translate.google.com/?sl=auto&tl=en&op=translate&text=${encodeURIComponent(text)}`;
  let host = '';
  try { host = new URL(it.link).hostname; } catch { /* ignore */ }
  const pageable = host && !/(^|\.)(t\.me|news\.google\.com|bing\.com)$/.test(host);
  const pageUrl = `https://translate.google.com/translate?sl=auto&tl=en&u=${encodeURIComponent(it.link)}`;
  return `<a class="tag tag-tr" href="${esc(textUrl)}" target="_blank" rel="noopener">Translate ↗</a>`
    + (pageable ? `<a class="tag tag-tr" href="${esc(pageUrl)}" target="_blank" rel="noopener">Full article in English ↗</a>` : '');
}

// ── Meeting status card ────────────────────────────────────────────────────

const MEETING_KIND = {
  schedule: { icon: '⏰', label: 'Start time' },
  arrival: { icon: '🛬', label: 'Arrived' },
  arriving: { icon: '🕑', label: 'Expected arrival' },
  started: { icon: '▶', label: 'Started' },
  ended: { icon: '⏹', label: 'Ended' },
  postponed: { icon: '⏸', label: 'Postponed?' },
};
let meetingSig = '';
let startedAt = null;

function renderMeeting() {
  const list = state.items.filter((it) => it.meeting); // ts desc
  const latest = (k) => list.find((it) => it.meeting === k);
  const earliest = (k) => { let e = null; for (const it of list) if (it.meeting === k) e = it; return e; };
  // Status claims count only when two independent outlets report them (server-side tally).
  const ms = state.settings?.meetingStatus || {};
  const outlets = (k) => ms[k] || [];
  const confirmed = (k) => outlets(k).length >= 2;
  const ended = confirmed('ended') && latest('ended');
  const started = confirmed('started') && earliest('started');
  const postponed = confirmed('postponed') && latest('postponed');
  const timed = list.find((it) => it.meeting === 'schedule' && it.meetingTime);
  const sched = timed || latest('schedule');
  const card = $('#meeting');
  const headline = (it) => (it.en ? it.en.title : it.title);
  const at = (it) => (it.undated ? 'earlier' : fmtHM.format(it.ts));
  let st = 'waiting';
  let status = 'Not started · no start time reported yet';
  let sub = 'You get a top-priority push when an outlet reports a start time, and when two outlets confirm an arrival, or that the meeting started or ended.';
  if (state.settings?.meetingStart) {
    const left = state.settings.meetingStart - now();
    status = left > 0 ? `Not started · scheduled ${startLabel(state.settings.meetingStart)} (your setting)` : `Scheduled time ${startLabel(state.settings.meetingStart)} passed · start not confirmed`;
  }
  if (ended) { st = 'ended'; status = 'Meeting ended'; sub = `confirmed by ${outlets('ended').join(', ')} · first report ${at(ended)}`; }
  else if (started) { st = 'started'; status = 'Meeting underway'; sub = `confirmed by ${outlets('started').join(', ')} · first report ${at(started)}`; }
  else if (postponed) { st = 'postponed'; status = 'Postponed'; sub = `confirmed by ${outlets('postponed').join(', ')} · “${headline(postponed)}”`; }
  else if (sched) {
    st = 'schedule';
    status = sched.meetingTime ? `Start time reported: ${sched.meetingTimeEn || sched.meetingTime}${sched.meetingTimeEn && sched.meetingTimeEn !== sched.meetingTime ? ' (Baghdad)' : ''}` : 'Start timing reported';
    sub = `per ${sched.sourceName} at ${at(sched)} · “${headline(sched)}”`;
  }
  const unconfirmed = ['arrival', 'started', 'ended', 'postponed'].filter((k) => outlets(k).length === 1);
  if (unconfirmed.length) sub += ` · Not confirmed: ${unconfirmed.map((k) => `“${k}” reported only by ${outlets(k)[0]}`).join('; ')}`;
  startedAt = st === 'started' ? started.ts : null;
  card.dataset.state = st;
  $('#meeting-status').innerHTML = `<span class="mdot" aria-hidden="true"></span><span id="meeting-text" dir="auto">${esc(status)}</span>`;
  $('#meeting-sub').textContent = sub;
  $('#meeting-sub').dir = 'auto';
  $('#meeting-log').innerHTML = list.slice(0, 6).map((it) => {
    const strict = ['arrival', 'started', 'ended', 'postponed'].includes(it.meeting);
    const label = strict && !confirmed(it.meeting) ? `${MEETING_KIND[it.meeting].label.toUpperCase()} · UNCONFIRMED` : MEETING_KIND[it.meeting].label.toUpperCase();
    return `<li><a href="${esc(it.link)}" target="_blank" rel="noopener">
      <span class="mk">${esc(MEETING_KIND[it.meeting].icon)} ${esc(label)}${it.meetingTime ? ` · <bdi>${esc(it.meetingTimeEn || it.meetingTime)}</bdi>` : ''}</span>
      <bdi class="muted">${esc(at(it))} · ${esc(it.sourceName)}</bdi><br>
      <span class="mt" dir="auto" lang="${it.en ? 'en' : HTML_LANG[it.lang] || 'en'}">${esc(headline(it))}</span></a></li>`;
  }).join('');
  const sig = list.length ? list[0].id : '';
  if (meetingSig && sig && sig !== meetingSig) { card.classList.remove('flash'); void card.offsetWidth; card.classList.add('flash'); }
  meetingSig = sig;
  tickMeeting();
}

function tickMeeting() {
  if (!startedAt) return;
  const el = $('#meeting-text');
  if (el) el.textContent = `Meeting underway · ${ago(now() - startedAt)}`;
}

// ── Stakeholders ───────────────────────────────────────────────────────────

const STANCE = {
  conc: 'Conciliatory',
  leanc: 'Leaning conciliatory',
  hard: 'Hardline',
  leanh: 'Leaning hardline',
  mixed: 'Mixed',
  neutral: 'Neutral',
  none: 'No signal yet',
};
const CYCLE = [undefined, 'conc', 'neutral', 'hard'];

function computeActors() {
  const n = now();
  const W = 12 * 3600e3;
  const H = 3600e3;
  const B = 12;
  const stats = state.actors.map((a) => ({ a, mentions: 0, buckets: new Array(B).fill(0), conc: 0, hard: 0, latest: [] }));
  const byId = Object.fromEntries(stats.map((s) => [s.a.id, s]));
  for (const it of state.items) {
    if (it.ts < n - W) break;
    if (!it.relevant) continue;
    for (const id of it.actors || []) {
      const s = byId[id];
      if (!s) continue;
      if (s.latest.length < 3) s.latest.push(it);
      if (it.ts >= n - H && !it.undated) {
        s.mentions++;
        s.buckets[Math.min(B - 1, Math.max(0, Math.floor((it.ts - (n - H)) / (H / B))))]++;
      }
    }
    const ta = it.toneActor && byId[it.toneActor];
    if (ta) { if (it.tone > 0) ta.conc++; else if (it.tone < 0) ta.hard++; }
  }
  return stats;
}

function autoStance(s) {
  if (s.conc + s.hard === 0) return 'none';
  const net = s.conc - s.hard;
  if (net >= 2) return 'conc';
  if (net <= -2) return 'hard';
  if (net === 1) return 'leanc';
  if (net === -1) return 'leanh';
  return 'mixed';
}

function sparkSVG(buckets, max) {
  const W = 120;
  const Hh = 30;
  const gap = 2;
  const bw = (W - gap * (buckets.length - 1)) / buckets.length;
  const n = now();
  let out = '';
  buckets.forEach((v, i) => {
    const x = i * (bw + gap);
    const from = fmtHM.format(n - 3600e3 + i * 300e3);
    const to = fmtHM.format(n - 3600e3 + (i + 1) * 300e3);
    const label = `${from}–${to} Baghdad · ${v} mention${v === 1 ? '' : 's'}`;
    const h = v ? Math.max(3, (v / max) * (Hh - 2)) : 1;
    out += `<g><title>${esc(label)}</title><rect class="hit" x="${x}" y="0" width="${bw + gap}" height="${Hh}"/>`
      + `<rect class="${v ? 'bar' : 'zero'}" x="${x}" y="${Hh - h}" width="${bw}" height="${h}" rx="${v ? 1.5 : 0}"/></g>`;
  });
  return `<svg class="spark" viewBox="0 0 ${W} ${Hh}" preserveAspectRatio="none" role="img" aria-label="Mentions per 5 minutes over the last hour">${out}</svg>`;
}

function renderActors() {
  const stats = computeActors();
  const max = Math.max(1, ...stats.flatMap((s) => s.buckets));
  stats.sort((a, b) => b.mentions - a.mentions || b.latest.length - a.latest.length);
  $('#actors').innerHTML = stats.map((s) => {
    const user = state.overrides[s.a.id];
    const stance = user || autoStance(s);
    const tally = `<span class="tone-up">+${s.conc}</span> / <span class="tone-down">−${s.hard}</span>`;
    const latest = s.latest.map((it) => `<li><a href="${esc(it.link)}" target="_blank" rel="noopener">
        <span class="lm">${esc(it.undated ? 'earlier' : fmtHM.format(it.ts))} · ${esc(it.sourceName)}${it.toneActor === s.a.id && it.tone ? (it.tone > 0 ? ' · <span class="tone-up">conciliatory</span>' : ' · <span class="tone-down">hardline</span>') : ''}</span>
        <span class="lt" dir="auto" lang="${it.en ? 'en' : HTML_LANG[it.lang] || 'en'}">${esc(it.en ? it.en.title : it.title)}</span></a></li>`).join('');
    return `<article class="actor">
      <header>
        <div><h3>${esc(s.a.name)}</h3><p class="full">${esc(s.a.full)}</p></div>
        <button type="button" class="stance st-${stance}${user ? ' st-user' : ''}" data-actor="${s.a.id}" title="Tap to set the stance yourself">
          <span><span class="sdot" aria-hidden="true"></span>${STANCE[stance]}</span>
          <small>${user ? 'set by you' : `auto · ${tally}`}</small>
        </button>
      </header>
      <div class="actor-metrics">
        <span class="big">${s.mentions}</span>
        <div class="spark-wrap">${sparkSVG(s.buckets, max)}<div class="spark-axis"><span>−60 min</span><span>now</span></div></div>
        <span class="lbl">mentions · last hour</span>
      </div>
      ${latest ? `<ol class="latest">${latest}</ol>` : '<p class="hint">No relevant headlines in the last 12 h.</p>'}
    </article>`;
  }).join('');
}

let actorsQueued = false;
function scheduleActors() {
  if (actorsQueued) return;
  actorsQueued = true;
  setTimeout(() => { actorsQueued = false; renderActors(); }, 400);
}

// ── Sources & push ─────────────────────────────────────────────────────────

function sourceState(s) {
  if (s.status === 'pending') return ['pending', 'Starting'];
  if (s.status === 'error') return ['critical', s.errors > 3 ? 'Failing' : 'Retrying'];
  if (s.status === 'warn') return ['warning', 'Check'];
  if (s.lastOk && now() - s.lastOk > Math.max(s.every * 4, 180) * 1000) return ['warning', 'Stale'];
  return ['good', 'OK'];
}

function renderSources() {
  const order = Object.fromEntries(GROUPS.map((g, i) => [g.id, i]));
  const list = [...state.sources].sort((a, b) => order[a.group] - order[b.group]);
  let ok = 0;
  $('#sources').innerHTML = list.map((s) => {
    const [cls, label] = sourceState(s);
    if (cls === 'good') ok++;
    const name = s.home ? `<a href="${esc(s.home)}" target="_blank" rel="noopener" dir="auto">${esc(s.name)}</a>` : `<span class="n" dir="auto">${esc(s.name)}</span>`;
    return `<li data-src="${esc(s.id)}">
      <span class="st st-${cls}">${label}</span>
      <span class="sname"><span class="gdot" style="background:var(--g-${s.group})" title="${esc(GROUP_LABEL[s.group])}"></span>${name}</span>
      <span class="schk" data-check="${s.lastCheck || ''}" data-every="${s.every}">${s.lastCheck ? agoShort(now() - s.lastCheck) : '—'} · every ${s.every}s${s.newToday ? ` · ${s.newToday} new` : ''}</span>
      ${s.lastError ? `<span class="serr">${esc(s.lastError)}</span>` : ''}
    </li>`;
  }).join('');
  $('#src-summary').textContent = `${ok} of ${list.length} OK`;
}

function renderSourceTimes() {
  for (const el of document.querySelectorAll('.schk[data-check]')) {
    const t = Number(el.dataset.check);
    if (!t) continue;
    const s = state.sources.find((x) => x.id === el.parentElement.dataset.src);
    el.textContent = `${agoShort(now() - t)} · every ${el.dataset.every}s${s && s.newToday ? ` · ${s.newToday} new` : ''}`;
  }
}

function renderNotes() {
  $('#notes').innerHTML = state.notes.map((n) => `<li>${esc(n)}</li>`).join('');
}

function renderPush() {
  const p = state.settings?.push;
  if (!p) return;
  renderStartForm();
  $('#topic').textContent = p.topic;
  for (const b of document.querySelectorAll('#push-mode button')) b.setAttribute('aria-pressed', String(b.dataset.mode === p.mode));
  const pl = p.langs || ['en', 'ar', 'ku'];
  $('#push-langs').innerHTML = LANGS.map((l) => `<button type="button" class="chip" data-plang="${l.id}" aria-pressed="${pl.includes(l.id)}">${l.label}</button>`).join('');
  const bits = [`Server: ${p.server.replace('https://', '')}`, `${p.sentToday}/${p.dailyLimit} sent today`, p.digestEverySec ? `digest every ${p.digestEverySec >= 60 ? `${p.digestEverySec / 60} min` : `${p.digestEverySec}s`}` : 'digests paused (budget)'];
  if (p.queued) bits.push(`${p.queued} waiting for next digest`);
  if (p.lastSentAt) bits.push(`last at ${fmtHM.format(p.lastSentAt)}`);
  $('#push-status').textContent = bits.join(' · ');
  if (p.lastError) $('#push-status').insertAdjacentHTML('beforeend', `<br><span class="warn-text">ntfy: ${esc(p.lastError)}</span>`);
  const t = state.settings.telegram;
  let tgHTML;
  if (!t || !t.enabled) tgHTML = 'Not set up. Takes 2 minutes: create a bot with <strong>@BotFather</strong> in Telegram, add its token as <code>TELEGRAM_BOT_TOKEN</code> in Render → Environment, then send the bot your dashboard password. Keeps working even if ntfy\'s free quota runs out.';
  else if (!t.chats) tgHTML = `Bot ${t.username ? `<a href="https://t.me/${esc(t.username)}" target="_blank" rel="noopener">@${esc(t.username)}</a>` : ''} is running. Open it in Telegram and <strong>send your dashboard password</strong> to connect.`;
  else tgHTML = `Connected to ${t.chats} chat${t.chats === 1 ? '' : 's'}${t.username ? ` via @${esc(t.username)}` : ''} · ${t.sent} sent${t.lastSentAt ? ` · last ${fmtHM.format(t.lastSentAt)}` : ''}`;
  if (t && t.lastError) tgHTML += `<br><span class="warn-text">${esc(t.lastError)}</span>`;
  $('#tg-status').innerHTML = tgHTML;
  const tr = state.settings.translate;
  let trHTML;
  if (!tr || !tr.enabled) trHTML = 'Automatic translation is off. Add <code>ANTHROPIC_API_KEY</code> in Render → Environment to show every relevant Arabic item in English. Without it, use the <strong>Translate ↗</strong> link on each item.';
  else trHTML = `On (Claude) · ${tr.translated} translated${tr.queued ? ` · ${tr.queued} in queue` : ''}`;
  if (tr && tr.lastError) trHTML += `<br><span class="warn-text">${esc(tr.lastError)}</span>`;
  $('#tr-status').innerHTML = trHTML;
}

async function post(url, body) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  return res.json().catch(() => ({}));
}

// ── Filters UI ─────────────────────────────────────────────────────────────

function renderFilters() {
  const f = state.filters;
  for (const b of document.querySelectorAll('#f-view button')) b.setAttribute('aria-pressed', String(b.dataset.view === f.view));
  $('#f-langs').innerHTML = LANGS.map((l) => `<button type="button" class="chip" data-lang="${l.id}" aria-pressed="${f.langs.includes(l.id)}">${l.label}</button>`).join('');
  $('#f-groups').innerHTML = GROUPS.map((g) => `<button type="button" class="chip" data-group="${g.id}" aria-pressed="${f.groups.includes(g.id)}"><span class="gdot" style="background:var(--g-${g.id})" aria-hidden="true"></span>${g.label}</button>`).join('');
  $('#f-q').value = f.q || '';
}

function saveFilters() {
  LS.set('krg-filters', state.filters);
  renderFilters();
  window.scrollTo(0, 0);
  renderFeed();
}

function toggleIn(arr, v) {
  return arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v];
}

$('#f-view').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b) { state.filters.view = b.dataset.view; saveFilters(); }
});
$('#f-langs').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b) { state.filters.langs = toggleIn(state.filters.langs, b.dataset.lang); saveFilters(); }
});
$('#f-groups').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b) { state.filters.groups = toggleIn(state.filters.groups, b.dataset.group); saveFilters(); }
});
let qTimer;
$('#f-q').addEventListener('input', (e) => {
  clearTimeout(qTimer);
  qTimer = setTimeout(() => { state.filters.q = e.target.value; LS.set('krg-filters', state.filters); renderFeed(); }, 200);
});

$('#actors').addEventListener('click', (e) => {
  const b = e.target.closest('.stance');
  if (!b) return;
  const id = b.dataset.actor;
  const next = CYCLE[(CYCLE.indexOf(state.overrides[id]) + 1) % CYCLE.length];
  if (next) state.overrides[id] = next; else delete state.overrides[id];
  LS.set('krg-stance', state.overrides);
  renderActors();
});

$('#push-mode').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const s = await post('/api/settings', { pushMode: b.dataset.mode });
  if (s.push) { state.settings = s; renderPush(); }
});
function renderStartForm() {
  const t = state.settings?.meetingStart;
  const inp = $('#start-time');
  if (document.activeElement !== inp) inp.value = t ? fmtHM.format(t) : '';
}
$('#start-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const v = $('#start-time').value;
  if (!v) return;
  const s = await post('/api/settings', { meetingStart: v });
  if (s.push) { state.settings = s; renderPush(); renderMeeting(); tickCountdown(); }
});
$('#start-clear').addEventListener('click', async () => {
  const s = await post('/api/settings', { meetingStart: null });
  if (s.push) { state.settings = s; renderPush(); renderMeeting(); tickCountdown(); }
});
$('#push-langs').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const cur = state.settings?.push?.langs || ['en', 'ar', 'ku'];
  const s = await post('/api/settings', { pushLangs: toggleIn(cur, b.dataset.plang) });
  if (s.push) { state.settings = s; renderPush(); }
});
$('#test-push').addEventListener('click', async (e) => {
  e.target.disabled = true;
  $('#test-result').textContent = 'Sending…';
  const r = await post('/api/test-push');
  const parts = [];
  if (r.ntfy) parts.push(r.ntfy.ok ? 'ntfy ✓' : `ntfy ✗ (${r.ntfy.error || 'error'})`);
  if (r.telegram) parts.push(r.telegram.ok ? 'Telegram ✓' : `Telegram ✗ (${r.telegram.error || 'error'})`);
  $('#test-result').textContent = parts.join(' · ') || 'Failed';
  e.target.disabled = false;
});
$('#copy-topic').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('#topic').textContent); $('#copy-topic').textContent = 'Copied'; } catch { $('#copy-topic').textContent = 'Select & copy'; }
  setTimeout(() => { $('#copy-topic').textContent = 'Copy'; }, 2000);
});

$('#newpill').addEventListener('click', () => { state.newAbove = 0; window.scrollTo({ top: 0, behavior: 'smooth' }); showNewPill(); });
window.addEventListener('scroll', () => showNewPill(), { passive: true });

function setTab(tab) {
  state.tab = tab;
  LS.set('krg-tab', tab);
  document.body.dataset.tab = tab;
  for (const b of document.querySelectorAll('.tabs button')) b.setAttribute('aria-pressed', String(b.dataset.tab === tab));
  showNewPill();
}
document.querySelector('.tabs').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b) { setTab(b.dataset.tab); window.scrollTo(0, 0); }
});

const THEMES = [null, 'light', 'dark'];
const THEME_TITLE = { null: 'Theme: follow device', light: 'Theme: light', dark: 'Theme: dark' };
function applyTheme(t) {
  if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
  $('#theme').title = THEME_TITLE[t];
  $('#theme').textContent = t === 'light' ? '☀' : t === 'dark' ? '☾' : '◐';
}
let theme = LS.get('krg-theme', null);
applyTheme(theme);
$('#theme').addEventListener('click', () => {
  theme = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
  LS.set('krg-theme', theme);
  applyTheme(theme);
});

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { state.unseen = 0; updateTitle(); }
});

function syncTopHeight() {
  document.documentElement.style.setProperty('--top-h', `${$('.top').offsetHeight}px`);
}
window.addEventListener('resize', syncTopHeight);

// ── Live connection ────────────────────────────────────────────────────────

function setConn(s, label) {
  $('#conn').dataset.state = s;
  $('#conn-label').textContent = label;
}

function connect() {
  const es = new EventSource('events');
  es.addEventListener('open', () => setConn('live', 'Live'));
  es.addEventListener('error', () => setConn(es.readyState === EventSource.CLOSED ? 'down' : 'connecting', 'Reconnecting…'));

  es.addEventListener('init', (e) => {
    const d = JSON.parse(e.data);
    state.offset = d.now - Date.now();
    state.items = [];
    state.byId.clear();
    for (const it of d.items) insertSorted(it);
    state.sources = d.sources;
    state.actors = d.actors;
    state.notes = d.notes;
    state.settings = d.settings;
    setConn('live', 'Live');
    renderFeed();
    renderMeeting();
    renderActors();
    renderSources();
    renderNotes();
    renderPush();
    renderKpis();
  });

  es.addEventListener('items', (e) => {
    const items = JSON.parse(e.data);
    let shownLive = 0;
    for (const it of items) {
      if (state.byId.has(it.id)) continue;
      insertSorted(it);
      if (!it.backlog && passes(it)) shownLive++;
      if (!it.backlog && document.hidden && (it.relevant || it.priority)) state.unseen++;
    }
    if (state.items.length > 6000) {
      for (const old of state.items.splice(6000)) state.byId.delete(old.id);
    }
    if (shownLive && window.scrollY > 120) state.newAbove += shownLive;
    scheduleRender();
    scheduleActors();
    if (items.some((i) => i.meeting)) renderMeeting();
    updateTitle();
    showNewPill();
  });

  es.addEventListener('update', (e) => {
    for (const u of JSON.parse(e.data)) {
      const it = state.byId.get(u.id);
      if (!it) continue;
      const moved = it.ts !== u.ts;
      if (moved) state.items.splice(state.items.indexOf(it), 1);
      Object.assign(it, u);
      if (moved) insertSorted(it);
    }
    scheduleActors();
    scheduleRender();
  });

  es.addEventListener('sources', (e) => {
    const d = JSON.parse(e.data);
    state.offset = d.now - Date.now();
    state.sources = d.sources;
    renderSources();
  });

  es.addEventListener('settings', (e) => {
    state.settings = JSON.parse(e.data);
    renderPush();
    renderMeeting();
  });
}

renderFilters();
setTab(state.tab);
syncTopHeight();
connect();
setInterval(tick, 1000);
setInterval(renderActors, 30000); // let sparklines slide even when nothing new arrives
tick();

import { jaccard } from './text.js';

const LANG_LABEL = { en: 'EN', ar: 'AR', ku: 'KU' };
const MEETING_LABEL = {
  schedule: { title: '⏰ START TIME', tag: 'alarm_clock' },
  started: { title: '▶️ MEETING STARTED', tag: 'arrow_forward' },
  ended: { title: '⏹ MEETING ENDED', tag: 'stop_button' },
  postponed: { title: '⏸ MEETING POSTPONED', tag: 'warning' },
  arrival: { title: '🛬 ARRIVED', tag: 'airplane' },
  arriving: { title: '🕑 EXPECTED ARRIVAL', tag: 'clock2' },
};
// Status claims need two outlets (server.js sets meetingConfirmed); start time and arrivals are attributed.
const STRICT = new Set(['started', 'ended', 'postponed', 'arrival']);
const meetingTitle = (it) => {
  const lab = MEETING_LABEL[it.meeting];
  const time = it.meetingTimeEn || it.meetingTime;
  const who = it.meetingConfirmed ? `confirmed by ${it.meetingConfirmed.join(', ')}` : `per ${it.sourceName}`;
  return `${lab.title}${time ? ` ${time}` : ''} · ${who}`;
};

/**
 * Phone push via ntfy (https://ntfy.sh): install the ntfy app, subscribe to the
 * topic shown on the dashboard, and items arrive as notifications.
 *
 * Three lanes:
 *  - meeting status (start time, started, ended, postponed, arrivals): sent at once, one per notification
 *  - urgent (breaking, priority sources): sent within ~5 s, combined if several land together
 *  - everything else that is relevant: bundled into digests
 * ntfy.sh allows roughly 250 messages a day without an account, so the digest
 * interval stretches as the day's budget is used up. Meeting-status alerts always go out.
 */
export class Pusher {
  constructor({ server, topic, token, dashboardUrl, mode = 'relevant', dailyLimit = 240, log = console.log }) {
    this.server = server.replace(/\/$/, '');
    this.topic = topic;
    this.token = token;
    this.dashboardUrl = dashboardUrl;
    this.mode = mode; // relevant | breaking | off
    this.langs = ['en', 'ar', 'ku']; // languages that may alert (meeting status always alerts)
    this.dailyLimit = dailyLimit;
    this.log = log;
    this.meetingQ = [];
    this.urgentQ = [];
    this.digestQ = [];
    this.recent = []; // {tokens, at} for near-duplicate suppression
    this.meetingKeys = new Map(); // "kind|time" -> last push time
    this.sent = 0;
    this.day = new Date().toISOString().slice(0, 10);
    this.sentToday = 0;
    this.lastUrgent = 0;
    this.lastDigest = 0;
    this.lastSentAt = null;
    this.lastError = null;
    this.backoffUntil = 0;
    setInterval(() => this.flush().catch((e) => this.log('push flush error', e.message)), 2000).unref();
  }

  digestInterval() {
    const used = this.sentToday / this.dailyLimit;
    if (used < 0.4) return 60e3;
    if (used < 0.6) return 3 * 60e3;
    if (used < 0.8) return 8 * 60e3;
    if (used < 0.92) return 20 * 60e3;
    return Infinity; // budget nearly gone: only meeting-status alerts
  }

  consider(item, tokens) {
    if (this.mode === 'off' || item.backlog || !(item.relevant || item.priority)) return;
    const now = Date.now();
    if (item.meeting && (!STRICT.has(item.meeting) || item.meetingConfirmed)) {
      const key = `${item.meeting}|${item.meetingTime || ''}`;
      if (now - (this.meetingKeys.get(key) || 0) > 2 * 3600e3) {
        this.meetingKeys.set(key, now);
        this.meetingQ.push(item);
        return;
      }
    }
    if (!item.core) return; // only items about the dialogue / disputed files reach the phone
    if (!this.langs.includes(item.lang)) return;
    if (this.mode === 'breaking' && !item.breaking && !item.priority) return;
    this.recent = this.recent.filter((r) => now - r.at < 30 * 60e3);
    if (tokens && tokens.size >= 3 && this.recent.some((r) => jaccard(r.tokens, tokens) >= 0.5)) return;
    this.recent.push({ tokens: tokens || new Set(), at: now });
    if (item.breaking || item.priority) this.urgentQ.push(item); else this.digestQ.push(item);
    if (this.digestQ.length > 200) this.digestQ.splice(0, this.digestQ.length - 200);
  }

  rollDay() {
    const d = new Date().toISOString().slice(0, 10);
    if (d !== this.day) { this.day = d; this.sentToday = 0; }
  }

  async flush() {
    this.rollDay();
    const now = Date.now();
    if (now < this.backoffUntil) return;

    // 1) meeting status: always, one notification each
    while (this.meetingQ.length) {
      const it = this.meetingQ.shift();
      const lab = MEETING_LABEL[it.meeting];
      await this.publish({
        title: meetingTitle(it),
        message: `${it.en ? `${it.en.title}\n(${it.title})` : it.title}\n— ${it.sourceName}${it.via ? ` via ${it.via}` : ''}`,
        click: it.link,
        priority: 5,
        tags: [lab.tag],
      });
    }

    // 2) urgent lane
    if (this.urgentQ.length && now - this.lastUrgent >= 5000 && this.sentToday < this.dailyLimit - 5) {
      const batch = this.urgentQ.splice(0);
      this.lastUrgent = now;
      const anyBreaking = batch.some((b) => b.breaking);
      if (batch.length === 1) {
        const it = batch[0];
        await this.publish({
          title: `${STRICT.has(it.meeting) ? `UNCONFIRMED ${it.meeting.toUpperCase()} REPORT · ` : it.breaking ? 'BREAKING · ' : ''}${it.sourceName} · ${LANG_LABEL[it.lang] || ''}`.trim(),
          message: it.en ? `${it.en.title}\n\n${it.en.summary.slice(0, 200)}\n\n(${it.title})`.replace(/\n\n\n\n/, '\n\n') : it.summary ? `${it.title}\n\n${it.summary.slice(0, 200)}` : it.title,
          click: it.link,
          priority: it.breaking ? 5 : 4,
          tags: [it.breaking ? 'rotating_light' : 'star'],
        });
      } else {
        await this.publish({
          title: `${anyBreaking ? 'BREAKING · ' : ''}${batch.length} new`,
          message: this.lines(batch, 12),
          click: this.dashboardUrl || batch[0].link,
          priority: anyBreaking ? 5 : 4,
          tags: [anyBreaking ? 'rotating_light' : 'star'],
        });
      }
    }

    // 3) digest lane
    if (this.digestQ.length && now - this.lastDigest >= this.digestInterval() && this.sentToday < this.dailyLimit - 5) {
      const batch = this.digestQ.splice(0);
      this.lastDigest = now;
      if (batch.length === 1) {
        const it = batch[0];
        await this.publish({
          title: `${STRICT.has(it.meeting) ? `UNCONFIRMED ${it.meeting.toUpperCase()} REPORT · ` : ''}${it.sourceName} · ${LANG_LABEL[it.lang] || ''}`,
          message: it.en ? `${it.en.title}\n\n(${it.title})` : it.summary ? `${it.title}\n\n${it.summary.slice(0, 160)}` : it.title,
          click: it.link,
          priority: 3,
          tags: ['newspaper'],
        });
      } else {
        await this.publish({
          title: `${batch.length} new relevant items`,
          message: this.lines(batch, 15),
          click: this.dashboardUrl || batch[0].link,
          priority: 3,
          tags: ['newspaper'],
        });
      }
    }
  }

  lines(batch, max) {
    const out = batch.slice(0, max).map((b) => `• [${b.sourceName}]${STRICT.has(b.meeting) ? ' (unconfirmed)' : ''} ${(b.en ? b.en.title : b.title).slice(0, 180)}`).join('\n');
    return (batch.length > max ? `${out}\n…and ${batch.length - max} more on the dashboard` : out).slice(0, 3800);
  }

  async publish({ title, message, click, priority = 3, tags = [] }) {
    const body = { topic: this.topic, title, message, priority, tags };
    if (click) body.click = click;
    const headers = { 'Content-Type': 'application/json' };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    try {
      const res = await fetch(`${this.server}/`, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
      if (res.status === 429) {
        const info = await res.json().catch(() => ({}));
        if (info.code === 42908) {
          // Daily quota of the server's IP is used up (often by other apps sharing the IP).
          const wait = Math.min(Number(res.headers.get('retry-after')) || 3600, 3600);
          this.backoffUntil = Date.now() + wait * 1000;
          throw new Error(`ntfy.sh daily quota for this server's shared IP is used up; retrying in ${Math.round(wait / 60)} min. Fix: set NTFY_TOKEN (free ntfy account) or use the Telegram bot.`);
        }
        this.backoffUntil = Date.now() + 60e3;
        throw new Error('ntfy rate limit (429): pausing pushes for 60 s');
      }
      if (!res.ok) throw new Error(`ntfy HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
      this.sent++;
      this.sentToday++;
      this.lastSentAt = Date.now();
      this.lastError = null;
      return true;
    } catch (e) {
      this.lastError = e.message;
      this.log('push error:', e.message);
      return false;
    }
  }

  status() {
    const iv = this.digestInterval();
    return {
      server: this.server, topic: this.topic, mode: this.mode, langs: this.langs, sent: this.sent, sentToday: this.sentToday,
      dailyLimit: this.dailyLimit, digestEverySec: Number.isFinite(iv) ? iv / 1000 : null,
      queued: this.digestQ.length, lastSentAt: this.lastSentAt, lastError: this.lastError,
    };
  }
}

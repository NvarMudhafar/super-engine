// Telegram bot delivery: no daily cap and not tied to the server's (shared) IP,
// so it keeps working if ntfy.sh's anonymous quota runs out.
//
// Setup: create a bot with @BotFather, set TELEGRAM_BOT_TOKEN, then send the bot
// your dashboard password (or /start if no password is set). The bot replies
// "Connected" and from then on forwards alerts. Because unconfirmed updates stay
// on Telegram's side for 24 h, the chat is re-discovered automatically after a restart.
// TELEGRAM_CHAT_ID (comma-separated) can be set to skip the handshake.

const KIND = {
  schedule: '⏰ START TIME',
  started: '▶️ MEETING STARTED',
  ended: '⏹ MEETING ENDED',
  postponed: '⏸ MEETING POSTPONED',
  arrival: '🛬 ARRIVED',
  arriving: '🕑 EXPECTED ARRIVAL',
};
const STRICT = new Set(['started', 'ended', 'postponed', 'arrival']);
const h = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

export class TelegramPusher {
  constructor({ token, chatIds = [], password = '', apiBase = 'https://api.telegram.org', mode = 'relevant', log = console.log }) {
    this.token = token;
    this.api = `${apiBase.replace(/\/$/, '')}/bot${token}`;
    this.chats = new Set(chatIds.filter(Boolean).map(String));
    this.password = password;
    this.mode = mode;
    this.langs = ['en', 'ar', 'ku'];
    this.log = log;
    this.username = null;
    this.queue = []; // {text, preview}
    this.pending = []; // regular items waiting to be bundled
    this.lastBundle = 0;
    this.sent = 0;
    this.lastSentAt = null;
    this.lastError = null;
    this.meetingKeys = new Map();
    this.started = Date.now();
    if (!token) return;
    this.call('getMe').then((r) => { this.username = r?.result?.username || null; }).catch((e) => { this.lastError = e.message; });
    setInterval(() => this.pollUpdates().catch((e) => { this.lastError = `getUpdates: ${e.message}`; }), 5000).unref();
    setInterval(() => this.flush().catch((e) => this.log('telegram flush error', e.message)), 1100).unref();
  }

  get enabled() { return !!this.token; }

  async call(method, body) {
    const res = await fetch(`${this.api}/${method}`, {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) {
      const err = new Error(data.description || `HTTP ${res.status}`);
      err.retryAfter = data.parameters?.retry_after;
      throw err;
    }
    return data;
  }

  // Register chats that send the password. Offsets are never confirmed, so the
  // last 24 h of messages are re-read after a restart and the chat comes back.
  async pollUpdates() {
    const r = await this.call('getUpdates?timeout=0&allowed_updates=%5B%22message%22%5D');
    for (const u of r.result || []) {
      const m = u.message;
      if (!m?.chat?.id || typeof m.text !== 'string') continue;
      const id = String(m.chat.id);
      if (this.chats.has(id)) continue;
      const text = m.text.trim().replace(/^\/start\s*/, '');
      const ok = this.password ? text === this.password : true;
      if (!ok) continue;
      this.chats.add(id);
      this.log(`telegram: chat ${id} connected`);
      if (Date.now() / 1000 - m.date < 120) {
        this.queue.unshift({ chat: id, text: '✅ Connected. KRG tracker alerts will arrive here: start time, arrivals, meeting start/end, breaking news, and every relevant headline.' });
      }
    }
  }

  consider(item) {
    if (!this.enabled || this.mode === 'off' || item.backlog || !(item.relevant || item.priority)) return;
    const link = `<a href="${h(item.link)}">${h(item.sourceName)}${item.via ? ` via ${h(item.via)}` : ''}</a>`;
    if (item.meeting && (!STRICT.has(item.meeting) || item.meetingConfirmed)) {
      const key = `${item.meeting}|${item.meetingTime || ''}`;
      if (Date.now() - (this.meetingKeys.get(key) || 0) > 2 * 3600e3) {
        this.meetingKeys.set(key, Date.now());
        const who = item.meetingConfirmed ? `confirmed by ${item.meetingConfirmed.join(', ')}` : `per ${item.sourceName}`;
        this.queue.unshift({ text: `<b>${KIND[item.meeting]}${item.meetingTimeEn || item.meetingTime ? ` ${h(item.meetingTimeEn || item.meetingTime)}` : ''}</b> · ${h(who)}\n\n${this.body(item)}\n— ${link}`, preview: true });
        return;
      }
    }
    if (!item.core) return; // only items about the dialogue / disputed files
    if (!this.langs.includes(item.lang)) return;
    if (item.breaking || item.priority) {
      this.queue.push({ text: `${STRICT.has(item.meeting) ? `<b>UNCONFIRMED ${item.meeting.toUpperCase()} REPORT</b> (one outlet)\n` : item.breaking ? '🚨 <b>BREAKING</b>\n' : '★ '}${this.body(item, true)}\n— ${link}`, preview: true });
    } else if (this.mode === 'relevant') {
      this.pending.push(`• ${STRICT.has(item.meeting) ? '(unconfirmed) ' : ''}${h(item.en ? item.en.title : item.title)} — ${link}`);
    }
  }

  // English first when a translation exists, original underneath in italics.
  body(item, withSummary = false) {
    if (item.en) {
      return `${h(item.en.title)}${withSummary && item.en.summary ? `\n${h(item.en.summary.slice(0, 280))}` : ''}\n<i>${h(item.title)}</i>`;
    }
    return `${h(item.title)}${withSummary && item.summary ? `\n<i>${h(item.summary.slice(0, 280))}</i>` : ''}`;
  }

  async flush() {
    if (!this.chats.size) return;
    // bundle ordinary items every 20 s so a burst becomes one message
    if (this.pending.length && Date.now() - this.lastBundle > 20000) {
      this.lastBundle = Date.now();
      const lines = this.pending.splice(0);
      for (let i = 0; i < lines.length; i += 12) {
        this.queue.push({ text: lines.slice(i, i + 12).join('\n\n'), preview: false, silent: false });
      }
    }
    const msg = this.queue.shift();
    if (!msg) return;
    const targets = msg.chat ? [msg.chat] : [...this.chats];
    for (const chat of targets) {
      try {
        await this.call('sendMessage', {
          chat_id: chat,
          text: msg.text.slice(0, 4000),
          parse_mode: 'HTML',
          link_preview_options: { is_disabled: !msg.preview },
          disable_notification: !!msg.silent,
        });
        this.sent++;
        this.lastSentAt = Date.now();
        this.lastError = null;
      } catch (e) {
        this.lastError = e.message;
        this.log('telegram send error:', e.message);
        if (e.retryAfter) { this.queue.unshift(msg); await new Promise((r) => setTimeout(r, e.retryAfter * 1000)); return; }
      }
    }
  }

  async test() {
    if (!this.enabled) return { ok: false, error: 'TELEGRAM_BOT_TOKEN not set' };
    if (!this.chats.size) return { ok: false, error: `No chat connected yet: send your dashboard password to @${this.username || 'your bot'}` };
    this.queue.unshift({ text: '✅ KRG Tracker test: Telegram alerts are working.' });
    await this.flush();
    return { ok: !this.lastError, error: this.lastError };
  }

  status() {
    return { enabled: this.enabled, username: this.username, chats: this.chats.size, sent: this.sent, lastSentAt: this.lastSentAt, lastError: this.lastError };
  }
}

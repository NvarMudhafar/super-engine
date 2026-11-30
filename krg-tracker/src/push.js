import { jaccard } from './text.js';

const LANG_LABEL = { en: 'EN', ar: 'AR', ku: 'KU' };

/**
 * Phone push via ntfy (https://ntfy.sh). Install the ntfy app, subscribe to the
 * topic shown on the dashboard, and items arrive as notifications.
 * Items are batched (one notification per few seconds max) and near-duplicate
 * stories from several outlets are only pushed once.
 */
export class Pusher {
  constructor({ server, topic, token, dashboardUrl, mode = 'breaking', log = console.log }) {
    this.server = server.replace(/\/$/, '');
    this.topic = topic;
    this.token = token;
    this.dashboardUrl = dashboardUrl;
    this.mode = mode; // breaking | relevant | off
    this.log = log;
    this.queue = [];
    this.recent = []; // {tokens, at}
    this.sent = 0;
    this.lastSentAt = null;
    this.lastError = null;
    this.backoffUntil = 0;
    setInterval(() => this.flush().catch((e) => this.log('push flush error', e.message)), 4000).unref();
  }

  wants(item) {
    if (this.mode === 'off' || item.backlog) return false;
    if (this.mode === 'relevant') return item.relevant;
    return item.relevant && (item.breaking || item.priority);
  }

  consider(item, tokens) {
    if (!this.wants(item)) return;
    const now = Date.now();
    this.recent = this.recent.filter((r) => now - r.at < 30 * 60e3);
    if (tokens && tokens.size >= 3 && this.recent.some((r) => jaccard(r.tokens, tokens) >= 0.5)) return;
    this.recent.push({ tokens: tokens || new Set(), at: now });
    this.queue.push(item);
    if (this.queue.length > 40) this.queue.splice(0, this.queue.length - 40);
  }

  async flush() {
    if (!this.queue.length || Date.now() < this.backoffUntil) return;
    const batch = this.queue.splice(0, this.queue.length);
    if (batch.length === 1) {
      const it = batch[0];
      await this.publish({
        title: `${it.breaking ? 'BREAKING · ' : ''}${it.sourceName} · ${LANG_LABEL[it.lang] || ''}`.trim(),
        message: it.summary ? `${it.title}\n\n${it.summary.slice(0, 160)}` : it.title,
        click: it.link,
        priority: it.breaking ? 5 : 3,
        tags: [it.breaking ? 'rotating_light' : 'newspaper'],
      });
    } else {
      const anyBreaking = batch.some((b) => b.breaking);
      await this.publish({
        title: `${anyBreaking ? 'BREAKING · ' : ''}${batch.length} new items`,
        message: batch.slice(0, 6).map((b) => `• [${b.sourceName}] ${b.title}`).join('\n') + (batch.length > 6 ? `\n…and ${batch.length - 6} more` : ''),
        click: this.dashboardUrl || batch[0].link,
        priority: anyBreaking ? 5 : 3,
        tags: [anyBreaking ? 'rotating_light' : 'newspaper'],
      });
    }
  }

  async publish({ title, message, click, priority = 3, tags = [] }) {
    const body = { topic: this.topic, title, message, priority, tags };
    if (click) body.click = click;
    const headers = { 'Content-Type': 'application/json' };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    try {
      const res = await fetch(`${this.server}/`, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
      if (res.status === 429) {
        this.backoffUntil = Date.now() + 60e3;
        throw new Error('ntfy rate limit (429) – pausing pushes for 60 s');
      }
      if (!res.ok) throw new Error(`ntfy HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
      this.sent++;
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
    return { server: this.server, topic: this.topic, mode: this.mode, sent: this.sent, lastSentAt: this.lastSentAt, lastError: this.lastError };
  }
}

// English translation of Arabic items through the Claude API (official SDK).
// Enabled when ANTHROPIC_API_KEY is set. Items are translated in small batches;
// live items go to the front of the queue so pushes are held for at most a few seconds.

import Anthropic from '@anthropic-ai/sdk';

const MODEL = process.env.TRANSLATE_MODEL || 'claude-opus-5-5';
const BATCH = 20;

const SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          title: { type: 'string' },
          summary: { type: 'string' },
        },
        required: ['id', 'title', 'summary'],
        additionalProperties: false,
      },
    },
  },
  required: ['items'],
  additionalProperties: false,
};

const SYSTEM = `You translate Iraqi and Kurdish news headlines and short summaries from Arabic into English for a reader following the Baghdad–Erbil national dialogue.
Translate faithfully and concisely, as a wire-service editor would. Keep names in their usual English spelling (Masrour Barzani, Nechirvan Barzani, Bafel Talabani, Ali al-Zaidi, Faiq Zaidan, Haibat al-Halbousi, Nizar Amedi, Tom Barrack, KDP, PUK, SOMO, Coordination Framework). Render "الإقليم" as "the Kurdistan Region" when it refers to it. Keep clock times exactly as stated.
Return one entry per input id. If an input has no summary, return an empty summary.`;

export class Translator {
  constructor({ log = console.log, langs = ['ar'] } = {}) {
    this.log = log;
    this.langs = langs;
    this.enabled = !!process.env.ANTHROPIC_API_KEY;
    this.client = this.enabled ? new Anthropic({ maxRetries: 2, timeout: 60_000 }) : null;
    this.queue = []; // {item, resolve}
    this.busy = false;
    this.translated = 0;
    this.lastError = null;
    if (this.enabled) setInterval(() => this.pump(), 1500).unref();
  }

  wants(item) {
    return this.enabled && this.langs.includes(item.lang) && (item.relevant || item.priority) && !item.en;
  }

  /** Queue an item; resolves when it is translated (or the attempt failed). */
  request(item, { urgent = false } = {}) {
    if (!this.wants(item)) return Promise.resolve(false);
    return new Promise((resolve) => {
      const job = { item, resolve };
      if (urgent) this.queue.unshift(job); else this.queue.push(job);
      if (urgent) this.pump();
    });
  }

  async pump() {
    if (this.busy || !this.queue.length) return;
    this.busy = true;
    const jobs = this.queue.splice(0, BATCH);
    try {
      const input = jobs.map((j, i) => ({ id: String(i), title: j.item.title, summary: (j.item.summary || '').slice(0, 320) }));
      const res = await this.client.beta.messages.create({
        model: MODEL,
        max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
        system: SYSTEM,
        messages: [{ role: 'user', content: JSON.stringify(input) }],
      });
      if (res.stop_reason === 'refusal') throw new Error('translation request declined');
      const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
      const out = JSON.parse(text).items || [];
      const byId = new Map(out.map((o) => [o.id, o]));
      jobs.forEach((j, i) => {
        const t = byId.get(String(i));
        if (t && t.title) {
          j.item.en = { title: t.title, summary: t.summary || '' };
          this.translated++;
        }
        j.resolve(!!j.item.en);
      });
      this.lastError = null;
    } catch (e) {
      this.lastError = e.message;
      this.log('translate error:', e.message);
      jobs.forEach((j) => j.resolve(false));
    } finally {
      this.busy = false;
      if (this.queue.length) setTimeout(() => this.pump(), 200);
    }
  }

  status() {
    return { enabled: this.enabled, model: MODEL, translated: this.translated, queued: this.queue.length, lastError: this.lastError };
  }
}

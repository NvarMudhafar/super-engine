import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Socket } from 'node:net';
import { Client, setup, signup } from './helpers.ts';
import { recordHit, siteStats, sourceName } from '../server/site-stats.ts';
import { createMailer, message } from '../server/mail.ts';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const BROWSER = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1';
const today = () => new Date().toISOString().slice(0, 10);

test('where a visit came from, in words the owner knows', () => {
  assert.equal(sourceName(''), 'Direct');
  assert.equal(sourceName('https://www.google.com/'), 'Google');
  assert.equal(sourceName('https://www.google.iq/search?q=folio'), 'Google');
  assert.equal(sourceName('https://l.facebook.com/l.php?u=x'), 'Facebook');
  assert.equal(sourceName('https://lm.facebook.com/'), 'Facebook');
  assert.equal(sourceName('http://m.facebook.com/'), 'Facebook');
  assert.equal(sourceName('https://www.instagram.com/'), 'Instagram');
  assert.equal(sourceName('whatsapp'), 'WhatsApp');
  assert.equal(sourceName('https://t.co/abc'), 'X');
  assert.equal(sourceName('https://folioiraq.com/ckb/'), 'Folio');
  assert.equal(sourceName('https://www.rudaw.net/news'), 'rudaw.net');
  assert.equal(sourceName('<script>'), 'Other');
});

test('the home page counts visitors once a day, without robots, and keeps no IP address', async () => {
  const { sql, app } = setup({ trustProxy: true });
  const hit = (p: string, s: string, ip: string, ua = BROWSER) =>
    app.request(`/api/site/hit?p=${encodeURIComponent(p)}&s=${encodeURIComponent(s)}`, { headers: { 'user-agent': ua, 'x-forwarded-for': ip } });

  const r = await hit('/', 'https://www.google.com/', '10.0.0.1');
  assert.equal(r.status, 204);
  assert.equal(r.headers.get('set-cookie'), null, 'no cookie');
  await hit('/ckb/', 'https://folioiraq.com/', '10.0.0.1'); // the same person switching language
  await hit('/', 'facebook', '10.0.0.2');
  await hit('/ar/', '', '10.0.0.3');
  await hit('/', '', '10.0.0.4', 'facebookexternalhit/1.1'); // a link preview
  await hit('/admin', '', '10.0.0.5'); // not a page of the site

  // No IP address anywhere; the visitor hash changes with the day's salt.
  const dump = JSON.stringify([sql.all('SELECT * FROM site_views'), sql.all('SELECT * FROM site_visitors')]);
  assert.ok(!dump.includes('10.0.0'), 'no IP address is stored');

  const stats = siteStats(sql, today(), 30);
  assert.equal(stats.days.length, 30);
  assert.equal(stats.days.at(-1)!.day, today());
  assert.deepEqual(stats.totals, { visitors: 3, views: 4, signups: 0 });
  assert.deepEqual(
    stats.sources.map((s) => [s.source, s.visitors]).sort(),
    [['Direct', 1], ['Facebook', 1], ['Google', 1]],
  );
  assert.deepEqual(stats.pages.map((p) => [p.page, p.visitors]).sort(), [['/', 2], ['/ar/', 1]]);

  // Yesterday's salt is gone once today's is made.
  recordHit(sql, { page: '/', source: '', ip: '10.0.0.9', userAgent: BROWSER, day: '2099-01-02' });
  assert.deepEqual(sql.all<{ day: string }>('SELECT day FROM site_salts').map((r) => r.day), ['2099-01-02']);
});

test('only the platform admin sees the visitor numbers, with sign-ups beside them', async () => {
  const { sql, app } = setup();
  const owner = await signup(app);
  assert.equal((await owner.get('/api/admin/site')).status, 404);
  sql.run(`UPDATE users SET is_platform_admin = 1 WHERE email = ?`, owner.email);
  await app.request('/api/site/hit?p=%2F&s=', { headers: { 'user-agent': BROWSER } });
  const stats = await owner.ok('GET', '/api/admin/site');
  assert.equal(stats.totals.visitors, 1);
  assert.equal(stats.totals.signups, 1, 'the owner’s own agency signed up today');
  assert.equal((await new Client(app).get('/api/admin/site')).status, 401);
});

/** A stand-in mail server on this machine: speaks just enough SMTP and keeps what it was sent. */
function fakeSmtp() {
  const received: { lines: string[]; data: string }[] = [];
  const server = createServer((socket: Socket) => {
    const got = { lines: [] as string[], data: '' };
    let inData = false;
    let buffer = '';
    socket.write('220 test ESMTP\r\n');
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      let i;
      while ((i = buffer.indexOf('\r\n')) >= 0) {
        const line = buffer.slice(0, i);
        buffer = buffer.slice(i + 2);
        if (inData) {
          if (line === '.') {
            inData = false;
            received.push(got);
            socket.write('250 queued\r\n');
          } else got.data += line + '\r\n';
          continue;
        }
        got.lines.push(line);
        if (line.startsWith('EHLO')) socket.write('250-test\r\n250 AUTH PLAIN\r\n');
        else if (line.startsWith('AUTH PLAIN')) socket.write('235 ok\r\n');
        else if (line === 'DATA') {
          inData = true;
          socket.write('354 go\r\n');
        } else if (line === 'QUIT') {
          socket.write('221 bye\r\n');
          socket.end();
        } else socket.write('250 ok\r\n');
      }
    });
  });
  return new Promise<{ port: number; received: typeof received; close: () => void }>((resolve) =>
    server.listen(0, '127.0.0.1', () => {
      const port = (server.address() as { port: number }).port;
      resolve({ port, received, close: () => server.close() });
    }),
  );
}

const decode = (data: string) => Buffer.from(data.split('\r\n\r\n').slice(1).join('').replace(/\r\n/g, ''), 'base64').toString('utf8');

test('a new sign-up emails whoever runs Folio', async () => {
  const smtp = await fakeSmtp();
  try {
    const { app } = setup({ mail: { to: 'owner@example.org', url: `smtp://me%40example.org:app%20pass@127.0.0.1:${smtp.port}` } });
    await new Client(app).ok('POST', '/api/auth/signup', {
      companyName: 'هەولێر تراڤڵ',
      name: 'Karwan Aziz',
      phone: '0750 123 4567',
      email: 'karwan@example.com',
      password: 'correct horse battery',
      baseCurrency: 'USD',
      currencies: ['USD', 'IQD'],
    });
    for (let i = 0; i < 50 && !smtp.received.length; i++) await new Promise((r) => setTimeout(r, 20));
    assert.equal(smtp.received.length, 1, 'one email');
    const [mail] = smtp.received;
    assert.ok(mail.lines.includes('MAIL FROM:<me@example.org>'));
    assert.ok(mail.lines.includes('RCPT TO:<owner@example.org>'));
    const auth = mail.lines.find((l) => l.startsWith('AUTH PLAIN '))!;
    assert.equal(Buffer.from(auth.slice(11), 'base64').toString(), '\0me@example.org\0app pass');
    assert.match(mail.data, /^Subject: =\?UTF-8\?B\?/m, 'a Kurdish name survives in the subject');
    const body = decode(mail.data);
    assert.match(body, /هەولێر تراڤڵ just signed up for a 14-day trial/);
    assert.match(body, /Email: karwan@example.com/);
    assert.match(body, /Phone: 0750 123 4567/);
  } finally {
    smtp.close();
  }
});

test('emails are off without settings, and a failed one never stops a sign-up', async () => {
  assert.equal(createMailer(undefined), null);
  // Nothing listens on this port: the email fails, the sign-up does not.
  const { app } = setup({ mail: { to: 'owner@example.org', url: 'smtp://127.0.0.1:9' } });
  await signup(app);
  // A line that starts with a dot is doubled so SMTP doesn't read it as the end.
  const text = message('a@b.c', 'd@e.f', 'Hi', 'plain');
  assert.match(text, /^Content-Transfer-Encoding: base64$/m);
});

test('the home page counts visits only on folioiraq.com, and Caddy passes /hit to the app', () => {
  const root = join(import.meta.dirname, '..');
  const page = readFileSync(join(root, 'site/index.html'), 'utf8');
  assert.match(page, /<script src="\/count\.js\?v=[0-9a-f]{10}" defer><\/script>/);
  const js = readFileSync(join(root, 'site/count.js'), 'utf8');
  assert.match(js, /folioiraq\\\.com\$/);
  assert.doesNotMatch(js, /document\.cookie|localStorage|sessionStorage/);
  const folio = readFileSync(join(root, 'deploy/folio.sh'), 'utf8');
  assert.match(folio, /handle \/hit \{\n\t\trewrite \* \/api\/site\/hit\?\{query\}\n\t\treverse_proxy 127\.0\.0\.1:3000/);
});

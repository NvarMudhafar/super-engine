/**
 * The API as a native app (the iPhone app) uses it: bearer tokens instead of
 * cookies, the list of signed-in devices, retry-safe writes, the change
 * counter apps sync by, and asking outdated builds to update.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { type App, Client, m, setup, signup } from './helpers.ts';
import { addDays, today } from '../server/util.ts';

/** A native app: sends its token in a header and never stores cookies. */
class AppClient {
  app: App;
  token = '';
  headers: Record<string, string>;
  constructor(app: App, headers: Record<string, string> = { 'x-folio-client': 'ios/1.0 (1)' }) {
    this.app = app;
    this.headers = headers;
  }
  async req(method: string, path: string, body?: unknown, extra: Record<string, string> = {}) {
    const headers: Record<string, string> = { ...this.headers, ...extra };
    if (this.token) headers.authorization = `Bearer ${this.token}`;
    if (method !== 'GET') headers['content-type'] = 'application/json';
    const res = await this.app.request(path, { method, headers, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null, headers: res.headers };
  }
  async signIn(email: string, password: string, device = 'Test iPhone') {
    const r = await this.req('POST', '/api/auth/token', { email, password, device });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.headers.get('set-cookie'), null, 'apps get a token, not a cookie');
    this.token = r.body.token;
    return r.body;
  }
}

test('apps sign in for a bearer token and use the same API as the website', async () => {
  const { app } = setup();
  const web = await signup(app);
  const phone = new AppClient(app);

  assert.equal((await phone.req('POST', '/api/auth/token', { email: web.email, password: 'wrong password', device: 'x' })).status, 401);
  assert.equal((await phone.req('POST', '/api/auth/token', { email: web.email, password: 'correct horse battery' })).status, 400, 'device is required');
  const t = await phone.signIn(web.email, 'correct horse battery');
  assert.ok(t.expiresAt > addDays(today(), 80), 'app tokens last about 90 days');

  const me = await phone.req('GET', '/api/me');
  assert.equal(me.status, 200);
  assert.equal(me.body.user.email, web.email);
  // What the phone writes, the website sees.
  const created = await phone.req('POST', '/api/parties', { kind: 'customer', name: 'Hawre' });
  assert.equal(created.status, 201);
  assert.equal((await web.ok('GET', `/api/parties/${created.body.id}`)).name, 'Hawre');

  // Without the token, nothing.
  const anon = new AppClient(app);
  assert.equal((await anon.req('GET', '/api/me')).status, 401);
  assert.equal((await anon.req('GET', '/api/me', undefined, { authorization: 'Bearer not-a-real-token' })).status, 401);

  // Signing out ends that token only.
  assert.equal((await phone.req('POST', '/api/auth/logout')).status, 200);
  assert.equal((await phone.req('GET', '/api/me')).status, 401);
  assert.equal((await web.get('/api/me')).status, 200);
});

test('people see where they are signed in, and can sign a lost phone out', async () => {
  const { app } = setup();
  const web = await signup(app);
  const phone = new AppClient(app);
  await phone.signIn(web.email, 'correct horse battery', 'Nvar’s iPhone');

  const { devices } = await web.ok('GET', '/api/me/devices');
  assert.equal(devices.length, 2);
  const iphone = devices.find((d: any) => d.kind === 'app');
  const browser = devices.find((d: any) => d.kind === 'web');
  assert.equal(iphone.device, 'Nvar’s iPhone');
  assert.equal(iphone.current, false);
  assert.equal(browser.current, true);
  assert.ok(iphone.lastUsedAt);

  // Someone else can't touch these sessions.
  const other = await signup(app);
  assert.equal((await other.req('DELETE', `/api/me/devices/${iphone.id}`)).status, 404);

  await web.ok('DELETE', `/api/me/devices/${iphone.id}`);
  assert.equal((await phone.req('GET', '/api/me')).status, 401, 'the phone is signed out');
  assert.equal((await web.req('DELETE', `/api/me/devices/${iphone.id}`)).status, 404);
  assert.equal((await web.get('/api/me')).status, 200);

  // Everywhere else at once.
  const tablet = new AppClient(app);
  await tablet.signIn(web.email, 'correct horse battery', 'iPad');
  await web.ok('DELETE', '/api/me/devices');
  assert.equal((await tablet.req('GET', '/api/me')).status, 401);
  assert.equal((await web.get('/api/me')).status, 200, 'this browser stays signed in');
  assert.equal((await web.ok('GET', '/api/me/devices')).devices.length, 1);
});

test('a write retried with the same Idempotency-Key happens once', async () => {
  const { app, sql } = setup();
  const web = await signup(app);
  const phone = new AppClient(app);
  await phone.signIn(web.email, 'correct horse battery');
  const key = { 'idempotency-key': 'receipt-7f3a9c2e-0001' };

  const first = await phone.req('POST', '/api/parties', { kind: 'customer', name: 'Shilan' }, key);
  const again = await phone.req('POST', '/api/parties', { kind: 'customer', name: 'Shilan' }, key);
  assert.equal(first.status, 201);
  assert.equal(again.status, 201);
  assert.deepEqual(again.body, first.body);
  assert.equal(again.headers.get('idempotent-replayed'), 'true');
  assert.equal(sql.get<{ n: number }>(`SELECT COUNT(*) AS n FROM parties WHERE name = 'Shilan'`)!.n, 1);

  // The same key for something else is a mistake, not a replay.
  assert.equal((await phone.req('POST', '/api/vouchers', { type: 'receipt' }, key)).status, 422);
  // A refused request is remembered as refused.
  const bad = { 'idempotency-key': 'bad-request-000001' };
  assert.equal((await phone.req('POST', '/api/parties', { kind: 'nobody' }, bad)).status, 400);
  assert.equal((await phone.req('POST', '/api/parties', { kind: 'customer', name: 'Fixed' }, bad)).status, 400);
  // Keys belong to one person: the same key from someone else is theirs alone.
  const second = await signup(app);
  const secondPhone = new AppClient(app);
  await secondPhone.signIn(second.email, 'correct horse battery');
  assert.equal((await secondPhone.req('POST', '/api/parties', { kind: 'customer', name: 'Rebaz' }, key)).status, 201);
  assert.equal((await phone.req('POST', '/api/parties', { kind: 'customer', name: 'x' }, { 'idempotency-key': 'short' })).status, 400);
});

test('every change moves the company’s change counter; reading does not', async () => {
  const { app } = setup();
  const web = await signup(app);
  const phone = new AppClient(app);
  await phone.signIn(web.email, 'correct horse battery');

  const v0 = (await phone.req('GET', '/api/sync')).body.version;
  await phone.req('GET', '/api/parties?kind=customer');
  await phone.req('GET', '/api/me');
  assert.equal((await phone.req('GET', '/api/sync')).body.version, v0, 'reads change nothing');

  await web.ok('POST', '/api/parties', { kind: 'customer', name: 'Avin' });
  const after = (await phone.req('GET', '/api/sync')).body;
  assert.equal(after.version, v0 + 1, 'the phone sees the website’s change');
  assert.ok(after.changedAt);

  assert.equal((await phone.req('POST', '/api/parties', { kind: 'nobody' })).status, 400);
  assert.equal((await phone.req('GET', '/api/sync')).body.version, v0 + 1, 'a refused write is not a change');

  // Another company's changes are not ours.
  const other = await signup(app);
  await other.ok('POST', '/api/parties', { kind: 'customer', name: 'Elsewhere' });
  assert.equal((await phone.req('GET', '/api/sync')).body.version, v0 + 1);
});

test('outdated app builds are asked to update; errors carry a code apps can act on', async () => {
  const { app, sql } = setup({ minIosBuild: 10 });
  const web = await signup(app);

  const old = new AppClient(app, { 'x-folio-client': 'ios/1.0 (9)' });
  const r = await old.req('POST', '/api/auth/token', { email: web.email, password: 'correct horse battery', device: 'Old iPhone' });
  assert.equal(r.status, 426);
  assert.equal(r.body.code, 'upgrade_required');
  const current = new AppClient(app, { 'x-folio-client': 'ios/1.1 (10)' });
  await current.signIn(web.email, 'correct horse battery');
  // The website and other clients aren't affected.
  assert.equal((await new Client(app).get('/api/public-config')).status, 200);
  const cfg = (await new Client(app).get('/api/public-config')).body;
  assert.equal(cfg.apiVersion, 1);
  assert.equal(cfg.minIosBuild, 10);

  await web.ok('POST', '/api/users', { name: 'Dana', email: 'dana@example.com', password: 'given by owner', role: 'agent' });

  // Read-only accounts say so in a word.
  const me = await web.ok('GET', '/api/me');
  sql.run(`UPDATE companies SET trial_ends_at = ? WHERE id = ?`, addDays(today(), -1), me.company.id);
  const ro = await current.req('POST', '/api/parties', { kind: 'customer', name: 'Late' });
  assert.equal(ro.status, 402);
  assert.equal(ro.body.code, 'read_only');

  // So do temporary passwords.
  const dana = new AppClient(app, { 'x-folio-client': 'ios/1.1 (10)' });
  await dana.signIn('dana@example.com', 'given by owner');
  const blocked = await dana.req('GET', '/api/bookings');
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.code, 'password_change_required');
  void m;
});

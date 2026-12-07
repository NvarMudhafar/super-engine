import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkLogo, LOGO_MAX_BYTES } from '../server/logo.ts';
import { setup, signup, staffSignIn } from './helpers.ts';

/** A real 1×1 PNG. */
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
const b64 = (bytes: number[]) => btoa(String.fromCharCode(...bytes));

test('the owner uploads a logo; everyone in the agency can print with it', async () => {
  const { app } = setup();
  const owner = await signup(app);
  assert.equal((await owner.ok('GET', '/api/me')).company.logoVersion, null);
  assert.equal((await owner.ok('GET', '/api/company/logo')).logo, null);

  await owner.ok('PUT', '/api/company/logo', { logo: PNG });
  const version = (await owner.ok('GET', '/api/me')).company.logoVersion;
  assert.ok(version, 'the company tells the apps a logo exists');
  assert.equal((await owner.ok('GET', `/api/company/logo?v=${version}`)).logo, PNG);

  // A sales agent prints invoices with it, but can't change it.
  await owner.ok('POST', '/api/users', { name: 'Dana', email: 'dana.logo@example.com', password: 'given by owner', role: 'agent' });
  const agent = await staffSignIn(app, 'dana.logo@example.com', 'given by owner');
  assert.equal((await agent.ok('GET', '/api/company/logo')).logo, PNG);
  assert.equal((await agent.put('/api/company/logo', { logo: PNG })).status, 403);
  assert.equal((await agent.req('DELETE', '/api/company/logo')).status, 403);

  // Another agency sees only its own (none).
  const other = await signup(app);
  assert.equal((await other.ok('GET', '/api/company/logo')).logo, null);

  // Who did what records it; removing it clears the version.
  const actions = (await owner.ok('GET', '/api/audit')).rows.map((r: { action: string }) => r.action);
  assert.ok(actions.includes('company.logo_changed'));
  await owner.ok('DELETE', '/api/company/logo');
  assert.equal((await owner.ok('GET', '/api/me')).company.logoVersion, null);
  assert.equal((await owner.ok('GET', '/api/company/logo')).logo, null);
});

test('only real PNG, JPEG and WebP pictures, and not too large', async () => {
  const { app } = setup();
  const owner = await signup(app);
  const reject = async (logo: string, why: RegExp) => {
    const r = await owner.put('/api/company/logo', { logo });
    assert.equal(r.status, 400, `${logo.slice(0, 40)} → ${r.status}`);
    assert.match(r.body.error, why);
  };
  await reject('data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), /PNG, JPEG or WebP/);
  await reject('https://example.com/logo.png', /PNG, JPEG or WebP/);
  await reject(PNG.replace('image/png', 'image/jpeg'), /PNG, JPEG or WebP/); // says JPEG, is PNG
  await reject('data:image/png;base64,' + b64([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, ...Array(30).fill(0)]), /PNG, JPEG or WebP/); // a GIF
  const big = 'data:image/png;base64,' + btoa(String.fromCharCode(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a) + 'x'.repeat(LOGO_MAX_BYTES));
  await reject(big, /too large/);

  // JPEG and WebP by their signatures.
  assert.ok(checkLogo('data:image/jpeg;base64,' + b64([0xff, 0xd8, 0xff, 0xe0, ...Array(20).fill(1)])));
  assert.ok(checkLogo('data:image/webp;base64,' + b64([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50, ...Array(12).fill(0)])));
  assert.equal((await owner.ok('GET', '/api/me')).company.logoVersion, null, 'nothing was saved');
});

test('changing the logo counts as a change for the apps to sync', async () => {
  const { app } = setup();
  const owner = await signup(app);
  const before = (await owner.ok('GET', '/api/sync')).version;
  await owner.ok('PUT', '/api/company/logo', { logo: PNG });
  assert.ok((await owner.ok('GET', '/api/sync')).version > before);
});

test('the highlight colour and folded corner of printed documents', async () => {
  const { app } = setup();
  const owner = await signup(app);
  const company = async () => (await owner.ok('GET', '/api/me')).company;
  assert.deepEqual([(await company()).docAccent, (await company()).docFold], [null, true], "Folio's apricot and the fold by default");

  await owner.ok('PATCH', '/api/company', { docAccent: '#1c3a78', docFold: false });
  assert.deepEqual([(await company()).docAccent, (await company()).docFold], ['#1C3A78', false]);

  // Other details saved later leave the design alone.
  await owner.ok('PATCH', '/api/company', { phone: '0750 111 2222' });
  assert.deepEqual([(await company()).docAccent, (await company()).docFold], ['#1C3A78', false]);

  assert.equal((await owner.patch('/api/company', { docAccent: 'red' })).status, 400);
  assert.equal((await owner.patch('/api/company', { docAccent: '#12345' })).status, 400);

  await owner.ok('PATCH', '/api/company', { docAccent: null, docFold: true });
  assert.deepEqual([(await company()).docAccent, (await company()).docFold], [null, true]);
});

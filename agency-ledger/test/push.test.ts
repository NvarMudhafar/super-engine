/**
 * Push notifications to the iPhone app, sent to a local stand-in for Apple's
 * push service: who is told, in which language, how the request is signed,
 * and what happens when Apple says a phone is gone.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Http2Server } from 'node:http2';
import { createPublicKey, generateKeyPairSync, verify } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { AppClient, accountId, m, setup, signup, staffSignIn } from './helpers.ts';
import { today } from '../server/util.ts';
import { moneyText, tr } from '../server/push.ts';

interface Received {
  path: string;
  headers: Record<string, string>;
  body: { aps: { alert: { title: string; body: string }; 'thread-id'?: string }; bookingId?: number };
}

/** Answers like APNs: 200, or 410 for tokens listed in `gone`. */
async function fakeApple() {
  const received: Received[] = [];
  const gone = new Set<string>();
  const server: Http2Server = createServer((req, res) => {
    let data = '';
    req.setEncoding('utf8');
    req.on('data', (d) => (data += d));
    req.on('end', () => {
      received.push({ path: req.url, headers: req.headers as Record<string, string>, body: JSON.parse(data) });
      const token = req.url.split('/').pop()!;
      if (gone.has(token)) {
        res.writeHead(410, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ reason: 'Unregistered' }));
      } else {
        res.writeHead(200);
        res.end();
      }
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { received, gone, origin, close: () => server.close() };
}

const tokenA = 'a'.repeat(64);
const tokenB = 'b'.repeat(64);
const tokenC = 'c'.repeat(64);

test('a customer payment is pushed to owners and accountants, each in their language', async (t) => {
  const apple = await fakeApple();
  t.after(apple.close);
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const keyPem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  const { app, sql } = setup({
    push: { keyPem, keyId: 'KEY1234567', teamId: 'TEAM123456', topic: 'com.folioiraq.app', hosts: { production: apple.origin, sandbox: apple.origin } },
  });
  t.after(() => app.notifier.close());

  const owner = await signup(app);
  assert.equal((await owner.get('/api/public-config')).body.push, true);
  await owner.ok('POST', '/api/users', { name: 'Shilan', email: 'shilan@example.com', password: 'given by owner', role: 'accountant' });
  await owner.ok('POST', '/api/users', { name: 'Dana', email: 'dana@example.com', password: 'given by owner', role: 'agent' });
  await staffSignIn(app, 'shilan@example.com', 'given by owner');
  await staffSignIn(app, 'dana@example.com', 'given by owner');

  const ownerPhone = new AppClient(app);
  await ownerPhone.signIn(owner.email, 'correct horse battery');
  const accountantPhone = new AppClient(app);
  await accountantPhone.signIn('shilan@example.com', 'given by owner mine');
  const agentPhone = new AppClient(app);
  await agentPhone.signIn('dana@example.com', 'given by owner mine');

  // The website can't take push notifications; a phone can.
  assert.equal((await owner.req('PUT', '/api/me/push', { token: tokenA, environment: 'sandbox' })).status, 400);
  assert.equal((await ownerPhone.req('PUT', '/api/me/push', { token: 'not hex', environment: 'sandbox' })).status, 400);
  const before = (await owner.ok('GET', '/api/sync')).version;
  assert.equal((await ownerPhone.req('PUT', '/api/me/push', { token: tokenA, environment: 'sandbox', language: 'en' })).status, 200);
  assert.equal((await accountantPhone.req('PUT', '/api/me/push', { token: tokenB, environment: 'production', language: 'ckb' })).status, 200);
  assert.equal((await agentPhone.req('PUT', '/api/me/push', { token: tokenC, environment: 'production', language: 'en' })).status, 200);
  assert.equal((await owner.ok('GET', '/api/sync')).version, before, 'turning notifications on changes nothing in the books');

  const customer = (await owner.ok('POST', '/api/parties', { kind: 'customer', name: 'Hawre' })).id;
  const supplier = (await owner.ok('POST', '/api/parties', { kind: 'supplier', name: 'Qandil Travel' })).id;
  const cash = await accountId(owner, (a) => a.role === 'money' && a.currency === 'USD');
  const booking = (
    await owner.ok('POST', '/api/bookings', {
      date: today(), service: 'flight', customerId: customer, supplierId: supplier, price: m(450), priceCurrency: 'USD', cost: m(400), costCurrency: 'USD',
    })
  ).id;
  const { number } = (await owner.ok('GET', `/api/bookings/${booking}`)).booking;

  // The agent takes the money at the counter.
  const paid = await agentPhone.req('POST', '/api/vouchers', {
    type: 'receipt', date: today(), moneyAccountId: cash, amount: m(100), partyId: customer, bookingId: booking,
  });
  assert.equal(paid.status, 201);
  await app.notifier.settle();

  assert.equal(apple.received.length, 2, 'the owner and the accountant, not the agent who took it');
  const toOwner = apple.received.find((r) => r.path.endsWith(tokenA))!;
  const toAccountant = apple.received.find((r) => r.path.endsWith(tokenB))!;
  assert.equal(toOwner.path, `/3/device/${tokenA}`);
  assert.equal(toOwner.body.aps.alert.title, 'Customer paid');
  assert.equal(toOwner.body.aps.alert.body, `Hawre paid $100.00 · B-${number}`);
  assert.equal(toOwner.body.bookingId, booking, 'tapping it opens the booking');
  assert.equal(toOwner.body.aps['thread-id'], 'payments');
  assert.equal(toAccountant.body.aps.alert.title, tr('Customer paid', 'ckb'));
  assert.equal(toAccountant.body.aps.alert.body, tr('{name} paid {amount} · B-{n}', 'ckb', { name: 'Hawre', amount: moneyText(m(100), 'USD', 'ckb'), n: number }));
  assert.match(toAccountant.body.aps.alert.body, /[؀-ۿ]/, 'in Kurdish');

  // Signed the way Apple asks: ES256 with the key ID, the team as issuer.
  assert.equal(toOwner.headers['apns-topic'], 'com.folioiraq.app');
  assert.equal(toOwner.headers['apns-push-type'], 'alert');
  const jwt = toOwner.headers.authorization.replace(/^bearer /, '');
  const [head, claims, sig] = jwt.split('.');
  assert.deepEqual(JSON.parse(Buffer.from(head, 'base64url').toString()), { alg: 'ES256', kid: 'KEY1234567' });
  assert.equal(JSON.parse(Buffer.from(claims, 'base64url').toString()).iss, 'TEAM123456');
  const ok = verify('sha256', Buffer.from(`${head}.${claims}`), { key: createPublicKey(privateKey), dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url'));
  assert.ok(ok, 'signature checks out with the public half of the key');

  // A refund the agent can't hand back: whoever holds the cash is told.
  apple.received.length = 0;
  apple.gone.add(tokenB); // ...and the accountant has since deleted the app
  const refund = await agentPhone.req('POST', `/api/bookings/${booking}/refunds`, { date: today(), customerAmount: m(40), supplierAmount: 0 });
  assert.equal(refund.status, 201);
  await app.notifier.settle();
  assert.equal(apple.received.length, 2);
  const refundToOwner = apple.received.find((r) => r.path.endsWith(tokenA))!;
  assert.equal(refundToOwner.body.aps.alert.title, 'Refund to hand back');
  assert.equal(refundToOwner.body.aps.alert.body, `Give Hawre back $40.00 for B-${number}.`);
  const left = sql.get<{ n: number }>(`SELECT COUNT(*) AS n FROM sessions WHERE push_token = ?`, tokenB)!;
  assert.equal(left.n, 0, 'Apple said the app is gone: stop sending to it');

  // A refund handed back on the spot needs nobody; a receipt from a supplier isn't a customer paying.
  apple.received.length = 0;
  await owner.ok('POST', `/api/bookings/${booking}/refunds`, { date: today(), customerAmount: m(10), supplierAmount: 0, payBackFrom: cash });
  await owner.ok('POST', '/api/vouchers', { type: 'receipt', date: today(), moneyAccountId: cash, amount: m(5), partyId: supplier });
  await app.notifier.settle();
  assert.equal(apple.received.length, 0);

  // Turned off, or signed out: no more.
  assert.equal((await ownerPhone.req('DELETE', '/api/me/push')).status, 200);
  await agentPhone.req('POST', '/api/vouchers', { type: 'receipt', date: today(), moneyAccountId: cash, amount: m(1), partyId: customer });
  await app.notifier.settle();
  assert.equal(apple.received.length, 0);

  // One phone, one account: the token moves to the newest sign-in.
  await ownerPhone.req('PUT', '/api/me/push', { token: tokenC, environment: 'production', language: 'en' });
  const holders = sql.all<{ user_id: number }>(`SELECT user_id FROM sessions WHERE push_token = ?`, tokenC);
  assert.equal(holders.length, 1);
});

test('without an Apple key the server sends nothing, and says so', async () => {
  const { app } = setup();
  const owner = await signup(app);
  assert.equal((await owner.get('/api/public-config')).body.push, false);
  const phone = new AppClient(app);
  await phone.signIn(owner.email, 'correct horse battery');
  const r = await phone.req('PUT', '/api/me/push', { token: tokenA, environment: 'production' });
  assert.equal(r.status, 200);
  assert.equal(r.body.sending, false);
});

test('push wording is in the Kurdish dictionary, with dinars written the Kurdish way', () => {
  assert.equal(moneyText(m(1450000), 'IQD', 'en'), '1,450,000 IQD');
  assert.equal(moneyText(m(1450000), 'IQD', 'ckb'), '⁦1,450,000⁩ دینار');
  assert.equal(moneyText(m(12.5), 'USD', 'ckb'), '⁦$12.50⁩');
  for (const key of ['Customer paid', '{name} paid {amount} · B-{n}', '{name} paid {amount}', 'Refund to hand back', 'Give {name} back {amount} for B-{n}.']) {
    assert.notEqual(tr(key, 'ckb'), key, `${key} has Kurdish`);
  }
});

test('push wording in Arabic, with dinars written the Arabic way', () => {
  assert.equal(moneyText(m(1450000), 'IQD', 'ar'), '⁦1,450,000⁩ دينار');
  assert.equal(moneyText(m(12.5), 'USD', 'ar'), '⁦$12.50⁩');
  assert.equal(tr('{name} paid {amount}', 'ar', { name: 'هاوري', amount: '$5.00' }), 'هاوري دفع $5.00');
  for (const key of ['Customer paid', '{name} paid {amount} · B-{n}', 'Refund to hand back', 'Give {name} back {amount} for B-{n}.']) {
    assert.notEqual(tr(key, 'ar'), key, `${key} has Arabic`);
  }
});

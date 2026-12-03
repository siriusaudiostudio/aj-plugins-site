import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { deliverOrder, deliveryMessage } from '../server/organizer-email.js';
import { onRequest } from '../functions/api/organizer.js';
import { onRequest as manageOrders } from '../functions/api/organizer-orders.js';
import { deliveryStatus } from '../server/organizer-recovery.js';
import { onRequest as aj2aCheckout } from '../functions/api/aj2a.js';
import { onRequestPost as storeWebhook } from '../functions/api/mercadopago.js';
import { createHmac } from 'node:crypto';

const orderId = '11111111-1111-4111-8111-111111111111';
const originalToken = 'a'.repeat(64);
const sha = async s => Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))).toString('hex');
async function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../db/organizer-orders.sql', import.meta.url), 'utf8'));
  db.exec(readFileSync(new URL('../db/organizer-email.sql', import.meta.url), 'utf8'));
  db.exec(readFileSync(new URL('../db/organizer-recovery.sql', import.meta.url), 'utf8'));
  db.prepare('INSERT INTO organizer_orders VALUES (?, ?, ?, ?, ?, ?, ?)').run(orderId, await sha(originalToken), '<Cliente>', 'buyer@example.com', '123', '1'.repeat(64), '2'.repeat(64));
  const env = {
    ORGANIZER_DB: { prepare(sql) { return { bind(...args) { return {
      async first() { return db.prepare(sql).get(...args); },
      async all() { return { results: db.prepare(sql).all(...args) }; },
      async run() { return { meta: db.prepare(sql).run(...args) }; },
    }; } }; } },
    ORGANIZER_EMAIL_ENABLED: 'true', ORGANIZER_DELIVERY_KEY: '3'.repeat(64),
    ORGANIZER_EMAIL_FROM: 'sender@example.com', ORGANIZER_PUBLIC_ORIGIN: 'https://example.com',
    BREVO_API_KEY: 'test-only', ORGANIZER_DELIVERY_ADMIN_TOKEN: 'admin-test-only',
    ORGANIZER_INSTALLERS: { async get() { return { body: 'installer-fixture' }; } },
    ORGANIZER_SIGNING_KEY: '{}', MP_WEBHOOK_SECRET: 'secret', MP_ACCESS_TOKEN: 'test-only', MP_COLLECTOR_ID: '7', MP_LIVE_MODE: 'false',
  };
  return { db, env };
}

test('new seller receives both products and cannot settle orders issued by the previous seller', async t => {
  const { db, env } = await fixture();
  for (const file of ['aj2a', 'aj2a-partners']) db.exec(readFileSync(new URL('../db/' + file + '.sql', import.meta.url), 'utf8'));
  const account = { token: 'APP_USR-fixture', signature: 'a'.repeat(64), collector: '1395902048' };
  Object.assign(env, { MP_STORE_ACCOUNT: JSON.stringify(account), MP_LIVE_MODE: 'true', ORGANIZER_EMAIL_ENABLED: 'false', AJ2A_SALES_RELEASE: '0.7.6-windows' });
  let preference, payment, preferenceCollector = account.collector;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.endsWith('/checkout/preferences')) {
      assert.equal(options.headers.Authorization, 'Bearer ' + account.token);
      preference = JSON.parse(options.body);
      return Response.json({ collector_id: preferenceCollector, init_point: 'https://www.mercadopago.com.br/checkout' });
    }
    assert.ok(url.endsWith('/payments/' + payment.id));
    assert.equal(options.headers.Authorization, 'Bearer ' + (payment.collector_id === '7' ? env.MP_ACCESS_TOKEN : account.token));
    return Response.json(payment);
  });
  const create = handler => handler({ env, request: new Request('https://example.com/?checkout', { method:'POST', headers:{ Origin:'https://example.com' }, body:JSON.stringify({ name:'Cliente', email:'buyer@example.com' }) }) });
  const notify = async (handler, secret) => {
    const digest = createHmac('sha256', secret).update('id:' + payment.id + ';request-id:test;ts:123;').digest('hex');
    return handler({ env, request:new Request('https://example.com/?webhook&data.id=' + payment.id, { method:'POST', headers:{ 'x-request-id':'test', 'x-signature':'ts=123,v1=' + digest } }) });
  };
  for (const [handler, product, price, table] of [[aj2aCheckout, 'AJ-2A', 9.9, 'aj2a_orders'], [onRequest, 'AJ-Organizer-Pro', 19.9, 'organizer_orders']]) {
    const created = await create(handler);
    assert.equal(created.status, 201);
    const { orderId: newId } = await created.json();
    assert.equal(preference.external_reference, product + ':' + newId);
    assert.equal(preference.notification_url, 'https://ajplugins.com.br/api/mercadopago');
    assert.equal(preference.items[0].unit_price, price);
    payment = { id:456, collector_id:account.collector, live_mode:true, payment_method_id:'pix', transaction_amount:price, currency_id:'BRL', status:'approved', external_reference:product + ':' + orderId };
    assert.equal((await (await notify(storeWebhook, account.signature)).json()).accepted, false);
    assert.equal((await notify(storeWebhook, env.MP_WEBHOOK_SECRET)).status, 401);
    payment.external_reference = preference.external_reference;
    assert.equal((await (await notify(storeWebhook, account.signature)).json()).accepted, true);
    assert.equal(db.prepare('SELECT payment_id FROM ' + table + ' WHERE id = ?').get(newId).payment_id, '456');
    payment.collector_id = '7'; payment.external_reference = newId;
    assert.equal((await (await notify(handler, env.MP_WEBHOOK_SECRET)).json()).accepted, false);
  }
  payment.external_reference = orderId; payment.status = 'refunded';
  payment.id = 123;
  assert.equal((await (await notify(onRequest, env.MP_WEBHOOK_SECRET)).json()).accepted, true);
  assert.equal(db.prepare('SELECT reason FROM organizer_access_blocks WHERE order_id = ?').get(orderId).reason, 'refunded');
  preferenceCollector = '7';
  assert.equal((await create(onRequest)).status, 502);
  env.MP_STORE_ACCOUNT = '{}';
  assert.equal((await create(aj2aCheckout)).status, 503);
});

test('AJ-2A checkout isolates payments, delivery and installer access from Organizer', async () => {
  const { db, env } = await fixture();
  db.exec(readFileSync(new URL('../db/aj2a.sql', import.meta.url), 'utf8'));
  db.exec(readFileSync(new URL('../db/aj2a-partners.sql', import.meta.url), 'utf8'));
  const installer = 'AJ-2A-0.7.8-Windows-x64.exe';
  env.ORGANIZER_INSTALLERS = {
    async head(name) { assert.equal(name, installer); return { size: 2013160 }; },
    async get(name) { assert.equal(name, installer); return { body: 'aj2a-installer-fixture' }; },
  };
  const request = (query = '', method = 'GET', body, token) => new Request('https://example.com/api/aj2a' + query, {
    method, headers: { Origin: 'https://example.com', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const context = request => ({ env, request, waitUntil: promise => work.push(promise) });
  const priorFetch = globalThis.fetch;
  const work = [], emails = [];
  let preference, payment;
  globalThis.fetch = async (url, options) => {
    if (url.endsWith('/checkout/preferences')) {
      preference = JSON.parse(options.body);
      return Response.json({ sandbox_init_point: 'https://sandbox.mercadopago.com.br/test-aj2a' });
    }
    if (url.includes('/v1/payments/')) return Response.json(payment);
    if (url.includes('/statistics/events')) return Response.json({ events: [{ event: 'delivered' }] });
    assert.equal(url, 'https://api.brevo.com/v3/smtp/email');
    emails.push(JSON.parse(options.body));
    return Response.json({ messageId: 'aj2a-email' }, { status: 201 });
  };
  try {
    assert.equal((await aj2aCheckout(context(request('?checkout', 'POST', { name: 'Cliente', email: 'buyer@example.com' })))).status, 503);
    env.AJ2A_SALES_RELEASE = '0.7.6-windows';
    const algorithm = { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' };
    const signingPair = await crypto.subtle.generateKey(algorithm, true, ['sign', 'verify']);
    env.ORGANIZER_SIGNING_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', signingPair.privateKey));
    const created = await aj2aCheckout(context(request('?checkout', 'POST', { name: 'Antônio Marcos', email: 'buyer@example.com' })));
    assert.equal(created.status, 201);
    const { token } = await created.json();
    assert.equal(preference.items[0].unit_price, 9.9);
    assert.equal(preference.items[0].id, 'AJ-2A');
    assert.equal(preference.notification_url, 'https://example.com/api/aj2a?webhook');
    assert.equal(preference.back_urls.success, 'https://example.com/meu-pedido/aj-2a/?pedido=' + preference.external_reference);
    assert.equal(preference.auto_return, 'approved');
    const receipt = () => aj2aCheckout(context(request('?receipt', 'GET', null, token)));
    const pending = await receipt();
    assert.equal(pending.status, 202);
    assert.deepEqual(await pending.json(), { state:'pending', orderId:preference.external_reference });
    assert.equal((await aj2aCheckout(context(request('', 'GET', null, originalToken)))).status, 403);
    assert.equal((await aj2aCheckout(context(request('', 'GET', null, token)))).status, 403);
    payment = { id: 456, collector_id: 7, live_mode: false, payment_method_id: 'pix', payment_type_id: 'bank_transfer',
      currency_id: 'BRL', transaction_amount: 9.9, external_reference: preference.external_reference, status: 'pending' };
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode('secret'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const digest = Buffer.from(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode('id:456;request-id:test;ts:123;'))).toString('hex');
    const webhook = () => new Request('https://example.com/api/aj2a?webhook&data.id=456', {
      method: 'POST', headers: { 'x-request-id': 'test', 'x-signature': 'ts=123,v1=' + digest },
    });
    assert.equal((await aj2aCheckout(context(webhook()))).status, 200);
    assert.equal(emails.length, 0);
    payment.status = 'approved'; payment.transaction_amount = 19.9;
    assert.equal((await (await aj2aCheckout(context(webhook()))).json()).accepted, false);
    payment.transaction_amount = 9.9;
    assert.equal((await (await aj2aCheckout(context(webhook()))).json()).accepted, true);
    assert.deepEqual(await (await receipt()).json(), { state:'approved', orderId:preference.external_reference, courtesy:false });
    assert.equal(emails.length, 1);
    assert.ok(emails[0].textContent.includes('/meu-pedido/aj-2a/#pedido='));
    assert.ok(emails[0].textContent.includes('Código de ativação:'));
    assert.ok(emails[0].textContent.includes('Ativar AJ-2A'));
    const download = await aj2aCheckout(context(request('', 'GET', null, token)));
    assert.equal(await download.text(), 'aj2a-installer-fixture');
    assert.ok(download.headers.get('Content-Disposition').includes(installer));
    await Promise.all(work);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM aj2a_metric_events WHERE kind = ?').get('download').n, 1);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM organizer_orders').get().n, 1);
    assert.equal((await onRequest({ env, request: new Request('https://example.com/api/organizer?status', { headers: { Authorization: 'Bearer ' + token } }) })).status, 403);
    const activate = machine => aj2aCheckout(context(request('', 'POST', { machine }, token)));
    for (const device of ['1', '2', '1']) {
      const machine = device.repeat(64);
      const issued = await activate(machine);
      assert.equal(issued.status, 200);
      const [header, payload, signature] = (await issued.text()).trimEnd().split('\n');
      assert.equal(header, 'AJSIGNED1');
      const bytes = Buffer.from(payload, 'base64');
      assert.ok(await crypto.subtle.verify(algorithm, signingPair.publicKey, Buffer.from(signature, 'base64'), bytes));
      const fields = bytes.toString().split('\n');
      assert.equal(fields[1], 'AJ-2A');
      assert.equal(fields[3], 'permanent');
      assert.equal(fields[4], machine);
      assert.equal(Buffer.from(fields[5], 'base64').toString('utf8'), 'Antônio Marcos');
      assert.equal(Buffer.from(fields[6], 'base64').toString('utf8'), 'buyer@example.com');
    }
    assert.equal((await activate('3'.repeat(64))).status, 409);
    payment.status = 'refunded';
    assert.equal((await aj2aCheckout(context(webhook()))).status, 200);
    assert.equal((await aj2aCheckout(context(request('', 'GET', null, token)))).status, 403);
  } finally { globalThis.fetch = priorFetch; db.close(); }
});

test('paid delivery, encrypted credential, retries and access controls', async () => {
  const { db, env } = await fixture();
  const priorFetch = globalThis.fetch;
  const sent = [];
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'https://api.brevo.com/v3/smtp/email');
    sent.push(JSON.parse(options.body));
    return Response.json({ messageId: 'test-message' }, { status: 201 });
  };
  try {
    assert.equal((await deliverOrder(env, orderId)).state, 'sent');
    assert.equal(sent[0].to[0].email, 'buyer@example.com');
    assert.ok(sent[0].htmlContent.includes('&lt;Cliente&gt;'));
    const token = sent[0].textContent.match(/Código de ativação:\n([a-f0-9]{64})/)[1];
    assert.ok(sent[0].textContent.includes('#pedido=' + token));
    const stored = db.prepare('SELECT * FROM organizer_delivery').get();
    assert.equal(stored.access_hash, await sha(token));
    assert.ok(!stored.token_box.includes(token));
    await deliverOrder(env, orderId);
    assert.equal(sent.length, 1, 'duplicate webhook does not resend');
    for (const access of [token, originalToken]) {
      assert.equal((await onRequest({ env, request: new Request('https://example.com/api/organizer?status', { headers: { Authorization: 'Bearer ' + access } }) })).status, 200);
      assert.equal((await onRequest({ env, request: new Request('https://example.com/api/organizer', { method: 'POST', headers: { Authorization: 'Bearer ' + access }, body: JSON.stringify({ machine: '4'.repeat(64) }) }) })).status, 409);
    }
    assert.equal(db.prepare('SELECT machine FROM organizer_orders').get().machine, '1'.repeat(64));
    db.exec('UPDATE organizer_orders SET payment_id = NULL');
    assert.equal((await deliverOrder(env, orderId)).state, 'unpaid');
    assert.equal((await onRequest({ env, request: new Request('https://example.com/api/organizer?status', { headers: { Authorization: 'Bearer ' + token } }) })).status, 403);
    assert.equal((await onRequest({ env, request: new Request('https://example.com/api/organizer?delivery', { method: 'POST', body: JSON.stringify({ orderId }) }) })).status, 401);
  } finally { globalThis.fetch = priorFetch; db.close(); }
});

test('admin searches by email or order and resends existing access only to the buyer', async () => {
  const { db, env } = await fixture();
  db.exec(readFileSync(new URL('../db/organizer-metrics.sql', import.meta.url), 'utf8'));
  env.FEEDBACK_ADMIN_TOKEN = 'admin-test-credential'.repeat(2);
  const admin = (action, query, token = env.FEEDBACK_ADMIN_TOKEN, origin = 'https://example.com') => manageOrders({
    env, request: new Request('https://example.com/api/organizer-orders', {
      method: 'POST', headers: { Authorization: 'Bearer ' + token, Origin: origin },
      body: JSON.stringify({ action, query, email: 'other@example.com' }),
    }),
  });
  const priorFetch = globalThis.fetch;
  const sent = [];
  globalThis.fetch = async (url, options) => {
    if (url.includes('/statistics/events')) return Response.json({ events: [{ event: 'delivered' }] });
    sent.push(JSON.parse(options.body));
    return Response.json({ messageId: 'message-' + sent.length }, { status: 201 });
  };
  try {
    await deliverOrder(env, orderId);
    await onRequest({ env, request: new Request('https://example.com/api/organizer', { headers: { Authorization: 'Bearer ' + originalToken } }) });
    assert.equal((await admin('search', orderId, 'wrong')).status, 401);
    assert.equal((await admin('resend', orderId, env.FEEDBACK_ADMIN_TOKEN, 'https://other.example.com')).status, 403);
    for (const query of [orderId, ' BUYER@EXAMPLE.COM ']) {
      const { orders } = await (await admin('search', query)).json();
      assert.deepEqual(orders, [{ id: orderId, email: 'buyer@example.com', payment: 'approved', emailStatus: 'accepted',
        emailSentAt: db.prepare('SELECT sent_at FROM organizer_delivery').get().sent_at, activations: 2, downloads: 1 }]);
    }
    assert.equal((await (await admin('email', orderId)).json()).order.emailStatus, 'delivered');
    assert.equal((await admin('resend', orderId)).status, 429);
    db.exec("UPDATE organizer_delivery SET sent_at = '2020-01-01T00:00:00Z'");
    assert.equal((await admin('resend', orderId)).status, 200);
    assert.equal(sent.length, 2);
    assert.deepEqual(sent[1].to, sent[0].to);
    assert.equal(sent[1].textContent, sent[0].textContent);
    assert.deepEqual({ ...db.prepare('SELECT machine, second_machine FROM organizer_orders').get() },
      { machine: '1'.repeat(64), second_machine: '2'.repeat(64) });
    db.prepare("INSERT INTO organizer_access_blocks VALUES (?, 'refunded', '2020-01-01T00:00:00Z')").run(orderId);
    assert.equal((await (await admin('search', orderId)).json()).orders[0].payment, 'refunded');
    assert.equal((await admin('resend', orderId)).status, 409);
    assert.equal(sent.length, 2);
  } finally { globalThis.fetch = priorFetch; db.close(); }
});

test('provider failure leaves retryable state and does not revoke payment', async () => {
  const { db, env } = await fixture();
  const priorFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response('', { status: 503 });
    await assert.rejects(deliverOrder(env, orderId), /provider_http_503/);
    assert.equal(db.prepare('SELECT state FROM organizer_delivery').get().state, 'pending');
    assert.equal(db.prepare('SELECT payment_id FROM organizer_orders').get().payment_id, '123');
    globalThis.fetch = async () => Response.json({ messageId: 'retry-success' }, { status: 201 });
    assert.equal((await deliverOrder(env, orderId)).state, 'sent');
    assert.equal(db.prepare('SELECT attempts FROM organizer_delivery').get().attempts, 2);
  } finally { globalThis.fetch = priorFetch; db.close(); }
});

test('signed webhook: pending sends nothing, approved sends, invalid signature rejected', async () => {
  const { db, env } = await fixture();
  db.exec('UPDATE organizer_orders SET payment_id = NULL');
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode('secret'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const digest = Buffer.from(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode('id:123;request-id:test;ts:123;'))).toString('hex');
  const request = () => new Request('https://example.com/api/organizer?webhook&data.id=123', { method: 'POST', headers: { 'x-request-id': 'test', 'x-signature': 'ts=123,v1=' + digest } });
  const priorFetch = globalThis.fetch;
  let status = 'pending', emails = 0;
  globalThis.fetch = async url => {
    if (url.includes('mercadopago')) return Response.json({ id: 123, collector_id: 7, live_mode: false, status, payment_method_id: 'pix', currency_id: 'BRL', transaction_amount: 19.90, external_reference: orderId });
    emails++; return Response.json({ messageId: 'webhook-message' }, { status: 201 });
  };
  try {
    assert.equal((await onRequest({ env, request: request() })).status, 200);
    assert.equal(emails, 0);
    status = 'approved';
    assert.equal((await onRequest({ env, request: request() })).status, 200);
    assert.equal(emails, 1);
    await onRequest({ env, request: request() });
    assert.equal(emails, 1);
    status = 'refunded';
    await onRequest({ env, request: request() });
    assert.equal((await onRequest({ env, request: new Request('https://example.com/api/organizer?status', { headers: { Authorization: 'Bearer ' + originalToken } }) })).status, 403);
    assert.equal((await deliverOrder(env, orderId, { resend: true })).state, 'unpaid');
    assert.equal(db.prepare('SELECT machine FROM organizer_orders').get().machine, '1'.repeat(64));
    assert.equal((await onRequest({ env, request: new Request('https://example.com/api/organizer?webhook&data.id=123', { method: 'POST' }) })).status, 401);
  } finally { globalThis.fetch = priorFetch; db.close(); }
});

test('email template never embeds executable or machine-specific fake license', () => {
  const message = deliveryMessage({ id: orderId, buyer_name: 'Cliente', buyer_email: 'buyer@example.com' }, originalToken, 'https://example.com');
  assert.ok(message.textContent.includes('até dois computadores'));
  assert.ok(message.textContent.includes('arquivo de licença é gerado para cada computador'));
  const privateLink = 'https://example.com/meu-pedido/organizador-pro/#pedido=' + originalToken;
  assert.ok(message.textContent.includes(privateLink));
  assert.ok(message.htmlContent.includes('href="' + privateLink + '"'));
  assert.ok(message.htmlContent.includes('Baixar AJ VS Organizer Pro'));
  assert.ok(message.htmlContent.includes('Acessar com código'));
});

test('recovery sends only to stored buyer, keeps credential and two-PC limit, throttles repeats', async () => {
  const { db, env } = await fixture();
  const oldFetch = globalThis.fetch;
  const sent = [];
  globalThis.fetch = async (_url, options) => { sent.push(JSON.parse(options.body)); return Response.json({ messageId: 'recovery-' + sent.length }, { status: 201 }); };
  const pending = [];
  const request = (email, origin = 'https://example.com') => onRequest({ env, waitUntil: p => pending.push(p), request: new Request('https://example.com/api/organizer?recover', {
    method: 'POST', headers: { Origin: origin, 'CF-Connecting-IP': '192.0.2.1' }, body: JSON.stringify({ email, recipient: 'attacker@example.com' }),
  }) });
  try {
    await deliverOrder(env, orderId);
    const before = db.prepare('SELECT * FROM organizer_delivery').get();
    db.exec("UPDATE organizer_delivery SET sent_at = '2020-01-01T00:00:00.000Z'");
    const response = await request('BUYER@example.com');
    assert.equal(response.status, 202);
    const generic = await response.text();
    await Promise.all(pending);
    assert.equal(sent.length, 2);
    assert.equal(sent[1].to[0].email, 'buyer@example.com');
    assert.equal(sent[0].textContent, sent[1].textContent);
    assert.equal(db.prepare('SELECT access_hash FROM organizer_delivery').get().access_hash, before.access_hash);
    assert.equal(db.prepare('SELECT second_machine FROM organizer_orders').get().second_machine, '2'.repeat(64));
    assert.equal(await (await request('missing@example.com')).text(), generic);
    await request('buyer@example.com'); await Promise.all(pending);
    assert.equal(sent.length, 2);
    assert.equal((await request('buyer@example.com', 'https://evil.example')).status, 403);
  } finally { globalThis.fetch = oldFetch; db.close(); }
});

test('provider acceptance is not delivery; delivered and blocked have distinct states', async () => {
  const { db, env } = await fixture();
  const oldFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => Response.json({ messageId: 'status-message' }, { status: 201 });
    await deliverOrder(env, orderId);
    for (const [event, expected] of [['requests', 'accepted'], ['delivered', 'delivered'], ['hardBounces', 'blocked'], ['deferred', 'deferred']]) {
      db.exec('DELETE FROM organizer_email_status');
      globalThis.fetch = async () => Response.json({ events: [{ event }] });
      assert.equal(await deliveryStatus(env, orderId), expected);
    }
  } finally { globalThis.fetch = oldFetch; db.close(); }
});

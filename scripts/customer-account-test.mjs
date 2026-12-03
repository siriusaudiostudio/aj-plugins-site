import { onRequest as grantPartner } from '../functions/api/aj2a-partners.js';
import { onRequest as aj2a } from '../functions/api/aj2a.js';
import { onRequest as checkSeat } from '../functions/api/aj2a-seat.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { onRequest } from '../functions/api/account.js';
import { onRequest as activate } from '../functions/api/organizer.js';

function fixture() {
  const db = new DatabaseSync(':memory:');
  for (const name of ['organizer-orders','organizer-email','organizer-recovery','organizer-metrics','aj2a','aj2a-partners','customer-account']) {
    db.exec(readFileSync(new URL('../db/' + name + '.sql', import.meta.url), 'utf8'));
  }
  const wrap = (sql, args = []) => ({
    bind: (...values) => wrap(sql, values),
    first: () => db.prepare(sql).get(...args),
    run: () => ({ meta: db.prepare(sql).run(...args) }),
    all: () => ({ results: db.prepare(sql).all(...args) }),
  });
  const env = { ORGANIZER_DB: { prepare: wrap, batch: statements => statements.map(s => s.run()) },
    ORGANIZER_INSTALLERS: { get: name => ({ body: 'installer:' + name }) },
    ORGANIZER_EMAIL_ENABLED: 'true', BREVO_API_KEY: 'test', ORGANIZER_EMAIL_FROM: 'sender@example.com',
    ORGANIZER_DELIVERY_KEY: '1'.repeat(64), ORGANIZER_PUBLIC_ORIGIN: 'https://example.com',
    MP_ACCESS_TOKEN: 'test', MP_COLLECTOR_ID: 'test', MP_WEBHOOK_SECRET: 'test', ORGANIZER_SIGNING_KEY: '{}' };
  const origin = env.ORGANIZER_PUBLIC_ORIGIN;
  const request = (body, cookie = '', query = '', source = origin) => onRequest({ env,
    request: new Request(origin + '/api/account' + query, { method: body ? 'POST' : 'GET',
      headers: { Origin: source, Cookie: cookie }, ...(body && { body: JSON.stringify(body) }) }) });
  return { db, env, request };
}

async function enter(t, ctx, email) {
  const messages = [];
  const mock = t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, 'https://api.brevo.com/v3/smtp/email');
    messages.push(JSON.parse(init.body));
    return Response.json({ messageId: 'local' });
  });
  try { assert.equal((await ctx.request({ action: 'login', email })).status, 202); }
  finally { mock.mock.restore(); }
  assert.equal(messages[0].to[0].email, email.trim().toLowerCase());
  const token = messages[0].textContent.match(/#entrar=([a-f0-9]{64})/)[1];
  const login = await ctx.request({ action: 'redeem', token });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('Set-Cookie');
  for (const flag of ['HttpOnly', 'Secure', 'Path=/', 'SameSite=Lax']) assert.ok(cookie.includes(flag));
  return { cookie: cookie.split(';')[0], token };
}

test('Single-use email login, throttling, expiry, same-origin mutations and logout', async t => {
  const ctx = fixture();
  assert.equal((await ctx.request()).status, 401);
  assert.equal((await ctx.request({ action: 'login', email: 'a@example.com' }, '', '', 'https://wrong.example')).status, 403);
  const { cookie, token } = await enter(t, ctx, 'A@example.com');
  assert.equal((await ctx.request({ action: 'redeem', token })).status, 410);
  assert.equal((await ctx.request({ action: 'login', email: 'a@example.com' })).status, 429);
  assert.deepEqual(await (await ctx.request(null, cookie)).json(), { email: 'a@example.com', licenses: [] });
  const hash = value => crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)).then(v => Buffer.from(v).toString('hex'));
  ctx.db.prepare('INSERT INTO customer_logins VALUES (?,?,?)').run(await hash(token), 'a@example.com', Date.now() - 1);
  assert.equal((await ctx.request({ action: 'redeem', token })).status, 410);
  const second = await enter(t, ctx, 'b@example.com');
  ctx.db.prepare('UPDATE customer_sessions SET expires=0 WHERE email=?').run('b@example.com');
  assert.equal((await ctx.request(null, second.cookie)).status, 401);
  assert.equal((await ctx.request({ action: 'logout' }, cookie)).status, 200);
  assert.equal((await ctx.request(null, cookie)).status, 401);
});

test('Library, download and activation code belong to this buyer and approved license', async t => {
  const ctx = fixture();
  const { db, request } = ctx;
  for (const [table, id, email, paid] of [
    ['organizer', 'first', 'Client@Example.com', 'sale1'], ['aj2a', 'second', 'client@example.com', 'sale2'],
    ['organizer', 'other', 'b@example.com', 'sale3'], ['organizer', 'refunded', 'client@example.com', 'sale4'],
    ['aj2a', 'pending', 'client@example.com', null],
  ]) db.prepare('INSERT INTO ' + table + '_orders VALUES (?,?,?,?,?,?,?)').run(id, id, 'Teste', email, paid, 'a'.repeat(64), 'b'.repeat(64));
  db.prepare('INSERT INTO organizer_access_blocks VALUES (?,?,?)').run('refunded', 'refunded', new Date().toISOString());
  const { cookie } = await enter(t, ctx, 'client@example.com');
  const { licenses } = await (await request(null, cookie)).json();
  assert.deepEqual(licenses.map(l => l.order), ['first','second']);
  const product = 'organizador-pro';
  const [device1, device2] = licenses[0].devices;
  assert.equal(device1.reference, 'AAAAAAAA');
  for (const order of ['other','refunded']) {
    assert.equal((await request({ action: 'access', product, order }, cookie)).status, 404);
    assert.equal((await request({ action: 'deactivate', product, order, device: device1.id }, cookie)).status, 404);
    assert.equal((await request(null, cookie, '?download&product=' + product + '&order=' + order)).status, 404);
  }
  assert.equal((await request(null, '', '?download&product=aj-2a&order=second')).status, 401);
  const installer = await request(null, cookie, '?download&product=aj-2a&order=second');
  assert.match(await installer.text(), /AJ-2A.*exe/);
  assert.equal(db.prepare("SELECT count(*) AS n FROM aj2a_metric_events WHERE kind='download'").get().n, 1);
  const access = { action: 'access', product, order: 'first' };
  const { code } = await (await request(access, cookie)).json();
  assert.match(code, /^[a-f0-9]{64}$/);
  assert.deepEqual(await (await request(access, cookie)).json(), { code });
  const native = machine => activate({ env: ctx.env, request: new Request('https://example.com/api/organizer',
    { method: 'POST', headers: { Authorization: 'Bearer ' + code }, body: JSON.stringify({ machine }) }) });
  const keys = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1,0,1]), hash: 'SHA-256' }, true, ['sign','verify']);
  ctx.env.ORGANIZER_SIGNING_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', keys.privateKey));
  assert.equal((await native('c'.repeat(64))).status, 409);
  const release = { action: 'deactivate', order: 'first', product, device: device1.id };
  assert.equal((await request({ ...release, device: licenses[1].devices[0].id }, cookie)).status, 409);
  assert.equal((await request(release, cookie)).status, 200);
  assert.equal((await request(release, cookie)).status, 409);
  assert.equal((await native('b'.repeat(64))).status, 200);
  assert.equal((await native('c'.repeat(64))).status, 200);
  assert.equal((await native('d'.repeat(64))).status, 409);
  const updated = await (await request(null, cookie)).json();
  assert.equal(updated.licenses[0].devices[0].id, device2.id);
  const last = updated.licenses[0].devices[1].id;
  assert.equal((await request({ ...release, device: last }, cookie)).status, 200);
  assert.equal(db.prepare('SELECT machine FROM organizer_orders WHERE id=?').get('first').machine, 'b'.repeat(64));
});

test('Partner grant delivers a named two-seat AJ-2A license, synchronizes to account, and creates no sale', async t => {
  const ctx = fixture(), {env, db} = ctx;
  const origin = env.ORGANIZER_PUBLIC_ORIGIN;
  env.FEEDBACK_ADMIN_TOKEN = 'z'.repeat(48);
  env.AJ2A_SALES_RELEASE = '0.7.6-windows';
  const keys = await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5', modulusLength:2048, publicExponent:new Uint8Array([1,0,1]), hash:'SHA-256'},true,['sign','verify']);
  env.ORGANIZER_SIGNING_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk',keys.privateKey));
  const issue = (name, token = env.FEEDBACK_ADMIN_TOKEN, source = origin) => grantPartner({env,request:new Request(origin+'/api/aj2a-partners',{method:'POST',
    headers:{Authorization:'Bearer '+token, Origin:source},body:JSON.stringify({name,email:'Partner@example.com'})})});
  const name = 'Antônio Parceiro';
  assert.equal((await issue(name,'bad')).status,401);
  assert.equal((await issue(name,env.FEEDBACK_ADMIN_TOKEN,'https://other.test')).status,403);
  assert.equal((await issue(' ')).status,400);
  const messages = [];
  const mail = t.mock.method(globalThis,'fetch', async (url,init) => {
    assert.equal(url,'https://api.brevo.com/v3/smtp/email');
    messages.push(JSON.parse(init.body));
    return Response.json({messageId:'fixture'});
  });
  const {order,created,state} = await (await issue(name)).json();
  assert.equal(created,true); assert.equal(state,'sent');
  assert.equal((await (await issue(name)).json()).state,'cooldown');
  assert.equal((await issue('Outra pessoa')).status,409);
  assert.equal(messages.length,1); mail.mock.restore();
  assert.equal(messages[0].to[0].email,'partner@example.com');
  assert.match(messages[0].textContent,/cortesia|parceiro/i);
  assert.doesNotMatch(messages[0].textContent,/pagamento.*aprovado/i);
  const code = messages[0].textContent.match(/Código de ativação: ([0-9a-f]{64})/)[1];
  const {cookie} = await enter(t,ctx,'partner@example.com');
  const lib = await (await ctx.request(null,cookie)).json();
  assert.deepEqual(lib.licenses.map(x=>[x.product,x.courtesy,x.order]),[['aj-2a',true,order]]);
  assert.match(await (await ctx.request(null,cookie,'?download&product=aj-2a&order='+order)).text(),/AJ-2A/);
  const activatePC = machine => aj2a({env,request:new Request(origin+'/api/aj2a',{method:'POST',headers:{Authorization:'Bearer '+code},body:JSON.stringify({machine})})});
  const first = await activatePC('1'.repeat(64)); assert.equal(first.status,200);
  const license = await first.text();
  const payload = Buffer.from(license.split('\n')[1],'base64').toString().split('\n');
  assert.equal(Buffer.from(payload[5],'base64').toString(),name);
  assert.equal(Buffer.from(payload[6],'base64').toString(),'partner@example.com');
  const seat = () => checkSeat({env,request:new Request(origin+'/api/aj2a-seat',{method:'POST',headers:{'Content-Type':'application/octet-stream','Content-Length':String(Buffer.byteLength(license))},body:license})});
  assert.match(await (await seat()).text(),/^AJSEAT1 active/);
  assert.equal((await activatePC('2'.repeat(64))).status,200);
  assert.equal((await activatePC('3'.repeat(64))).status,409);
  const devices = (await (await ctx.request(null,cookie)).json()).licenses[0].devices;
  assert.equal((await ctx.request({action:'deactivate',product:'aj-2a',order,device:devices[0].id},cookie)).status,200);
  assert.match(await (await seat()).text(),/^AJSEAT1 released/);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM aj2a_metric_events WHERE kind='sale'").get().n,0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM aj2a_orders').get().n,1);
  assert.equal(db.prepare('SELECT payment_id FROM aj2a_orders').get().payment_id,null);
});

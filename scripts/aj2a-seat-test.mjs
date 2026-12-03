import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest } from '../functions/api/aj2a-seat.js';

test('AJ-2A startup checks its own signed seat without allocating one', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE aj2a_orders (id TEXT, payment_id TEXT, machine TEXT, second_machine TEXT); CREATE TABLE aj2a_access_blocks (order_id TEXT); CREATE TABLE aj2a_partner_grants (order_id TEXT)');
  const order = crypto.randomUUID(), machine = 'a'.repeat(64);
  db.prepare('INSERT INTO aj2a_orders VALUES (?,?,?,?)').run(order,'paid',null,machine);
  const keys = await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5', modulusLength:2048, publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
  const env = { ORGANIZER_SIGNING_KEY:JSON.stringify(await crypto.subtle.exportKey('jwk',keys.privateKey)), ORGANIZER_DB:{prepare:sql=>({bind:id=>({first:()=>db.prepare(sql).get(id)})})} };
  async function make(id = order, product = 'AJ-2A') {
    const body = Buffer.from(['AJLICENSE1',product,id,'permanent',machine,'bmFtZQ==','ZW1haWw=',new Date().toISOString(),''].join('\n'));
    const signed = await crypto.subtle.sign('RSASSA-PKCS1-v1_5',keys.privateKey,body);
    return 'AJSIGNED1\n'+body.toString('base64')+'\n'+Buffer.from(signed).toString('base64')+'\n';
  }
  const check = raw => onRequest({env, request:new Request('https://example.test/api/aj2a-seat',{method:'POST',body:raw,headers:{'Content-Type':'application/octet-stream','Content-Length':String(Buffer.byteLength(raw))}})});
  const raw = await make();
  const fingerprint = Buffer.from(await crypto.subtle.digest('SHA-256',Buffer.from(raw))).toString('hex');
  assert.equal(await (await check(raw)).text(),'AJSEAT1 active '+fingerprint);
  db.exec('UPDATE aj2a_orders SET second_machine=NULL');
  assert.equal(await (await check(raw)).text(),'AJSEAT1 released '+fingerprint);
  assert.equal(db.prepare('SELECT second_machine FROM aj2a_orders').get().second_machine,null);
  assert.equal((await check(await make(crypto.randomUUID()))).status,404);
  assert.equal((await check(await make(order,'AJ-Organizer-Pro'))).status,403);
  assert.equal((await check(raw.replace(/\n([^\n])([^\n]+)\n$/, (_,c,rest)=>'\n'+(c==='X'?'Y':'X')+rest+'\n'))).status,403);
  db.prepare('UPDATE aj2a_orders SET machine=?').run(machine);
  db.prepare('INSERT INTO aj2a_access_blocks VALUES (?)').run(order);
  assert.equal(await (await check(raw)).text(),'AJSEAT1 released '+fingerprint);
});

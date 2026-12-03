import { aj2aProduct, hasEntitlement } from '../../server/paid-products.js';
// Read-only startup check. Only a signed AJ-2A license can query its own seat.
const headers = { 'Cache-Control': 'private, no-store', 'Content-Type': 'text/plain' };
const reply = (status, body = '') => new Response(body, { status, headers });
const decode = value => Uint8Array.from(atob(value), c => c.charCodeAt(0));
export async function onRequest({ request, env }) {
  if (request.method !== 'POST') return reply(405);
  if (request.headers.get('Content-Type') !== 'application/octet-stream') return reply(415);
  const length = Number(request.headers.get('Content-Length'));
  if (!length || length > 8192) return reply(413);
  try {
    const raw = await request.arrayBuffer();
    if (raw.byteLength > 8192) return reply(413);
    const [header, body, signature] = new TextDecoder().decode(raw).trimEnd().split(/\r?\n/);
    if (header !== 'AJSIGNED1' || !body || !signature) return reply(403);
    let data, sig;
    try { data = decode(body); sig = decode(signature); } catch { return reply(403); }
    const [format, product, order, term, machine] = new TextDecoder().decode(data).split('\n');
    if (format !== 'AJLICENSE1' || product !== 'AJ-2A' || term !== 'permanent' ||
        !/^[a-f0-9-]{36}$/i.test(order) || !/^[a-f0-9]{64}$/.test(machine)) return reply(403);
    const { n, e } = JSON.parse(env.ORGANIZER_SIGNING_KEY);
    const key = await crypto.subtle.importKey('jwk', { kty: 'RSA', n, e }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    if (!await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, sig, data)) return reply(403);
    const row = await env.ORGANIZER_DB.prepare('SELECT machine, second_machine, EXISTS(SELECT 1 FROM aj2a_access_blocks WHERE order_id = aj2a_orders.id) AS blocked FROM aj2a_orders WHERE id = ? AND ' + hasEntitlement({ PAID_PRODUCT: aj2aProduct }, 'aj2a_orders')).bind(order).first();
    // Personally issued offline licenses may have no sale in this database.
    if (!row) return reply(404);
    const active = !row.blocked && (row.machine === machine || row.second_machine === machine);
    const fingerprint = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', raw)), b => b.toString(16).padStart(2,'0')).join('');
    return reply(200, 'AJSEAT1 ' + (active ? 'active ' : 'released ') + fingerprint);
  } catch { return reply(503); }
}

import { downloadInstaller } from '../../server/paid-download.js';
import { deliverOrder, emailEnabled } from '../../server/organizer-email.js';
import { recoverOrder, deliveryStatus } from '../../server/organizer-recovery.js';
import { aj2aEnvironment, aj2aProduct, hasEntitlement, organizerProduct, paidProduct } from '../../server/paid-products.js';

const encoder = new TextEncoder();
const headers = { 'Cache-Control': 'no-store' };
const json = (status, body) => Response.json(body, { status, headers });
const hex = bytes => Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
const base64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const tokenHash = async token => hex(await crypto.subtle.digest('SHA-256', encoder.encode(token)));
// Existing orders use UUIDv4. UUIDv8 reserves a distinct order namespace for the new seller.
const storeOrderId = /^[a-f0-9]{8}-[a-f0-9]{4}-8[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
function storeAccount(env) {
  try {
    const account = JSON.parse(env.MP_STORE_ACCOUNT);
    if (account.collector === '1395902048' && account.token?.startsWith('APP_USR-') && /^[A-Za-z0-9_-]{64}$/.test(account.signature)) return account;
  } catch { /* A partial production configuration must not route sales to another account. */ }
  return null;
}

async function createOrder(request, url, env) {
  const product = paidProduct(env);
  if (request.headers.get('Origin') !== url.origin) return json(403, { error: 'Origem inválida.' });
  const body = await request.json().catch(() => null);
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const email = typeof body?.email === 'string' ? body.email.trim() : '';
  if (!name || name.length > 100 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json(400, { error: 'Informe nome e e-mail válidos.' });
  }
  const publicStore = ['ajplugins.com.br', 'www.ajplugins.com.br', 'ajplugins.pages.dev'].includes(url.hostname);
  const useStore = env.MP_LIVE_MODE === 'true' && (publicStore || env.MP_STORE_ACCOUNT !== undefined);
  const account = useStore ? storeAccount(env) : null;
  if (useStore && !account) return json(503, { error: 'Configuração do vendedor indisponível.' });
  const uuid = crypto.randomUUID();
  const id = account ? uuid.slice(0, 14) + '8' + uuid.slice(15) : uuid;
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const returnUrl = url.origin + '/meu-pedido/' + product.slug + '/?pedido=' + id;
  const file = await env.ORGANIZER_INSTALLERS.head?.(product.installer);
  if (file === null) return json(503, { error: 'Instalador temporariamente indisponível.' });
  const response = await fetch('https://api.mercadopago.com/checkout/preferences', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + (account?.token ?? env.MP_ACCESS_TOKEN), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      external_reference: account ? product.id + ':' + id : id,
      items: [{ id: product.id, title: product.name + ' — licença vitalícia', quantity: 1, currency_id: 'BRL', unit_price: product.price }],
      payer: { name, email },
      ...(url.protocol === 'https:' && { auto_return: 'approved' }),
      back_urls: { success: returnUrl, pending: returnUrl, failure: returnUrl },
      notification_url: account ? 'https://ajplugins.com.br/api/mercadopago' : url.origin + product.api + '?webhook',
      payment_methods: { installments: 1, excluded_payment_types: ['ticket', 'atm', 'prepaid_card', 'digital_currency', 'consumer_credits'].map(id => ({ id })) },
    }),
  });
  if (!response.ok) {
    const failure = await response.json().catch(() => null);
    const code = /^[a-z_]{1,80}$/i.test(failure?.error ?? '') ? failure.error : 'unknown';
    return json(502, { error: 'Não foi possível abrir o checkout.', providerStatus: response.status, providerCode: code });
  }
  const preference = await response.json();
  if (account && String(preference.collector_id) !== account.collector) {
    return json(502, { error: 'O Mercado Pago não confirmou a conta recebedora.' });
  }
  const checkout = URL.parse(env.MP_LIVE_MODE === 'true' ? preference.init_point : preference.sandbox_init_point);
  if (!checkout || checkout.protocol !== 'https:' || !['www.mercadopago.com.br', 'sandbox.mercadopago.com.br'].includes(checkout.hostname)) {
    return json(502, { error: 'Endereço do checkout inválido.' });
  }
  await env.ORGANIZER_DB.prepare(
    'INSERT INTO organizer_orders (id, access_hash, buyer_name, buyer_email) VALUES (?, ?, ?, ?)',
  ).bind(id, await tokenHash(token), name, email).run();
  return json(201, { checkout: checkout.href, token, orderId: id });
}

async function approve(request, url, env, account = null) {
  const id = url.searchParams.get('data.id');
  const requestId = request.headers.get('x-request-id');
  const signature = new URLSearchParams((request.headers.get('x-signature') ?? '').replaceAll(',', '&'));
  const timestamp = signature.get('ts')?.trim();
  const digest = signature.get('v1')?.trim() ?? signature.get(' v1')?.trim();
  if (!id || !/^\d+$/.test(id) || !requestId || !/^\d+$/.test(timestamp ?? '') || !/^[a-f0-9]{64}$/.test(digest ?? '')) {
    return json(401, { error: 'Notificação inválida.' });
  }
  const key = await crypto.subtle.importKey('raw', encoder.encode(account?.signature ?? env.MP_WEBHOOK_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const valid = await crypto.subtle.verify('HMAC', key, Uint8Array.from(digest.match(/../g), byte => parseInt(byte, 16)),
    encoder.encode(`id:${id};request-id:${requestId};ts:${timestamp};`));
  if (!valid) return json(401, { error: 'Notificação inválida.' });

  const upstream = await fetch('https://api.mercadopago.com/v1/payments/' + id, {
    headers: { Authorization: 'Bearer ' + (account?.token ?? env.MP_ACCESS_TOKEN) },
  });
  if (!upstream.ok) return json(502, { error: 'Não foi possível consultar o pagamento.' });
  const payment = await upstream.json();
  if (account) {
    const [productId, orderId, ...extra] = String(payment.external_reference).split(':');
    if (extra.length || !storeOrderId.test(orderId) || ![organizerProduct.id, aj2aProduct.id].includes(productId)) return json(200, { accepted: false });
    if (productId === aj2aProduct.id) env = aj2aEnvironment(env);
    payment.external_reference = orderId;
  } else if (storeOrderId.test(payment.external_reference)) return json(200, { accepted: false });
  const product = paidProduct(env);
  if (String(payment.id) !== id || String(payment.collector_id) !== (account?.collector ?? env.MP_COLLECTOR_ID) ||
      payment.live_mode !== (env.MP_LIVE_MODE === 'true') ||
      !(payment.payment_method_id === 'pix' || payment.payment_type_id === 'account_money' || (['credit_card', 'debit_card'].includes(payment.payment_type_id) && payment.installments === 1)) || payment.currency_id !== 'BRL' || payment.transaction_amount !== product.price ||
      typeof payment.external_reference !== 'string') {
    return json(200, { accepted: false });
  }
  if (['refunded', 'charged_back', 'cancelled'].includes(payment.status)) {
    await env.ORGANIZER_DB.prepare(`INSERT INTO organizer_access_blocks (order_id, reason, updated_at)
      SELECT id, ?, ? FROM organizer_orders WHERE id = ? AND payment_id = ?
      ON CONFLICT(order_id) DO UPDATE SET reason = excluded.reason, updated_at = excluded.updated_at`)
      .bind(payment.status, new Date().toISOString(), payment.external_reference, id).run();
    return json(200, { accepted: true });
  }
  if (payment.status !== 'approved') return json(200, { accepted: false });
  const { meta } = await env.ORGANIZER_DB.prepare(
    'UPDATE organizer_orders SET payment_id = ? WHERE id = ? AND (payment_id IS NULL OR payment_id = ?) AND NOT EXISTS (SELECT 1 FROM organizer_orders WHERE payment_id = ? AND id <> ?)' +
      (product.id === 'AJ-2A' ? ' AND NOT EXISTS (SELECT 1 FROM aj2a_partner_grants WHERE order_id = organizer_orders.id)' : ''),
  ).bind(id, payment.external_reference, id, id, payment.external_reference).run();
  if (meta.changes > 0 && emailEnabled(env)) {
    try { await deliverOrder(env, payment.external_reference); }
    catch { return json(503, { error: 'Pagamento registrado; entrega de e-mail pendente.' }); }
  }
  return json(200, { accepted: meta.changes > 0 });
}

export function storeWebhook({ request, env }) {
  const account = storeAccount(env);
  if (!account || env.MP_LIVE_MODE !== 'true') return json(503, { error: 'Notificações indisponíveis.' });
  return approve(request, new URL(request.url), env, account);
}

export async function onRequest({ request, env, waitUntil }) {
  const product = paidProduct(env);
  if (!env.ORGANIZER_DB || !env.ORGANIZER_INSTALLERS || (product.activation && !env.ORGANIZER_SIGNING_KEY) ||
      !env.MP_WEBHOOK_SECRET || !env.MP_ACCESS_TOKEN || !env.MP_COLLECTOR_ID) {
    return json(503, { error: 'Serviço indisponível.' });
  }
  const url = new URL(request.url);
  if (url.searchParams.has('recover') && request.method === 'POST') return recoverOrder(request, env, waitUntil);
  if (url.searchParams.has('delivery') && request.method === 'POST') {
    const supplied = request.headers.get('Authorization')?.replace(/^Bearer /, '') ?? '';
    if (!env.ORGANIZER_DELIVERY_ADMIN_TOKEN || await tokenHash(supplied) !== await tokenHash(env.ORGANIZER_DELIVERY_ADMIN_TOKEN)) {
      return json(401, { error: 'Acesso inválido.' });
    }
    const id = (await request.json().catch(() => null))?.orderId;
    if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id)) return json(400, { error: 'Pedido inválido.' });
    try { return json(200, await deliverOrder(env, id)); }
    catch { return json(503, { error: 'Entrega pendente. Consulte a configuração e o registro de envio.' }); }
  }
  if (url.searchParams.has('webhook') && request.method === 'POST') return approve(request, url, env);
  if (url.searchParams.has('checkout') && request.method === 'POST') return createOrder(request, url, env);

  const token = request.headers.get('Authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  if (!token) return json(401, { error: 'Acesso inválido.' });
  const hash = await tokenHash(token);
  let order = await env.ORGANIZER_DB.prepare(
    'SELECT id, buyer_name, buyer_email, payment_id IS NULL AS courtesy FROM organizer_orders WHERE access_hash = ? AND ' + hasEntitlement(env) + ' AND NOT EXISTS (SELECT 1 FROM organizer_access_blocks WHERE order_id = organizer_orders.id)',
  ).bind(hash).first();
  if (!order && env.ORGANIZER_DELIVERY_KEY) {
    order = await env.ORGANIZER_DB.prepare(
      'SELECT o.id, o.buyer_name, o.buyer_email, o.payment_id IS NULL AS courtesy FROM organizer_orders o JOIN organizer_delivery d ON d.order_id = o.id WHERE d.access_hash = ? AND ' + hasEntitlement(env, 'o') + ' AND NOT EXISTS (SELECT 1 FROM organizer_access_blocks WHERE order_id = o.id)',
    ).bind(hash).first();
  }
  if (request.method === 'GET' && url.searchParams.has('receipt')) {
    if (order) return json(200, { state: 'approved', orderId: order.id, courtesy: Boolean(order.courtesy) });
    const pending = await env.ORGANIZER_DB.prepare('SELECT id FROM organizer_orders WHERE access_hash = ? AND payment_id IS NULL AND NOT EXISTS (SELECT 1 FROM organizer_access_blocks WHERE order_id = organizer_orders.id)').bind(hash).first();
    if (pending) return json(202, { state: 'pending', orderId: pending.id });
  }
  if (!order) return json(403, { error: 'Pedido sem acesso liberado.' });
  if (request.method === 'GET' && url.searchParams.has('status')) return json(200, { approved: true, orderId: order.id,
    emailStatus: await deliveryStatus(env, order.id) });

  if (request.method === 'GET') {
    return downloadInstaller(env, order.id, waitUntil);
  }
  if (request.method !== 'POST') return json(405, { error: 'Método inválido.' });
  if (!product.activation) return json(405, { error: 'Este produto utiliza o instalador liberado no pedido.' });
  const machine = (await request.json().catch(() => null))?.machine;
  if (typeof machine !== 'string' || !/^[a-f0-9]{64}$/.test(machine)) return json(400, { error: 'Computador inválido.' });
  const { meta } = await env.ORGANIZER_DB.prepare(
    'UPDATE organizer_orders SET machine = COALESCE(machine, ?1), second_machine = CASE WHEN machine IS NOT NULL AND machine <> ?1 THEN COALESCE(second_machine, ?1) ELSE second_machine END WHERE id = ?2 AND ' + hasEntitlement(env) + ' AND NOT EXISTS (SELECT 1 FROM organizer_access_blocks WHERE order_id = organizer_orders.id) AND (machine IS NULL OR machine = ?1 OR second_machine IS NULL OR second_machine = ?1)',
  ).bind(machine, order.id).run();
  if (!meta.changes) return json(409, { error: 'A licença já foi ativada em dois computadores.' });

  const key = await crypto.subtle.importKey('jwk', JSON.parse(env.ORGANIZER_SIGNING_KEY),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const payload = encoder.encode(['AJLICENSE1', product.id, order.id, 'permanent', machine,
    base64(encoder.encode(order.buyer_name)), base64(encoder.encode(order.buyer_email)), new Date().toISOString(), ''].join('\n'));
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, payload);
  return new Response(`AJSIGNED1\n${base64(payload)}\n${base64(signature)}\n`, {
    headers: { ...headers, 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="Licenca-AJ.ajlic"' },
  });
}

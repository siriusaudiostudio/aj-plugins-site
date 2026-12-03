import { downloadInstaller } from '../../server/paid-download.js';
import { hasEntitlement, aj2aEnvironment, aj2aProduct, organizerProduct } from '../../server/paid-products.js';
import { emailEnabled, orderAccessCode } from '../../server/organizer-email.js';
import { limit } from '../../server/organizer-recovery.js';

const cookie = '__Host-aj_account';
const tokenPattern = /^[a-f0-9]{64}$/;
const hex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
const digest = async value => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
const randomToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const sessionCookie = (token, seconds) => cookie + '=' + token + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=' + seconds;
const reply = (status, data, extra = {}) => Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store', ...extra } });
const error = (status, message) => reply(status, { error: message });
const activeOwner = config => 'lower(trim(buyer_email)) = ? AND ' + hasEntitlement(config) + ' AND NOT EXISTS (SELECT 1 FROM organizer_access_blocks WHERE order_id = organizer_orders.id)';
const unavailable = () => error(503, 'Minha conta está temporariamente indisponível. Tente novamente em instantes.');

async function login(request, env, input) {
  const email = typeof input === 'string' ? input.trim().toLowerCase() : '';
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return error(400, 'Informe um e-mail válido.');
  if (!emailEnabled(env) || !env.BREVO_API_KEY || !env.ORGANIZER_EMAIL_FROM || !env.ORGANIZER_DELIVERY_KEY) return unavailable();
  const origin = new URL(env.ORGANIZER_PUBLIC_ORIGIN);
  if (origin.protocol !== 'https:' || origin.origin !== env.ORGANIZER_PUBLIC_ORIGIN) return unavailable();
  const db = env.ORGANIZER_DB;
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const key = async (type, value) => 'account:' + type + ':' + await digest(env.ORGANIZER_DELIVERY_KEY + ':' + type + ':' + value);
  if (!await limit(db, await key('ip', ip), 20, 3600000) || !await limit(db, await key('email', email), 1, 60000)
    || !await limit(db, await key('daily', email), 8, 86400000) || !await limit(db, 'account:total', 500, 86400000))
    return error(429, 'Aguarde antes de solicitar outro link.');
  const now = Date.now();
  const token = randomToken();
  const id = await digest(token);
  await db.batch([
    db.prepare('DELETE FROM customer_logins WHERE expires <= ?').bind(now),
    db.prepare('DELETE FROM customer_sessions WHERE expires <= ?').bind(now),
    db.prepare("DELETE FROM organizer_recovery_limits WHERE key LIKE 'account:%' AND expires <= ?").bind(now),
    db.prepare('INSERT INTO customer_logins (digest,email,expires) VALUES (?,?,?)').bind(id, email, now + 900000),
  ]);
  const base = origin.hostname === 'ajplugins.pages.dev' ? 'https://ajplugins.com.br' : origin.origin;
  const link = base + '/minha-conta/#entrar=' + token;
  const sent = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST', signal: AbortSignal.timeout(15000),
    headers: { 'Content-Type': 'application/json', 'api-key': env.BREVO_API_KEY },
    body: JSON.stringify({ sender: { name: 'AJ Plugins', email: env.ORGANIZER_EMAIL_FROM }, to: [{ email }],
      subject: 'Entre na sua conta AJ Plugins', tags: ['customer-login'],
      textContent: 'Para acessar seus plugins e computadores, abra o link e confirme a entrada. O link é pessoal e vale por 15 minutos.\n\n' + link + '\n\nSe você não solicitou o acesso, ignore esta mensagem.' }),
  });
  if (!sent.ok) {
    await db.prepare('DELETE FROM customer_logins WHERE digest = ?').bind(id).run();
    return unavailable();
  }
  return reply(202, { sent: true });
}

async function redeem(db, token) {
  if (typeof token !== 'string' || !tokenPattern.test(token)) return error(400, 'Link inválido.');
  const email = await db.prepare('DELETE FROM customer_logins WHERE digest = ? AND expires > ? RETURNING email')
    .bind(await digest(token), Date.now()).first();
  if (!email) return error(410, 'Este link expirou ou já foi usado. Solicite outro.');
  const session = randomToken();
  await db.prepare('INSERT INTO customer_sessions (digest,email,expires) VALUES (?,?,?)')
    .bind(await digest(session), email.email, Date.now() + 604800000).run();
  return reply(200, { ok: true }, { 'Set-Cookie': sessionCookie(session, 604800) });
}

const deviceId = (product, order, machine) => digest(product.id + ':' + order + ':' + machine);
const machines = order => [...new Set([order.machine, order.second_machine].filter(Boolean))];

async function account(request, env, waitUntil) {
  const db = env.ORGANIZER_DB;
  const method = request.method;
  if (method !== 'GET' && method !== 'POST') return error(405, 'Método inválido.');
  let input = {};
  if (method === 'POST') {
    if (request.headers.get('Origin') !== new URL(request.url).origin) return error(403, 'Origem inválida.');
    const raw = await request.text();
    if (raw.length > 2048) return error(413, 'Solicitação muito longa.');
    try { input = JSON.parse(raw); } catch { return error(400, 'Solicitação inválida.'); }
    if (!input || typeof input.action !== 'string') return error(400, 'Ação inválida.');
    if (input.action === 'login') return login(request, env, input.email);
    if (input.action === 'redeem') return redeem(db, input.token);
  }
  const session = (request.headers.get('Cookie') || '').split(/;\s*/).find(item => item.startsWith(cookie + '='))?.slice(cookie.length + 1);
  const sessionId = session && tokenPattern.test(session) ? await digest(session) : '';
  if (input.action === 'logout') {
    if (sessionId) await db.prepare('DELETE FROM customer_sessions WHERE digest = ?').bind(sessionId).run();
    return reply(200, { ok: true }, { 'Set-Cookie': sessionCookie('', 0) });
  }
  const identity = sessionId && await db.prepare('SELECT email FROM customer_sessions WHERE digest = ? AND expires > ?').bind(sessionId, Date.now()).first();
  if (!identity) return error(401, 'Entre com seu e-mail para continuar.');
  const download = method === 'GET' && new URL(request.url).searchParams.has('download');
  if (download) input = Object.fromEntries(new URL(request.url).searchParams);
  const products = [[organizerProduct, env], [aj2aProduct, aj2aEnvironment(env)]];
  if (method === 'GET' && !download) {
    const libraries = await Promise.all(products.map(async ([product, config]) => {
      const rows = await config.ORGANIZER_DB.prepare('SELECT id, machine, second_machine, payment_id IS NULL AS courtesy FROM organizer_orders WHERE ' + activeOwner(config) + ' ORDER BY rowid DESC').bind(identity.email).all();
      return Promise.all(rows.results.map(async row => ({
        courtesy: Boolean(row.courtesy), order: row.id, product: product.slug, name: product.name,
        devices: await Promise.all(machines(row).map(async machine => ({ id: await deviceId(product, row.id, machine), reference: machine.slice(0, 8).toUpperCase() }))),
      })));
    }));
    return reply(200, { email: identity.email, licenses: libraries.flat() });
  }
  const selected = products.find(([product]) => product.slug === input.product);
  if (!selected || typeof input.order !== 'string') return error(400, 'Produto ou pedido inválido.');
  const [product, config] = selected;
  const orders = config.ORGANIZER_DB;
  const row = await orders.prepare('SELECT id,machine,second_machine FROM organizer_orders WHERE id = ? AND ' + activeOwner(config)).bind(input.order, identity.email).first();
  if (!row) return error(404, 'Licença indisponível.');
  if (download) return downloadInstaller(config, row.id, waitUntil);
  if (input.action === 'access') {
    const token = await orderAccessCode(config, row.id);
    return reply(200, { code: token });
  }
  if (input.action === 'deactivate') {
    for (const machine of machines(row)) {
      if (await deviceId(product, row.id, machine) !== input.device) continue;
      const changed = await orders.prepare('UPDATE organizer_orders SET machine = CASE WHEN machine = ? THEN NULLIF(second_machine, ?) ELSE machine END, second_machine = NULL WHERE id = ? AND ' + activeOwner(config) + ' AND (machine = ? OR second_machine = ?)')
        .bind(machine, machine, row.id, identity.email, machine, machine).run();
      if (changed.meta.changes) return reply(200, { released: true });
    }
    return error(409, 'Esse computador já saiu da licença. Atualize a lista.');
  }
  return error(400, 'Ação inválida.');
}

export async function onRequest({ request, env, waitUntil }) {
  try { return await account(request, env, waitUntil); }
  catch { console.error('customer_account_unavailable'); return unavailable(); }
}

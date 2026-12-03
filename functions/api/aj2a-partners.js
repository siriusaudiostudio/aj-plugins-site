import { isAdmin } from '../../server/admin-auth.js';
import { aj2aEnvironment } from '../../server/paid-products.js';
import { deliverOrder } from '../../server/organizer-email.js';

const json = (status, body) => Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
export async function onRequest({ request, env }) {
  if (!await isAdmin(request, env.FEEDBACK_ADMIN_TOKEN)) return json(401, { error: 'Acesso privado.' });
  if (request.method !== 'POST') return json(405, { error: 'Método inválido.' });
  if (request.headers.get('Origin') !== new URL(request.url).origin) return json(403, { error: 'Origem inválida.' });
  const input = await request.json().catch(() => null);
  const email = typeof input?.email === 'string' ? input.email.trim().toLowerCase() : '';
  const name = typeof input?.name === 'string' ? input.name.trim() : '';
  if (!name || name.length > 100 || /[\x00-\x1f\x7f]/.test(name) ||
      email.length > 254 || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email))
    return json(400, { error: 'Informe o nome do titular e um e-mail válido.' });
  const db = env.ORGANIZER_DB;
  try {
    // Both inserts form one D1 transaction. A retry uses the same grant and signed identity.
    const id = crypto.randomUUID();
    await db.batch([
      db.prepare(`INSERT INTO aj2a_orders (id, access_hash, buyer_name, buyer_email)
        SELECT ?, lower(hex(randomblob(32))), ?, ? WHERE NOT EXISTS (SELECT 1 FROM aj2a_partner_grants WHERE email = ?)`).bind(id,name,email,email),
      db.prepare('INSERT INTO aj2a_partner_grants (order_id,email) SELECT id,buyer_email FROM aj2a_orders WHERE id = ?').bind(id),
    ]);
    const grant = await db.prepare(`SELECT o.id, o.buyer_name FROM aj2a_orders o
      JOIN aj2a_partner_grants g ON o.id = g.order_id WHERE g.email = ?`).bind(email).first();
    if (grant.buyer_name !== name) return json(409, { error: 'Esse e-mail já tem uma cortesia em outro nome. Confira o titular antes de tentar novamente.' });
    const created = grant.id === id;
    let state;
    try { ({ state } = await deliverOrder(aj2aEnvironment(env), grant.id, { resend: !created })); }
    catch { state = 'pending'; }
    const messages = {
      sent: 'A Brevo aceitou o envio do código e do link privado.',
      cooldown: 'Já houve um envio recente. Aguarde 15 minutos para reenviar.',
      disabled: 'O envio de e-mail está desabilitado.',
      unpaid: 'O acesso a essa licença está bloqueado.',
      pending: 'O envio está pendente. Use o mesmo nome e e-mail para tentar novamente.',
    };
    return json(created ? 201 : 200, { order: grant.id, created, state, message:
      (created ? 'Cortesia cadastrada. ' : 'Cortesia já cadastrada. ') + (messages[state] ?? messages.pending) });
  } catch { return json(503, { error: 'Não foi possível confirmar o cadastro. Tente novamente com o mesmo e-mail.' }); }
}

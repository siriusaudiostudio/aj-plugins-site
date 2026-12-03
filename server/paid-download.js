import { paidProduct } from './paid-products.js';

export async function downloadInstaller(env, orderId, waitUntil) {
  const product = paidProduct(env);
  const file = await env.ORGANIZER_INSTALLERS.get(product.installer);
  if (!file) return Response.json({ error: 'Instalador indisponível.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  const track = Promise.resolve().then(() => env.ORGANIZER_DB.prepare(
    "INSERT INTO organizer_metric_events VALUES ('download', ?, ?)",
  ).bind(orderId + ':' + crypto.randomUUID(), new Date().toISOString()).run()).catch(() => {
    console.error('Não foi possível registrar a entrega do instalador.');
  });
  if (waitUntil) waitUntil(track);
  else await track;
  return new Response(file.body, { headers: { 'Cache-Control': 'private, no-store', 'Content-Type': 'application/octet-stream',
    'Content-Disposition': `attachment; filename="${product.installer}"` } });
}

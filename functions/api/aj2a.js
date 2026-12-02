import { onRequest as paidCheckout } from './organizer.js';
import { aj2aEnvironment } from '../../server/paid-products.js';

export function onRequest(context) {
  if (context.env.AJ2A_SALES_RELEASE !== '0.7.6-windows') return Response.json({
    error: 'As vendas do AJ-2A ainda estão em preparação.',
  }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  return paidCheckout({ ...context, env: aj2aEnvironment(context.env) });
}

export const organizerProduct = {
  id: 'AJ-Organizer-Pro', name: 'AJ VS Organizer Pro', slug: 'organizador-pro',
  api: '/api/organizer', price: 19.90, installer: 'AJ-Organizer-Pro-Setup-0.2.80-x64.exe',
  activation: true, deliveryPrefix: 'organizer',
};

export const aj2aProduct = {
  id: 'AJ-2A', name: 'AJ-2A', slug: 'aj-2a', api: '/api/aj2a', price: 9.90,
  installer: 'AJ-2A-0.7.8-Windows-x64.exe', activation: true, deliveryPrefix: 'aj2a',
  activationInstructions: 'Abra o AJ-2A na sua DAW e clique em Ativar AJ-2A. Cole o código da compra e escolha Ativar com código. Feche e reabra a janela do plugin. A licença é vitalícia e permite ativar até dois computadores.',
};

export const paidProduct = env => env.PAID_PRODUCT ?? organizerProduct;

// Only fixed order-table aliases from application code are passed here.
export function hasEntitlement(env, table = 'organizer_orders') {
  const paid = table + '.payment_id IS NOT NULL';
  return paidProduct(env).id === aj2aProduct.id
    ? '(' + paid + ' OR EXISTS (SELECT 1 FROM aj2a_partner_grants g WHERE g.order_id = ' + table + '.id))'
    : paid;
}

// AJ-2A uses the same order schema in its own tables. The fixed mapping keeps
// existing Organizer orders, access codes and machine allocations isolated.
export function aj2aEnvironment(env) {
  const tables = ['orders', 'delivery', 'email_status', 'access_blocks', 'recovery_limits', 'metric_events'];
  const pattern = new RegExp('\\borganizer_(' + tables.join('|') + ')\\b', 'g');
  return {
    ...env, PAID_PRODUCT: aj2aProduct,
    ORGANIZER_DB: env.ORGANIZER_DB && {
      prepare: sql => env.ORGANIZER_DB.prepare(sql.replace(pattern, 'aj2a_$1')),
    },
  };
}

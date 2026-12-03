import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { OrganizerPrice } from './OrganizerPrice';
import { receiptPath } from './PurchaseReceipt';

export type CheckoutProduct = { name: string; api: string; storageKey: string; installer: string; activation: boolean; price?: string; holderName?: boolean };
export const organizer: CheckoutProduct = {
  name: 'AJ VS Organizer Pro', api: '/api/organizer', storageKey: 'aj-organizer-order',
  installer: 'AJ-Organizer-Pro-Setup-0.2.80-x64.exe', activation: true,
};

export function OrganizerCheckout({ product = organizer, offer }: { product?: CheckoutProduct; offer?: { label: string; regularPrice: string } }) {
  const { api, storageKey } = product;
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  async function recover(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    try {
      const response = await fetch(api + '?recover', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: form.get('recoveryEmail') }) });
      const data = await response.json();
      setNotice(response.ok ? data.message : (data.error || 'Não foi possível solicitar a recuperação.'));
    } catch { setNotice('Não foi possível conectar. Tente novamente em alguns minutos.'); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    const receipt = receiptPath(api);
    if (/^#pedido=[a-f0-9]{64}$/.test(location.hash)) {
      location.replace(receipt + location.hash); return;
    }
    const query = new URLSearchParams(location.search);
    if (query.has('payment_id') || query.has('collection_status') || query.has('external_reference')) {
      const id = query.get('external_reference');
      location.replace(receipt + (id && /^[0-9a-f-]{36}$/.test(id) ? '?pedido=' + id : '')); return;
    }
    try { setToken(sessionStorage.getItem(storageKey) || ''); } catch { /* Existing orders remain accessible by email. */ }
  }, [api, storageKey]);

  async function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setNotice('');
    try {
      const response = await fetch(api + '?checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: form.get('name'), email: form.get('email') }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      sessionStorage.setItem(storageKey, data.token);
      if (data.orderId) sessionStorage.setItem(storageKey + ':' + data.orderId, data.token);
      window.location.assign(data.checkout);
    } catch (error) {
      setNotice((error as Error).message);
      setBusy(false);
    }
  }

  return <>
    {!token && <OrganizerPrice price={product.price} promotional={product.activation} offer={offer}/>}
    {token ? <div className="actions">
      <a className="button primary" href={receiptPath(api)}>Abrir download e licença</a>
      <button className="button secondary" onClick={() => {
        sessionStorage.removeItem(storageKey); setToken(''); setNotice('');
      }}>Novo pedido</button></div> : <form className="feedback-form" onSubmit={start}>
      <p>Pague com Pix ou cartão no Mercado Pago. Após a aprovação, você verá o instalador e seu código de ativação na página do pedido. O acesso também será enviado por e-mail.</p>
      <label>{product.holderName ? 'Nome do titular da licença' : 'Nome'}<input name="name" required maxLength={100} autoComplete="name" aria-describedby={product.holderName ? 'license-holder-help' : undefined}/></label>
      {product.holderName && <small id="license-holder-help">Escreva seu nome como deseja vê-lo nos créditos do AJ-2A. O e-mail abaixo receberá seu acesso.</small>}
      <label>E-mail<input name="email" type="email" required maxLength={254} autoComplete="email"/></label>
      <button className="button primary" disabled={busy}>{busy ? 'Aguarde…' : 'Ir para o pagamento'}</button>
    </form>}
    <details>
      <summary>Já comprei</summary>
      <form className="feedback-form" onSubmit={event => {
        event.preventDefault();
        const code = String(new FormData(event.currentTarget).get('accessCode') ?? '').trim().toLowerCase();
        if (!/^[a-f0-9]{64}$/.test(code)) {
          setNotice('Confira o código informado no e-mail.');
          return;
        }
        window.location.assign(receiptPath(api) + '#pedido=' + code);
      }}>
        <label>Código recebido por e-mail<input name="accessCode" required autoComplete="off" spellCheck={false}/></label>
        <button className="button secondary" disabled={busy}>Acessar com código</button>
      </form>
      <p>Use o mesmo e-mail informado na compra. {product.activation ? 'O reenvio mantém sua licença e os computadores já ativados.' : 'O reenvio mantém o acesso ao mesmo pedido.'}</p>
      <form className="feedback-form" onSubmit={recover}>
        <label>E-mail da compra<input name="recoveryEmail" type="email" required maxLength={254} autoComplete="email"/></label>
        <button className="button secondary" disabled={busy}>Reenviar acesso por e-mail</button>
      </form>
      <p>Se você salvou o link privado, abra-o para acessar seu pedido. Se o e-mail não chegar, entre em contato pelo <a href="/suporte/">suporte</a> com o comprovante. Não envie sua chave de ativação em comentários públicos.</p>
    </details>
    {notice && <p role="status">{notice}</p>}
  </>;
}

import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { OrganizerPrice } from './OrganizerPrice';
import { WindowsIcon } from './WindowsIcon';

type CheckoutProduct = { name: string; api: string; storageKey: string; installer: string; activation: boolean; price?: string; holderName?: boolean };
const organizer: CheckoutProduct = {
  name: 'AJ VS Organizer Pro', api: '/api/organizer', storageKey: 'aj-organizer-order',
  installer: 'AJ-Organizer-Pro-Setup-0.2.80-x64.exe', activation: true,
};

export function OrganizerCheckout({ product = organizer, offer }: { product?: CheckoutProduct; offer?: { label: string; regularPrice: string } }) {
  const { api, storageKey } = product;
  const accessLabel = product.activation ? 'Código de ativação' : 'Código de acesso';
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [approved, setApproved] = useState(false);
  const [notice, setNotice] = useState('');
  const [emailStatus, setEmailStatus] = useState('');
  const [orderId, setOrderId] = useState('');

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

  function saveAccess() {
    const text = `${product.name} — acesso privado\nPedido: ${orderId}\n${accessLabel}: ${token}\nLink: ${window.location.origin + window.location.pathname}#pedido=${token}\n${product.activation ? 'Licença vitalícia para até dois computadores.' : 'Guarde este acesso para baixar o instalador novamente.'} Não compartilhe este arquivo.\n`;
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url; link.download = product.name.replaceAll(' ', '-') + '-meu-acesso.txt'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  useEffect(() => {
    const recovery = /^#pedido=([a-f0-9]{64})$/.exec(window.location.hash);
    if (recovery) {
      sessionStorage.setItem(storageKey, recovery[1]);
      history.replaceState(null, '', window.location.pathname + '#licenca');
    }
    setToken(sessionStorage.getItem(storageKey) ?? '');
  }, [storageKey]);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    void fetch(api + '?status', { headers: { Authorization: 'Bearer ' + token }, signal: controller.signal })
      .then(async response => {
        if (!response.ok) return;
        const data = await response.json();
        if (controller.signal.aborted) return;
        setOrderId(data.orderId);
        setApproved(true);
      }).catch(() => { /* The customer can retry using Verificar pagamento. */ });
    return () => controller.abort();
  }, [token, api]);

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
      window.location.assign(data.checkout);
    } catch (error) {
      setNotice((error as Error).message);
      setBusy(false);
    }
  }

  async function check(download = false) {
    setBusy(true);
    setNotice('');
    try {
      const response = await fetch(api + (download ? '' : '?status'), { headers: { Authorization: 'Bearer ' + token } });
      if (response.status === 403) throw new Error('O pagamento ainda não foi confirmado.');
      if (!response.ok) throw new Error('O pedido está temporariamente indisponível.');
      setApproved(true);
      if (!download) {
        const data = await response.json();
        setOrderId(data.orderId);
        setEmailStatus(({ delivered: 'O servidor de e-mail do destinatário confirmou o recebimento. Confira também o spam.', accepted: 'A Brevo aceitou o envio, mas ainda não confirmou a entrega.', pending: 'O envio do e-mail está pendente. Seu acesso já está disponível abaixo.', blocked: 'O provedor informou um bloqueio na entrega. Salve seu acesso e fale com o suporte.', deferred: 'O provedor está adiando a entrega do e-mail.', unknown: 'Não foi possível consultar a entrega do e-mail agora.' } as Record<string, string>)[data.emailStatus] || 'Entrega do e-mail ainda não confirmada.');
      }
      if (download) {
        const url = URL.createObjectURL(await response.blob());
        const link = document.createElement('a');
        link.href = url;
        link.download = product.installer;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      }
    } catch (error) {
      setNotice((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <OrganizerPrice price={product.price} promotional={product.activation} offer={offer}/>
    {token ? <>
      <button className="button primary" disabled={busy} onClick={() => void check(approved)}>
        {approved && <WindowsIcon/>}
        {busy ? (approved ? 'Processando…' : 'Verificando…') : approved ? 'Download para Windows' : 'Verificar pagamento'}
      </button>
      {approved && <>
        <p role="status">{emailStatus}</p>
        <label>{accessLabel} <input readOnly value={token}/></label>
        <label>Link privado do pedido <input readOnly value={window.location.origin + window.location.pathname + '#pedido=' + token}/></label>
        <button className="button secondary" onClick={saveAccess}>Salvar meu acesso</button>
        <button className="button secondary" disabled={busy} onClick={() => void check()}>Atualizar situação do e-mail</button>
        <p>Guarde o arquivo de acesso em um local privado. {product.activation ? 'Ele permite recuperar seu download e ativar a mesma licença em até dois computadores.' : 'Ele permite recuperar o download do ' + product.name + '.'}</p>
      </>}
      <button className="button secondary" disabled={busy} onClick={() => {
        sessionStorage.removeItem(storageKey);
        setToken('');
        setApproved(false);
        setNotice('');
      }}>Novo pedido</button>
    </> : <form className="feedback-form" onSubmit={start}>
      <p>Pague com Pix ou cartão no Mercado Pago. Após a aprovação, você pode baixar o instalador nesta página e recebe o acesso por e-mail.</p>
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
        sessionStorage.setItem(storageKey, code);
        setApproved(false);
        setEmailStatus('');
        setNotice(code === token ? 'Use Verificar pagamento para consultar este pedido novamente.' : '');
        setToken(code);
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

import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Copy, KeyRound } from 'lucide-react';
import { WindowsIcon } from './WindowsIcon';
import type { CheckoutProduct } from './OrganizerCheckout';

export const receiptPath = (api: string) => '/meu-pedido/' + (api === '/api/aj2a' ? 'aj-2a' : 'organizador-pro') + '/';
export function returnedOrder(query: URLSearchParams, api: string) {
  const prefix = api === '/api/aj2a' ? 'AJ-2A:' : 'AJ-Organizer-Pro:';
  const reference = query.get('external_reference') || '';
  const id = query.get('pedido') || (reference.startsWith(prefix) ? reference.slice(prefix.length) : reference);
  return /^[a-f0-9-]{36}$/.test(id) ? id : '';
}
const codePattern = /^[a-f0-9]{64}$/;
type State = 'checking' | 'pending' | 'approved' | 'missing' | 'unavailable' | 'offline';
const emailLabels: Record<string,string> = { delivered:'Entrega confirmada pelo provedor.', accepted:'Envio aceito pela Brevo.', pending:'Envio pendente.', blocked:'O provedor bloqueou o e-mail.', deferred:'O provedor adiou a entrega.' };

export function PurchaseReceipt({ product }: { product: CheckoutProduct }) {
  const [state, setState] = useState<State>('checking');
  const [token, setToken] = useState('');
  const [ready, setReady] = useState(false);
  const [order, setOrder] = useState('');
  const [expected, setExpected] = useState('');
  const [notice, setNotice] = useState('');
  const [working, setWorking] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [paused, setPaused] = useState(false);
  const [courtesy, setCourtesy] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const query = new URLSearchParams(location.search);
    const validOrder = returnedOrder(query, product.api);
    setExpected(validOrder);
    const fromLink = /^#pedido=([a-f0-9]{64})$/.exec(location.hash)?.[1];
    let code = fromLink || '';
    try {
      if (fromLink) sessionStorage.setItem(product.storageKey, fromLink);
      else code = (validOrder && sessionStorage.getItem(product.storageKey + ':' + validOrder)) || sessionStorage.getItem(product.storageKey) || '';
    } catch { /* Private links also work in memory. */ }
    history.replaceState(null, '', location.pathname + (validOrder ? '?pedido=' + validOrder : ''));
    setToken(codePattern.test(code) ? code : ''); setReady(true);
  }, [product.storageKey]);

  useEffect(() => {
    if (!ready) return;
    if (!token) { setState('missing'); return; }
    const abort = new AbortController();
    const started = Date.now();
    let timer: ReturnType<typeof setTimeout>;
    setPaused(false);
    async function refresh() {
      try {
        const r = await fetch(product.api + '?receipt', { headers: { Authorization: 'Bearer ' + token }, cache:'no-store', signal: abort.signal });
        const data = await r.json();
        if (abort.signal.aborted) return;
        if (r.status === 403 || r.status === 401) { setState('unavailable'); return; }
        if (!r.ok) throw new Error();
        if (expected && data.orderId !== expected) { setState('missing'); return; }
        if (data.state === 'approved') {
          setOrder(data.orderId); setCourtesy(Boolean(data.courtesy)); setState('approved'); return;
        }
        if (r.status !== 202 || data.state !== 'pending') throw new Error();
        setState('pending');
      } catch { if (abort.signal.aborted) return; setState('offline'); }
      if (Date.now()-started < 600000) timer = setTimeout(refresh, document.hidden ? 20000 : 5000);
      else setPaused(true);
    }
    void refresh();
    return () => { abort.abort(); clearTimeout(timer); };
  }, [product.api, expected, token, ready, attempt]);

  const privateUrl = () => location.origin + receiptPath(product.api) + '#pedido=' + token;
  function save(blob: Blob, name: string) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = name; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  async function download() {
    setWorking(true); setNotice('');
    try {
      const r = await fetch(product.api, { headers: { Authorization:'Bearer ' + token }, cache:'no-store' });
      if (r.status === 403) { setState('unavailable'); return; }
      if (!r.ok || !r.headers.get('Content-Type')?.includes('application/octet-stream')) throw new Error();
      save(await r.blob(), product.installer);
      setNotice('Download solicitado. Confira os downloads do navegador.');
    } catch { setNotice('Falha ao baixar. Tente novamente.'); }
    finally { setWorking(false); }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(token); setNotice('Código de ativação copiado.'); }
    catch { field.current?.focus(); field.current?.select(); setNotice('Código selecionado. Use a opção Copiar do seu dispositivo.'); }
  }
  async function emailStatus() {
    setWorking(true);
    try { const r = await fetch(product.api + '?status', { headers:{Authorization:'Bearer ' + token} });
      if (!r.ok) throw new Error();
      const data = await r.json(); setNotice(emailLabels[data.emailStatus] || 'Entrega ainda sem confirmação.');
    } catch { setNotice('Não foi possível consultar a entrega do e-mail.'); }
    finally { setWorking(false); }
  }
  const account = <a className="button secondary" href="/minha-conta/">Acessar Minha conta</a>;
  return <section className="wrap interior receipt">
    <div className="intro"><span className="eyebrow">{product.name}</span><h1>{state === 'approved' ? 'Seu download e sua licença' : 'Acesso ao seu pedido'}</h1></div>
    {state === 'approved' ? <>
      <p className="receipt-approved" role="status"><CheckCircle2 size={19}/>{courtesy ? 'Cortesia liberada' : 'Pagamento aprovado'}</p>
      <div className="card receipt-delivery">
        <div><h2>Instalador para Windows</h2><button className="button primary" disabled={working} onClick={download}><WindowsIcon/>{working ? 'Aguarde…' : 'Baixar instalador para Windows'}</button></div>
        <div><label htmlFor="receipt-code"><KeyRound size={19}/> Código de ativação</label><input id="receipt-code" ref={field} value={token} readOnly onFocus={e=>e.target.select()}/>
          <div className="actions"><button className="button secondary" onClick={copy}><Copy size={16}/>Copiar código</button>
          <button className="button secondary" onClick={()=>save(new Blob([product.name + '\nPedido: ' + order + '\nCódigo de ativação: ' + token + '\nLink privado: ' + privateUrl() + '\n'],{ type:'text/plain;charset=utf-8' }),product.name.replaceAll(' ','-') + '-meu-acesso.txt')}>Salvar código e link (.txt)</button></div>
          <p>Após instalar, abra o {product.name} e cole o código em <strong>Ativar com código</strong>. A licença vale para até dois computadores.</p></div>
      </div>
      <details><summary>Recuperar acesso e consultar e-mail</summary><p>Você pode baixar novamente em Minha conta com o e-mail do pedido.</p>
        <label>Link privado<input readOnly value={privateUrl()} onFocus={e=>e.target.select()}/></label>
        <div className="actions">{account}<button className="button secondary" disabled={working} onClick={emailStatus}>Consultar entrega do e-mail</button></div></details>
    </> : <div className="card receipt-wait"><p role="status">{state === 'checking' ? 'Consultando seu pedido…' :
      state === 'missing' ? 'Entre com o e-mail usado na compra para abrir o instalador e o código neste navegador.' :
      state === 'unavailable' ? 'O acesso deste pedido não está liberado. Confira o pedido em Minha conta ou fale com o suporte.' :
      state === 'offline' ? 'Não foi possível consultar o pedido agora. Confira sua conexão.' :
      'Aguardando a confirmação do pagamento. Assim que ele for aprovado, o instalador e o código aparecerão aqui.'}</p>
      {paused && <p>A consulta automática foi pausada. Clique abaixo para verificar novamente.</p>}
      <div className="actions">{(state === 'offline' || state === 'pending') && <button className="button secondary" onClick={()=>setAttempt(x=>x+1)}>Verificar agora</button>}{state !== 'checking' && account}</div></div>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}

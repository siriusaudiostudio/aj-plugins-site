import { useEffect, useState, type ReactNode } from 'react';
import { Download, KeyRound, Mail, Monitor } from 'lucide-react';
import './account.css';

type Device = { id: string; reference: string };
type License = { courtesy: boolean; product: string; name: string; order: string; devices: Device[] };
type Library = { email: string; licenses: License[] };
class AccountError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}
async function api<T>(body?: object): Promise<T> {
  const response = await fetch('/api/account', { method: body ? 'POST' : 'GET', cache: 'no-store',
    ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new AccountError(result.error || 'Não foi possível acessar sua conta.', response.status);
  return result;
}

export function CustomerAccount({ freeName, freeDownload }: { freeName: string; freeDownload: ReactNode }) {
  const [account, setAccount] = useState<Library | null>(null);
  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [problem, setProblem] = useState('');
  const [identified, setIdentified] = useState('');
  const [confirm, setConfirm] = useState('');
  const [visibleCode, setVisibleCode] = useState({ key: '', value: '' });

  function clearPrivate() {
    setAccount(null);
    setIdentified('');
    setVisibleCode({ key: '', value: '' });
    setConfirm('');
  }
  useEffect(() => {
    let mounted = true;
    const match = /^#entrar=([a-f0-9]{64})$/.exec(location.hash);
    if (match) {
      setToken(match[1]);
      history.replaceState(null, '', location.pathname);
      setLoading(false);
    } else {
      api<Library>().then(data => { if (mounted) setAccount(data); }).catch(err => {
        if (mounted && err.status !== 401) setProblem('Falha ao carregar sua conta. Atualize a página para tentar novamente.');
      }).finally(() => { if (mounted) setLoading(false); });
    }
    const restore = (event: PageTransitionEvent) => { if (event.persisted) location.reload(); };
    window.addEventListener('pageshow', restore);
    return () => { mounted = false; window.removeEventListener('pageshow', restore); };
  }, []);

  async function act(operation: () => Promise<void>) {
    setBusy(true); setProblem(''); setMessage('');
    try { await operation(); } catch (err) {
      if (err instanceof AccountError) {
        if (err.status === 401) clearPrivate();
        if (err.status === 410) setToken('');
        if (err.status === 409) {
          setConfirm('');
          try { setAccount(await api<Library>()); } catch { clearPrivate(); }
        }
      }
      setProblem(err instanceof AccountError ? err.message : 'Falha de conexão. Tente novamente.');
    } finally { setBusy(false); }
  }

  async function identify(file: File) {
    setIdentified('');
    if (file.size > 16384) throw new AccountError('Selecione o arquivo de licença deste computador (.ajlic).', 400);
    const lines = (await file.text()).trim().split(/\r?\n/);
    let payload: string[];
    try { payload = atob(lines[1] || '').split('\n'); } catch { payload = []; }
    const [format, productId, order, , machine] = payload;
    if (lines[0] !== 'AJSIGNED1' || format !== 'AJLICENSE1' || !/^[a-f0-9]{64}$/.test(machine || ''))
      throw new AccountError('Arquivo de licença não reconhecido.', 400);
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode([productId, order, machine].join(':')));
    const id = Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
    const license = account?.licenses.find(item => item.order === order && item.devices.some(device => device.id === id));
    if (!license) throw new AccountError('Este arquivo não corresponde a um PC ativo nas suas licenças.', 404);
    setIdentified(id);
    setMessage('PC identificado na licença do ' + license.name + ' · ' + machine.slice(0, 8).toUpperCase() + '.');
  }

  return <section className="wrap interior customer-account">
    <div className="intro"><h1>Minha conta</h1><p>{account ? account.email : 'Acesse seus plugins, baixe os instaladores e gerencie suas licenças.'}</p></div>
    {problem && <p role="alert" className="account-error">{problem}</p>}
    {message && <p role="status" className="account-status">{message}</p>}
    {loading ? <p role="status">Carregando sua conta…</p> : !account ? <section className="card account-login">
      <Mail size={25} aria-hidden="true"/>
      {token ? <><h2>Confirme sua entrada</h2><p>Use o link recebido por e-mail para abrir sua biblioteca neste navegador.</p>
        <button className="button primary" disabled={busy} onClick={() => act(async () => {
          await api({ action: 'redeem', token }); setToken(''); setAccount(await api<Library>());
        })}>Entrar na minha conta</button></> : <><h2>Entrar por e-mail</h2><p>Use o e-mail da compra ou da cortesia para encontrar suas licenças. Você receberá um link válido por 15 minutos.</p>
        <form onSubmit={event => { event.preventDefault(); void act(async () => {
          await api({ action: 'login', email }); setMessage('Link enviado para ' + email.trim() + '. Confira a caixa de entrada e o spam.');
        }); }}><label htmlFor="account-email">Seu e-mail</label><input id="account-email" autoComplete="email" type="email" required maxLength={254} value={email} onChange={event => setEmail(event.target.value)}/>
        <button className="button primary" disabled={busy}>{busy ? 'Enviando…' : 'Receber link de acesso'}</button></form></>}
    </section> : <>
      <button className="button secondary account-signout" disabled={busy} onClick={() => act(async () => {
        await api({ action: 'logout' }); clearPrivate(); setEmail(''); setMessage('Você saiu da conta.');
      })}>Sair da conta</button>
      <h2>Minhas licenças</h2>
      {!account.licenses.length && <p>Nenhuma licença vinculada a este e-mail.</p>}
      {account.licenses.some(license => license.devices.length > 0) && <details className="account-identify"><summary>Como identificar meu PC?</summary>
        <p>Selecione o arquivo .ajlic usado neste computador. A conferência acontece no seu navegador.</p>
        <label>Arquivo de licença deste PC<input type="file" accept=".ajlic" disabled={busy} onChange={event => {
          const file = event.currentTarget.files?.[0]; event.currentTarget.value = '';
          if (file) void act(() => identify(file));
        }}/></label></details>}
      {account.licenses.map(license => {
        const key = license.product + '/' + license.order;
        const order = { product: license.product, order: license.order };
        return <article className="card account-license" key={key}>
          <header><h3>{license.name}</h3><span>{license.courtesy ? 'Cortesia de parceiro · Vitalícia' : 'Licença vitalícia'}</span></header>
          <small>Pedido {license.order}</small>
          <div className="actions"><a className="button primary" href={'/api/account?' + new URLSearchParams({ download: '1', ...order })}><Download size={17}/> Download para Windows</a>
            <button className="button secondary" disabled={busy} onClick={() => act(async () => {
              if (visibleCode.key === key) return setVisibleCode({ key: '', value: '' });
              const result = await api<{ code: string }>({ action: 'access', ...order });
              setVisibleCode({ key, value: result.code });
            })}><KeyRound size={16}/>{visibleCode.key === key ? 'Ocultar código' : 'Ver código de ativação'}</button></div>
          {visibleCode.key === key && <label>Código de ativação<input readOnly value={visibleCode.value} onFocus={event => event.target.select()}/></label>}
          <h4>Computadores <span>{license.devices.length} de 2 vagas em uso</span></h4>
          {!license.devices.length && <p>Os computadores aparecerão aqui após a primeira ativação.</p>}
          {license.devices.map(device => <div className="account-device" key={device.id}>
            <div><Monitor size={19}/><strong>PC · {device.reference}</strong>{identified === device.id && <span>Identificado pelo arquivo</span>}</div>
            {confirm !== device.id ? <button className="button secondary" disabled={busy} onClick={() => { setProblem(''); setMessage(''); setConfirm(device.id); }}>Desativar PC</button> : <div className="account-confirm">
              <p>Liberar a vaga do PC {device.reference}? {license.product === 'aj-2a' ? 'A partir do AJ-2A 0.7.8, a próxima abertura com internet pede nova ativação. O áudio em andamento continua.' : 'Uma cópia já ativada nesse computador pode continuar funcionando offline.'}</p>
              <button className="button secondary" disabled={busy} onClick={() => setConfirm('')}>Cancelar</button>
              <button className="button primary" disabled={busy} onClick={() => act(async () => {
                await api({ action: 'deactivate', ...order, device: device.id }); setConfirm('');
                setAccount(await api<Library>()); setMessage('Vaga liberada. Você já pode ativar outro computador.');
              })}>Confirmar desativação</button></div>}
          </div>)}

        </article>;
      })}
      <h2>Plugins gratuitos</h2><article className="card account-license"><h3>{freeName}</h3>{freeDownload}</article>
    </>}
  </section>;
}

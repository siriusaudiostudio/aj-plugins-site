import { useState, type FormEvent } from 'react';

export function PartnerGrants({ token }: { token: string }) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  async function grant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const email = String(data.get('email') || '').trim();
    setBusy(true); setNotice('');
    try {
      const response = await fetch('/api/aj2a-partners', { method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: data.get('name'), email }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setNotice(email + ' — ' + result.message);
      if (result.state === 'sent') form.reset();
    } catch (err) { setNotice(err instanceof Error ? err.message : 'Falha ao cadastrar a cortesia.'); }
    finally { setBusy(false); }
  }
  return <section id="parceiros" className="card organizer-orders" aria-labelledby="partner-title">
    <h2 id="partner-title">Cortesias do AJ-2A</h2>
    <p>O nome aparece na licença. O parceiro recebe o código por e-mail e encontra o instalador em Minha conta.</p>
    <form className="feedback-form" onSubmit={grant}>
      <label>Nome do titular<input name="name" required maxLength={100} autoComplete="off"/></label>
      <label>E-mail do parceiro<input name="email" type="email" required maxLength={254} autoComplete="off"/></label>
      <button className="button primary" disabled={busy}>{busy ? 'Enviando…' : 'Conceder cortesia e enviar acesso'}</button>
    </form>
    {notice && <p role="status">{notice}</p>}
  </section>;
}

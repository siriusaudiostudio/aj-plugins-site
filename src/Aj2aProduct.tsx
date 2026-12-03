import { ArrowLeft, ArrowRight, AudioLines, Check } from 'lucide-react';
import { aj2a, aj2aSalesEnabled } from './aj2a';
import { OrganizerCheckout } from './OrganizerCheckout';
import { OrganizerPrice } from './OrganizerPrice';
import { ScreenshotGallery } from './ScreenshotGallery';
import { WindowsIcon } from './WindowsIcon';

function BuyLink() {
  return <a className="button primary organizer-buy" href="#licenca">{aj2aSalesEnabled ? 'Comprar por ' + aj2a.price : 'Preço e disponibilidade'} <ArrowRight size={17}/></a>;
}

export function Aj2aCard() {
  return <article className="card aj2a-card">
    <div className="card-top"><span className="product-icon"><AudioLines size={23}/></span><span className="badge">VST3 · Windows</span></div>
    <h3><a href={aj2a.path}>{aj2a.name}</a></h3><p className="store-summary">Compressor óptico com modos Compress e Limit e medidor VU de redução de ganho ou saída.</p>
    <ScreenshotGallery variant="cover" screenshots={aj2a.screenshots} productName={aj2a.name} captureVersion={aj2a.captureVersion}/>
    <p className="muted">VST3 · Windows 64 bits com AVX2</p>
    <OrganizerPrice price={aj2a.price} offer={aj2a.offer}/>
    <div className="card-actions">
      <a className="button primary organizer-buy" href={aj2a.path + '#licenca'}>{aj2aSalesEnabled ? 'Comprar por ' + aj2a.price : 'Conhecer o AJ-2A'} <ArrowRight size={17}/></a>
      <a className="text-link" href={aj2a.path + '#medicoes'}>Veja as medições <ArrowRight size={16}/></a>
    </div>
  </article>;
}

export function Aj2aProduct() {
  return <div className="wrap interior aj2a-product">
    <nav className="actions" aria-label="Navegação do produto">
      <a className="text-link" href="/produtos/"><ArrowLeft size={16}/> Todos os produtos</a>
      <a className="text-link" href="#interface">Interface</a>
      <a className="text-link" href="#medicoes">Ataque, release e harmônicos</a>
      <a className="text-link" href="#licenca">Preço e acesso</a>
    </nav>
    <section className="aj2a-intro">
      <div className="intro"><span className="eyebrow">COMPRESSOR ÓPTICO · VST3</span><h1>AJ-2A</h1>
        <h2>Dinâmica no ponto.<br/>Caráter no som.</h2><p>{aj2a.description}</p>
        <p className="aj2a-platform"><WindowsIcon/>{aj2a.requirements}</p>
        <BuyLink/>
      </div>
      <ScreenshotGallery variant="compact" screenshots={aj2a.screenshots} productName={aj2a.name} captureVersion={aj2a.captureVersion}/>
    </section>
    <section className="workflow" aria-labelledby="aj2a-controls">
      <h2 id="aj2a-controls">Ajuste o som. Acompanhe a resposta.</h2>
      <div className="info-grid">
        <section className="card"><h3>Dois controles essenciais</h3><p>Ajuste a redução de ganho em <strong>Peak Reduction</strong> e o nível em <strong>Gain</strong>. Os valores aparecem abaixo de cada controle.</p></section>
        <section className="card"><h3>Compress e Limit</h3><p>Alterne entre os dois modos para explorar a resposta da dinâmica no seu material.</p></section>
        <section className="card"><h3>GR, Output e Bypass</h3><p>Acompanhe a redução de ganho estimada ou o nível de saída e compare o sinal com o bypass.</p></section>
      </div>
    </section>
    <section className="workflow" id="interface" aria-labelledby="aj2a-interface">
      <h2 id="aj2a-interface">Conheça a interface</h2>
      <ScreenshotGallery screenshots={aj2a.screenshots} productName={aj2a.name} captureVersion={aj2a.captureVersion}/>
    </section>
    <section className="workflow" id="medicoes" aria-labelledby="aj2a-measurements">
      <h2 id="aj2a-measurements">Do desenvolvimento para os gráficos</h2>
      <p>Explore as curvas medidas de ataque, recuperação e conteúdo harmônico. Selecione um gráfico para ler as condições do ensaio e amplie para conferir os detalhes.</p>
      <ScreenshotGallery screenshots={aj2a.measurements} productName="AJ-2A — medições do desenvolvimento" caption="Medições documentadas do desenvolvimento"/>
      <p>Os gráficos documentam as versões indicadas em cada ensaio. Na edição comercial 0.7.6, com um tom de 1 kHz a 48 kHz e Peak Reduction em 50, a redução atingiu 90% em 118 ms no modo Compress. Ao baixar o sinal de −18 para −42 dBFS, a recuperação de 90% levou 1,39 s.</p>
    </section>
    <section className="organizer-offer" aria-labelledby="aj2a-offer">
      <div><h2 id="aj2a-offer">Leve o AJ-2A para sua sessão</h2><p>Pagamento único · Instalador para Windows x64 · Formato VST3</p></div>
      <div className="organizer-offer-action"><OrganizerPrice price={aj2a.price} offer={aj2a.offer}/><BuyLink/></div>
    </section>
    <div className="info-grid">
      <section className="card" aria-labelledby="aj2a-install"><h2 id="aj2a-install">Instalação e requisitos</h2>
        <ul className="features">{['Windows x64 e processador com AVX2.', 'DAW compatível com VST3, como o REAPER.', 'Feche a DAW e execute o instalador. Ao reabrir a sessão, procure AJ-2A na lista de efeitos VST3.', 'Clique em Ativar AJ-2A, cole o código da compra e reabra a janela do plugin.'].map(text => <li key={text}><Check size={16}/>{text}</li>)}</ul>
        <p>Versão {aj2a.version}. Ative com internet e use sua licença offline. Se você desativar um PC em Minha conta, a próxima abertura com conexão exige nova ativação. O áudio de uma instância já em uso continua até o fim da sessão. Clique no nome AJ-2A para ver “Licenciado para” com o nome informado na compra. O instalador está sem assinatura digital.</p>
        <a className="text-link" href="/suporte/">Falar com o suporte <ArrowRight size={16}/></a>
      </section>
      <section className="card" id="licenca" aria-labelledby="aj2a-purchase"><h2 id="aj2a-purchase">Seu AJ-2A</h2>
        {aj2aSalesEnabled ? <OrganizerCheckout product={aj2a.checkout} offer={aj2a.offer}/> : <><OrganizerPrice price={aj2a.price} offer={aj2a.offer}/><p>Vendas em preparação. A compra será por Pix ou cartão, com acesso ao instalador após a aprovação do pagamento.</p></>}
      </section>
    </div>
  </div>;
}

import { CustomerAccount } from './CustomerAccount';
import { PurchaseReceipt, receiptPath } from './PurchaseReceipt';
import { OrganizerCheckout, organizer } from './OrganizerCheckout';
import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpRight, AudioLines, Check, ChevronDown, CircleHelp, Menu, Play, SlidersHorizontal, X } from 'lucide-react';
import { WindowsIcon } from './WindowsIcon';
import { OrganizerPrice } from './OrganizerPrice';
import { commerce, faq, macOSBeta, organizerPrice, organizerScreenshots, products, release, site, upcomingCompressor } from './config';
import { Feedback, Moderation } from './Feedback';
import { ScreenshotGallery } from './ScreenshotGallery';
import { Aj2aCard, Aj2aProduct } from './Aj2aProduct';
import { aj2a, aj2aSalesEnabled } from './aj2a';
import './showcase.css';

const browser = products[0];
const organizerCaptureVersion = '0.2.80';
const organizerVideos = [
  { number: '01', title: 'Demonstração 1', duration: '0:25' },
  { number: '02', title: 'Demonstração 2', duration: '0:34' },
  { number: '03', title: 'Demonstração 3', duration: '0:24' },
];
const organizerCheckout = import.meta.env.VITE_ORGANIZER_CHECKOUT === 'true';
type CatalogProduct = (typeof products)[number];
const productPath = (product: CatalogProduct) => '/produtos/' + product.slug + '/';
const nav = [['Início', '/'], ['Produtos', '/produtos/'], ['Sobre', '/sobre/'], ['Suporte', '/suporte/'], ['Minha conta', '/minha-conta/']];
export const pages = [
  { path: '/', title: site.slogan, description: site.description },
  { path: '/produtos/', title: 'Produtos', description: 'Conheça o AJ-2A, o AJ Plugin Browser e o AJ VS Organizer Pro.' },
  { path: aj2a.path, title: aj2a.name, description: aj2a.description },
  ...products.map(product => ({ path: productPath(product), title: product.name, description: product.description })),
  { path: '/sobre/', title: 'Sobre', description: 'Conheça a AJ Plugins e suas ferramentas para REAPER.' },
  { path: '/suporte/', title: 'Suporte', description: 'Instalação, atualizações, requisitos e ajuda para ferramentas AJ Plugins.' },
  ...[aj2a.checkout, organizer].map(item => ({ path: receiptPath(item.api), title: 'Seu pedido · ' + item.name, description: 'Download privado e licença do seu produto.' })),
  { path: '/minha-conta/', title: 'Minha conta', description: 'Acesse seus plugins e gerencie os computadores das suas licenças.' },
  { path: '/moderacao/', title: 'Moderação', description: 'Área privada de moderação.' },
  { path: '/404.html', title: 'Página não encontrada', description: 'Encontre os produtos e o suporte da AJ Plugins.' },
];

type PublishedRelease = { tag_name: string; published_at: string; body: string | null };
type ReleaseState = { loading: boolean; url: string; downloads: number | null; history: PublishedRelease[] };
const configured = release.enabled && /^[\w.-]+\/[\w.-]+$/.test(release.repository) && Boolean(release.asset);
const initial: ReleaseState = { loading: configured, url: '', downloads: null, history: [] };

function useRelease(active: boolean) {
  const [state, setState] = useState(initial);
  useEffect(() => {
    if (!active || !configured) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const prefix = 'https://api.github.com/repos/' + release.repository + '/releases';
    const read = async (suffix: string) => {
      const response = await fetch(prefix + suffix, { signal: controller.signal });
      if (!response.ok) throw new Error('GitHub Releases indisponível');
      return response.json();
    };
    async function load() {
      try {
        const latest = await read('/latest');
        const expected = 'https://github.com/' + release.repository + '/releases/download/' +
          encodeURIComponent(latest.tag_name) + '/' + encodeURIComponent(release.asset);
        const asset = latest.assets?.find((item: { name: string; state: string; size: number; download_count?: number; browser_download_url: string }) =>
          item.name === release.asset && item.state === 'uploaded' && item.size > 0 && item.browser_download_url === expected);
        const history = !latest.draft && !latest.prerelease && latest.published_at ? [latest] : [];
        const url = history.length && asset ? expected : '';
        const count = asset?.download_count;
        const downloads = url && typeof count === 'number' && Number.isSafeInteger(count) && count >= 0 ? count : null;
        setState({ loading: false, url, downloads, history });
        const entries = await read('?per_page=10').catch(() => []);
        setState(previous => ({ ...previous, history: [...history, ...entries.filter(
          (entry: PublishedRelease & { draft: boolean; prerelease: boolean }) =>
            !entry.draft && !entry.prerelease && entry.published_at && entry.tag_name !== latest.tag_name)] }));
      } catch {
        setState({ ...initial, loading: false });
      } finally {
        clearTimeout(timer);
      }
    }
    void load();
    return () => { clearTimeout(timer); controller.abort(); };
  }, [active]);
  return state;
}

function Brand() {
  return <a href="/" className="brand"><img src="/marca.svg" alt="" width="40" height="40" /><span>AJ <strong>Plugins</strong></span></a>;
}

function Header({ path }: { path: string }) {
  const [open, setOpen] = useState(false);
  return <header className="header" onKeyDown={event => {
    if (event.key === 'Escape' && open) {
      setOpen(false);
      document.getElementById('menu-button')?.focus();
    }
  }}>
    <div className="wrap header-inner">
      <Brand />
      <button id="menu-button" className="menu" aria-label={open ? 'Fechar menu' : 'Abrir menu'} aria-controls="navigation" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? <X /> : <Menu />}</button>
      <nav id="navigation" aria-label="Navegação principal" className={open ? 'open' : ''}>
        {nav.map(([label, href]) => <a key={href} href={href} aria-current={path === href ? 'page' : undefined} className={path.startsWith(href) && href !== '/' ? 'active' : undefined}>{label}</a>)}
      </nav>
      <a className="header-link" href={productPath(browser)}>AJ Plugin Browser <ArrowUpRight size={15} /></a>
    </div>
  </header>;
}

function Download({ state }: { state: ReleaseState }) {
  return <div className="download-options">
    <div className="download-buttons">
      {state.url ? <a className="button primary" href={state.url}><WindowsIcon/> Download para Windows</a> :
        <span className="button unavailable" role="status"><WindowsIcon/>{state.loading ? 'Consultando versões…' : 'Download em breve'}</span>}
      <a className="button secondary" href={macOSBeta.download}>Download para macOS <span className="beta-badge">Beta</span></a>
    </div>
    <p className="download-beta-note">macOS Beta para Intel e Apple Silicon. Requer REAPER 7. Validação em Mac real pendente. Captura e importação de capas indisponíveis. <a className="text-link" href={macOSBeta.manual}>Como instalar no Mac</a></p>
  </div>;
}

function Intro({ label, title, description }: { label: string; title: string; description: string }) {
  return <div className="intro"><span className="eyebrow">{label}</span><h1>{title}</h1><p>{description}</p></div>;
}

function OrganizerVideo({ number, title, duration }: (typeof organizerVideos)[number]) {
  const [open, setOpen] = useState(false);
  const path = '/videos/organizador/demo-' + number;
  return <details className="organizer-video" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>
      <span className="organizer-video-cover">
        <img src={path + '.webp'} alt="" loading="lazy" decoding="async"/>
        <span className="organizer-video-play"><Play size={20} aria-hidden="true"/> Assistir</span>
      </span>
      <span className="organizer-video-label"><strong>{title}</strong><span>{duration}</span></span>
    </summary>
    {open && <video controls playsInline preload="metadata" aria-label={title} poster={path + '.webp'} src={path + '.mp4'}/>}
  </details>;
}

function Catalog({ state, home = false }: { state: ReleaseState; home?: boolean }) {
  return <section className={home ? 'catalog section-line' : 'catalog'} id="ferramentas">
    <div className="wrap">
      {home ? <div className="section-head"><div><span className="eyebrow">CATÁLOGO</span><h2>Plugins e ferramentas</h2></div><a className="text-link" href="/produtos/">Ver catálogo completo <ArrowRight size={17}/></a></div> :
        <Intro label="CATÁLOGO" title="Plugins e ferramentas" description="Explore o compressor AJ-2A e as ferramentas da AJ Plugins para preparar sessões e organizar sua biblioteca no REAPER." />}
      <div className="cards store-cards"><Aj2aCard/>{products.map(product => <article key={product.slug} className="card">
        <div className="card-top"><span className="product-icon"><product.icon size={23}/></span><span className={'badge ' + (product === browser ? 'free' : '')}>{product !== browser && organizerCheckout ? 'Disponível' : product.status}</span></div>
        <h3><a href={productPath(product)}>{product.name}</a></h3>
        <p className="store-summary">{product === browser ? 'Encontre efeitos e instrumentos pelas miniaturas e organize seus favoritos no REAPER.' : 'Prepare seus VS em lote. A IA reconhece os instrumentos, sugere pistas e estima o BPM quando ele não vem informado.'}</p>
        {product === browser ? <ScreenshotGallery variant="cover"/> :
          <ScreenshotGallery variant="cover" screenshots={organizerScreenshots} productName={product.name} captureVersion={organizerCaptureVersion}/>}
        <p className="muted">{product === browser ? 'Windows x64 e macOS Beta' : 'REAPER · Windows 64 bits'}</p>
        {product.slug === 'organizador-pro' && organizerCheckout && <OrganizerPrice/>}
        <div className="card-actions">{product === browser && <Download state={state}/>}
        {product.slug === 'organizador-pro' && organizerCheckout && <a className="button primary organizer-buy" href={productPath(product) + '#licenca'}>Comprar por {organizerPrice} <ArrowRight size={16}/></a>}
        <a className={product === browser || organizerCheckout ? 'text-link' : 'button secondary'} href={productPath(product)}>{product.action} <ArrowRight size={16}/></a></div>
      </article>)}</div>
      {!home && <UpcomingCompressor/>}
    </div>
  </section>;
}

const featured = [
  { name: aj2a.name, kind: 'Compressor óptico', icon: SlidersHorizontal, title: 'A dinâmica da sua mix, em dois controles.',
    description: 'Ajuste o Gain e o Peak Reduction, alterne entre Compress e Limit e acompanhe cada movimento no VU.',
    path: aj2a.path, cta: 'Conhecer o compressor', price: aj2aSalesEnabled ? aj2a.price : '', images: aj2a.screenshots, version: aj2a.captureVersion },
  { name: browser.name, kind: 'Biblioteca de plugins', icon: browser.icon, title: 'Encontre seu próximo timbre pelo olhar.',
    description: 'Navegue pelas miniaturas dos seus instrumentos e efeitos. Filtre por fabricante, categoria ou favoritos dentro do REAPER.',
    path: productPath(browser), cta: 'Conhecer o Browser', price: '', images: browser.screenshots, version: browser.captureVersion },
  { name: products[1].name, kind: 'Preparação de VS', icon: products[1].icon, title: 'Da pasta de stems à ordem do show.',
    description: 'Confira as pistas sugeridas pela IA, ouça cada stem e leve várias músicas para a sessão na ordem do repertório.',
    path: productPath(products[1]), cta: 'Conhecer o Organizer', price: organizerCheckout ? organizerPrice : '', images: organizerScreenshots, version: organizerCaptureVersion },
];

function UpcomingCompressor() {
  return <aside className="upcoming-compressor" aria-label="Próximo lançamento da AJ Plugins">
    <span className="upcoming-status"><i aria-hidden="true"/> Em breve</span>
    <div><h2>{upcomingCompressor.title}</h2><p>{upcomingCompressor.description}</p></div>
    <span className="meter-stripes" aria-hidden="true"/>
  </aside>;
}

function ProductSpotlight() {
  const [index, setIndex] = useState(0);
  const item = featured[index];
  return <section className="store-spotlight" aria-label="Produtos em destaque"><div className="wrap">
    <div className="spotlight-body">
      <div className="spotlight-copy">
        <span className="spotlight-kicker"><i aria-hidden="true"/>{item.kind}</span>
        <h1>{item.name}</h1><h2>{item.title}</h2><p>{item.description}</p>
        <div className="actions"><a className="button primary" href={item.path}>{item.cta} <ArrowRight size={17}/></a>
          {item.price ? <a className="text-link" href={item.path + '#licenca'}>Comprar por {item.price}</a> :
            item.name === browser.name && <a className="text-link" href={item.path + '#download'}>Download gratuito</a>}</div>
      </div>
      <div className={'spotlight-stage' + (index === 0 ? ' optical-stage' : '')}>
        <ScreenshotGallery key={item.name} priority variant={index === 1 ? 'compact' : 'cover'} screenshots={item.images} productName={item.name} captureVersion={item.version}/>
      </div>
    </div>
    <div className="spotlight-selector" role="group" aria-label="Escolher produto em destaque">
      {featured.map((option, position) => <button key={option.name} type="button" aria-pressed={index === position} onClick={() => setIndex(position)}>
        <option.icon aria-hidden="true" size={22}/><span><small>{option.kind}</small><strong>{option.name}</strong></span>
      </button>)}
    </div>
  </div></section>;
}

function Home({ state }: { state: ReleaseState }) {
  return <>
    <ProductSpotlight/>
    <div className="wrap upcoming-home"><UpcomingCompressor/></div>
    <Catalog state={state} home/>
    <section className="wrap support-strip"><CircleHelp size={26}/><div><h2>Precisa de ajuda?</h2><p>Consulte orientações de instalação, atualização e solução de problemas.</p></div><a className="text-link" href="/suporte/">Acessar suporte <ArrowRight size={17}/></a></section>
  </>;
}

function safeLink(value: string, mail = false) {
  try { const url = new URL(value); return url.protocol === (mail ? 'mailto:' : 'https:') ? url.href : ''; }
  catch { return ''; }
}

function Product({ product, state }: { product: CatalogProduct; state: ReleaseState }) {
  const isBrowser = product === browser;
  const latest = state.history[0];
  const manual = safeLink(release.manual);
  const documentation = safeLink(commerce.documentationUrl);
  return <div className="wrap interior">
    <nav className="actions" aria-label="Navegação do produto">
      <a className="text-link" href="/produtos/"><ArrowLeft size={16}/> Todos os produtos</a>
      {product.slug === 'organizador-pro' && <><a className="text-link" href="#capturas">Capturas de tela</a><a className="text-link" href="#videos">Vídeos</a><a className="text-link" href="#recursos">Recursos</a></>}
      {organizerCheckout && !isBrowser && <a className="text-link" href="#licenca">Licença e compra</a>}
      {organizerCheckout && !isBrowser && <a className="text-link" href="#guia-organizer">Instalação e acesso</a>}
      <a className="text-link" href="#comentarios">Comentários e sugestões</a>
    </nav>
    <section className="product-intro">
      <div><Intro label={product.category.toUpperCase() + ' · ' + (!isBrowser && organizerCheckout ? 'DISPONÍVEL' : product.status.toUpperCase())} title={product.name} description={product.description}/>
        {isBrowser && <div id="download"><Download state={state}/></div>}
        {isBrowser && state.downloads !== null && <p className="muted">
          {state.downloads.toLocaleString('pt-BR')} {state.downloads === 1 ? 'download' : 'downloads'} do instalador desta versão no GitHub
        </p>}
        {product.slug === 'organizador-pro' && <p className="muted">Versão {product.version} · {product.requirements}</p>}
      </div>
    </section>
    {!isBrowser && organizerCheckout && <section className="organizer-offer" aria-labelledby="organizer-offer-title">
      <div>
        <h2 id="organizer-offer-title">Adquira já o seu AJ VS Organizer Pro</h2>
        <p>Instalador para Windows 64 bits. Licença vitalícia para até dois computadores. Pagamento único por Pix ou cartão.</p>
      </div>
      <div className="organizer-offer-action">
        <OrganizerPrice/>
        <a className="button primary organizer-buy" href="#licenca">Comprar por {organizerPrice} <ArrowRight size={16}/></a>
      </div>
    </section>}
    {isBrowser && <section className="interface-section" aria-labelledby="interface-title">
      <div><span className="eyebrow">VISÃO DO PRODUTO</span><h2 id="interface-title">Explore o AJ Plugin Browser</h2>
        <p>Conheça a interface do AJ Plugin Browser e descubra uma maneira mais prática de visualizar, pesquisar e organizar seus plugins no REAPER.</p>
        <ul className="features">{browser.features.map(feature => <li key={feature}><Check size={16}/>{feature}</li>)}</ul>
      </div>
      <ScreenshotGallery/>
    </section>}
    {isBrowser && <section className="workflow" aria-labelledby="workflow-title"><h2 id="workflow-title">Como funciona</h2>
      <ol className="steps">{browser.steps.map((step, index) => <li key={step}><span aria-hidden="true">0{index + 1}</span>{step}</li>)}</ol>
    </section>}
    {product.slug === 'organizador-pro' && <section className="interface-section organizer-interface" id="capturas" aria-labelledby="organizer-screenshots">
      <div>
        <h2 id="organizer-screenshots">Veja o AJ VS Organizer Pro em ação</h2>
        <p>Da seleção dos áudios à revisão das pistas, veja como preparar um VS antes de importar no REAPER.</p>
        {organizerCheckout && <a className="button secondary" href="#licenca">Comprar por {organizerPrice} <ArrowRight size={16}/></a>}
      </div>
      <ScreenshotGallery screenshots={organizerScreenshots} productName={product.name} captureVersion={organizerCaptureVersion}/>
    </section>}
    {product.slug === 'organizador-pro' && <section className="workflow" id="videos" aria-labelledby="organizer-videos">
      <h2 id="organizer-videos">Veja o fluxo de trabalho em vídeo</h2>
      <div className="organizer-videos">
        {organizerVideos.map(video => <OrganizerVideo key={video.number} {...video}/>)}
      </div>
    </section>}
    {product.slug === 'organizador-pro' && <section className="workflow" aria-labelledby="organizer-workflow">
      <h2 id="organizer-workflow">Da pasta de stems à sessão de VS</h2>
      <ul className="steps">{product.highlights.map(feature => <li key={feature.title}>
        <strong>{feature.title}</strong>
        {feature.description}
      </li>)}</ul>
    </section>}
    {product.slug === 'organizador-pro' && <section className="workflow" id="recursos" aria-labelledby="organizer-features">
      <h2 id="organizer-features">Recursos do AJ VS Organizer Pro</h2>
      <div className="info-grid">{product.features.map(group => <section className="card" key={group.title}>
        <h3>{group.title}</h3>
        <ul className="features">{group.items.map(item => <li key={item}><Check size={16} aria-hidden="true"/>{item}</li>)}</ul>
      </section>)}</div>
    </section>}
    <div className="product-resources">
      {isBrowser ? <section className="card"><h2>Requisitos e instalação</h2>
        <ul className="features">{release.requirements.map(requirement => <li key={requirement}><Check size={16}/>{requirement}</li>)}</ul>
        {manual ? <a className="text-link" href={manual}>Manual de instalação <ArrowUpRight size={16}/></a> : <p>Manual de instalação em preparação.</p>}
        <a className="text-link" href="/suporte/#instalacao">Orientações para instalar ReaScripts <ArrowRight size={16}/></a>
      </section> : <section className="card" id="licenca"><h2>Licença vitalícia</h2>
        <ul className="features">{commerce.model.map(item => <li key={item}><Check size={16}/>{item}</li>)}</ul>
        {organizerCheckout ? <OrganizerCheckout/> : <p>Informações sobre compra, entrega e ativação serão divulgadas com a disponibilidade do produto.</p>}

        {documentation && <a className="text-link" href={documentation}>Documentação <ArrowUpRight size={16}/></a>}
      </section>}
    </div>
    {product.slug === 'organizador-pro' && organizerCheckout && <section className="workflow" id="guia-organizer" aria-labelledby="organizer-guide-title">
      <h2 id="organizer-guide-title">Como instalar, ativar e recuperar seu acesso</h2>
      <ol className="steps">
        <li><strong>1. Instale no Windows</strong><p>Após a aprovação do pagamento, clique em <strong>Baixar instalador para Windows</strong> na página do pedido. O link recebido por e-mail abre a mesma página. Feche o REAPER, execute o instalador e siga as instruções na tela.</p></li>
        <li><strong>2. Ative no REAPER</strong><p>Abra o REAPER e execute o script, que na versão 0.2.80 aparece como <strong>AJ Organizer Pro</strong>. Na tela de ativação, cole o código recebido por e-mail e clique em <strong>Ativar com código</strong>. A licença vitalícia pode ser ativada em até dois computadores.</p></li>
        <li><strong>3. Recupere seu acesso</strong><p>Abra <strong>Já comprei</strong> na <a className="text-link" href="#licenca">seção de licença</a>. Se tiver o código, use <strong>Acessar com código</strong> para baixar novamente. Se precisar do código ou do link, informe o e-mail usado na compra e clique em <strong>Reenviar acesso por e-mail</strong>.</p></li>
      </ol>
    </section>}
    <section className="card history"><span className="eyebrow">VERSÕES</span><h2>Histórico de atualizações</h2>
      {isBrowser && latest ? <><p>Versão pública: <strong>{latest.tag_name}</strong></p>{state.history.map(entry => <details key={entry.tag_name}>
        <summary>{entry.tag_name} · {new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC' }).format(new Date(entry.published_at))}<ChevronDown size={17}/></summary>
        <p className="release-notes">{entry.body || 'Sem notas de atualização.'}</p></details>)}</> :
        <p>{isBrowser && state.loading ? 'Consultando versões…' : 'O histórico ficará disponível com as versões publicadas.'}</p>}
    </section>
    <Feedback product={product.slug} productName={product.name}/>
  </div>;
}

function Support() {
  const contacts = Object.entries(site.contacts).flatMap(([label, value]) => {
    const href = safeLink(value, label === 'E-mail');
    return href ? [{ label: label === 'E-mail' ? href.slice('mailto:'.length) : label, href }] : [];
  });
  return <div className="wrap interior">
    <Intro label="CENTRAL DE AJUDA" title="Suporte" description="Orientações para instalar, atualizar e usar as ferramentas da AJ Plugins no REAPER."/>
    <div className="info-grid">
      <section className="card" id="instalacao"><h2>Perguntas frequentes</h2>{faq.map(([question, answer]) => <details key={question}><summary>{question}<ChevronDown size={18}/></summary><p>{answer}</p></details>)}</section>
      <section className="card"><h2>Contato e relato de bugs</h2><p>Ao relatar um problema, inclua as versões do produto e do REAPER, o sistema operacional e os passos para reproduzi-lo.</p>
        {contacts.length ? <ul className="features">{contacts.map(({label, href}) => <li key={label}><a className="text-link" href={href}>{label}<ArrowUpRight size={16}/></a></li>)}</ul> : <p>Os canais de atendimento ainda estão em preparação.</p>}
      </section>
    </div>
  </div>;
}

export function App({ path }: { path: string }) {
  const product = products.find(item => productPath(item) === path);
  const state = useRelease(path === '/' || path === '/produtos/' || product === browser || path === '/minha-conta/');
  return <>
    <a className="skip" href="#conteudo">Ir para o conteúdo</a><Header path={path}/>
    <main id="conteudo" tabIndex={-1}>
      {path === '/' ? <Home state={state}/> : path === '/produtos/' ? <Catalog state={state}/> :
        path === receiptPath(aj2a.checkout.api) ? <PurchaseReceipt product={aj2a.checkout}/> : path === receiptPath(organizer.api) ? <PurchaseReceipt product={organizer}/> : path === aj2a.path ? <Aj2aProduct/> : product ? <Product product={product} state={state}/> : path === '/minha-conta/' ? <CustomerAccount freeName={browser.name} freeDownload={<Download state={state}/>}/> : path === '/moderacao/' ? <Moderation/> : path === '/suporte/' ? <Support/> :
        path === '/sobre/' ? <section className="wrap interior"><Intro label="AJ PLUGINS" title="Sobre a AJ Plugins" description="Desenvolvemos scripts e ferramentas para quem produz, edita, mixa e masteriza áudio no REAPER."/>
          <div className="card about"><AudioLines size={30}/><h2>Menos tarefas repetitivas no REAPER</h2><p>O AJ Plugin Browser é dedicado à busca e à organização de plugins. O AJ VS Organizer Pro ajuda a organizar faixas e arquivos de áudio na preparação de sessões de VS.</p><a className="text-link" href="/produtos/">Explorar produtos <ArrowRight size={17}/></a></div>
        </section> : <section className="wrap interior"><Intro label="ERRO 404" title="Página não encontrada" description="O endereço solicitado pode ter mudado ou estar incorreto."/><a className="button primary" href="/"><ArrowLeft size={16}/> Voltar ao início</a></section>}
    </main>
    <footer className="footer"><div className="wrap footer-inner"><div><Brand/><p>{site.slogan}</p></div><nav aria-label="Navegação do rodapé">{nav.slice(1).map(([label, href]) => <a href={href} key={href}>{label}</a>)}</nav><small>© AJ Plugins</small>
      {organizerCheckout && product?.slug === 'organizador-pro' && <details className="organizer-refund">
        <summary>Política de reembolso</summary>
        <div id="reembolso">
          <p>Você pode desistir da compra online e solicitar o reembolso integral em até <strong>7 dias corridos</strong>, contados da contratação ou do recebimento do produto, conforme o <a className="text-link" href="https://www.planalto.gov.br/ccivil_03/leis/l8078compilado.htm#art49">art. 49 do Código de Defesa do Consumidor</a>.</p>
          <p>No Mercado Pago, abra a compra em <strong>Atividade</strong>, selecione <strong>Preciso de ajuda</strong> e procure a opção de reembolso. Você também pode <a className="text-link" href="mailto:siriusaudiostudio@gmail.com?subject=Reembolso%20do%20AJ%20VS%20Organizer%20Pro">solicitar por e-mail</a>. Informe o e-mail usado na compra e o número do pagamento, se tiver.</p>
        </div>
      </details>}
    </div></footer>
  </>;
}


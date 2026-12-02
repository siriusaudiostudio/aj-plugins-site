export const aj2a = {
  name: 'AJ-2A', version: '0.7.6', path: '/produtos/aj-2a/', price: 'R$ 9,90',
  description: 'Controle a dinâmica e dê presença ao seu som. Um compressor óptico VST3 com modos Compress e Limit, controles diretos e medição de redução de ganho e saída.',
  requirements: 'Windows 64 bits · CPU com AVX2 · DAW compatível com VST3',
  checkout: {
    name: 'AJ-2A', api: '/api/aj2a', storageKey: 'aj-2a-order',
    installer: 'AJ-2A-0.7.6-Setup.exe', activation: false, price: 'R$ 9,90',
  },
  screenshots: [
    { name: 'painel', width: 931, height: 296, title: 'Tudo à mão', description: 'Gain, Peak Reduction e a leitura de redução de ganho na interface da versão 0.7.6.', alt: 'Interface do AJ-2A 0.7.6 com os controles Gain e Peak Reduction e medidor VU em GR.' },
    { name: 'output', width: 950, height: 299, title: 'Acompanhe a saída', description: 'Alterne de GR para Output para acompanhar o nível de saída no medidor.', alt: 'AJ-2A com a opção Output selecionada e medição de saída em dBFS.' },
    { name: 'bypass', width: 950, height: 299, title: 'Compare com o bypass', description: 'Use o bypass para comparar o sinal durante o ajuste.', alt: 'AJ-2A com o controle Bypass ativado.' },
  ].map((shot, index) => ({
    ...shot, order: index + 1, src: '/capturas/aj-2a/' + shot.name + '.png',
    display: '/capturas/aj-2a/' + shot.name + '.png', thumbnail: '/capturas/aj-2a/' + shot.name + '.png',
  })),
  measurements: [
    { name: 'ataque-release', width: 1840, height: 1120, title: 'Ataque e release',
      description: 'Veja a redução de ganho se estabelecer e recuperar depois do estímulo. Ensaio histórico do AJ 0.7.1/0.7.2 com senoide de 1 kHz a −18 dBFS, burst de 7,1 s e amostragem de 48 kHz. A redução sustentada foi igualada pelo áudio nos modos Compress e Limit. A referência Silver foi usada no desenvolvimento.',
      alt: 'Quatro gráficos com ataque e recuperação da redução de ganho em Compress e Limit, comparando AJ 0.7.1/0.7.2 e Silver.' },
    { name: 'harmonicos', width: 1600, height: 720, title: 'Harmônicos do processamento',
      description: 'Níveis do segundo ao décimo harmônico em dBc, relativos à fundamental. Dados do AJ 0.7.5, reutilizados no estudo da 0.7.6, com senoide de 1 kHz a −12 dBFS nas condições calibradas do desenvolvimento. A curva Silver é a referência medida na bancada.',
      alt: 'Gráfico de níveis em dBc para os harmônicos de ordem 2 a 10 do AJ-2A e da referência Silver.' },
  ].map((plot, index) => ({
    ...plot, order: index + 1, src: '/capturas/aj-2a/' + plot.name + '.png',
    display: '/capturas/aj-2a/' + plot.name + '.png', thumbnail: '/capturas/aj-2a/' + plot.name + '.png',
  })),
};

export const aj2aSalesEnabled = import.meta.env.VITE_AJ2A_SALES_ENABLED === 'true';

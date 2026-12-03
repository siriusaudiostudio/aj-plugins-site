# AJ-2A no site

## Lançamento de 2 de dezembro de 2026

AJ-2A 0.7.7 para Windows x64 com AVX2. Oferta Black Friday de R$ 9,90 em pagamento único com licença vitalícia para até dois computadores. O desenvolvedor aprovou o som da edição comercial com modelos de válvula independentes e declarou usar JUCE 9 Starter dentro do limite aplicável.

O arquivo aprovado para entrega é `AJ-2A-0.7.7-Windows-x64.exe`, de 2.025.756 bytes. SHA-256 `f791b8446e1ce10227198f905602da21be8dd2e7d39b56962e494e9b24bcb605`. O titular exibido nos créditos vem do nome em UTF-8 contido na licença assinada, com validação do produto e do computador. Licenças da versão 0.7.6 continuam válidas. O executável de avaliação anterior tem outro nome e outro hash.

## Compra e entrega

- `/api/aj2a` reaproveita as rotinas do Organizer para Checkout Pro, webhook assinado, conferência do valor e da conta recebedora, download privado, reenvio de acesso e bloqueio após reembolso.
- `server/paid-products.js` fixa preço, identificador, instalador e página do produto. O navegador não determina preço ou arquivo entregue.
- As tabelas `aj2a_*` são isoladas das tabelas `organizer_*` através de um mapeamento fixo de nomes. Usar o esquema `db/aj2a.sql` no banco vinculado como `ORGANIZER_DB`.
- O instalador precisa estar no bucket privado vinculado como `ORGANIZER_INSTALLERS`, com nome exato `AJ-2A-0.7.8-Windows-x64.exe`. Conferir os bytes e o hash após o upload.
- A credencial e o segredo do Mercado Pago já utilizados pelo serviço são reutilizados. Cada preferência informa `/api/aj2a?webhook` como URL de notificação.
- O plugin usa o protocolo RSA-SHA256 do Organizer com identificador de produto e cadastro de máquinas próprios. O e-mail entrega um código de ativação e recuperação. O VST3 valida localmente a assinatura, o produto e a identificação do Windows. Cada pedido permite até dois computadores. O pacote de avaliação original não serve para esse fluxo.
- Configure `AJ2A_SALES_RELEASE=0.7.6-windows` somente no ambiente a habilitar. A preferência usa a configuração do servidor. O formulário é habilitado por padrão na compilação de produção e aceita a opção explícita `VITE_AJ2A_SALES_ENABLED=false` para ocultá-lo.
- Preserve `VITE_ORGANIZER_CHECKOUT=true` na compilação de produção.

## Capturas e gráficos

As três capturas são o print enviado pelo desenvolvedor e os estados Output/Bypass da interface final 0.7.6. Foram copiadas integralmente, com suas proporções preservadas.

As únicas medições apresentadas são ataque, release e harmônicos. Ataque/release foram traçados a partir das séries `AJ` e `time` de `docs/rt-0.7.2/results/attack/matched-{Comp,Limit}.npz`, com a versão histórica e as condições explicitadas na página. Harmônicos vêm da coluna `AJ075_dBc` de `docs/pro-0.7.6/results/harmonics-reused.csv` e se referem ao áudio 0.7.5 arquivado. O arquivo de equivalência da entrega 0.7.6 registra áudio bit a bit igual à 0.7.5 em três renders; isso não foi apresentado como uma nova campanha de medição.

## Validação

`node scripts/organizer-email-test.mjs` cobre o preço de R$ 9,90, a preferência do produto, Pix pendente, aprovação, download, e-mail específico, isolamento de acessos, emissão e verificação das assinaturas para dois computadores, reativação, recusa do terceiro e bloqueio de acesso após reembolso, com serviços externos simulados. Também executa a regressão do Organizer. Uma execução aprovada desses testes não equivale a uma compra real ou à entrega efetiva por Mercado Pago/Brevo.

## Atualização 0.7.8

O AJ-2A verifica a vaga ao abrir. A consulta aceita somente a licença assinada do próprio produto. Ao confirmar a desativação, o cliente guarda uma marca ligada ao arquivo exato e solicita nova ativação na próxima abertura. Instâncias em processamento mantêm o áudio da sessão. Uma licença vigente funciona offline. Instalador de 2.029.241 bytes, SHA-256 1194d786aefaf5b0eb1a2db7ce5b014e16015c49b89fd832ad807dcb462a2d6c.

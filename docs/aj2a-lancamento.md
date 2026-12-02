# AJ-2A no site

## Estado em 02/12/2026

Página `/produtos/aj-2a/`, catálogo e apresentação preparados para AJ-2A 0.7.6 com preço Black Friday de R$ 9,90 e preço regular previsto de R$ 69,90 em pagamento único. A apresentação pública não usa o rótulo “privado de avaliação”. A disponibilidade informa vendas em preparação.

O instalador original permanece em `D:/AJ Plugins/ENTREGA-AJ-2A/AJ-2A-0.7.6-Setup.exe`, com 2.013.160 bytes e SHA-256 `626b3d5e00a6626d84d70be1446a36d43db29afa6973d492a05868d2f4d5aa6b`.

## Fluxo preparado

- `/api/aj2a` reaproveita as rotinas do Organizer para Checkout Pro, webhook assinado, conferência do valor e da conta recebedora, download privado, reenvio de acesso e bloqueio após reembolso.
- `server/paid-products.js` fixa preço, identificador, instalador e página do produto. O navegador não determina preço ou arquivo entregue.
- As tabelas `aj2a_*` são isoladas das tabelas `organizer_*` através de um mapeamento fixo de nomes. Aplicar `db/aj2a.sql` no banco vinculado como `ORGANIZER_DB` antes da ativação.
- O instalador precisa estar no bucket privado vinculado como `ORGANIZER_INSTALLERS`, com nome exato `AJ-2A-0.7.6-Licenciado-x64.exe`. Conferir os bytes e o hash após o upload.
- A credencial e o segredo do Mercado Pago já utilizados pelo serviço são reutilizados. Cada preferência informa `/api/aj2a?webhook` como URL de notificação.
- O candidato licenciado usa o protocolo RSA-SHA256 do Organizer com identificador de produto e cadastro de máquinas próprios. O e-mail entrega um código de ativação e recuperação. O VST3 valida localmente a assinatura, o produto e a identificação do Windows. Cada pedido permite até dois computadores. O pacote de avaliação original não serve para esse fluxo.
- `AJ2A_SALES_ENABLED=true` ativa o servidor. `VITE_AJ2A_SALES_ENABLED=true` ativa o formulário na compilação. Os dois ficam desativados até resolver os itens de lançamento abaixo.
- Preservar `VITE_ORGANIZER_CHECKOUT=true` ao compilar a produção.

## Pendências concretas de distribuição

1. O código selado da 0.7.6 ainda incorpora o modelo Munro V2 em `source/src/dsp/Circuit.cpp`. A fonte original limita o modelo a uso educacional e não lucrativo. É necessário obter uma permissão comercial aplicável ou preparar e validar uma implementação independente com procedência adequada. Retirar uma frase de apresentação não concede essa permissão.
2. Registrar a modalidade JUCE adotada pelo titular e sua elegibilidade. A EULA JUCE 9 oferece Starter gratuito até o limite aplicável de US$ 20.000, além de outras modalidades. Não se presume que seja necessária uma licença paga. A alternativa AGPL exige atender suas condições de distribuição. Uma decisão em nome do titular sobre adesão ou abertura do código depende dele.
3. Esclarecer a procedência dos componentes Piazza/Leach/Koren identificados na auditoria que acompanha o instalador. A ausência de uma licença expressa no arquivo consultado não foi transformada em uma declaração de proibição universal das equações.
4. Atualizar os avisos e o LEIA-ME do pacote quando a situação de distribuição estiver efetivamente resolvida. Uma reconstrução do instalador exige novo checksum, preservando o original e conferindo o hash do módulo VST3.
5. Aplicar a migração, enviar o instalador autorizado ao R2 e executar a verificação de entrega em homologação e a conferência de produção antes de habilitar as duas flags.

Fontes consultadas em 02/12/2026

- Modelo original Munro, incluindo o aviso de uso em seu cabeçalho — https://www.duncanamps.com/spice/valves/dm6v6.inc
- JUCE 9 EULA, em especial os itens 1.2, 1.2.1 e 1.9 — https://juce.com/legal/juce-9-licence/
- Auditoria do pacote selado — `D:/AJ Plugins/AJ-2A/reference/releases/0.7.6-AJ-2A/installer-source/notices/00-fase-6-LICENCAS.md`

## Capturas e gráficos

As três capturas são o print enviado pelo desenvolvedor e os estados Output/Bypass da interface final 0.7.6. Foram copiadas integralmente, com suas proporções preservadas.

As únicas medições apresentadas são ataque, release e harmônicos. Ataque/release foram traçados a partir das séries `AJ` e `time` de `docs/rt-0.7.2/results/attack/matched-{Comp,Limit}.npz`, com a versão histórica e as condições explicitadas na página. Harmônicos vêm da coluna `AJ075_dBc` de `docs/pro-0.7.6/results/harmonics-reused.csv` e se referem ao áudio 0.7.5 arquivado. O arquivo de equivalência da entrega 0.7.6 registra áudio bit a bit igual à 0.7.5 em três renders; isso não foi apresentado como uma nova campanha de medição.

## Validação

`node scripts/organizer-email-test.mjs` cobre o preço de R$ 9,90, a preferência do produto, Pix pendente, aprovação, download, e-mail específico, isolamento de acessos, emissão e verificação das assinaturas para dois computadores, reativação, recusa do terceiro e bloqueio de acesso após reembolso, com serviços externos simulados. Também executa a regressão do Organizer. Uma execução aprovada desses testes não equivale a uma compra real ou à entrega efetiva por Mercado Pago/Brevo.

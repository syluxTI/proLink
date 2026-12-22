# Checklist de veiculação paga — LoopGate

O que falta para a LoopGate veicular anúncios de verdade. O crédito já entra e já é reservado por
campanha, mas nenhum anúncio sobe sem as contas, as verificações e o render de vídeo abaixo.

Os itens marcados com **⚠ gargalo** levam semanas de aprovação e travam o cronograma inteiro —
peça esses primeiro, o resto do software pode ser construído enquanto espera.

Prazos são de experiência típica no Brasil, não promessa das plataformas.

---

## GADS — Google Ads e YouTube

- [x] **Conta Google Ads sob uma MCC** — entregue
      MCC `LoopGate` `562-819-3164` (`GOOGLE_ADS_LOGIN_CUSTOMER_ID`) e, sob ela, a conta
      operacional `609-053-1954` (`GOOGLE_ADS_CUSTOMER_ID=6090531954`), tipo Google Ads, em
      `sylux@sylux.com.br`. A criação teve que ser feita pela interface: a API recusa
      `createCustomerClient` no nível Exploração, e o formulário exige reCAPTCHA.
- [x] **Developer token** — não existe mais
      O Google encerrou o developer token em 9 de setembro de 2026. Ainda pode ser enviado no
      cabeçalho, mas é ignorado pelos servidores, e a orientação oficial é parar de enviá-lo. O
      nível de acesso agora pertence ao **projeto do Google Cloud** que gera as credenciais OAuth:
      `loopgate-ads` está em **Exploração**, que é pronto para produção — 2.880 operações diárias em
      contas de produção, 15.000 em contas de teste, com gerenciamento de campanhas e relatórios.
      Confirmado na prática: chamada autenticada só com OAuth respondeu HTTP 200. O upgrade para
      **Básico** depende da **verificação de marca** no Cloud Console. O item deixou de ser gargalo
      de semanas.
- [x] **OAuth client e refresh token** — entregue
      Projeto `loopgate-ads` com a Google Ads API ativada e tela de consentimento em produção.
      Client ID, secret e refresh token de `sylux@sylux.com.br` no `.env`, com os escopos `adwords`
      e `youtube.upload`. O mesmo token serve ao Google Ads e ao upload no YouTube.
- [ ] **Verificação de Anunciante** · você · 3 a 10 dias · ⚠ gargalo
      Documentos do CNPJ e do representante legal. Sem ela o Google limita a veiculação.
- [ ] **Pagamento e dados fiscais na conta** · você · 1 dia · ⚠ gargalo
      É o que trava tudo agora. A conta `609-053-1954` existe e está sob a MCC, mas a API responde
      `CUSTOMER_NOT_ENABLED`: *"The customer account can't be accessed because it is not yet enabled
      or has been deactivated"*. Conta nova do Google Ads só é habilitada depois que o faturamento
      é configurado. Enquanto isso, nenhuma chamada funciona nela, mesmo com OAuth válido.
      Cartão com limite para o pico do mês ou faturamento mensal aprovado.
      ⚠ Ao concluir o cadastro, confirme que a conta ficou em **Modo especialista**: desde
      23/09/2026 a API não cria mais Smart Campaigns, então uma conta em Modo inteligente é
      inutilizável para a integração.
- [x] **Canal no YouTube para os criativos** — entregue
      Canal `UCMUUjLpkBFq8V5cohJNuUvw` da conta `sylux@sylux.com.br`, já no `.env`. O criativo de
      vídeo continua tendo que ser publicado lá, nem que seja como não listado.
- [x] **Canal verificado para upload por API** — não é mais necessário
      Desde 2/11/2026 vídeos enviados por `videos.insert` de projetos não verificados deixaram de
      ficar travados em `private`. O audit só é preciso para quota acima do padrão, e o padrão é
      **100 uploads/dia** (`videos.insert` custa 1 unidade em bucket dedicado desde dez/2025). A
      verificação por telefone liberava vídeos longos — irrelevante para trailers de ~15 s.
      ⚠ Em compensação, o padrão de `privacyStatus` virou `public`: o upload **tem** que mandar
      `unlisted` explicitamente, senão o criativo de cada cliente vira vídeo público no canal.

## META — Instagram e Facebook

- [ ] **Business Manager com verificação de negócio** · você · 3 a 15 dias · ⚠ gargalo
      Portfólio Sylux está **"Qualificada para verificação"**, com o botão Iniciar verificação
      disponível na Central de Segurança — mas a verificação **não foi iniciada**. É pré-requisito
      do App Review, então é o relógio mais longo da lista: comece por aqui.
      Cartão CNPJ, contrato social e comprovante de endereço.
      ⚠ Na mesma tela: 2FA exigido de "Ninguém" e você é o **único administrador** do portfólio.
      Perder esse acesso significa perder a Página, a conta de anúncios e o pixel de uma vez.
- [ ] **Conta de anúncios com forma de pagamento** · você · 1 dia · ⚠ gargalo
      Conta `act_1195865832836804` (`LoopGate`) existe no portfólio Sylux `1898202194515024`, em
      BRL, no CNPJ 68.946.553/0001-75. Mas **nenhuma forma de pagamento está cadastrada** e o saldo
      é R$ 0,00. Há uma tentativa registrada em 21/12/2026, Nubank, R$ 2,00, com status **Falha**.
      Sem isso nenhum anúncio entrega, mesmo com tudo o resto pronto.
- [ ] **Página do Facebook e Instagram profissional** · você · 1 dia
      Página `LoopGate` (`1530698340127263`) pronta. Nenhum perfil do Instagram conectado a ela
      ainda — sem isso não há anúncio no Instagram.
- [ ] **App e System User com token longo** · eu · 1 dia
      App no Meta for Developers, System User no Business Manager e token sem expiração para a API.
- [ ] **App Review das permissões de anúncio** · nós dois · 2 a 6 semanas · ⚠ gargalo
      `ads_management`, `business_management` e `pages_read_engagement`, com vídeo demonstrando o
      fluxo dentro do produto.
- [ ] **Pixel e token de CAPI** · eu · 1 dia
      Pixel `1601100971820290` (conjunto de dados `LoopGate`, portfólio Sylux) criado e já no
      `index.html`. Falta o token da CAPI, que depende do System User.

## TRACK — Medição e consentimento

- [x] **Propriedade GA4 e Measurement ID** — entregue
      Conta `Sylux` (`421799780`) em `sylux@sylux.com.br`, propriedade `LoopGate` (`571316704`),
      fluxo web `16605380822` para `loopgate.sylux.com.br`. `G-2WGDTMD01F` no `.env` e a tag no
      `apps/web/src/index.html`.
- [ ] **API Secret do Measurement Protocol** · você · 1 dia
      Necessário para mandar eventos pelo servidor em vez de depender do navegador do visitante.
- [ ] **Conversão no Google Ads: ID e label** · você · 1 dia
      GA4 e Google Ads já estão vinculados (publicidade personalizada e acesso do Ads ativados),
      então a conversão pode vir importada do GA4. Falta criar a conversão e anotar ID e label.
- [x] **Consentimento na página pública** — entregue
      Consent Mode v2 com tudo negado por padrão antes do `gtag.js` carregar, mais
      `ads_data_redaction` e `url_passthrough`. O Meta Pixel vai além do `revoke`: o `fbevents.js`
      **não é baixado** antes do aceite, porque só carregá-lo já permite gravar `_fbp` — a fila do
      `fbq` guarda as chamadas e drena na ordem certa depois. O `<noscript>` do pixel foi removido,
      já que disparava para quem está sem JS e não tem como consentir.
      Banner com aceitar tudo, recusar tudo e preferências por categoria, botão permanente para
      revogar, textos em 9 idiomas citando o art. 7º, I da Lei 13.709/2018.
      ⚠ Pendente de revisão jurídica: a Política de Privacidade não foi atualizada e precisa
      descrever as categorias e os operadores (Google, Meta) que o banner promete.
      ⚠ Cookies `_fbp`/`_ga` já gravados não são apagados na revogação; param de ser enviados.

## FISC — Fiscal, jurídico e caixa

      ⚠⚠ Descoberto rodando em Docker: a **CSP do nginx bloqueava tudo isso em produção**.
      `script-src` não tinha `unsafe-inline` nem os domínios de analytics, então os blocos inline
      não executavam e o `gtag.js` nem carregava — GA4 e pixel inertes, sem erro visível. Corrigido
      sem afrouxar a CSP: os blocos saíram para `public/boot/*.js` servidos de `self`, e só os
      domínios necessários foram liberados. O `script-src` público segue **sem `unsafe-inline`**.
      Foi preciso liberar também `analytics.google.com` (o apex não casa com o curinga),
      `stats.g.doubleclick.net` e `www.google.com`: o GA4 só bate neles **depois** do aceite, via
      Google Signals, então sem isso o site perderia dados justamente de quem consentiu.
      `/boot/` ganhou `expires -1`, senão o regex de `.js` daria cache de um ano a arquivos sem
      hash e uma mudança de consentimento ficaria presa.
      ⚠⚠ Bug separado, que manteria o pixel morto mesmo com a CSP certa: o `fbevents.js` drena a
      fila do stub até encontrar um lock. Como `fbq('consent','revoke')` era a primeira entrada, o
      próprio script travava a fila e `grant`/`init`/`PageView` ficavam presos para sempre — o
      destravamento estava dentro da fila travada. Agora o `grant`, `init` e `PageView` são emitidos
      no `load` do script, com o pixel já ativo.
      Validado com Chromium real: sem consentimento `gcs=G100`, `npa=1`, nenhum cookie, sem
      `fbevents`; com consentimento `gcs=G111`, `npa=0`, `_ga` e `_fbp` gravados e `/tr?ev=PageView`
      disparado.
- [ ] **CNAE de publicidade no contrato social** · contador · 1 a 3 semanas
      Você revende mídia, não presta um serviço simples. O 7311-4/00 cobre agência de publicidade.
- [ ] **Emissão de NFS-e por compra de crédito** · contador · 1 a 2 semanas · ⚠ gargalo
      Cada Pix recebido é receita com ISS. Hoje o pagamento entra por leitura de e-mail do Nubank,
      sem nota.
- [ ] **PSP de Pix com API** · você · 1 a 2 semanas
      Substitui o parser de e-mail, que não sobrevive a volume nem a auditoria, e devolve
      confirmação com identificador.
- [ ] **Caixa para a fatura de mídia** · você · contínuo
      O crédito entra antes, mas Google e Meta cobram depois. Precisa cobrir o maior mês sem
      depender do recebido.
- [ ] **Margem definida e alcance recalibrado** · nós dois · 1 dia · ⚠ gargalo
      Hoje `TRAFFIC_REACH_PER_BRL=150` promete 150 pessoas por real, ou seja CPM de R$ 6,67 com
      margem zero. Com 30% de margem o CPM efetivo cai para R$ 4,67, o que não se compra fora de
      campanha de alcance puro.
- [ ] **Piso de pedido acima de R$ 20** · você · 1 dia
      O pacote mínimo atual não paga o custo de montar e acompanhar uma campanha. Piso sugerido
      entre R$ 50 e R$ 100.
- [ ] **Termos de uso da veiculação** · advogado · 1 a 3 semanas
      Responsabilidade pelo criativo, reembolso, cancelamento e a promessa já escrita na interface
      de que o crédito não expira.
- [ ] **Política de nichos recusados** · você · 2 dias
      Saúde, finanças, apostas e adulto são reprovados pelas plataformas. Melhor recusar na entrada
      do que travar o crédito depois.

## PROD — Produto

- [x] **Ledger de crédito com reserva e débito** — entregue
      Lançamentos de compra, indicação, reserva, gasto, estorno e ajuste, com saldo disponível
      separado do reservado. `apps/api/src/credits/`
- [x] **Campanha persistida no servidor** — entregue
      Canais, objetivo, interesses e tags de rastreamento saíram do navegador e viraram tabela, com
      rascunho por usuário. `apps/api/src/campaigns/`
- [x] **Orçamento e envio para análise** — entregue
      Ao enviar, o orçamento sai do saldo disponível e fica reservado na campanha; retirar da fila
      devolve o crédito.
- [x] **Painel de aprovação** — entregue
      `admin/campaigns/review`, `approve` e `reject` atrás do `AdminGuard`, que lê o `Role.ADMIN`
      que já existia no Prisma e no token. Reprovar grava o motivo em `reviewNote` e estorna pelo
      mesmo `CreditsService.release()` do withdraw. A transição é atômica por
      `updateMany({ where: { id, status: 'REVIEW' } })`, então estorno duplo é impossível. Tela em
      `features/admin/`, visível no menu só para admin.
      O anunciante agora é notificado da decisão: `CAMPAIGN_APPROVED` e `CAMPAIGN_REJECTED` no
      `NotificationType`, com o motivo da reprovação nos params. Descoberto no caminho: o sino de
      notificações só renderizava convidados de indicação, então a notificação seria gravada e
      nunca apareceria — foi preciso ensiná-lo a renderizar qualquer item por `titleKey`/`bodyKey`.
      ⚠ Promover o primeiro admin ainda é manual: `UPDATE "User" SET role='ADMIN' WHERE email=...`.
- [x] **Render do trailer em MP4** — código pronto, falta o primeiro teste real
      Três peças: a rota `/_render/trailer` (apps/web), a fila `CreativeRender` em Postgres
      (`src/renders/`) e o worker de captura (`src/worker/` + `Dockerfile.worker` + serviço no
      compose). Custo de licença zero: puppeteer-core sobre o Chromium do apt, ffmpeg, Playwright
      descartado por fixar revisão própria.
      A rota é **dona única da timeline** — anime.js fora do `requestAnimationFrame` e `@keyframes`
      posicionados por WAAPI, identificados pelo elemento-alvo porque o Angular renomeia os
      keyframes de componente. O worker só move o relógio, pede o frame e fotografa.
      Captura em caixa CSS pequena com `deviceScaleFactor: 4` (1080x1920 sem upscale), Inter
      vendorizada localmente (`__renderReady` rejeita se a fonte faltar, em vez de cair em
      fallback), master + dois transcodes com GOP por destino, trilha AAC silenciosa, e verificação
      do MP4 por ffprobe **e** por leitura de átomos atrás de `elst`.
      Fila idempotente por `scriptHash`: reenviar a mesma campanha reusa o MP4 e o `youtubeVideoId`
      em vez de queimar a quota de 100 uploads/dia do YouTube. Enfileira na aprovação.
      **Rodou de verdade em 22/12/2026**: 230 frames capturados, `youtube.mp4` (3,4 MB) e
      `meta.mp4` (2,4 MB) em 1080x1920, H.264 High, yuv420p, bt709, 30fps, AAC LC 48 kHz estéreo,
      mais `thumb.jpg`. Frames inspecionados: acentuação correta, gradiente íntegro, sem cantos
      pretos, ícone da plataforma colorido no CTA.
      **Otimizado depois de perfilar**: job completo caiu de **305 s para ~110 s** (2,7x). O
      screenshot era 91% da captura; trocar PNG por JPEG q95 cortou os bytes de 262 MB para 26 MB
      por vídeo (PSNR 51,1 dB, SSIM 0,997 — sem perda visível). O encode caiu de 108 s para 7 s
      ao virar **um único passe do ffmpeg com três saídas**, em vez de master mais dois transcodes.
      Achado que explicava metade do problema: o cgroup dá 2 CPUs, mas `nproc` dentro do container
      informa **12**, então o x264 abria 12 threads e disputava CPU com o Chromium. Com `-threads`
      fixo a saída também virou independente da máquina, o que melhora o determinismo.
      Paralelizar Chromium foi medido e descartado: a captura já satura as 2 CPUs e a memória já
      está em 1,45 de 2 GiB com uma instância.
      Determinismo reconferido: dois jobs seguidos produzem MP4 com o mesmo md5.
      ⚠ `CreativeRender` guarda um `filePath` só para três arquivos; os outros dois são irmãos de
      nome determinístico na mesma pasta. Vale colunas próprias quando os uploads forem ligados.
      Hoje o trailer é um roteiro em JSON animado no navegador. Investigado: o caminho recomendado é
      **Playwright capturando frames do próprio componente Angular + ffmpeg**, em um serviço
      `worker` separado (`node:24-bookworm-slim`, `shm_size: 1gb`, limite de memória). Isso mantém
      uma única fonte de verdade visual — o anúncio é o trailer que o usuário aprovou — e as três
      proporções saem de graça porque o layout já é fluido em `cqw/cqh`.
      **Custo de licença: zero.** Playwright é Apache 2.0, ffmpeg é LGPL/GPL, Chromium é BSD — não
      há mensalidade, cota nem tripwire. O único custo é CPU e RAM do servidor que já existe.
      Remotion está descartado por isso também: é grátis só até 3 funcionários e vira US$ 100/mês
      no quarto. Serviços pagos de render (Shotstack e similares) estão fora. ffmpeg puro sem
      navegador seria gratuito, mas degrada o visual a ponto de o anúncio não parecer o preview.
      Metade da infra já existe: o Dockerfile da API já instala ffmpeg, `media-probe.ts` já invoca
      `ffprobe` por `execFile`, e `/api/uploads` já serve arquivo público.
      Fila em Postgres com `FOR UPDATE SKIP LOCKED` e idempotência por `scriptHash`, sem Redis.

- [x] **Normalizar a duração do trailer** — entregue
      `normalizeTrailerDuration` fecha a soma **exata** em 6 s (bumper), 15 s (non-skippable,
      padrão) ou 30 s (CTV). Todo caminho passa por lá: `sanitizeTrailer` termina chamando a
      normalização, então Claude e fallback local saem iguais. Piso por cena de 1200 ms no
      standard e 500 ms no hype, calibrado pelo próprio player (saída de 260 ms + entrada
      escalonada de ~200 ms). Quando o alvo não cabe, as cenas do meio são cortadas por ordem
      decrescente de duração original — primeira (`title`) e última (`cta`) nunca saem, porque o
      player roda em loop. Arredondamento pelo método do maior resto, tudo inteiro.
      Efeito prático: o fallback local saía com ~6,35 s, no limbo entre bumper e non-skippable;
      agora bate 15 s, dentro do non-skippable, acima do mínimo de 10 s do Video Action e dentro
      da janela de 3–60 s da Meta. 16 testes.
      ⚠ No alvo CTV com só 3 cenas, cada cena fica com 10 s — o CTV só faz sentido com roteiro
      hype (9 a 12 cenas). Vale lembrar disso ao expor o seletor na interface.
      **Trailers legados também**: `enqueueForCampaign` normaliza e **persiste** o script antes de
      enfileirar (write-through). Era preciso persistir porque o worker reconfere o `scriptHash`
      contra o banco e abortaria se só o job estivesse normalizado. É auto-curativo: vale para
      qualquer linha antiga, não só as de hoje. O alvo preserva o bucket — um trailer que já soma
      6 s continua bumper, só o que não é bucket nenhum cai no padrão de 15 s.
      Existe `src/trailers/backfill-durations.ts` para curar tudo de uma vez (dry-run por padrão,
      grava só com `--apply`), mas é dispensável.
      ⚠ Um trailer standard legado de 7 cenas que caia exatamente em 6 s é reduzido a 5 cenas —
      7 cenas não cabem num bumper com piso de 1200 ms. É o único caso em que a cura descarta
      conteúdo, e o log registra a contagem antes e depois.
      ⚠ O dono do trailer não é avisado quando o script dele é reescrito.
- [ ] **Upload do criativo para YouTube e Meta** · eu · 1 semana
      YouTube Data API para o vídeo do Google; upload direto na conta de anúncios da Meta.
- [ ] **Integração Google Ads API** · eu · 2 semanas
      Criar campanha, grupo, criativo e orçamento; pausar e retomar.
- [ ] **Integração Meta Marketing API** · eu · 2 semanas
      Mesmo ciclo pela conta de anúncios, com a Página como identidade do anúncio.
- [ ] **Sincronização diária de gasto** · eu · 1 semana
      Puxar os insights, debitar o ledger e pausar sozinho quando o crédito reservado acabar.
- [ ] **Fila com retry e idempotência** · eu · 1 semana
      As duas APIs são assíncronas, com rate limit e falha parcial. Sem worker, uma campanha duplica
      ou some.
- [ ] **Relatório de campanha para o usuário** · eu · 1 semana
      Impressões, alcance, cliques, CPM, CPC, gasto e saldo restante.
- [x] **Campos que faltam no briefing** — entregue
      `city`, `region`, `radiusKm`, `language`, `ageMin`, `ageMax`, `adCopy`, `aiCopyAllowed` no
      modelo, nos DTOs, na tela de briefing e na fila do admin. Lugar é "cidade + raio **ou**
      região", não enum de regiões (que muda de país para país); idioma validado contra lista
      publicada, como `interests`, para não exigir migração a cada idioma novo; faixa etária como
      `ageMin`/`ageMax`, que é o formato que Google e Meta aceitam direto.
      `startsAt`/`endsAt` estavam **órfãos**: existiam no modelo e no select, mas nenhum DTO os
      escrevia e nada os validava. Agora são gravados, validados (fim > início) e obrigatórios no
      envio.
      ⚠ Nada ainda **aplica** esse briefing: `ads/` e `meta/` não leem esses campos ao montar a
      campanha. É o próximo passo das integrações.
      ⚠ `aiCopyAllowed` registra a autorização mas não dispara geração — falta o gancho com o
      Claude.
      ⚠ O período é gravado como meia-noite local em ISO; sem guardar o fuso da campanha, a
      veiculação pode começar horas antes ou depois em fusos distantes.
- [x] **Autorização de veiculação em nome do usuário** — entregue
      `authorizedAt` + `authorizationVersion` na campanha, com endpoint próprio
      (`POST campaigns/current/authorization`) em vez de campo salvo por debounce — é ato
      explícito com carimbo de hora, não rascunho. O envio para análise é recusado sem aceite
      válido.
      A **versão é cunhada no servidor** (`AD_AUTHORIZATION_VERSION`) e o texto mora nos catálogos
      de i18n sob chaves namespaced por versão. Assim um front desatualizado não registra aceite de
      um texto que ninguém mais vê. Ao publicar um `v2`, os aceites em `v1` deixam de valer
      sozinhos e a tela exige novo aceite, com as chaves antigas preservadas para auditoria.
      ⚠ Guarda só o aceite vigente: não há trilha de aceites anteriores. Se auditoria exigir
      histórico completo, vira uma tabela `CampaignAuthorization` própria.

---

## Credenciais que entram no `.env` da API

Preenchidas vivem em dois arquivos ignorados pelo git: o `.env` da raiz, que alimenta o
`docker-compose.yml`, e o `apps/api/.env`, que a API carrega em desenvolvimento. Os dois precisam
estar em dia — a API lê o segundo quando roda fora do Docker.

Já preenchidas:

```
GOOGLE_ADS_LOGIN_CUSTOMER_ID=5628193164
GOOGLE_ADS_OAUTH_CLIENT_ID=     GOOGLE_ADS_OAUTH_CLIENT_SECRET=
GOOGLE_ADS_REFRESH_TOKEN=       YOUTUBE_REFRESH_TOKEN=
YOUTUBE_CHANNEL_ID=UCMUUjLpkBFq8V5cohJNuUvw
META_BUSINESS_ID=1898202194515024  META_AD_ACCOUNT_ID=act_1195865832836804
META_PAGE_ID=1530698340127263      META_PIXEL_ID=1601100971820290
GA4_MEASUREMENT_ID=G-2WGDTMD01F    GA4_PROPERTY_ID=571316704
GA4_STREAM_ID=16605380822
```

Ainda vazias:

```
GOOGLE_ADS_CUSTOMER_ID=            GOOGLE_ADS_CONVERSION_ID=
GOOGLE_ADS_CONVERSION_LABEL=       META_APP_ID=
META_APP_SECRET=                   META_SYSTEM_USER_TOKEN=
META_IG_USER_ID=                   META_CAPI_TOKEN=
GA4_API_SECRET=                    RENDER_PROVIDER=
RENDER_API_KEY=                    TRAFFIC_MARGIN_PCT=
TRAFFIC_MIN_CAMPAIGN_CENTS=2000
```

`GOOGLE_ADS_DEVELOPER_TOKEN` não existe mais: o Google encerrou o mecanismo em 9/9/2026.

## Decisão de modelo

O checklist assume que **a LoopGate é a anunciante**: você veicula pela sua conta, com seu cartão, e
o crédito do usuário é saldo interno. É a única leitura coerente com "compre crédito e a gente
anuncia sua página", e é o que exige CNPJ, verificação de anunciante, caixa e responsabilidade pelo
conteúdo.

A alternativa — o usuário conectar a conta de anúncios dele por OAuth — elimina caixa e risco
fiscal, mas acaba com o crédito pré-pago: quem paga a mídia passa a ser ele.

## Ordem sugerida

1. **Fase 0 (concierge)** — contas verificadas, caixa e nota. O painel vira briefing, você monta a
   campanha à mão e o sistema debita o ledger. Já permite vender crédito sem mentir.
2. **Fase 1** — painel de aprovação e relatório manual.
3. **Fase 2** — render em MP4 e upload para YouTube/Meta.
4. **Fase 3** — Google Ads API e Meta Marketing API automatizadas, com sync de gasto.
5. **Fase 4** — otimização automática.

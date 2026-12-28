# Checklist de veiculação paga — LoopGate

O que falta para a LoopGate veicular anúncios de verdade. O crédito já entra e já é reservado por
campanha, mas nenhum anúncio sobe sem as contas, as verificações e o render de vídeo abaixo.

Os itens marcados com **⚠ gargalo** levam semanas de aprovação e travam o cronograma inteiro —
peça esses primeiro, o resto do software pode ser construído enquanto espera.

Prazos são de experiência típica no Brasil, não promessa das plataformas.

## Estado apurado em 28/12/2026

> Decisões de negócio fechadas pelo fundador nesta data, e o que mudou no código por causa delas:
>
> - **Margem e alcance mantidos.** `TRAFFIC_REACH_PER_BRL=150` e `TRAFFIC_MEDIA_SHARE_PERCENT=50` ficam
>   como estão. O que mudou foi a transparência: a cláusula de uso do orçamento dizia que o valor era gasto
>   "integralmente" em mídia, o que contradizia os 50%. A autorização de veiculação subiu para **v3**
>   (`apps/api/src/campaigns/authorization.ts`), os consentimentos do assistente e os Termos de uso agora
>   dizem que a parte destinada à mídia segue a proporção dos Termos (hoje 50%) e que o restante remunera o
>   serviço. Campanhas aceitas em v1/v2 pedem novo aceite.
> - **Piso mantido em R$ 20.** Nenhuma mudança em `TRAFFIC_MIN_CAMPAIGN_CENTS` nem nos pacotes.
> - **Preços na moeda do visitante.** Quando o idioma muda, a interface converte os valores do real para a
>   moeda do locale com o dólar como pivô (`GET /api/fx`, `FxService` no front). A cobrança continua em
>   reais por Pix e o valor exato aparece na tela de pagamento. Ver README, "Câmbio para exibição de preços".
> - **Política de nichos extinta.** Atendemos qualquer segmento lícito. Os Termos avisam que as plataformas
>   podem recusar temas como saúde, finanças, apostas e adulto, e que nesse caso o crédito não gasto volta.
> - **Termos de uso e de veiculação escritos** com base nos dados reais do produto (pt e en em
>   `apps/web/src/app/core/i18n/legal/`), mais o dossiê para o advogado em
>   `docs/termos-de-uso-e-veiculacao.md`. Aguardam auditoria jurídica.
> - **PSP de Pix descartado.** A conciliação por e-mail do Nubank fica como está, com a auditoria fraca que
>   já conhecemos. Item removido da lista de pendências.
> - **Gancho do Claude para o texto do anúncio entregue** (`CampaignCopyService`): quando `adCopy` está
>   vazio e `aiCopyAllowed` ligado, o lançador pede uma linha ao modelo, valida, grava em `Campaign.aiAdCopy`
>   e usa no criativo da Meta. Fallback por idioma sem chave ou sem resposta válida.
> - **Dono do trailer não é avisado** quando o roteiro é reescrito pela normalização de duração nem quando o
>   texto é gerado por IA. Decisão de produto; os Termos e a autorização v3 dizem isso expressamente.
>
> O que continua pendente é só burocracia externa: faturamento e verificação de anunciante no Google Ads,
> verificação de negócio, forma de pagamento, Instagram conectado e App Review na Meta.

## Estado apurado em 24/12/2026

> Esta leva fechou: worker e mail-gateway no ar, uploads no Cloudflare R2, e-mail saindo pelo Brevo
> com o domínio autenticado, conversão do Google Ads criada e disparando, GA4 server-side pelo
> Measurement Protocol, tela `/app/campanhas` e `npm run admin` no lugar do SQL manual.
> Os gargalos que restam são de aprovação externa: App Review da Meta e a conta operacional do
> Google Ads ainda em rascunho.

## Estado anterior, apurado em 23/12/2026

O produto **já está no ar em produção**, o que muda a leitura de boa parte deste checklist: o que
falta não é subir o sistema, é habilitar as contas de anúncio e fechar as lacunas de infraestrutura
listadas em **INFRA**.

| Item                                   | Estado em 23/12/2026                                                      |
| -------------------------------------- | ------------------------------------------------------------------------- |
| Site público                           | `https://loopgate.sylux.com.br` responde **200**, com TLS válido            |
| Saúde da API                           | `GET /api/health` → `{"status":"ok","database":"up"}`                       |
| Hospedagem                             | **Railway**, projeto `lync`, ambiente `production`                          |
| Proxy e TLS                            | Gerenciados pelo Railway — **não há Caddy nem Traefik**                     |
| Cookie seguro e proxy confiável         | `COOKIE_SECURE=true` e `TRUST_PROXY=true` configurados                      |
| Origem pública                         | `WEB_ORIGIN` e `PUBLIC_URL` em `https`                                      |
| Pix                                    | Configurado (`PIX_KEY`, `PIX_RECEIVER_NAME`, `PIX_CITY`, `PIX_POSTAL_CODE`, `PIX_BANK=Nubank`) |
| Conciliação de Pix por e-mail          | **Ativa em produção** — `PAYMENTS_ENABLED=true`, Gmail API configurada      |
| `GET /api/billing/plans`               | Devolve `payment.configured: true`                                          |
| Trailers com o Claude                  | **Ativos**: `ANTHROPIC_API_KEY` setada e validada em 24/12/2026              |
| Render de MP4                          | **Roda**: `worker` no ar desde 24/12/2026, driver de artefatos `s3` (R2)     |
| Armazenamento de uploads               | **Cloudflare R2**, bucket privado `loopgate`, servido por URL assinada       |
| Suíte de testes                        | 408 testes da API e 28 do web passando; build da API e do web OK; lint com 2 warnings em arquivos de teste |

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
- [x] **API Secret do Measurement Protocol** — entregue (24/12/2026)
      Chave `LoopGate API (servidor)` criada no fluxo `G-2WGDTMD01F` e consumida pelo `Ga4Service`,
      que envia `purchase` com o `client_id` lido do cookie `_ga` no checkout.
      Necessário para mandar eventos pelo servidor em vez de depender do navegador do visitante.
- [x] **Conversão no Google Ads: ID e label** — entregue (24/12/2026)
      `LoopGate - Assinatura paga` criada na MCC 562-819-3164: `AW-18648562903` /
      `ldoACInDhNQdENf5qbxF`. A tag e o disparo estão no site, e a CSP do nginx foi liberada para
      `www.googleadservices.com`.
      ⚠ A conta operacional 609-053-1954 segue em rascunho; até sair disso, ela não veicula.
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

## FISC — Fiscal, jurídico e caixa

> **Emissão de NFS-e por compra de crédito: DESCARTADA por decisão de produto (23/12/2026).**
> Não haverá essa ferramenta. O item saiu do checklist e **não deve ser reaberto**: não existe,
> nem está previsto, qualquer emissor de nota, rota, modelo no Prisma ou variável de ambiente de
> NFS-e/ISS no projeto — a busca no código em 23/12/2026 não encontrou nada além desta própria
> linha de documentação. Qualquer necessidade fiscal decorrente do crédito vendido é tratada
> fora do software, pelo contador. Se a decisão mudar algum dia, isso volta como item novo, com
> data e justificativa — não como "pendência antiga".

- [ ] **CNAE de publicidade no contrato social** · contador · 1 a 3 semanas
      Você revende mídia, não presta um serviço simples. O 7311-4/00 cobre agência de publicidade.
- [x] **PSP de Pix com API**: descartado (28/12/2026)
      Decisão do fundador: a conciliação por e-mail do Nubank fica exatamente como está, aceitando a
      auditoria fraca (casamento por nome, valor e janela de tempo). Não reabrir.
- [ ] **Caixa para a fatura de mídia** · você · contínuo
      O crédito entra antes, mas Google e Meta cobram depois. Precisa cobrir o maior mês sem
      depender do recebido.
- [x] **Margem definida e alcance recalibrado**: mantidos por decisão (28/12/2026)
      `TRAFFIC_REACH_PER_BRL=150` e `TRAFFIC_MEDIA_SHARE_PERCENT=50` permanecem. A margem real é a
      metade do valor que não vai para mídia; os Termos e a autorização v3 passaram a dizer isso.
      O alcance exibido é apresentado como estimativa, não promessa.
- [x] **Piso de pedido acima de R$ 20**: piso permanece em R$ 20 por decisão (28/12/2026)
      `TRAFFIC_MIN_CAMPAIGN_CENTS=2000` e o menor pacote continuam em R$ 20,00.
- [x] **Termos de uso da veiculação**: rascunho entregue, aguardando auditoria jurídica (28/12/2026)
      Escritos a partir dos dados reais do produto: quem anuncia, crédito que não expira, reserva e
      devolução, divisão 50/50, criativo e roteiro ajustados sem aviso, texto por IA, análise manual,
      o que não garantimos, dados enviados às plataformas e conversão de moeda só para exibição.
      Texto em pt e en na página `/termos`; dossiê com fontes e pontos abertos para o advogado em
      `docs/termos-de-uso-e-veiculacao.md`.
- [x] **Política de nichos recusados**: extinta (28/12/2026)
      Decisão do fundador: atendemos todo segmento lícito. Os Termos avisam que as plataformas podem
      recusar temas como saúde, finanças, apostas e adulto, e que nesse caso a parte não gasta do crédito
      volta ao saldo e o custo do criativo não é devolvido.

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
      Promover admin é `npm --prefix apps/api run admin -- alguem@exemplo.com` (`--demote` devolve
      para USER, `--list` mostra quem já é, `--dry` simula). Não precisa mais de SQL na mão.
- [x] **Render do trailer em MP4** — validado localmente; ⚠ não roda em produção
      ⚠⚠ **Em produção não há render nenhum**: o serviço `worker` não está implantado no Railway
      (ver INFRA). Tudo o que está descrito abaixo foi validado no Docker Compose local.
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
      O dono do trailer **não é avisado** quando o script dele é reescrito: decisão de produto de
      28/12/2026, registrada nos Termos de uso e na autorização v3.
- [x] **Upload do criativo para YouTube e Meta**: entregue no código (verificado em 28/12/2026)
      `PublishModule` está registrado em `app.module.ts` e o `RendersService` chama o upload depois do
      render. A cadeia que antes parava em `SCHEDULED` agora segue pelo `CampaignLauncherService`
      (`apps/api/src/campaigns/launcher/`), que varre a fila, cria as entidades nas plataformas e marca o
      canal como `LIVE`. Só falta credencial externa (`META_SYSTEM_USER_TOKEN`, conta Google habilitada)
      para rodar em produção.
- [x] **Integração Google Ads API**: campanha e orçamento entregues, vídeo pendente
      O lançador cria campanha e orçamento diário, ativa, pausa e retoma pelo `AdsService`, lendo o
      briefing (período, fuso, orçamento rateado por canal). ⚠ O canal **YouTube** ainda não vai ao ar:
      falta ad group, video ad e estratégia de lance de vídeo no `AdsService` (`YOUTUBE_UNSUPPORTED`). O
      crédito do canal fica intacto até lá.
- [x] **Integração Meta Marketing API**: entregue no código, travada pelo App Review
      Cadeia completa no lançador: campanha, conjunto (segmentação por cidade/região/raio, idade,
      idioma e interesses resolvidos na Graph API), criativo de vídeo com o texto do anúncio (escrito
      pelo anunciante ou pelo Claude) e anúncio com pixel, tudo idempotente por coluna externa. Depende
      de `META_SYSTEM_USER_TOKEN`.
- [x] **Sincronização diária de gasto**: entregue
      `CampaignSpendSyncService` puxa os insights por canal, debita o ledger e encerra a campanha sozinho
      quando o orçamento ou o reservado acaba (`campaign-spend-sync.service.ts`).
- [x] **Fila com retry e idempotência**: entregue
      Fila por canal em Postgres com lease, até 8 tentativas com backoff exponencial, distinção entre
      erro recuperável e precondição, e ids externos gravados passo a passo para nunca duplicar entidade
      (`campaign-launcher.service.ts`).
- [x] **Relatório de campanha para o usuário** — entregue (24/12/2026)
      Rota `/app/campanhas` com números por canal, barra de orçamento e botões de pausar e retomar,
      traduzida nos dez catálogos.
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
      O briefing é aplicado pelo lançador (`launch.plan.ts`): lugar, raio, idade, idioma e interesses
      viram segmentação na Meta; período e fuso viram datas das duas plataformas.
      `aiCopyAllowed` dispara o `CampaignCopyService` (Claude) quando não há `adCopy`; entregue em
      28/12/2026.
      O fuso é gravado em `Campaign.timezone` e usado para abrir e fechar o período no horário local
      (`timezone.ts`).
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

## INFRA — Hospedagem, armazenamento e e-mail

Apurado em 23/12/2026 direto no ambiente de produção.

- [x] **Produção no ar** — entregue
      `https://loopgate.sylux.com.br` responde 200 com TLS válido e `GET /api/health` devolve
      `{"status":"ok","database":"up"}`. A hospedagem é o **Railway**, projeto `lync`
      (`02b1ce60-7b84-47d1-b1fb-6b468370fc82`), ambiente `production`, com três serviços: `api`,
      `web` e `Postgres`. **TLS e proxy reverso são do Railway** — não há Caddy nem Traefik em
      lugar nenhum, e a instrução de "ponha um proxy com TLS na frente" vale só para
      auto-hospedagem com Docker Compose.
- [x] **Domínio custom apontado** — entregue
      `loopgate.sylux.com.br` está no serviço **`web`**, porta **8080**, por CNAME para
      `5lh2efdw.up.railway.app`.
      ⚠ O apex `sylux.com.br` aponta para o **GitHub Pages** e é **outro site** — não é o
      LoopGate. Cuidado ao mexer na zona: o LoopGate vive só no subdomínio.
- [x] **Variáveis sensíveis de produção configuradas** — entregue
      `COOKIE_SECURE=true`, `TRUST_PROXY=true`, `WEB_ORIGIN` e `PUBLIC_URL` em `https`.
- [x] **Pix e conciliação por e-mail ativos em produção** — entregue
      `PIX_KEY`, `PIX_RECEIVER_NAME` (`68.946.553 LUIS HENRIQUE DA SILVA GOMES`), `PIX_CITY`,
      `PIX_POSTAL_CODE` e `PIX_BANK=Nubank` preenchidos; `PAYMENTS_ENABLED=true` com `GMAIL_USER`,
      `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET` e `GMAIL_REFRESH_TOKEN` preenchidos.
      `GET /api/billing/plans` confirma `payment.configured: true`. Ou seja, **o watcher de Pix
      roda em produção hoje**, com as lacunas de falso-positivo já descritas no README (casamento
      por valor + janela de tempo).
- [x] **Serviço `worker` de render no Railway** — entregue (24/12/2026)
      **Nenhum MP4 é renderizado em produção hoje.** O código está pronto e o serviço existe no
      `docker-compose.yml`, mas **não há serviço `worker` implantado no Railway** — só `api`, `web`
      e `Postgres`. O efeito é silencioso: a aprovação da campanha enfileira o render em
      `CreativeRender` e o job fica parado, sem ninguém para consumi-lo. É a lacuna de
      infraestrutura mais importante da lista, porque é ela que separa "campanha aprovada" de
      "criativo existente".
- [x] **`ANTHROPIC_API_KEY` em produção** — entregue (24/12/2026)
      A chave **não está setada em produção**, então os trailers gerados lá caem no **roteiro local
      de fallback**, não no Claude. O `CLAUDE_MODEL` de produção já é `claude-opus-5`; falta só a
      chave. (Em andamento: a chave será setada.)
- [x] **Migração dos uploads para o Cloudflare R2** — entregue (24/12/2026)
      **Decisão de arquitetura:** os uploads saem do disco e vão para o **bucket nativo do Railway**
      chamado `files`, S3-compatível, região `sjc`, endpoint `https://t3.storageapi.dev`, url-style
      **virtual-host**. O bucket já foi criado no projeto `lync`. Hoje produção ainda grava em
      disco (`UPLOADS_DIR=/app/uploads`, volume do Railway), o que amarra o arquivo a uma instância
      e a um volume — é o que a migração resolve.
      O código já tem o driver: `apps/api/src/storage/` traz `s3-storage.service.ts` ao lado do
      `local-storage.service.ts`, selecionados por `STORAGE_DRIVER` (`disk`/`s3`) com as chaves
      `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`,
      `S3_FORCE_PATH_STYLE` e `S3_PUBLIC_BASE_URL`. Falta virar a chave em produção e migrar o que
      já está no volume.
      ⚠ `S3_FORCE_PATH_STYLE` tem padrão `true` no `docker-compose.yml`, e o bucket `files` é
      **virtual-host**: o valor precisa ser `false` em produção, senão as URLs saem erradas.
- [x] **Sair do Resend e entregar por `no-reply@sylux.com.br`** — entregue (24/12/2026)
      **Decisão de arquitetura:** o e-mail transacional deixa de sair pelo **Resend**. Passa a sair
      de `no-reply@sylux.com.br` por um microserviço **`mail-gateway`** no mesmo projeto Railway.
      O gateway escuta **SMTP só na rede privada interna** (`mail-gateway.railway.internal`, IPv6)
      e entrega por **HTTPS na API do Brevo** (`POST https://api.brevo.com/v3/smtp/email`).
      O motivo é direto: **o Railway bloqueia SMTP de saída**, então nenhum cliente SMTP falando
      com um servidor externo funcionaria de dentro do projeto — o gateway troca o transporte para
      HTTPS, que passa, e mantém a interface SMTP para quem já fala SMTP.
      ⚠ **Em construção nesta leva**: `apps/mail-gateway/` está sendo criado agora por outro agente
      e o serviço ainda não está implantado no Railway. Até a virada, o envio em produção continua
      pelo driver atual (`MAIL_DRIVER`). Não trate como entregue.

---

## Credenciais que entram no `.env` da API

Preenchidas vivem em dois arquivos ignorados pelo git: o `.env` da raiz, que alimenta o
`docker-compose.yml`, e o `apps/api/.env`, que a API carrega em desenvolvimento. Os dois precisam
estar em dia — a API lê o segundo quando roda fora do Docker.

⚠ **Em produção não há arquivo `.env`.** As variáveis são as *service variables* de cada serviço do
projeto `lync` no Railway (`api`, `web`), e é lá que elas precisam ser conferidas e atualizadas —
editar o `.env` local não muda nada em produção. As duas listas abaixo descrevem o estado de
desenvolvimento; o estado de produção está na seção **INFRA** e no quadro de 23/12/2026.

Já preenchidas:

```
GOOGLE_ADS_LOGIN_CUSTOMER_ID=5628193164
GOOGLE_ADS_CUSTOMER_ID=6090531954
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
GOOGLE_ADS_CONVERSION_ID=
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

1. **Fase 0 (concierge)** — contas verificadas e caixa. O painel vira briefing, você monta a
   campanha à mão e o sistema debita o ledger. Já permite vender crédito sem mentir.
   (A emissão de nota por compra de crédito saiu desta fase: foi descartada — ver **FISC**.)
2. **Fase 1** — painel de aprovação e relatório manual.
3. **Fase 2** — implantar o serviço `worker` no Railway (sem ele não há MP4 em produção) e ligar o
   upload para YouTube/Meta.
4. **Fase 3** — Google Ads API e Meta Marketing API automatizadas, com sync de gasto.
5. **Fase 4** — otimização automática.

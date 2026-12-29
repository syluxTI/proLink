# LoopGate

Sua bio na internet: a pessoa entra com a conta Google, cadastra as redes sociais e recebe um endereço único (`seudominio.com/seunome`). Quem abre a página vê as redes como apps dentro de uma tela de celular, com visual minimalista inspirado no design da Apple.

## Stack

| Camada   | Tecnologia                                                                 |
| -------- | -------------------------------------------------------------------------- |
| Frontend | Angular 22 (standalone, signals, lazy routes), SCSS, Angular CDK, GSAP, anime.js, Three.js |
| Backend  | NestJS 12 (ESM, TypeScript 6), Prisma 7, class-validator, helmet, throttler |
| Banco    | PostgreSQL 17 (Docker em desenvolvimento, serviço `Postgres` do Railway em produção) |
| Infra    | Docker Compose (db + api + web/nginx + worker) para auto-hospedagem; **em produção, Railway** |

> **Produção hoje (23/12/2026):** o LoopGate está no ar em `https://loopgate.sylux.com.br`,
> hospedado no **Railway**. Veja [Como está implantado hoje (Railway)](#como-está-implantado-hoje-railway).

## Estrutura

```
loopgate/
├── apps/
│   ├── api/        NestJS + Prisma (porta 3000, prefixo /api) + worker de render (Dockerfile.worker)
│   └── web/        Angular + nginx (porta 8080 no container, publicada em WEB_PORT; 4200 em dev)
├── docker-compose.yml
├── .env.example    variáveis do Compose (produção)
└── package.json    atalhos (npm run db:up, dev:api, dev:web, up, down, logs…)
```

### Motion e visual

- **Three.js**: fundo "aurora" em shader (`AuroraScene`, cores derivadas da cor de destaque do perfil, tema claro/escuro) e ícones 3D flutuantes com textura dos logos no hero (`HeroScene`). Carregados com `@defer`, pausados fora da tela e com `prefers-reduced-motion` respeitado.
- **GSAP**: rolagem suave com inércia e atraso por elemento na landing (ScrollSmoother + `data-lag`), pin da vitrine (os três aparelhos travam no topo, os laterais descem em fade e o central desliza para a direita e vira o aparelho fixo do scrollytelling), marquee, tilt 3D dos aparelhos (`appTilt`), botões magnéticos (`appMagnetic`), reveal por scroll (`appReveal`) e Flip na reordenação dos links.
- **anime.js**: microinterações da tela de bio (ícones em mola, abertura/fechamento de app, dock), contadores (`appCountUp`), entradas de painel, login e sheets.

### Galeria de mini telas e trailers com o Claude

- A página pública é uma **galeria de mini telas**: cada rede vira um tile (tamanhos P, Larga, Alta, Grande) em uma grade dentro do aparelho. O tile mostra um **mini trailer em loop** quando existe, ou um preview estático (Open Graph da página + logo da plataforma).
- **Página pública sem simulação de celular**: cabeçalho limpo e galeria em container centralizado no desktop (4 colunas, tiles grandes, lightbox ao tocar) e tela cheia compacta no celular (2 colunas, 6 px de espaçamento). **Fundo personalizável** por perfil (`background`): aurora, gradiente, cor sólida ou imagem, com até 3 cores, ângulo e escurecimento; a cor do texto se adapta à luminância do fundo.
- **LoopGate AI (trailer ultrarrápido)**: no editor da rede, o botão "Deixe com o LoopGate AI" salva o link, o backend acessa a URL, extrai títulos e texto visível da página (além do Open Graph) e pede ao Claude um roteiro de 9 a 12 cenas de 0,7 a 1,3 s em `mood: hype`, com visual agressivo no player. Também disponível na sheet de trailer como ritmo "LoopGate AI rápido" (o clássico continua).
- **Vídeo na telinha**: a capa aceita vídeo MP4/WebM de até 10 s e 25 MB (duração validada no cliente e no servidor pelos átomos do MP4 / EBML do WebM, com `ffprobe` como reserva no Docker). Toca em loop no tile; um botão pequeno define áudio ativado/desativado (`coverMuted`). Navegadores só liberam som após interação, então o tile tenta tocar com som e cai para mudo se bloqueado.
- **Upload de imagens** (foto de perfil, imagem de fundo e capa de cada telinha): `POST /api/me/uploads?kind=avatar|background|cover` (multipart, até 5 MB). O servidor valida o conteúdo real com `sharp`, redimensiona, remove metadados e converte para WebP; os arquivos ficam em `UPLOADS_DIR` (volume `uploads_data` no Docker) e são servidos em `/api/uploads/...` com cache longo e CSP restritiva. URLs https externas continuam aceitas. **Em migração para o bucket do Railway** — veja [Armazenamento de arquivos](#armazenamento-de-arquivos).
- **Modo de edição** no painel: botão "Editar layout" ativa o arraste direto no aparelho (CDK drag-drop + Flip), com badges para remover, mudar o tamanho (⤢) e gerar o trailer (✦).
- **Trailer**: a pessoa descreve o que posta naquela rede (e, no perfil, o próprio gosto). O backend monta o contexto (perfil, rede, handle, Open Graph, notas) e pede ao Claude um roteiro de 4 a 6 cenas em JSON validado (saída estruturada com Zod, `claude-opus-5` por padrão). O frontend renderiza as cenas com anime.js (título, declaração, lista, estatística, citação, chamada), com paleta e humor definidos pelo roteiro.
- Sem `ANTHROPIC_API_KEY` o sistema gera um roteiro padrão local a partir dos mesmos dados, para a funcionalidade continuar operando em desenvolvimento. Em produção a chave **está setada e validada** (24/12/2026), e o `CLAUDE_MODEL` é `claude-opus-5`.
- Limites: 12 gerações por hora por IP, textos com tamanho máximo, URLs de preview só em hosts públicos (proteção contra SSRF: IPs privados bloqueados, redirecionamentos limitados, 512 kB e 6 s por requisição).

### Mobile

- Painel com três abas inferiores no celular (Telas, Redes, Perfil). A aba Telas mostra a página em tamanho real para editar com o dedo: toque longo e arraste para reordenar, badges de 34 px para remover, redimensionar e gerar trailer, barra de ações (Editar, Adicionar, Compartilhar, Abrir).
- Página pública em tela cheia no celular, sem moldura, respeitando as áreas seguras (notch e barra inferior).
- Sheets com botões fixos no rodapé, campos com fonte de 16 px (sem zoom automático no iOS), alvos de toque de 44 px e cena 3D do hero desligada em telas pequenas para economizar bateria.

### Rotas do frontend

| Rota           | Descrição                                            |
| -------------- | ---------------------------------------------------- |
| `/`            | Landing com mockups interativos                      |
| `/entrar`      | Login com Google (+ login dev quando habilitado)     |
| `/planos`      | Planos, preços e como funciona o pagamento (público) |
| `/privacidade` | Política de privacidade (público)                    |
| `/termos`      | Termos de serviço (público)                          |
| `/app/comecar` | Onboarding: escolha do endereço e nome               |
| `/app`         | Painel: redes, perfil, tema, cor, prévia ao vivo     |
| `/app/assinatura` | Assinatura: plano atual, checkout Pix e histórico |
| `/app/campanhas`  | Relatório das campanhas: números por canal, orçamento, pausar e retomar |
| `/:username`   | Página pública ("telas dentro de uma tela")          |

### Endpoints da API

| Método | Rota                                | Auth   | Descrição                                   |
| ------ | ----------------------------------- | ------ | ------------------------------------------- |
| GET    | `/api/health`                       | não    | Health check (verifica o banco)             |
| GET    | `/api/auth/providers`               | não    | Quais provedores de login estão habilitados |
| POST   | `/api/auth/google`                  | não    | Troca ID token do Google por sessão         |
| POST   | `/api/auth/refresh`                 | cookie | Rotaciona refresh token, novo access token  |
| POST   | `/api/auth/logout`                  | cookie | Revoga o refresh token atual                |
| POST   | `/api/auth/logout-all`              | bearer | Revoga todas as sessões do usuário          |
| GET    | `/api/me`                           | bearer | Dados do usuário logado                     |
| DELETE | `/api/me`                           | bearer | Apaga a conta (soft delete + anonimização)  |
| GET    | `/api/me/profile`                   | bearer | Perfil + links                              |
| POST   | `/api/me/profile`                   | bearer | Cria o perfil (username único)              |
| PATCH  | `/api/me/profile`                   | bearer | Atualiza perfil                             |
| GET    | `/api/me/profile/username-available`| bearer | Verifica disponibilidade de username        |
| GET    | `/api/me/links`                     | bearer | Lista links                                 |
| POST   | `/api/me/links`                     | bearer | Cria link (por @ ou URL)                    |
| PATCH  | `/api/me/links/:id`                 | bearer | Edita link / ativa / desativa               |
| DELETE | `/api/me/links/:id`                 | bearer | Remove link                                 |
| PUT    | `/api/me/links/order`               | bearer | Reordena links                              |
| PUT    | `/api/me/links/layout`              | bearer | Ordem + tamanho dos tiles                   |
| POST   | `/api/me/links/:id/trailer`         | bearer | Gera o mini trailer (Claude ou local)       |
| DELETE | `/api/me/links/:id/trailer`         | bearer | Remove o trailer                            |
| POST   | `/api/me/links/:id/preview`         | bearer | Atualiza o preview Open Graph               |
| GET    | `/api/me/links/capabilities`        | bearer | Informa se o Claude está configurado        |
| GET    | `/api/me/links/platforms`           | não    | Catálogo de plataformas suportadas          |
| GET    | `/api/billing/plans`                | não    | Catálogo de planos e método de pagamento    |
| GET    | `/api/billing/subscription`         | bearer | Assinatura, cobrança aberta e histórico     |
| POST   | `/api/billing/checkout`             | bearer | Abre a cobrança e devolve os dados do Pix   |
| GET    | `/api/billing/orders/:id`           | bearer | Consulta a cobrança enquanto concilia       |
| POST   | `/api/billing/orders/:id/cancel`    | bearer | Desiste da cobrança aberta                  |
| GET    | `/api/campaigns/:id/report`         | bearer | Impressões, cliques, CPM, CPC, gasto e saldo |
| POST   | `/api/campaigns/:id/pause`          | bearer | Pausa a campanha nas plataformas            |
| POST   | `/api/campaigns/:id/resume`         | bearer | Retoma a campanha nas plataformas           |
| POST   | `/api/payments/sync`                | admin  | Força a varredura da caixa de entrada       |
| GET    | `/api/payments`                     | admin  | Últimas transferências lidas (`?unmatched=true`) |
| GET    | `/api/geo`                          | não    | País/região aproximados do visitante (i18n) |
| GET    | `/api/p/:username`                  | não    | Página pública (só links ativos)            |
| POST   | `/api/p/:username/links/:id/click`  | não    | Registra clique                             |

Com `NODE_ENV != production` a documentação Swagger fica em `http://localhost:3000/api/docs`.

## Rodando em desenvolvimento

Pré-requisitos: Node 24+, npm 11+, Docker Desktop.

```bash
npm run install:all
npm run db:up
cd apps/api && cp .env.example .env
```

Edite `apps/api/.env`:

- `JWT_ACCESS_SECRET`: qualquer string aleatória com 32+ caracteres.
- `DEV_AUTH_ENABLED=true`: habilita um login local sem o Google (só funciona fora de produção).
- `GOOGLE_CLIENT_ID`: opcional em dev; veja a seção de credenciais.
- `ANTHROPIC_API_KEY`: chave da API da Anthropic para gerar os trailers com o Claude (sem ela, usa o roteiro local). `CLAUDE_MODEL` permite trocar o modelo (padrão `claude-opus-5`).

Depois:

```bash
npm run db:migrate
```

Os dois servidores ficam em primeiro plano, então rode cada um no seu terminal:

```bash
npm run dev:api   # NestJS em http://localhost:3000 (prefixo /api)
npm run dev:web   # Angular em http://localhost:4200
```

Abra `http://localhost:4200`. O dev server do Angular faz proxy de `/api` para `http://127.0.0.1:3000`.

Se a API responder 503 `database unreachable`, verifique se a 5432 não está ocupada por outro stack do Postgres.

## Rodando com Docker (auto-hospedagem)

> **⚠ Não é assim que a produção roda hoje.** Esta seção descreve uma VPS com proxy reverso próprio
> na frente — continua válida para quem quiser auto-hospedar o LoopGate, e é a única forma de subir
> o serviço `worker` de render hoje. A instalação real em `loopgate.sylux.com.br` está no Railway:
> veja [Como está implantado hoje (Railway)](#como-está-implantado-hoje-railway).

```bash
cp .env.example .env
```

Preencha o `.env` da raiz:

- `WEB_ORIGIN`: origem pública do site (ex.: `https://loopgate.sylux.com.br`). Em produção a API exige `https`.
- `JWT_ACCESS_SECRET`: 32+ caracteres aleatórios (`openssl rand -base64 48`).
- `POSTGRES_PASSWORD`: senha forte do banco.
- `GOOGLE_CLIENT_ID`: obrigatório em produção.
- `COOKIE_SECURE=true` (exige HTTPS no proxy reverso da frente).
- `ANTHROPIC_API_KEY` (opcional) para os trailers com o Claude.
- Google Ads, GA4, YouTube e Meta (opcionais): veja a seção de credenciais de anúncios e métricas.

O `.env` da raiz é ignorado pelo git — assim como o de `apps/api/` e os `client_secret_*.json`. O `.env.example` tem as
mesmas chaves com valores vazios ou placeholders e é ele que vai para o repositório.

```bash
npm run up
npm run logs
```

O site sobe na porta do `WEB_PORT` do `.env` da raiz, `http://localhost:8080` por padrão (nesse cenário de auto-hospedagem é você que coloca um proxy reverso com TLS na frente, como Caddy ou Traefik — **a instalação do Railway não usa nenhum dos dois**). Se a 8080 do host já estiver ocupada, use outra — por exemplo `WEB_PORT=8089` e `WEB_ORIGIN=http://localhost:8089`. A API aplica as migrations do Prisma automaticamente ao iniciar. O banco só é exposto em `127.0.0.1:5432`.

## Como está implantado hoje (Railway)

Esta é a instalação real, apurada em 23/12/2026. O site está no ar em
**`https://loopgate.sylux.com.br`** (responde 200, TLS válido) e `GET /api/health` devolve
`{"status":"ok","database":"up"}`.

**TLS e proxy reverso são gerenciados pelo Railway.** Não há Caddy nem Traefik no caminho, e não há
certificado administrado à mão.

### Projeto e serviços

Projeto **`lync`** (`02b1ce60-7b84-47d1-b1fb-6b468370fc82`), ambiente **`production`**:

| Serviço    | Papel                                                                     |
| ---------- | ------------------------------------------------------------------------- |
| `api`      | NestJS, prefixo `/api`, aplica as migrations do Prisma ao subir             |
| `web`      | Angular servido pelo nginx na porta **8080**; é quem recebe o domínio custom |
| `Postgres` | Banco gerenciado pelo Railway                                               |

As variáveis de ambiente são as *service variables* de cada serviço — **não existe arquivo `.env` em
produção**. Alterar o `.env` local não muda nada no ar.

### Domínio

O domínio custom `loopgate.sylux.com.br` está no serviço **`web`**, apontando para a porta **8080**,
por **CNAME → `5lh2efdw.up.railway.app`**.

⚠ O apex `sylux.com.br` aponta para o **GitHub Pages** e serve **outro site** — não é o LoopGate.
Ao mexer na zona do domínio, lembre que o LoopGate vive só no subdomínio.

### O que já está configurado em produção

- `COOKIE_SECURE=true` e `TRUST_PROXY=true` (a API está atrás do proxy do Railway).
- `WEB_ORIGIN` e `PUBLIC_URL` em `https`.
- Pix completo: `PIX_KEY`, `PIX_RECEIVER_NAME` (`68.946.553 LUIS HENRIQUE DA SILVA GOMES`),
  `PIX_CITY`, `PIX_POSTAL_CODE` e `PIX_BANK=Nubank`.
- `PAYMENTS_ENABLED=true` com `GMAIL_USER`, `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET` e
  `GMAIL_REFRESH_TOKEN` preenchidos — **a conciliação de Pix por e-mail está ativa em produção**.
  `GET /api/billing/plans` confirma `payment.configured: true`.

### O que ainda falta em produção

> Atualizado em 24/12/2026. Os cinco serviços (`api`, `web`, `worker`, `mail-gateway`, `Postgres`)
> estão no ar e saudáveis; `ANTHROPIC_API_KEY` está setada e validada contra a API da Anthropic.

- **`META_SYSTEM_USER_TOKEN` ausente.** A integração com a Meta fica desligada até concluir o App
  Review e criar o System User. O worker avisa no boot, e o upload de criativo para a Meta não roda.
- **Conta operacional do Google Ads (`609-053-1954`) em rascunho.** O cadastro nunca foi concluído,
  então ela não veicula. A ação de conversão vive na MCC `562-819-3164`; quando a conta sair do
  rascunho, precisa ser apontada para o rastreamento de conversões do gerente.

### Câmbio para exibição de preços

Todo preço é fixado e cobrado em **reais**, por Pix. Quando a interface está em outro idioma, o front converte
os valores para a moeda de exibição do locale (`displayCurrency` em `apps/web/src/app/core/i18n/locales.ts`)
usando o **dólar como pivô**: real para dólar, dólar para a moeda local. As cotações vêm de
`GET /api/fx` (`apps/api/src/fx/`), que consulta o provedor configurado uma vez a cada 12 horas e guarda em
memória; se o provedor falhar, serve a última cotação boa marcada como `stale` e, sem nenhuma, uma tabela
estática de fallback. O front prefixa valores convertidos com `≈`, mostra o aviso `price.converted` nas
telas de planos e cobrança e mantém o valor exato em reais nas instruções de Pix
(`formatTransactionCurrency`). O campo de orçamento do assistente de campanha aceita o valor na moeda
local e grava em centavos de real.

| Variável               | O que é                                                                          |
| ---------------------- | -------------------------------------------------------------------------------- |
| `FX_PROVIDER_URL`      | URL que devolve cotações contra o dólar (padrão `https://open.er-api.com/v6/latest/USD`); `off` desliga e usa só o fallback |
| `FX_CACHE_TTL_MINUTES` | Validade da cotação em memória, em minutos (padrão 720, mínimo 5)                |

### Texto do anúncio por IA

Quando a campanha não tem `adCopy` e o anunciante marcou `aiCopyAllowed`, o lançador pede ao
`CampaignCopyService` (`apps/api/src/campaigns/launcher/campaign-copy.service.ts`) uma linha de até 150
caracteres escrita pelo Claude a partir do perfil e do briefing, validada contra os termos proibidos das
plataformas e gravada em `Campaign.aiAdCopy` para reuso nas tentativas seguintes. Sem `ANTHROPIC_API_KEY`, ou
se o modelo não entregar uma linha válida em duas tentativas, cai no texto padrão por idioma. O anunciante
não é avisado desse texto nem dos ajustes de duração do trailer; os Termos de uso dizem isso expressamente.

### Armazenamento de arquivos

Os uploads de produção vão para o **Cloudflare R2** desde 24/12/2026. O volume do Railway ainda
existe no serviço `api`, mas está vazio e não é mais lido.

| Propriedade | Valor                                                            |
| ----------- | ---------------------------------------------------------------- |
| Bucket      | `loopgate` (privado)                                              |
| Protocolo   | S3-compatível                                                     |
| Região      | `auto`, com dica de localização **WNAM** (os serviços rodam em `sfo`) |
| Endpoint    | `https://f59efedb0e6efd9d10706f381334d7a1.r2.cloudflarestorage.com` |
| URL style   | path                                                              |
| Credencial  | Account API token escopado só a esse bucket, permissão Object Read & Write |

O código tem os dois drivers em `apps/api/src/storage/` (`local-storage.service.ts` e
`s3-storage.service.ts`), escolhidos por `STORAGE_DRIVER` (`disk` ou `s3`):

| Variável                 | O que é                                                         |
| ------------------------ | --------------------------------------------------------------- |
| `STORAGE_DRIVER`         | `disk` ou `s3`. Sem valor explícito, cai em `s3` quando bucket e chaves existem |
| `S3_ENDPOINT`            | Endpoint do R2                                                   |
| `S3_REGION`              | `auto`                                                           |
| `S3_BUCKET`              | `loopgate`                                                       |
| `S3_ACCESS_KEY_ID`       | Credencial de acesso                                             |
| `S3_SECRET_ACCESS_KEY`   | Segredo da credencial                                            |
| `S3_URL_STYLE`           | `path` no R2 (tem precedência sobre `S3_FORCE_PATH_STYLE`)       |
| `S3_PUBLIC_BASE_URL`     | **Deixe vazio.** É o que mantém o bucket privado                 |
| `STORAGE_SIGNED_URL_TTL` | Validade da URL assinada, em segundos (padrão 300)               |

**Como o arquivo chega ao navegador sem bucket público:** `PublicUploadsController` confere se a
chave existe, gera uma URL assinada e devolve um `302` para ela. Por isso `S3_PUBLIC_BASE_URL` fica
vazio — não há domínio público nem `r2.dev` envolvido.

⚠ Cada visualização custa **duas operações Classe B** no R2: o `HeadObject` do `exists()` e o
`GetObject` que o navegador faz na URL assinada. O free tier dá 10 milhões por mês, e o redirect
carrega `Cache-Control: max-age=60`. Se um dia apertar, dá para cortar metade dispensando o
`exists()`.

⚠ `useStaticAssets` só é registrado quando o driver é `local` (`apps/api/src/main.ts`). Antes disso
ele era incondicional, e qualquer arquivo presente no volume sombreava o objeto do bucket.

### Envio de e-mail (`mail-gateway` + Brevo)

**Decisão de arquitetura: o e-mail transacional deixa de sair pelo Resend.** Passa a sair de
**`no-reply@sylux.com.br`** por um microserviço **`mail-gateway`** no mesmo projeto Railway:

1. A API fala **SMTP** com o gateway em **`mail-gateway.railway.internal`** (IPv6), pela rede
   privada interna do projeto. O gateway **não escuta na internet pública**.
2. O gateway converte a mensagem e entrega por **HTTPS na API do Brevo**:
   `POST https://api.brevo.com/v3/smtp/email`.

**O porquê:** o Railway **bloqueia SMTP de saída**. Um cliente SMTP falando direto com um servidor
externo simplesmente não conecta de dentro do projeto. O gateway resolve trocando o transporte de
saída para HTTPS — que passa — sem obrigar a API a abandonar o SMTP.

**No ar desde 24/12/2026.** A API roda com `MAIL_DRIVER=smtp` apontando para
`mail-gateway.railway.internal:2525`, e o `RESEND_API_KEY` foi removido do serviço — não há mais
fallback para o Resend.

O domínio `sylux.com.br` está **autenticado no Brevo** (código de verificação, dois CNAMEs de DKIM,
`rua` no DMARC e os três CNAMEs de marca, todos na zona da Hostinger). Domínio autenticado libera
qualquer endereço nele como remetente, então `no-reply@sylux.com.br` não precisa de cadastro
individual.

⚠ Enquanto o domínio não estava autenticado, o Brevo **recusava** as mensagens saindo de
`no-reply@`. Se o painel de logs do Brevo mostrar `Erro` em alguma data anterior a 24/12/2026, foi
isso.

## Credenciais de login

### Google

1. Em [console.cloud.google.com](https://console.cloud.google.com/apis/credentials) crie um "OAuth client ID" do tipo Web application.
2. Em "Authorized JavaScript origins" adicione `http://localhost:4200` (dev) e `https://loopgate.sylux.com.br` (produção).
3. Copie o Client ID para `GOOGLE_CLIENT_ID`. Não é necessário client secret: o frontend usa o Google Identity Services e o backend valida o ID token com a biblioteca oficial.

## Credenciais de anúncios e métricas

Todas vivem no `.env` — o da raiz para o Compose, o de `apps/api/` para o dev. Os dois são ignorados pelo git, assim
como os arquivos `client_secret_*.json` que o Google Cloud baixa ao criar um OAuth client. O `.env.example` carrega
exatamente as mesmas chaves, sempre com valor vazio ou placeholder: nunca copie um valor real para ele.

### Google Ads

A integração fala com a **Google Ads API v26**.

O developer token deixou de existir: o Google encerrou esse mecanismo em 09/09/2026. Não há mais header
`developer-token` na requisição e o nível de acesso (teste, básico ou padrão) passou a ser uma propriedade do próprio
projeto do Google Cloud que gerou as credenciais OAuth. A variável `GOOGLE_ADS_DEVELOPER_TOKEN` foi removida do
projeto — se ela ainda aparecer em algum `.env` antigo, pode apagar.

| Variável                          | O que é                                                            |
| --------------------------------- | ------------------------------------------------------------------ |
| `GOOGLE_ADS_OAUTH_CLIENT_ID`      | Client ID do OAuth client (tipo *Desktop app*) do projeto do Cloud  |
| `GOOGLE_ADS_OAUTH_CLIENT_SECRET`  | Client secret do mesmo OAuth client                                 |
| `GOOGLE_ADS_REFRESH_TOKEN`        | Refresh token gerado uma única vez, logado na conta que opera as campanhas |
| `GOOGLE_ADS_LOGIN_CUSTOMER_ID`    | Conta administradora (MCC) `5628193164`, sem hífens                 |
| `GOOGLE_ADS_CUSTOMER_ID`          | Conta de anúncios operada, sem hífens                               |
| `GOOGLE_ADS_CONVERSION_ID`        | ID da conversão usada no acompanhamento                             |
| `GOOGLE_ADS_CONVERSION_LABEL`     | Label dessa mesma conversão                                         |

O escopo do refresh token é `https://www.googleapis.com/auth/adwords`.

### GA4

Propriedade e fluxo web de `loopgate.sylux.com.br`: `GA4_MEASUREMENT_ID` é o ID de métrica `G-2WGDTMD01F` (o mesmo que
está na tag do `index.html`), com `GA4_PROPERTY_ID` e `GA4_STREAM_ID` identificando a propriedade e o fluxo.
`GA4_API_SECRET` é a única dessas quatro que é segredo. Ela alimenta o `Ga4Service`
(`apps/api/src/analytics/`), que manda o evento `purchase` pelo Measurement Protocol quando o Pix é
confirmado — o envio pelo servidor sobrevive a bloqueador de anúncios e a quem fecha a aba antes do
redirect.

Para o GA4 não contar um usuário novo a cada compra, o evento precisa do `client_id` do visitante.
O front lê o cookie `_ga` no checkout (`ConsentService.gaClientId()`), manda junto no `POST
/api/billing/checkout`, e a API grava em `Order.gaClientId`. Sem esse valor o evento simplesmente
não é enviado, em vez de ir com um id inventado.

### Conversão no Google Ads

A ação de conversão `LoopGate - Assinatura paga` vive na MCC `562-819-3164`. O site carrega a tag
com `gtag('config', 'AW-18648562903')` no `consent-bootstrap.js`, e `ConsentService.reportPurchase()`
dispara `send_to: AW-18648562903/ldoACInDhNQdENf5qbxF` com valor, moeda e `transaction_id` no momento
em que o pedido vira `PAID` — o mesmo ponto que dispara o `Purchase` do pixel da Meta.

⚠ A CSP do nginx precisa liberar `www.googleadservices.com` e `googleads.g.doubleclick.net` em
`script-src` e `connect-src`. Sem isso a tag é bloqueada em silêncio e a conversão nunca registra.

### YouTube

`YOUTUBE_CHANNEL_ID` é o canal `UCMUUjLpkBFq8V5cohJNuUvw` e `YOUTUBE_REFRESH_TOKEN` é o refresh token da conta dona do
canal — gerado do mesmo jeito que o do Google Ads, trocando o escopo.

### Meta

`META_APP_ID` e `META_APP_SECRET` vêm do app no Meta for Developers; `META_SYSTEM_USER_TOKEN` é o token do system user
do portfólio (`META_BUSINESS_ID`), usado para operar a conta de anúncios (`META_AD_ACCOUNT_ID`, no formato
`act_...`) e a página (`META_PAGE_ID`). O pixel fica em `META_PIXEL_ID` e `META_CAPI_TOKEN` é o token da Conversions
API, necessário só para mandar eventos pelo servidor. `META_IG_USER_ID` é a conta do Instagram vinculada à página,
opcional enquanto não houver publicação por lá.

## Planos, Pix e liberação automática

Três planos, definidos em `apps/api/src/billing/plans.ts`:

| Plano    | Preço        | Período  | Limite de redes | Extras                                          |
| -------- | ------------ | -------- | --------------- | ----------------------------------------------- |
| Teste    | R$ 0,00      | 30 dias  | 8               | Link no ar durante todo o teste                 |
| Mensal   | R$ 27,00     | mês      | 30              | Trailers com IA, capas de vídeo, métricas       |
| Anual    | R$ 270,00    | ano      | ilimitado       | Domínio próprio, atendimento prioritário        |

### Indicações e crédito de tráfego

Não existe teto fixo de tráfego pago: o crédito é acumulado por indicação. Cada pessoa tem um link rastreável
(`PUBLIC_URL/convite/<código>`, oito caracteres gerados na primeira leitura de `/api/referrals`). O fluxo:

1. A visita ao link cria um `Referral` com status `VISITED`, identificado por um hash de código + IP + user agent.
2. Se a pessoa criar a conta, o código viaja junto com o login (`referralCode`) e o registro vira `JOINED`.
   Quem indicou recebe uma notificação.
3. Quando esse convidado paga o plano **Mensal** (R$ 27,00), o registro vira `CONVERTED` e
   `REFERRAL_REWARD_CENTS` (padrão R$ 20,00) é somado em `User.trafficCreditCents`.

Além das indicações, o crédito pode ser comprado direto no painel: `POST /api/billing/credits/checkout` abre
uma `Order` com `kind = TRAFFIC_CREDIT` e o valor do pacote escolhido (R$ 20, R$ 50, R$ 100 ou R$ 200, em
`apps/api/src/billing/credits.ts`). Quando o Pix é reconhecido, `activate` desvia para `creditTraffic` e soma o
valor em `User.trafficCreditCents` sem tocar na assinatura. O alcance estimado sai de `TRAFFIC_REACH_PER_BRL`
(padrão 150 pessoas por real).

Enquanto o convidado não assina, quem indicou pode lembrá-lo pelo sino do header: `POST /api/referrals/:id/nudge`
cria uma notificação para o convidado (uma a cada 20 h) e devolve a mensagem pronta para colar no chat.

A assinatura de teste é criada sozinha na primeira leitura de `/api/me`, contada a partir da data de criação da conta.
Quando o período termina, o status vira `EXPIRED` e o backend passa a bloquear novas redes e a geração de trailers —
a página pública continua no ar.

## URLs por idioma

O idioma vem do IP (headers de edge ou lookup em `/api/geo`), do navegador e de uma escolha manual guardada em
`loopgate.locale` — e a URL acompanha. O mapa de slugs fica em `apps/web/src/app/core/i18n/routes.ts`:

| Rota      | pt-BR               | en-US/en-GB            | es-ES              | fr-FR                       | de-DE             |
| --------- | ------------------- | ---------------------- | ------------------ | --------------------------- | ----------------- |
| Entrar    | `/entrar`           | `/login`               | `/acceder`         | `/connexion`                | `/anmelden`       |
| Planos    | `/planos`           | `/plans`               | `/planes`          | `/offres`                   | `/tarife`         |
| Painel    | `/painel`           | `/dashboard`           | `/panel`           | `/tableau-de-bord`          | `/dashboard`      |
| Assinatura| `/painel/assinatura`| `/dashboard/subscription` | `/panel/suscripcion` | `/tableau-de-bord/abonnement` | `/dashboard/abo` |
| Começar   | `/painel/comecar`   | `/dashboard/start`     | `/panel/empezar`   | `/tableau-de-bord/demarrer` | `/dashboard/start`|
| Convite   | `/convite/:code`    | `/invite/:code`        | `/invitacion/:code`| `/invitation/:code`         | `/einladung/:code`|
| Privacidade | `/privacidade`    | `/privacy`             | `/privacidad`      | `/confidentialite`          | `/datenschutz`    |
| Termos    | `/termos`           | `/terms`               | `/terminos`        | `/conditions`               | `/agb`            |

Japonês, chinês, árabe e hebraico usam os slugs em inglês. Todas as variantes são registradas no roteador, então
qualquer uma abre a página; `LocalizedRoutes` reescreve a URL (`replaceUrl`) para a do idioma ativo, preservando
query e fragmento. `/app`, `/app/assinatura` e `/app/comecar` continuam valendo como aliases antigos e são
reescritos da mesma forma. Os `hreflang` do `SeoService` apontam para a URL de cada idioma.

Todo slug de primeiro nível está em `RESERVED_USERNAMES` (`apps/api/src/common/utils/username.ts`) para não
colidir com a rota `/:username` da página pública.

### Fluxo do pagamento

1. A pessoa escolhe o plano em `/app/assinatura` e informa **o nome completo do titular da conta que vai pagar**.
2. O backend abre um `Order` com referência própria (`LG-XXXXXX`), o valor do plano e uma janela de
   `PAYMENTS_MATCH_WINDOW_MINUTES` minutos (padrão e **teto** de 5), e devolve a chave Pix. Passada a janela, a
   cobrança vira `EXPIRED`.
3. Um watcher lê apenas os e-mails de `PAYMENTS_SENDER` (`todomundo@nubank.com.br`) pela Gmail API. Cada mensagem é
   gravada uma única vez (`Payment.messageId` é unique). O ritmo é adaptativo: **enquanto existe cobrança aberta** a
   caixa é varrida a cada `PAYMENTS_FAST_POLL_MS` (padrão 1000ms) olhando só os últimos `PAYMENTS_FAST_LOOKBACK_MIN`
   minutos; sem cobrança aberta, cai para `PAYMENTS_POLL_INTERVAL_SEC` segundos com `PAYMENTS_LOOKBACK_HOURS` de
   histórico. Além disso, abrir o checkout e cada consulta de `GET /billing/orders/:id` disparam uma varredura na hora
   (`PaymentsPulse`), coalescida por `PAYMENTS_MIN_SWEEP_GAP_MS` para não duplicar chamadas à Gmail API — a própria
   resposta do polling já sai com o pagamento casado. A interface pergunta de segundo em segundo, então o intervalo
   entre o e-mail entrar na caixa e o acesso ser liberado fica em torno de 1 a 2 segundos.
4. Para casar, o e-mail precisa ser de **crédito**, com o valor exato do plano e **dentro da janela da cobrança** —
   é só isso. Não há conferência de nome do pagador.
5. Confirmado: o `Order` vira `PAID`, a assinatura vira `ACTIVE` (somando ao período restante, se houver), sai o
   e-mail de boas-vindas com o comprovante e a interface leva a pessoa para a tela de perfil em `/app`.

**O casamento é só por valor + horário, e isso abre lacunas conhecidas de falso-positivo.** Se duas cobranças do
mesmo plano estiverem abertas na mesma janela de 5 minutos, o pagamento libera a que foi aberta mais perto do horário
do e-mail — pode ser a da pessoa errada. Se o pagador do Pix não for o titular declarado no checkout, o acesso é
liberado do mesmo jeito. Os dois casos saem como `warn` no log do watcher (`PaymentsService`), com a referência da
cobrança, o nome declarado e o nome que veio do banco, para auditoria manual.

### Configurando o Pix

```
PIX_KEY=chave-aleatoria-ou-email-do-recebedor
PIX_RECEIVER_NAME=Nome do titular como cadastrado no banco
PIX_CITY=SAO PAULO
PIX_POSTAL_CODE=05409000
PIX_BANK=Nubank
```

Sem `PIX_KEY` e `PIX_RECEIVER_NAME` a assinatura paga fica indisponível na interface (o plano de teste continua
funcionando) e a API recusa o checkout.

**O BR Code é gerado por cobrança, nunca colado pronto.** `apps/api/src/billing/pix-brcode.ts` monta o payload EMV
(com CRC16-CCITT) usando o valor do plano e o `txid` derivado da referência da cobrança. Um código estático copiado
do app do banco carrega o valor embutido no campo `54`, então serviria para um plano só — o anual cobraria o preço do
mensal. O teste `pix-brcode.spec.ts` reproduz byte a byte um código emitido pelo banco, para garantir que a montagem
continua compatível.

No frontend, `apps/web/src/app/shared/pix-qr/pix-qr.ts` usa `qrcode-generator` apenas para obter a matriz e desenha o
SVG próprio: cartão Paper (contraste que escaneia bem sobre o fundo escuro), módulos arredondados, olhos em
quadrado-pílula e a marca do LoopGate no centro, com correção de erro `H` para tolerar o recorte central.

### Dando acesso à caixa de entrada (Gmail API)

O watcher usa OAuth 2.0 com refresh token — nunca a senha da conta.

1. No [Google Cloud Console](https://console.cloud.google.com/apis/credentials), no mesmo projeto do login, habilite a
   **Gmail API**.
2. Crie um **OAuth client ID** do tipo *Desktop app* (ou Web, com `http://localhost` nas Redirect URIs).
3. Na tela de consentimento, adicione a conta que recebe os avisos do banco (`luis.hdsg@gmail.com`) como usuário de
   teste e o escopo `https://www.googleapis.com/auth/gmail.readonly`.
4. Gere o refresh token uma única vez, logado nessa conta, pelo
   [OAuth Playground](https://developers.google.com/oauthplayground) (engrenagem → *Use your own OAuth credentials*) ou
   pelo fluxo de linha de comando do seu gerador preferido.
5. Preencha:

```
GMAIL_USER=luis.hdsg@gmail.com
GOOGLE_OAUTH_CLIENT_ID=...apps.googleusercontent.com
GOOGLE_OAUTH_CLIENT_SECRET=...
GMAIL_REFRESH_TOKEN=1//...
```

Faltando qualquer um dos três, o watcher sobe desligado e avisa no log; o resto da API funciona normalmente.
`POST /api/payments/sync` (role `ADMIN`) força uma varredura e devolve o relatório — útil para testar a configuração.

### E-mail transacional

> **⚠ O Resend está de saída.** Por decisão de arquitetura, o envio passa a sair de
> `no-reply@sylux.com.br` por um microserviço `mail-gateway` que entrega via API do Brevo — veja
> [Envio de e-mail (`mail-gateway` + Brevo)](#envio-de-e-mail-mail-gateway--brevo). Até a troca
> acontecer, o que vale é o que está descrito abaixo.

`MAIL_DRIVER` escolhe por onde sai o e-mail de boas-vindas:

| Driver   | Variáveis                                                  | Quando usar                          |
| -------- | ---------------------------------------------------------- | ------------------------------------ |
| `log`    | —                                                          | Desenvolvimento: só escreve no log   |
| `resend` | `RESEND_API_KEY`, `MAIL_FROM`, `MAIL_REPLY_TO`             | Produção com domínio verificado      |
| `smtp`   | `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` | Caixa própria (ex.: e-mail da Hostinger) |

Para o driver `resend`, o domínio remetente precisa estar verificado no Resend: três registros na zona do domínio
(TXT `resend._domainkey` com o DKIM e os CNAMEs `rsend` e `send`). **Não adicione o MX de recebimento** que o Resend
também oferece — ele aponta o domínio raiz para o Resend e derruba o e-mail que já existe ali. Sem domínio verificado
só dá para enviar de `onboarding@resend.dev`, que entrega exclusivamente para o dono da conta.

O template está em `apps/api/src/mail/templates/welcome.ts`: Ink/Paper, hierarquia só por opacidade, cantos de 24px e
tabelas para sobreviver aos clientes de e-mail. Ele mostra o plano, o valor, o pagador identificado, o documento
mascarado quando o banco envia, a referência da cobrança e a validade.

## Idiomas, região e formatos

A interface se adapta sozinha ao visitante, sem recarregar a página. Dez locales acompanhados:
`pt-BR`, `en-US`, `en-GB`, `es-ES`, `fr-FR`, `de-DE`, `ja-JP`, `zh-CN`, `ar-SA` e `he-IL` — os dois últimos em RTL.

### Como o idioma é escolhido

Quem entra de qualquer país cai direto no idioma daquela região. A ordem de decisão está em
`core/i18n/locale-resolver.ts`:

1. Escolha manual guardada em `localStorage` — sempre vence (o seletor de idioma grava aqui).
2. `?lang=` / `?hl=` na URL — útil para links e campanhas.
3. **País estimado pelo IP** (`GET /api/geo`) → idioma predominante da região, incluindo a variante
   (`GB` → `en-GB`, `PT` → `pt-BR`, `AT` → `de-DE`).
4. `navigator.languages`, quando o país não é coberto pelos idiomas que acompanhamos ou quando a
   geolocalização falha.
5. `en-US` como padrão neutro.

O IP é o sinal principal, mas não o único: sem país resolvido a decisão cai para o navegador, e a
escolha manual sempre prevalece sobre os dois. Na primeira visita o app espera no máximo 1,2 s pela
geolocalização antes de pintar (`REGION_WAIT_MS`), para não trocar de idioma na frente do visitante;
a resposta fica em `sessionStorage` e as próximas navegações são instantâneas. Se a geolocalização
chegar depois desse limite, a troca acontece em tempo real, sem recarregar.

### Geolocalização aproximada

`GET /api/geo` responde `{ ip, country, region, city, timezone, languages, source }`. A ordem de
resolução é: headers de borda (`cf-ipcountry`, `x-vercel-ip-country`, `x-appengine-country` e os
campos de região/cidade/fuso equivalentes) → consulta por IP no provedor configurado → nada.
Endereços privados nunca são consultados e cada IP fica em cache por `GEOIP_CACHE_TTL_MINUTES`.

| Variável                  | Padrão                  | Descrição                                           |
| ------------------------- | ----------------------- | --------------------------------------------------- |
| `GEOIP_URL`               | `https://ipwho.is/{ip}` | Template da consulta, com `{ip}` e opcional `{token}` |
| `GEOIP_TOKEN`             | —                       | Token do provedor, quando exigido                    |
| `GEOIP_CACHE_TTL_MINUTES` | `720`                   | Validade do cache em memória                         |

Já vem com um provedor público gratuito, então a detecção funciona sem configuração. Para
desligar a consulta externa use `GEOIP_URL=off` — aí valem só os headers do CDN (atrás da
Cloudflare, por exemplo, `cf-ipcountry` já resolve tudo sem chamada nenhuma). Em volume alto, troque
por um provedor com contrato ou ponha o site atrás de um CDN que envie o país: o plano gratuito do
provedor padrão tem limite mensal, e o app simplesmente cai para o idioma do navegador quando a
consulta falha. O parser aceita os formatos usuais (`country_code`/`countryCode`, `region`/
`region_name`, `timezone` como string ou objeto `{ id }`).

### Formatos regionais

`I18nService` expõe os formatadores baseados em `Intl`: datas, horas (12h/24h conforme o locale),
números com os separadores locais, percentuais, listas, tempo relativo, tamanho de arquivo e moeda.
O fuso vem da geolocalização (ou do navegador).

**Preços não são convertidos.** A cobrança é por Pix e segue em BRL em qualquer idioma: muda só a
notação (`R$ 27,00`, `R$ 27.00`, `٢٧٫٠٠ R$`). `TRANSACTION_CURRENCY` em `core/i18n/locales.ts`
registra essa regra.

### Onde ficam os textos

| Arquivo                                   | Conteúdo                                                   |
| ----------------------------------------- | ---------------------------------------------------------- |
| `core/i18n/messages/pt-BR.ts`             | Catálogo base: define as chaves e tipa os demais            |
| `core/i18n/messages/<locale>.ts`          | Traduções (carregadas sob demanda, um chunk por locale)     |
| `core/i18n/legal/`                        | Política de privacidade e termos (pt e en)                  |
| `core/i18n/seo.service.ts`                | `title`, `description`, Open Graph, canonical e `hreflang`  |

Nos componentes o acesso é `t('chave', { parâmetro })`, um método do `I18nService` lido dentro do
template — como ele lê signals, trocar de idioma redesenha a tela na hora. Plurais usam
`Intl.PluralRules` (`chave.one`, `chave.other`, e as formas extras de árabe e hebraico);
`**trechos**` viram `<strong>` pelo componente `app-rich`.

Para adicionar um idioma: registre o locale em `core/i18n/locales.ts` (direção, ciclo de horas,
moeda de exibição), mapeie os países em `COUNTRY_LOCALE`, crie `messages/<locale>.ts` a partir do
catálogo base e registre o loader em `messages/index.ts`. O TypeScript acusa qualquer chave faltando.

Os documentos legais seguem apenas em português e inglês: o original é o português (é ele que vale
juridicamente) e as demais línguas recebem a versão em inglês com um aviso de tradução de cortesia.

## Console administrativo (Sylux Hub)

O painel de administração do LoopGate vive no **Sylux Hub** (repositório `sylux`, rota `/hub/loopgate`).
Esta API é a porta de entrada do hub: ele fala só com **`/api/v1`** daqui. O login tem duas etapas: e-mail e
senha do administrador e, em seguida, o código de 6 dígitos de um aplicativo autenticador (TOTP). No hub, a URL
base é a origem da API com o prefixo: `https://loopgate.sylux.com.br/api`.

| Variável                  | Para que serve                                                                                 |
| ------------------------- | ---------------------------------------------------------------------------------------------- |
| `HUB_UPSTREAM_URL`        | Endereço da API da Sylux (sem `/v1`). Com ela, quem confere a senha do hub é a API da Sylux.   |
| `HUB_UPSTREAM_TIMEOUT_MS` | Tempo máximo de espera pela API da Sylux. Padrão: 10000.                                       |
| `HUB_ORIGIN`              | Origens do hub autorizadas, separadas por vírgula (ex.: `https://sylux.com.br`).               |
| `HUB_ADMIN_EMAIL`         | E-mail do administrador do console. Sem ele o hub não entra.                                   |
| `HUB_ADMIN_PASSWORD`      | Só sem `HUB_UPSTREAM_URL`: senha própria do console (mínimo de 16 caracteres), para uso local. |
| `HUB_SESSION_TTL_HOURS`   | Validade da sessão aberta depois do código. Padrão: 12 horas.                                  |
| `HUB_COOKIE_SAMESITE`     | `SameSite` do cookie `lg_hub`: `lax`, `none` ou `strict`.                                      |

Login em duas etapas (vale nos dois modos):

1. `POST /api/v1/auth/login` com `{ email, password }`. O e-mail é comparado com `HUB_ADMIN_EMAIL` e a senha é
   conferida pela API da Sylux (ou por `HUB_ADMIN_PASSWORD`, sem `HUB_UPSTREAM_URL`). Nenhuma sessão é aberta: a
   resposta traz só um `challenge` de uso único, válido por 5 minutos (15 no primeiro acesso).
2. No primeiro acesso a resposta traz também `enrollment`, com o segredo TOTP e o endereço `otpauth://` que o hub
   mostra como QR code e como chave para copiar. O segredo deixa de ser devolvido assim que um código é aceito.
3. `POST /api/v1/auth/mfa/verify` com `{ challenge, code }`. Só aqui a sessão nasce: cookie `lg_hub` (hash do
   token em `HubSession`) e, com `HUB_UPSTREAM_URL`, os cookies `sx_` da API da Sylux, que ficam cifrados em
   `HubMfaChallenge` até o código ser aceito.

O segredo fica cifrado (AES-256-GCM, chave derivada de `JWT_ACCESS_SECRET`) em `HubMfa`. Cada desafio aceita no
máximo 5 tentativas e um código já usado não é aceito de novo. Toda rota do hub exige o cookie `lg_hub`, então
uma sessão da API da Sylux sem a segunda etapa não passa por aqui. Para trocar de aparelho autenticador, apague a
linha de `HubMfa`: o próximo login mostra um QR code novo. Trocar `JWT_ACCESS_SECRET` também exige isso.

Como funciona com `HUB_UPSTREAM_URL` (produção):

- `/api/v1/healthz`, `/api/v1/readyz` e toda rota `/api/v1/*` que não seja do LoopGate nem de `auth` são
  repassadas à API da Sylux, com status e corpo devolvidos como vieram. É ela quem confere a senha.
- O cookie de sessão que a API da Sylux emite volta ao navegador renomeado com o prefixo `sx_` e restrito a
  `/api/v1`. Só os cookies `sx_` seguem para a API da Sylux; os cookies dos usuários do LoopGate nunca vão.
- As rotas `/api/v1/loopgate/*` são respondidas aqui. Antes de cada uma, a API pergunta à Sylux
  (`GET /v1/auth/session`) se a sessão vale; a resposta fica guardada por 30 segundos. Se a API da Sylux
  estiver fora do ar, o hub recebe 502 e nenhum dado é entregue.
- Sem `HUB_UPSTREAM_URL`, vale a senha própria: `POST /api/v1/auth/login` confere `HUB_ADMIN_PASSWORD` em tempo
  constante.
- Toda rota do hub valida o header `Origin` contra `HUB_ORIGIN`; escrita sem `Origin` é recusada.
- Desativar ou reativar uma conta e remover uma rede social ficam registrados em `HubAuditEntry`, com o motivo,
  a sessão e o nome do administrador.

| Método | Rota                                                  | O que devolve ou faz                                              |
| ------ | ----------------------------------------------------- | ----------------------------------------------------------------- |
| GET    | `/api/v1/loopgate/overview`                           | Totais de perfis, links, cliques e visualizações                  |
| GET    | `/api/v1/loopgate/users`                              | Contas com situação, criação, último acesso e tempo de uso        |
| GET    | `/api/v1/loopgate/users/:id`                          | Detalhe da conta: redes, uso por dia, locais de acesso, convites  |
| POST   | `/api/v1/loopgate/users/:id/suspend`                  | Desativa a conta, revoga as sessões e tira a página pública do ar |
| POST   | `/api/v1/loopgate/users/:id/reactivate`               | Reativa a conta                                                   |
| DELETE | `/api/v1/loopgate/users/:id/socials/:kind/:socialId`  | Remove uma telinha (`link`) ou um ícone (`icon`) da conta         |
| GET    | `/api/v1/loopgate/users/:id/activity`                 | Log de atividade da conta                                         |
| GET    | `/api/v1/loopgate/activity`                           | Log de atividade de todas as contas                               |
| GET    | `/api/v1/loopgate/analytics?days=30`                  | Visitas da landing e dos perfis, cliques, cadastros e origens     |
| GET    | `/api/v1/loopgate/map`                                | Último local conhecido de cada conta e as ligações por convite    |
| GET    | `/api/v1/loopgate/profiles`, `/links`, `/domains`     | Listagens de perfis, links e domínios                             |

### O que passa a ser coletado

- **Atividade** (`ActivityEvent`): toda requisição de escrita feita por um usuário logado vira uma linha com a
  rota, o status, o IP, a cidade aproximada e o navegador. O corpo da requisição nunca é guardado.
- **Tempo na plataforma** (`UsageDay`): o app envia `POST /api/me/pulse` a cada 30 s enquanto a aba está visível
  e houve interação nos últimos 5 minutos. O servidor nunca credita mais tempo do que o decorrido.
- **Locais de acesso** (`AccessLocation`): país, região e cidade resolvidos pelo IP, com coordenadas
  arredondadas a duas casas (precisão de cidade), do primeiro acesso ao mais recente.
- **Visitas** (`PageVisit`): a landing e as páginas públicas enviam `POST /api/insights/visit`. Não há cookie nem
  identificador persistente: o visitante único do dia é um hash que muda a cada dia. Quem recusou a categoria
  de análise no banner de consentimento não é contado.

Ao excluir a própria conta, o usuário tem a atividade, os locais e o tempo de uso apagados junto.
**Essa coleta precisa estar descrita na política de privacidade** antes de ir ao ar.

## Segurança

- Access token JWT de curta duração (15 min) em memória no frontend; refresh token opaco válido por 10 dias contados do login (`REFRESH_TOKEN_TTL_DAYS`; a rotação não estende o prazo), em cookie `httpOnly`, `SameSite=Strict`, `Secure`, com rotação e detecção de reuso (a família inteira é revogada se um token antigo for reapresentado). Há uma janela de tolerância de 30 s após cada rotação para não derrubar a sessão quando duas abas ou uma navegação abortada fazem refresh ao mesmo tempo.
- Nonce por sessão enviado ao Google e conferido no backend.
- A conciliação de pagamentos é somente leitura na caixa de entrada (escopo `gmail.readonly`), aceita apenas o
  remetente configurado, grava cada mensagem uma única vez e exige valor exato + janela de tempo + nome do pagador.
- Endpoints de autenticação exigem o header `X-Requested-With` (força preflight CORS) e validam `Origin` contra `WEB_ORIGIN`.
- `helmet`, CORS restrito, rate limiting global e mais rígido em `/auth`, body limitado a 64 kB, `ValidationPipe` com whitelist.
- URLs de links passam por normalização: somente `http(s)` e `mailto`, sem credenciais embutidas, sem hosts privados, e cada plataforma só aceita seus próprios domínios.
- Usernames reservados (`api`, `app`, `entrar`, `admin`…) para não colidir com rotas.
- Nginx envia CSP, `X-Frame-Options`, `Referrer-Policy` e roda sem root; a API roda como usuário sem privilégios.
- Erros internos nunca vazam stack trace para o cliente.

## Testes e qualidade

```bash
npm test            # vitest da API (URL, username, plataformas, Pix e geolocalização)
npm --prefix apps/web test -- --no-watch   # vitest do Web (resolução de idioma e região)
npm run lint        # oxlint com análise de tipos
npm run build       # compila API e Web
```

Estado da suíte em 23/12/2026:

| Verificação      | Resultado                                  |
| ---------------- | ------------------------------------------ |
| Testes da API    | 408 passando                                |
| Testes do web    | 28 passando                                 |
| Build da API     | OK                                          |
| Build do web     | OK                                          |
| Lint             | 2 warnings, ambos em arquivos de teste      |

## Banco de dados

Modelos principais (ver `apps/api/prisma/schema.prisma`): `User`, `Identity` (vínculo com o Google), `Profile` (username, tema, cor), `Link` (plataforma, handle, URL, posição, cliques), `LinkClick` (eventos para analytics), `RefreshToken` (hash, família, expiração, revogação), `Subscription` (plano, status, fim do período), `Order` (cobrança: referência, valor, nome do pagador, janela) e `Payment` (e-mail do banco já lido: valor, pagador, score do casamento, cobrança vinculada).

Para criar uma nova migration após alterar o schema: `npm run db:migrate`.

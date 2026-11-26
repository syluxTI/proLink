# Lync

Sua bio na internet: a pessoa entra com Google ou Apple, cadastra as redes sociais e recebe um endereço único (`seudominio.com/seunome`). Quem abre a página vê as redes como apps dentro de uma tela de celular, com visual minimalista inspirado no design da Apple.

## Stack

| Camada   | Tecnologia                                                                 |
| -------- | -------------------------------------------------------------------------- |
| Frontend | Angular 22 (standalone, signals, lazy routes), SCSS, Angular CDK, GSAP, anime.js, Three.js |
| Backend  | NestJS 12 (ESM, TypeScript 6), Prisma 7, class-validator, helmet, throttler |
| Banco    | PostgreSQL 17 em Docker                                                     |
| Infra    | Docker Compose (db + api + web/nginx)                                       |

## Estrutura

```
lync/
├── apps/
│   ├── api/        NestJS + Prisma (porta 3000, prefixo /api)
│   └── web/        Angular + nginx (porta 8080 no Docker, 4200 em dev)
├── docker-compose.yml
├── .env.example    variáveis do Compose (produção)
└── package.json    atalhos (npm run dev:api, dev:web, up, down…)
```

### Motion e visual

- **Three.js**: fundo "aurora" em shader (`AuroraScene`, cores derivadas da cor de destaque do perfil, tema claro/escuro) e ícones 3D flutuantes com textura dos logos no hero (`HeroScene`). Carregados com `@defer`, pausados fora da tela e com `prefers-reduced-motion` respeitado.
- **GSAP**: rolagem suave com inércia e atraso por elemento na landing (ScrollSmoother + `data-lag`), pin da vitrine (os três aparelhos travam no topo, os laterais descem em fade e o central desliza para a direita e vira o aparelho fixo do scrollytelling), marquee, tilt 3D dos aparelhos (`appTilt`), botões magnéticos (`appMagnetic`), reveal por scroll (`appReveal`) e Flip na reordenação dos links.
- **anime.js**: microinterações da tela de bio (ícones em mola, abertura/fechamento de app, dock), contadores (`appCountUp`), entradas de painel, login e sheets.

### Galeria de mini telas e trailers com o Claude

- A página pública é uma **galeria de mini telas**: cada rede vira um tile (tamanhos P, Larga, Alta, Grande) em uma grade dentro do aparelho. O tile mostra um **mini trailer em loop** quando existe, ou um preview estático (Open Graph da página + logo da plataforma).
- **Página pública sem simulação de celular**: cabeçalho limpo e galeria em container centralizado no desktop (4 colunas, tiles grandes, lightbox ao tocar) e tela cheia compacta no celular (2 colunas, 6 px de espaçamento). **Fundo personalizável** por perfil (`background`): aurora, gradiente, cor sólida ou imagem, com até 3 cores, ângulo e escurecimento; a cor do texto se adapta à luminância do fundo.
- **Lync AI (trailer ultrarrápido)**: no editor da rede, o botão "Deixe com o Lync AI" salva o link, o backend acessa a URL, extrai títulos e texto visível da página (além do Open Graph) e pede ao Claude um roteiro de 9 a 12 cenas de 0,7 a 1,3 s em `mood: hype`, com visual agressivo no player. Também disponível na sheet de trailer como ritmo "Lync AI rápido" (o clássico continua).
- **Vídeo na telinha**: a capa aceita vídeo MP4/WebM de até 10 s e 25 MB (duração validada no cliente e no servidor pelos átomos do MP4 / EBML do WebM, com `ffprobe` como reserva no Docker). Toca em loop no tile; um botão pequeno define áudio ativado/desativado (`coverMuted`). Navegadores só liberam som após interação, então o tile tenta tocar com som e cai para mudo se bloqueado.
- **Upload de imagens** (foto de perfil, imagem de fundo e capa de cada telinha): `POST /api/me/uploads?kind=avatar|background|cover` (multipart, até 5 MB). O servidor valida o conteúdo real com `sharp`, redimensiona, remove metadados e converte para WebP; os arquivos ficam em `UPLOADS_DIR` (volume `uploads_data` no Docker) e são servidos em `/api/uploads/...` com cache longo e CSP restritiva. URLs https externas continuam aceitas.
- **Modo de edição** no painel: botão "Editar layout" ativa o arraste direto no aparelho (CDK drag-drop + Flip), com badges para remover, mudar o tamanho (⤢) e gerar o trailer (✦).
- **Trailer**: a pessoa descreve o que posta naquela rede (e, no perfil, o próprio gosto). O backend monta o contexto (perfil, rede, handle, Open Graph, notas) e pede ao Claude um roteiro de 4 a 6 cenas em JSON validado (saída estruturada com Zod, `claude-opus-5` por padrão). O frontend renderiza as cenas com anime.js (título, declaração, lista, estatística, citação, chamada), com paleta e humor definidos pelo roteiro.
- Sem `ANTHROPIC_API_KEY` o sistema gera um roteiro padrão local a partir dos mesmos dados, para a funcionalidade continuar operando em desenvolvimento.
- Limites: 12 gerações por hora por IP, textos com tamanho máximo, URLs de preview só em hosts públicos (proteção contra SSRF: IPs privados bloqueados, redirecionamentos limitados, 512 kB e 6 s por requisição).

### Mobile

- Painel com três abas inferiores no celular (Telas, Redes, Perfil). A aba Telas mostra a página em tamanho real para editar com o dedo: toque longo e arraste para reordenar, badges de 34 px para remover, redimensionar e gerar trailer, barra de ações (Editar, Adicionar, Compartilhar, Abrir).
- Página pública em tela cheia no celular, sem moldura, respeitando as áreas seguras (notch e barra inferior).
- Sheets com botões fixos no rodapé, campos com fonte de 16 px (sem zoom automático no iOS), alvos de toque de 44 px e cena 3D do hero desligada em telas pequenas para economizar bateria.

### Rotas do frontend

| Rota           | Descrição                                            |
| -------------- | ---------------------------------------------------- |
| `/`            | Landing com mockups interativos                      |
| `/entrar`      | Login Google / Apple (+ login dev quando habilitado) |
| `/app/comecar` | Onboarding: escolha do endereço e nome               |
| `/app`         | Painel: redes, perfil, tema, cor, prévia ao vivo     |
| `/:username`   | Página pública ("telas dentro de uma tela")          |

### Endpoints da API

| Método | Rota                                | Auth   | Descrição                                   |
| ------ | ----------------------------------- | ------ | ------------------------------------------- |
| GET    | `/api/health`                       | não    | Health check (verifica o banco)             |
| GET    | `/api/auth/providers`               | não    | Quais provedores de login estão habilitados |
| POST   | `/api/auth/google`                  | não    | Troca ID token do Google por sessão         |
| POST   | `/api/auth/apple`                   | não    | Troca identity token da Apple por sessão    |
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
- `DEV_AUTH_ENABLED=true`: habilita um login local sem Google/Apple (só funciona fora de produção).
- `GOOGLE_CLIENT_ID` / `APPLE_CLIENT_ID`: opcionais em dev; veja a seção de credenciais.
- `ANTHROPIC_API_KEY`: chave da API da Anthropic para gerar os trailers com o Claude (sem ela, usa o roteiro local). `CLAUDE_MODEL` permite trocar o modelo (padrão `claude-opus-5`).

Depois:

```bash
npm run db:migrate
npm run dev:api
npm run dev:web
```

Abra `http://localhost:4200`. O dev server do Angular faz proxy de `/api` para `http://127.0.0.1:3000`.

## Rodando com Docker (produção)

```bash
cp .env.example .env
```

Preencha o `.env` da raiz:

- `WEB_ORIGIN`: origem pública do site (ex.: `https://lync.seudominio.com`). Em produção a API exige `https`.
- `JWT_ACCESS_SECRET`: 32+ caracteres aleatórios (`openssl rand -base64 48`).
- `POSTGRES_PASSWORD`: senha forte do banco.
- `GOOGLE_CLIENT_ID` e/ou `APPLE_CLIENT_ID`: ao menos um é obrigatório em produção.
- `COOKIE_SECURE=true` (exige HTTPS no proxy reverso da frente).
- `ANTHROPIC_API_KEY` (opcional) para os trailers com o Claude.

```bash
npm run up
npm run logs
```

O site sobe em `http://localhost:8080` (coloque um proxy reverso com TLS na frente, como Caddy ou Traefik). A API aplica as migrations do Prisma automaticamente ao iniciar. O banco só é exposto em `127.0.0.1:5432`.

## Credenciais de login

### Google

1. Em [console.cloud.google.com](https://console.cloud.google.com/apis/credentials) crie um "OAuth client ID" do tipo Web application.
2. Em "Authorized JavaScript origins" adicione `http://localhost:4200` (dev) e a origem de produção.
3. Copie o Client ID para `GOOGLE_CLIENT_ID`. Não é necessário client secret: o frontend usa o Google Identity Services e o backend valida o ID token com a biblioteca oficial.

### Apple

1. Em [developer.apple.com](https://developer.apple.com/account/resources/identifiers/list/serviceId) crie um App ID com "Sign in with Apple" e depois um **Services ID** (ex.: `com.seudominio.lync.web`).
2. Configure o Services ID com o domínio do site e a Return URL `https://seudominio.com/entrar`. A Apple não aceita `localhost`; para testar localmente use um túnel HTTPS (ngrok, cloudflared) e cadastre esse domínio.
3. Copie o identificador do Services ID para `APPLE_CLIENT_ID`. O backend valida o identity token com as chaves públicas JWKS da Apple.

## Segurança

- Access token JWT de curta duração (15 min) em memória no frontend; refresh token opaco de 30 dias em cookie `httpOnly`, `SameSite=Strict`, `Secure`, com rotação e detecção de reuso (a família inteira é revogada se um token antigo for reapresentado). Há uma janela de tolerância de 30 s após cada rotação para não derrubar a sessão quando duas abas ou uma navegação abortada fazem refresh ao mesmo tempo.
- Nonce por sessão enviado ao Google e à Apple e conferido no backend.
- Endpoints de autenticação exigem o header `X-Requested-With` (força preflight CORS) e validam `Origin` contra `WEB_ORIGIN`.
- `helmet`, CORS restrito, rate limiting global e mais rígido em `/auth`, body limitado a 64 kB, `ValidationPipe` com whitelist.
- URLs de links passam por normalização: somente `http(s)` e `mailto`, sem credenciais embutidas, sem hosts privados, e cada plataforma só aceita seus próprios domínios.
- Usernames reservados (`api`, `app`, `entrar`, `admin`…) para não colidir com rotas.
- Nginx envia CSP, `X-Frame-Options`, `Referrer-Policy` e roda sem root; a API roda como usuário sem privilégios.
- Erros internos nunca vazam stack trace para o cliente.

## Testes e qualidade

```bash
npm test            # vitest da API (validação de URL, username e plataformas)
npm run lint        # oxlint com análise de tipos
npm run build       # compila API e Web
```

## Banco de dados

Modelos principais (ver `apps/api/prisma/schema.prisma`): `User`, `Identity` (vínculo com Google/Apple), `Profile` (username, tema, cor), `Link` (plataforma, handle, URL, posição, cliques), `LinkClick` (eventos para analytics) e `RefreshToken` (hash, família, expiração, revogação).

Para criar uma nova migration após alterar o schema: `npm run db:migrate`.

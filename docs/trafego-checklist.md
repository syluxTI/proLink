# Checklist de veiculação paga — LoopGate

O que falta para a LoopGate veicular anúncios de verdade. O crédito já entra e já é reservado por
campanha, mas nenhum anúncio sobe sem as contas, as verificações e o render de vídeo abaixo.

Os itens marcados com **⚠ gargalo** levam semanas de aprovação e travam o cronograma inteiro —
peça esses primeiro, o resto do software pode ser construído enquanto espera.

Prazos são de experiência típica no Brasil, não promessa das plataformas.

---

## GADS — Google Ads e YouTube

- [ ] **Conta Google Ads sob uma MCC** · você · 1 dia
      Anote o `customer_id` de 10 dígitos e o `login_customer_id` da conta gerente.
- [ ] **Developer token com Basic Access** · você · 1 a 4 semanas · ⚠ gargalo
      Nasce em Test Access no API Center da MCC e não chama a API de produção. O pedido de Basic
      Access descreve o uso.
- [ ] **OAuth client e refresh token** · eu · 1 dia
      Projeto no Google Cloud, client ID e secret, e um refresh token de uma conta com acesso à MCC.
- [ ] **Verificação de Anunciante** · você · 3 a 10 dias · ⚠ gargalo
      Documentos do CNPJ e do representante legal. Sem ela o Google limita a veiculação.
- [ ] **Pagamento e dados fiscais na conta** · você · 1 dia
      Cartão com limite para o pico do mês ou faturamento mensal aprovado.
- [ ] **Canal no YouTube para os criativos** · você · 1 dia
      Anúncio de vídeo no Google exige o vídeo publicado no YouTube, ainda que não listado. Não
      existe upload de MP4 direto na campanha.
- [ ] **Canal verificado para upload por API** · você · 1 dia
      Verificação por telefone libera vídeos longos e uploads pela YouTube Data API.

## META — Instagram e Facebook

- [ ] **Business Manager com verificação de negócio** · você · 3 a 15 dias · ⚠ gargalo
      Cartão CNPJ, contrato social e comprovante de endereço. É pré-requisito do App Review.
- [ ] **Conta de anúncios com forma de pagamento** · você · 1 dia
      Guarde o identificador no formato `act_<id>`.
- [ ] **Página do Facebook e Instagram profissional** · você · 1 dia
      Nenhum anúncio da Meta roda sem uma Página. A conta do Instagram precisa estar vinculada a ela.
- [ ] **App e System User com token longo** · eu · 1 dia
      App no Meta for Developers, System User no Business Manager e token sem expiração para a API.
- [ ] **App Review das permissões de anúncio** · nós dois · 2 a 6 semanas · ⚠ gargalo
      `ads_management`, `business_management` e `pages_read_engagement`, com vídeo demonstrando o
      fluxo dentro do produto.
- [ ] **Pixel e token de CAPI** · eu · 1 dia
      Só necessário se a campanha for medir conversão, não apenas alcance e cliques.

## TRACK — Medição e consentimento

- [ ] **Propriedade GA4 e Measurement ID** · você · 1 dia
      O painel já aceita o `G-XXXXXXXXXX` por canal e valida o formato.
- [ ] **API Secret do Measurement Protocol** · você · 1 dia
      Necessário para mandar eventos pelo servidor em vez de depender do navegador do visitante.
- [ ] **Conversão no Google Ads: ID e label** · você · 1 dia
      O painel guarda o `AW-000000000`; o label da conversão ainda precisa de campo próprio.
- [ ] **Consentimento na página pública** · eu · 3 dias
      Banner de cookies e Consent Mode v2. Sem isso o GA4 e o Google Ads passam a descartar dados e
      a LGPD fica exposta.

## FISC — Fiscal, jurídico e caixa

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
- [ ] **Painel de aprovação** · eu · 3 dias
      Você aprova ou reprova cada campanha antes de ela ir ao ar, com motivo que volta para o
      usuário.
- [ ] **Render do trailer em MP4** · eu · 1 a 2 semanas · ⚠ gargalo
      Hoje o trailer é um roteiro em JSON animado no navegador. Nenhuma plataforma aceita isso como
      criativo: precisa virar arquivo, por worker próprio ou serviço de render.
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
- [ ] **Campos que faltam no briefing** · eu · 3 dias
      Cidade e raio, idioma, faixa etária, período, e o texto do anúncio ou a autorização para a IA
      escrevê-lo.
- [ ] **Autorização de veiculação em nome do usuário** · eu · 2 dias
      Aceite explícito, guardado com data e versão do texto, mais o aceite das políticas das
      plataformas.

---

## Credenciais que entram no `.env` da API

Cada linha é preenchida por um item desta lista. Enquanto estiverem vazias, a API segue sem acesso
às plataformas.

```
GOOGLE_ADS_DEVELOPER_TOKEN=        GOOGLE_ADS_CUSTOMER_ID=
GOOGLE_ADS_LOGIN_CUSTOMER_ID=      GOOGLE_ADS_OAUTH_CLIENT_ID=
GOOGLE_ADS_OAUTH_CLIENT_SECRET=    GOOGLE_ADS_REFRESH_TOKEN=
YOUTUBE_CHANNEL_ID=                YOUTUBE_REFRESH_TOKEN=
META_APP_ID=                       META_APP_SECRET=
META_SYSTEM_USER_TOKEN=            META_AD_ACCOUNT_ID=
META_PAGE_ID=                      META_IG_USER_ID=
META_PIXEL_ID=                     META_CAPI_TOKEN=
GA4_MEASUREMENT_ID=                GA4_API_SECRET=
RENDER_PROVIDER=                   RENDER_API_KEY=
TRAFFIC_MARGIN_PCT=                TRAFFIC_MIN_CAMPAIGN_CENTS=2000
```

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

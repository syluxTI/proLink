# Termos de uso e de veiculação: dossiê para auditoria jurídica

Versão de trabalho de 28/12/2026. Este documento acompanha o texto publicado em `/termos` (português, com
tradução de cortesia em inglês) e existe para que a revisão jurídica consiga checar cada cláusula contra o
que o software realmente faz. A fonte de verdade do texto é o código:

- Texto publicado: `apps/web/src/app/core/i18n/legal/pt.ts` (vale) e `apps/web/src/app/core/i18n/legal/en.ts` (cortesia).
- Aceites específicos da campanha, versionados: `apps/api/src/campaigns/authorization.ts` (versão vigente `v3`).
- Consentimentos exibidos no assistente de campanha: chaves `campaigns.wizard.consent.*` e
  `campaign.authorization.v3.*` nos catálogos de `apps/web/src/app/core/i18n/messages/`.

Quando o advogado alterar uma cláusula, o texto precisa ser alterado nesses três lugares, e a versão da
autorização precisa subir (`v4`), o que força novo aceite de todas as campanhas abertas.

## 1. Partes e papéis

| Papel | Quem | Fonte |
| --- | --- | --- |
| Fornecedora do serviço e anunciante perante as plataformas | Sylux Technologies (CNPJ 68.946.553/0001-75) | README, checklist de tráfego, `PIX_RECEIVER_NAME` |
| Usuário | Pessoa física ou jurídica que cria conta pelo login Google | `apps/api/src/auth/` |
| Plataformas de anúncio | Google Ads, YouTube, Instagram, Facebook | enum `AdChannel` no Prisma |
| Processadores | Railway (hospedagem), Cloudflare R2 (arquivos), Brevo (e-mail), Google (login), Anthropic (modelo de IA), provedor público de câmbio | README |

Decisão de modelo registrada no checklist: **a LoopGate é a anunciante**. As contas de anúncio, o cartão e
a responsabilidade pela veiculação são da Sylux; o crédito do usuário é saldo interno. Isso é o que exige
CNPJ, verificação de anunciante e caixa, e é o que os Termos descrevem.

## 2. Dados do produto que sustentam cada cláusula

| Afirmação nos Termos | Como está no software | Onde conferir |
| --- | --- | --- |
| Teste de 7 dias, Mensal R$ 27,00, Anual R$ 270,00 | `planCatalog()` com `priceCents` 0, 2700 e 27000; `TRIAL_DAYS=7` | `apps/api/src/billing/plans.ts`, `env.ts` |
| Pacotes de crédito a partir de R$ 20,00 | `PACK_AMOUNTS` = 20, 50, 100 e 200 reais; `TRAFFIC_MIN_CAMPAIGN_CENTS=2000` | `apps/api/src/billing/credits.ts`, `env.ts` |
| Preço fixado e cobrado em reais, por Pix | Único método de pagamento é Pix (BR Code gerado pela API) | `apps/api/src/billing/pix-brcode.ts` |
| Conversão de moeda só para exibição, via dólar | `GET /api/fx` devolve cotações contra USD; o front converte BRL para USD e USD para a moeda do locale; a tela de Pix mostra o valor exato em reais | `apps/api/src/fx/`, `apps/web/src/app/core/i18n/i18n.service.ts` |
| Liberação automática por conferência do e-mail do banco | Watcher lê a caixa da Sylux, só mensagens de `todomundo@nubank.com.br`, casa nome do pagador, valor e janela de tempo | `apps/api/src/payments/` |
| Crédito não expira, não rende, não é transferível | Não há rotina de expiração nem transferência no ledger; só PURCHASE, REFERRAL, HOLD, RELEASE, SPEND, REFUND, ADJUSTMENT | `apps/api/src/credits/` |
| Reserva no envio e devolução em reprovação, retirada ou encerramento | `HOLD` no submit; `release()` no reject, no withdraw e no `finish()` do lançador | `campaigns.service.ts`, `campaign-launcher.service.ts` |
| Divisão 50% mídia e 50% serviço | `TRAFFIC_MEDIA_SHARE_PERCENT=50` aplicado em `mediaBudgetCents()` antes de ratear entre canais | `launch.plan.ts`, `env.ts` |
| Estimativa de 150 pessoas por real | `TRAFFIC_REACH_PER_BRL=150`, usado só para exibir `reachPeople` | `credits.ts`, `profile-section.ts` |
| Trailer ajustado para 6, 15 ou 30 s, cenas do meio podem sair, primeira e última nunca | `normalizeTrailerDuration` | `apps/api/src/trailers/` |
| Reescrita do roteiro sem notificar o dono | Não há notificação no `enqueueForCampaign`; decisão de produto de 28/12/2026 | `apps/api/src/renders/renders.service.ts`, checklist |
| Texto do anúncio por IA quando autorizado, sem aviso | `CampaignCopyService` gera, valida e grava em `Campaign.aiAdCopy`; nenhuma notificação | `campaign-copy.service.ts` |
| Três aceites separados e versionados | `policyAcceptedAt`, `imageRightsAcceptedAt`, `spendAuthorizedAt`, `authorizationVersion`; envio recusado sem os três na versão vigente | `authorization.ts`, `campaigns.service.ts` |
| Análise manual antes de ir ao ar | Rotas `admin/campaigns/review`, `approve`, `reject` atrás do `AdminGuard` | `apps/api/src/campaigns/` |
| Veiculação das 0h às 23h59 no fuso da campanha | `startOfDayIso`/`endOfDayIso` com `Campaign.timezone` | `launcher/timezone.ts` |
| Pausar e retomar; término por período ou orçamento | `pause()`, `resume()`, `finish('period' \| 'budget')` | `campaign-launcher.service.ts`, `campaign-spend-sync.service.ts` |
| Métricas vêm das plataformas com atraso | Sincronização periódica de insights | `campaign-spend-sync.service.ts` |
| Dados enviados às plataformas | Criativo, texto, URL de destino com UTM, segmentação | `launch.plan.ts` |
| Tags de terceiros só se o usuário ativar | `ga4Id`, `googleAdsId`, `metaPixelId`, `utm` por canal, opcionais | `CampaignChannel` no Prisma |
| Nenhuma restrição de segmento por parte da LoopGate | Não existe filtro de nicho no código; decisão de 28/12/2026 | checklist, seção FISC |

## 3. Texto integral publicado (português)

O texto abaixo é cópia fiel de `pt.ts` nesta data. Em caso de divergência, vale o arquivo.

### O que o serviço faz

O LoopGate hospeda uma página pública com os seus links, em um endereço único no formato
loopgate.sylux.com.br/seunome. Você edita o conteúdo pelo painel e a página fica acessível a qualquer
pessoa com o endereço.

Opcionalmente, você pode contratar tráfego pago: a Sylux produz um criativo a partir da sua página e
veicula anúncios que levam até ela no Google Ads, no YouTube, no Instagram e no Facebook, usando um crédito
pré-pago. As regras dessa parte estão nas seções "Tráfego pago" em diante.

### Conta

A conta é criada pelo login do Google e é pessoal. Você responde pelo conteúdo que publica e por manter o
acesso ao provedor de login em segurança. É preciso ter 18 anos ou mais, ou autorização de quem for
responsável por você.

### Planos e preços

Os valores vigentes são:

- Teste: R$ 0,00 por 7 dias, com a página pública no ar durante todo o período.
- Mensal: R$ 27,00 por mês.
- Anual: R$ 270,00 por ano, com personalização estendida. O crédito de tráfego pago não é fixo: ele é
  acumulado pelo programa de indicação, descrito na página de planos e no painel.
- Crédito de tráfego avulso: pacotes a partir de R$ 20,00, descritos na seção "Crédito de tráfego".

### Moeda e exibição de valores

Todos os preços são fixados e cobrados em reais (BRL), e o pagamento é feito por Pix, independentemente do
país em que você esteja.

Quando a interface está em outro idioma, os valores podem aparecer convertidos para a moeda da sua região,
a partir do real, usando a cotação do dia com o dólar americano como referência. Essa conversão é apenas
informativa, muda com o câmbio e pode diferir do que o seu banco aplicar. O valor que vale é o exato em
reais, mostrado na tela de pagamento. Não há cobrança em outra moeda.

### Pagamento e liberação

O pagamento é por Pix. Ao abrir a cobrança você informa o nome completo do titular da conta que fará a
transferência: é por esse nome, somado ao valor exato e ao horário, que o sistema reconhece o pagamento e
libera o plano ou o crédito automaticamente. Essa conferência é feita por um serviço nosso que lê os avisos
de transferência enviados pelo banco recebedor à própria Sylux.

Se o nome informado não corresponder ao do pagador, ou se o valor for diferente, a liberação automática não
acontece e a conferência passa a ser manual. Nesse caso escreva para contato@sylux.com.br com o comprovante.

Cada cobrança tem uma janela de validade indicada na tela. Depois dela, basta gerar uma nova.

### Renovação e cancelamento

Não há cobrança recorrente automática: como o pagamento é por Pix, cada período é pago por você
ativamente. Para continuar, basta pagar de novo antes do fim do período.

Não renovar é a forma de cancelar, e não há multa. Ao fim do período pago, a criação de novas redes e a
geração de trailers com IA são bloqueadas; a página pública permanece no ar.

### Reembolso de planos

Pelo Código de Defesa do Consumidor, você pode desistir de um plano em até 7 dias corridos do pagamento e
receber o valor integral de volta, sem precisar justificar. Depois desse prazo, devolvemos
proporcionalmente ao tempo não usado se o serviço tiver ficado indisponível por culpa nossa. O reembolso de
crédito de tráfego segue regra própria, na seção "Crédito de tráfego".

### Tráfego pago: quem anuncia e como funciona

No tráfego pago, a anunciante perante as plataformas é a Sylux: as contas de anúncio, o faturamento com
Google e Meta e a responsabilidade pela veiculação são nossos. Você contrata um crédito, monta um briefing
no painel, autoriza a veiculação em nome da sua marca e nós criamos, configuramos e acompanhamos a campanha.

Toda campanha passa por análise nossa antes de ir ao ar. Podemos pedir ajustes ou recusar uma campanha, e
nesse caso o crédito reservado volta integralmente ao seu saldo.

### Crédito de tráfego

O crédito é um saldo interno em reais, usado só para contratar campanhas no LoopGate. Ele entra de duas
formas: pela compra de pacotes por Pix, a partir de R$ 20,00, e pelo programa de indicação, quando alguém
que você indicou assina.

O crédito não expira, não rende juros, não é transferível entre contas e não pode ser convertido em
dinheiro, salvo nos casos de reembolso descritos abaixo.

Ao enviar uma campanha para análise, o valor dela sai do saldo disponível e fica reservado. Se a campanha
for reprovada, retirada da fila por você ou encerrada antes de consumir tudo, a parte não gasta volta ao
saldo disponível. O que já foi veiculado é consumido definitivamente.

Reembolso em dinheiro: crédito comprado e ainda não reservado nem gasto pode ser devolvido integralmente se
você pedir em até 7 dias corridos da compra. Depois desse prazo, ou se já houver sido reservado em alguma
campanha, o crédito permanece disponível no seu saldo, sem prazo de validade, mas não é devolvido em
dinheiro. Crédito recebido por indicação nunca é convertido em dinheiro.

### Destinação do valor da campanha

O valor de cada campanha é dividido em duas partes. Uma parte é destinada à compra de mídia nas
plataformas de anúncio. A outra remunera a Sylux pela produção do criativo, pela configuração, pela análise
e pelo acompanhamento da campanha.

A proporção vigente é de 50% para mídia e 50% para o serviço. Ela vale para campanhas enviadas a partir da
data desta revisão e pode ser alterada com aviso de 30 dias por e-mail; campanhas já enviadas mantêm a
proporção da data do envio.

A estimativa de alcance exibida no painel (hoje, cerca de 150 pessoas por real contratado) é calculada
sobre o valor total da campanha a partir de médias de mercado. É uma projeção, não uma promessa: o alcance
real depende do leilão de cada plataforma, do público, do período e do criativo.

### Criativo, roteiro e texto do anúncio

O criativo é um trailer em vídeo gerado automaticamente a partir do que você cadastrou na sua página:
nome, textos, imagens, links e o roteiro produzido com inteligência artificial ou pelo nosso gerador local.
Você vê e aprova o trailer no painel antes de enviar a campanha.

As plataformas exigem durações fechadas. Por isso o roteiro aprovado é ajustado automaticamente para 6, 15
ou 30 segundos, o que pode encurtar, alongar ou remover cenas do meio do vídeo; a primeira e a última cena
nunca são removidas. Esses ajustes, e outros necessários para atender a exigências técnicas ou de política
das plataformas, são feitos sem notificação prévia ou posterior a você. Se quiser conferir o resultado, o
trailer atualizado fica sempre visível no painel.

Se você não escrever o texto do anúncio e marcar a opção que autoriza a LoopGate a escrevê-lo, ele é gerado
por inteligência artificial a partir do seu perfil e do briefing, com validação automática contra as
políticas das plataformas. Esse texto também pode ser gerado ou ajustado sem aviso. Se você escrever o seu
próprio texto, ele é usado como enviado.

### Autorização, conteúdo e responsabilidade

Antes de enviar uma campanha você registra, no painel, três aceites separados: a autorização para
anunciarmos em nome da sua marca, a declaração de que você detém os direitos sobre os materiais enviados e a
ciência sobre o uso do orçamento. O texto desses aceites é versionado; quando ele muda, pedimos um novo
aceite.

Você responde pelo conteúdo da sua página e dos materiais que envia, inclusive por direitos autorais, de
marca e de imagem de terceiros, e por reclamações decorrentes deles. A Sylux responde pela execução técnica
da campanha.

Não restringimos segmentos de mercado: atendemos qualquer ramo lícito. As plataformas, porém, têm políticas
próprias e podem recusar, limitar ou interromper anúncios de determinados temas, como saúde, finanças,
apostas e conteúdo adulto, ou exigir certificações. Se uma plataforma recusar a sua campanha, informamos o
motivo e a parte não gasta do crédito volta ao saldo; o custo do criativo já produzido não é devolvido.

Continuam proibidos, para páginas e anúncios, os usos descritos na seção "Uso aceitável".

### Análise, veiculação e acompanhamento

Depois do envio, a campanha é analisada por uma pessoa da Sylux e, se aprovada, agendada para o período que
você escolheu. A veiculação começa às 0h e termina às 23h59 do fuso horário informado na campanha, sujeita
ao tempo de aprovação das próprias plataformas.

Você pode pausar e retomar a campanha pelo painel. A campanha termina quando o período acaba ou quando o
orçamento de mídia é consumido, o que vier primeiro, e o que sobrar volta ao saldo.

Os números de impressões, alcance, cliques e gasto mostrados no painel vêm das plataformas e são
sincronizados ao longo do dia; podem ter atraso de algumas horas e sofrer pequenos ajustes retroativos
feitos pelas próprias plataformas.

### O que não garantimos

Não garantimos alcance, visualizações, cliques, seguidores, vendas, conversões ou qualquer resultado
comercial. Não garantimos que uma plataforma aprove um anúncio, nem prazo de aprovação, nem a
disponibilidade contínua das plataformas e das contas de anúncio, que podem suspender ou limitar veiculações
por decisão própria.

Se uma campanha aprovada não puder ir ao ar por causa nossa, devolvemos ao saldo o valor integral reservado,
inclusive a parte do serviço.

### Dados enviados às plataformas de anúncio

Para veicular, enviamos ao Google e à Meta o criativo, o texto do anúncio, o endereço da sua página e os
critérios de segmentação do briefing (lugar, idioma, faixa etária e interesses). Não enviamos o seu e-mail
nem os seus dados de pagamento.

Se você ativar as opções de rastreamento no briefing, a sua página passa a carregar as tags que você
indicar (como o Google Analytics, o Google Ads ou o Pixel da Meta), e os visitantes dela ficam sujeitos à
política de privacidade dessas plataformas. Sem essa ativação, a sua página não carrega tags de terceiros.

### Uso aceitável

Sua página e seus anúncios não podem ser usados para:

- Conteúdo ilegal, que incite violência ou discriminação, ou material sexual envolvendo menores.
- Fraude, phishing, distribuição de malware ou falsa identidade de outra pessoa ou organização.
- Violação de direitos autorais ou de marca de terceiros.
- Sobrecarregar a infraestrutura de forma automatizada.

### Suspensão

Podemos suspender ou encerrar uma conta que descumpra o uso aceitável, preferencialmente após aviso. Em
casos graves ou de ordem judicial, a suspensão é imediata. Havendo encerramento por nossa iniciativa sem
culpa sua, devolvemos a parte proporcional já paga do plano e o crédito de tráfego comprado e não gasto.

### Disponibilidade

Trabalhamos para manter o serviço no ar, mas não prometemos disponibilidade ininterrupta. Manutenções
programadas são avisadas com antecedência sempre que possível. Interrupções causadas por terceiros, como
provedores de infraestrutura, de login e as plataformas de anúncio, fogem ao nosso controle direto.

### Conteúdo e propriedade

O que você publica continua seu. Você nos concede a licença necessária para hospedar e exibir esse conteúdo
na sua página e, quando contratar tráfego pago, para reproduzi-lo e adaptá-lo nos criativos e nos anúncios
veiculados em seu nome. Os trailers e textos gerados para a sua campanha podem ser usados por você
livremente. O software, a marca e o design do LoopGate e da Sylux continuam nossos.

### Mudanças nos termos

Alterações relevantes, inclusive de preço e da proporção destinada à mídia, são avisadas pelo e-mail
cadastrado com pelo menos 30 dias de antecedência. Preço e proporção novos só valem para períodos e
campanhas contratados depois do aviso.

### Lei aplicável

Estes termos seguem a lei brasileira. Fica eleito o foro do domicílio do consumidor para resolver qualquer
controvérsia.

## 4. Aceites da campanha (autorização v3)

Exibidos no assistente e registrados com carimbo de hora e versão. Texto em `authorization.ts`:

1. **Autorização de veiculação em nome da marca.** Criar, configurar e veicular em nome do usuário; usar
   nome comercial, marca e logo; adaptar criativo, duração e roteiro às exigências das plataformas e, quando
   permitido, escrever o texto com IA, sem aviso a cada ajuste; declaração de poderes e de conformidade com
   políticas e lei.
2. **Direitos das imagens enviadas.** Titularidade ou licença dos materiais, inclusive direito de imagem de
   pessoas retratadas; responsabilidade por reclamações de terceiros; autorização de envio às plataformas.
3. **Uso do orçamento.** Parcela de mídia conforme proporção dos Termos; restante remunera o serviço; valor
   veiculado não reembolsável; reservado e não gasto volta ao saldo; métricas são estimativas.

A v2 dizia que o orçamento era "gasto integralmente na compra de mídia". Isso contradizia a configuração
real (50%) e foi corrigido na v3 em 28/12/2026. Campanhas aceitas em v1 ou v2 exigem novo aceite.

## 5. Pontos para o advogado decidir

Estes itens foram redigidos com a melhor leitura possível do produto, mas envolvem escolha jurídica:

1. **Natureza do crédito.** Está descrito como saldo interno não conversível, com reembolso em dinheiro só
   nos 7 dias do CDC e só para o que não foi reservado. Confirmar se isso basta frente ao CDC e se o crédito
   de indicação pode mesmo ser "nunca conversível".
2. **Divisão 50/50 e a parte do serviço.** O texto diz que, em reprovação pela plataforma, o custo do
   criativo "não é devolvido", mas não quantifica esse custo nem o distingue do serviço de gestão. Avaliar
   se é preciso um valor ou percentual fixo de retenção, e se a retenção é defensável quando a reprovação
   não é culpa do usuário.
3. **Alteração da proporção com 30 dias de aviso.** Confirmar o prazo e a forma (e-mail cadastrado).
4. **Ajustes sem notificação.** Decisão de produto expressa: o roteiro e o texto podem ser reescritos sem
   aviso. O texto deixa isso claro e dá ao usuário a visibilidade no painel. Avaliar se o aceite v3 e a
   cláusula bastam, ou se algum caso (remoção de cena com conteúdo relevante) exigiria aviso.
5. **LoopGate como anunciante.** Responsabilidade perante as plataformas e terceiros pelo conteúdo que o
   usuário envia; o texto transfere ao usuário a responsabilidade pelo conteúdo e mantém na Sylux a
   execução técnica. Avaliar cláusula de indenização expressa.
6. **Atendimento a todos os segmentos lícitos.** Decisão do fundador. Os Termos avisam da possibilidade de
   recusa pelas plataformas. Avaliar se há segmentos regulados (saúde, financeiro, apostas) que exigem
   exclusão expressa ou documentação adicional por lei brasileira, independentemente da política das
   plataformas.
7. **Conciliação de Pix por e-mail.** Descrita com franqueza nos Termos e na Privacidade. O fundador
   decidiu manter o mecanismo apesar da auditoria fraca. Avaliar risco de disputa em pagamento não
   reconhecido e se a redação do fluxo manual basta.
8. **Conversão de moeda informativa.** Confirmar que a exibição de valores aproximados em outra moeda,
   com aviso, não configura oferta em moeda estrangeira.
9. **Menores de 18.** A cláusula de conta aceita "autorização de quem for responsável". Confirmar
   redação e se o tráfego pago deve ser restrito a maiores.
10. **Foro e lei.** Lei brasileira e foro do consumidor. Para usuários fora do Brasil, avaliar se é
    preciso cláusula adicional.
11. **Dados a plataformas e tags de terceiros.** A Política de privacidade foi atualizada em paralelo.
    Confirmar base legal (LGPD) para envio de criativo e segmentação às plataformas e para o uso do
    provedor de IA.

## 6. O que falta fora do texto

- Cadastro do CNAE 7311-4/00 (agência de publicidade) no contrato social, com o contador.
- Verificação de anunciante e faturamento no Google Ads; verificação de negócio, forma de pagamento,
  Instagram e App Review na Meta. Sem isso os Termos descrevem um serviço que ainda não veicula.

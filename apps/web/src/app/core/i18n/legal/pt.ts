import { LEGAL_CONTACT, LEGAL_UPDATED_AT, type LegalLibrary } from './legal.types';

export const legalPt: LegalLibrary = {
  privacidade: {
    slug: 'privacidade',
    eyebrow: 'Política de privacidade',
    title: 'O que guardamos, por quê e por quanto tempo.',
    lead: 'O LoopGate é um produto da Sylux Technologies. Esta política descreve quais dados o serviço coleta, para que servem e como você os remove.',
    updatedAt: LEGAL_UPDATED_AT,
    sections: [
      {
        heading: 'Quem é o responsável',
        paragraphs: [
          `O LoopGate é operado pela Sylux Technologies. Para qualquer assunto relacionado a dados pessoais, incluindo os direitos descritos nesta política, o contato é ${LEGAL_CONTACT}.`,
        ],
      },
      {
        heading: 'Dados que coletamos de você',
        paragraphs: ['Coletamos apenas o necessário para a página funcionar e para a cobrança ser identificada.'],
        bullets: [
          'Conta: nome, endereço de e-mail e foto de perfil, recebidos do Google quando você entra. Nunca recebemos nem armazenamos a sua senha do Google.',
          'Página pública: nome de usuário, textos, cores, imagens e links que você cadastra. Tudo isso é público por definição — é o conteúdo que você escolhe publicar.',
          'Uso: contagem de visitas à sua página e de cliques em cada link, com o referenciador e o agente do navegador. Servem para as métricas do seu painel.',
          'Região aproximada: o país e a região estimados a partir do seu endereço IP, usados apenas para escolher o idioma e os formatos da interface. Não cruzamos esse dado com a sua conta nem o armazenamos junto ao seu cadastro.',
          'Localização do dispositivo: quando você está conectado, o navegador pede permissão para compartilhar a sua localização. Se você autorizar, guardamos latitude, longitude, precisão e data de cada acesso em um histórico ligado à sua conta, limitado às 100 entradas mais recentes. Se você recusar, nada é registrado e o serviço funciona normalmente; a permissão pode ser revogada a qualquer momento nas configurações do navegador.',
          'Cobrança: plano escolhido, valor, referência da cobrança e o nome completo do titular da conta bancária que você informa no checkout.',
          'Sessão: um cookie próprio, estritamente necessário, que mantém você conectado. Não usamos cookies de publicidade nem de rastreamento de terceiros.',
        ],
      },
      {
        heading: 'Como o pagamento é identificado',
        paragraphs: [
          'O pagamento é feito por Pix, direto para a conta da Sylux. Não pedimos, não processamos e não armazenamos dados de cartão de crédito.',
          'Para liberar o acesso automaticamente, um serviço nosso lê a caixa de entrada da própria Sylux e processa somente os avisos de transferência enviados pelo banco recebedor. De cada aviso o sistema extrai o valor, o nome do pagador e, quando o banco envia, o documento parcialmente mascarado, e compara com a cobrança que você abriu.',
          'Esse serviço tem permissão somente de leitura e atua exclusivamente sobre a caixa de entrada da Sylux. Ele não acessa, em nenhuma hipótese, o seu e-mail, sua conta bancária ou seu extrato.',
        ],
      },
      {
        heading: 'Para que usamos os dados',
        paragraphs: [],
        bullets: [
          'Manter sua página pública no ar e o painel funcionando.',
          'Identificar o seu pagamento e liberar o plano contratado.',
          'Enviar e-mails transacionais: confirmação de assinatura e comprovante.',
          'Apurar métricas de visitas e cliques para você.',
          'Apresentar a interface no idioma e nos formatos da sua região.',
          'Cumprir obrigações legais, fiscais e contábeis.',
        ],
      },
      {
        heading: 'Com quem compartilhamos',
        paragraphs: [
          'Não vendemos seus dados e não os cedemos para fins publicitários. Usamos apenas os prestadores necessários para o serviço existir: a infraestrutura de hospedagem e banco de dados, o provedor de envio de e-mail transacional e o provedor de login (Google), cada um tratando somente o que é indispensável à sua função.',
          'Quando você pede a geração de um trailer com IA, o texto que você escreve sobre aquela rede e os dados públicos do link são enviados ao provedor do modelo apenas para produzir o roteiro. Essa chamada não inclui seu e-mail nem seus dados de cobrança. O mesmo vale para o texto do anúncio quando você autoriza que ele seja escrito com IA: vão ao provedor do modelo o nome, a headline, a bio e as redes da sua página, mais o briefing da campanha.',
          'Quando você contrata tráfego pago, enviamos ao Google e à Meta o criativo, o texto do anúncio, o endereço da sua página e os critérios de segmentação do briefing. Seu e-mail e seus dados de pagamento não são enviados. As métricas de veiculação que recebemos de volta ficam associadas à sua campanha no painel.',
          'Para exibir preços na moeda da sua região, consultamos um provedor público de cotações. Essa consulta é feita pelo nosso servidor, sem nenhum dado seu.',
          'Quando a geolocalização aproximada depende de um provedor externo de consulta por IP, enviamos a ele apenas o endereço IP da requisição, sem qualquer identificador da sua conta.',
        ],
      },
      {
        heading: 'Por quanto tempo guardamos',
        paragraphs: [
          'Os dados da conta e da página ficam enquanto a conta existir. Ao excluir a conta pelo painel, a página sai do ar imediatamente, os links e o perfil são apagados e o cadastro é anonimizado.',
          'Registros de cobrança e comprovantes são mantidos pelo prazo exigido pela legislação fiscal, mesmo após a exclusão da conta.',
        ],
      },
      {
        heading: 'Seus direitos',
        paragraphs: [
          `Pela Lei Geral de Proteção de Dados você pode confirmar a existência de tratamento, acessar seus dados, corrigir o que estiver incorreto, pedir a portabilidade, revogar consentimento e solicitar a exclusão. A maior parte disso você resolve sozinho no painel; para o restante, escreva para ${LEGAL_CONTACT} e respondemos em até 15 dias.`,
        ],
      },
      {
        heading: 'Segurança',
        paragraphs: [
          'O tráfego é servido sempre por HTTPS. A sessão usa um token de acesso de curta duração mantido apenas na memória do navegador e um token de renovação opaco em cookie httpOnly, com rotação e detecção de reuso.',
        ],
      },
      {
        heading: 'Mudanças nesta política',
        paragraphs: [
          'Se esta política mudar de forma relevante, avisamos pelo e-mail cadastrado antes de a mudança entrar em vigor. A data da última revisão fica sempre no topo desta página.',
        ],
      },
    ],
  },
  termos: {
    slug: 'termos',
    eyebrow: 'Termos de uso e de veiculação',
    title: 'As regras do serviço e da publicidade paga, em português claro.',
    lead: 'Ao criar uma conta no LoopGate você concorda com os termos abaixo. Eles valem entre você e a Sylux Technologies e cobrem tanto a sua página pública quanto o tráfego pago que você pode contratar pelo painel.',
    updatedAt: LEGAL_UPDATED_AT,
    sections: [
      {
        heading: 'O que o serviço faz',
        paragraphs: [
          'O LoopGate hospeda uma página pública com os seus links, em um endereço único no formato loopgate.sylux.com.br/seunome. Você edita o conteúdo pelo painel e a página fica acessível a qualquer pessoa com o endereço.',
          'Opcionalmente, você pode contratar tráfego pago: a Sylux produz um criativo a partir da sua página e veicula anúncios que levam até ela no Google Ads, no YouTube, no Instagram e no Facebook, usando um crédito pré-pago. As regras dessa parte estão nas seções "Tráfego pago" em diante.',
        ],
      },
      {
        heading: 'Conta',
        paragraphs: [
          'A conta é criada pelo login do Google e é pessoal. Você responde pelo conteúdo que publica e por manter o acesso ao provedor de login em segurança. É preciso ter 18 anos ou mais, ou autorização de quem for responsável por você.',
        ],
      },
      {
        heading: 'Planos e preços',
        paragraphs: ['Os valores vigentes são:'],
        bullets: [
          'Teste: R$ 0,00 por 7 dias, com a página pública no ar durante todo o período.',
          'Mensal: R$ 27,00 por mês.',
          'Anual: R$ 270,00 por ano, com personalização estendida. O crédito de tráfego pago não é fixo: ele é acumulado pelo programa de indicação, descrito na página de planos e no painel.',
          'Crédito de tráfego avulso: pacotes a partir de R$ 20,00, descritos na seção "Crédito de tráfego".',
        ],
      },
      {
        heading: 'Moeda e exibição de valores',
        paragraphs: [
          'Todos os preços são fixados e cobrados em reais (BRL), e o pagamento é feito por Pix, independentemente do país em que você esteja.',
          'Quando a interface está em outro idioma, os valores podem aparecer convertidos para a moeda da sua região, a partir do real, usando a cotação do dia com o dólar americano como referência. Essa conversão é apenas informativa, muda com o câmbio e pode diferir do que o seu banco aplicar. O valor que vale é o exato em reais, mostrado na tela de pagamento. Não há cobrança em outra moeda.',
        ],
      },
      {
        heading: 'Pagamento e liberação',
        paragraphs: [
          'O pagamento é por Pix. Ao abrir a cobrança você informa o nome completo do titular da conta que fará a transferência: é por esse nome, somado ao valor exato e ao horário, que o sistema reconhece o pagamento e libera o plano ou o crédito automaticamente. Essa conferência é feita por um serviço nosso que lê os avisos de transferência enviados pelo banco recebedor à própria Sylux.',
          `Se o nome informado não corresponder ao do pagador, ou se o valor for diferente, a liberação automática não acontece e a conferência passa a ser manual. Nesse caso escreva para ${LEGAL_CONTACT} com o comprovante.`,
          'Cada cobrança tem uma janela de validade indicada na tela. Depois dela, basta gerar uma nova.',
        ],
      },
      {
        heading: 'Renovação e cancelamento',
        paragraphs: [
          'Não há cobrança recorrente automática: como o pagamento é por Pix, cada período é pago por você ativamente. Para continuar, basta pagar de novo antes do fim do período.',
          'Não renovar é a forma de cancelar, e não há multa. Ao fim do período pago, a criação de novas redes e a geração de trailers com IA são bloqueadas; a página pública permanece no ar.',
        ],
      },
      {
        heading: 'Reembolso de planos',
        paragraphs: [
          'Pelo Código de Defesa do Consumidor, você pode desistir de um plano em até 7 dias corridos do pagamento e receber o valor integral de volta, sem precisar justificar. Depois desse prazo, devolvemos proporcionalmente ao tempo não usado se o serviço tiver ficado indisponível por culpa nossa. O reembolso de crédito de tráfego segue regra própria, na seção "Crédito de tráfego".',
        ],
      },
      {
        heading: 'Tráfego pago: quem anuncia e como funciona',
        paragraphs: [
          'No tráfego pago, a anunciante perante as plataformas é a Sylux: as contas de anúncio, o faturamento com Google e Meta e a responsabilidade pela veiculação são nossos. Você contrata um crédito, monta um briefing no painel, autoriza a veiculação em nome da sua marca e nós criamos, configuramos e acompanhamos a campanha.',
          'Toda campanha passa por análise nossa antes de ir ao ar. Podemos pedir ajustes ou recusar uma campanha, e nesse caso o crédito reservado volta integralmente ao seu saldo.',
        ],
      },
      {
        heading: 'Crédito de tráfego',
        paragraphs: [
          'O crédito é um saldo interno em reais, usado só para contratar campanhas no LoopGate. Ele entra de duas formas: pela compra de pacotes por Pix, a partir de R$ 20,00, e pelo programa de indicação, quando alguém que você indicou assina.',
          'O crédito não expira, não rende juros, não é transferível entre contas e não pode ser convertido em dinheiro, salvo nos casos de reembolso descritos abaixo.',
          'Ao enviar uma campanha para análise, o valor dela sai do saldo disponível e fica reservado. Se a campanha for reprovada, retirada da fila por você ou encerrada antes de consumir tudo, a parte não gasta volta ao saldo disponível. O que já foi veiculado é consumido definitivamente.',
          'Reembolso em dinheiro: crédito comprado e ainda não reservado nem gasto pode ser devolvido integralmente se você pedir em até 7 dias corridos da compra. Depois desse prazo, ou se já houver sido reservado em alguma campanha, o crédito permanece disponível no seu saldo, sem prazo de validade, mas não é devolvido em dinheiro. Crédito recebido por indicação nunca é convertido em dinheiro.',
        ],
      },
      {
        heading: 'Destinação do valor da campanha',
        paragraphs: [
          'O valor de cada campanha é dividido em duas partes. Uma parte é destinada à compra de mídia nas plataformas de anúncio. A outra remunera a Sylux pela produção do criativo, pela configuração, pela análise e pelo acompanhamento da campanha.',
          'A proporção vigente é de 50% para mídia e 50% para o serviço. Ela vale para campanhas enviadas a partir da data desta revisão e pode ser alterada com aviso de 30 dias por e-mail; campanhas já enviadas mantêm a proporção da data do envio.',
          'A estimativa de alcance exibida no painel (hoje, cerca de 150 pessoas por real contratado) é calculada sobre o valor total da campanha a partir de médias de mercado. É uma projeção, não uma promessa: o alcance real depende do leilão de cada plataforma, do público, do período e do criativo.',
        ],
      },
      {
        heading: 'Criativo, roteiro e texto do anúncio',
        paragraphs: [
          'O criativo é um trailer em vídeo gerado automaticamente a partir do que você cadastrou na sua página: nome, textos, imagens, links e o roteiro produzido com inteligência artificial ou pelo nosso gerador local. Você vê e aprova o trailer no painel antes de enviar a campanha.',
          'As plataformas exigem durações fechadas. Por isso o roteiro aprovado é ajustado automaticamente para 6, 15 ou 30 segundos, o que pode encurtar, alongar ou remover cenas do meio do vídeo; a primeira e a última cena nunca são removidas. Esses ajustes, e outros necessários para atender a exigências técnicas ou de política das plataformas, são feitos sem notificação prévia ou posterior a você. Se quiser conferir o resultado, o trailer atualizado fica sempre visível no painel.',
          'Se você não escrever o texto do anúncio e marcar a opção que autoriza a LoopGate a escrevê-lo, ele é gerado por inteligência artificial a partir do seu perfil e do briefing, com validação automática contra as políticas das plataformas. Esse texto também pode ser gerado ou ajustado sem aviso. Se você escrever o seu próprio texto, ele é usado como enviado.',
        ],
      },
      {
        heading: 'Autorização, conteúdo e responsabilidade',
        paragraphs: [
          'Antes de enviar uma campanha você registra, no painel, três aceites separados: a autorização para anunciarmos em nome da sua marca, a declaração de que você detém os direitos sobre os materiais enviados e a ciência sobre o uso do orçamento. O texto desses aceites é versionado; quando ele muda, pedimos um novo aceite.',
          'Você responde pelo conteúdo da sua página e dos materiais que envia, inclusive por direitos autorais, de marca e de imagem de terceiros, e por reclamações decorrentes deles. A Sylux responde pela execução técnica da campanha.',
          'Não restringimos segmentos de mercado: atendemos qualquer ramo lícito. As plataformas, porém, têm políticas próprias e podem recusar, limitar ou interromper anúncios de determinados temas, como saúde, finanças, apostas e conteúdo adulto, ou exigir certificações. Se uma plataforma recusar a sua campanha, informamos o motivo e a parte não gasta do crédito volta ao saldo; o custo do criativo já produzido não é devolvido.',
          'Continuam proibidos, para páginas e anúncios, os usos descritos na seção "Uso aceitável".',
        ],
      },
      {
        heading: 'Análise, veiculação e acompanhamento',
        paragraphs: [
          'Depois do envio, a campanha é analisada por uma pessoa da Sylux e, se aprovada, agendada para o período que você escolheu. A veiculação começa às 0h e termina às 23h59 do fuso horário informado na campanha, sujeita ao tempo de aprovação das próprias plataformas.',
          'Você pode pausar e retomar a campanha pelo painel. A campanha termina quando o período acaba ou quando o orçamento de mídia é consumido, o que vier primeiro, e o que sobrar volta ao saldo.',
          'Os números de impressões, alcance, cliques e gasto mostrados no painel vêm das plataformas e são sincronizados ao longo do dia; podem ter atraso de algumas horas e sofrer pequenos ajustes retroativos feitos pelas próprias plataformas.',
        ],
      },
      {
        heading: 'O que não garantimos',
        paragraphs: [
          'Não garantimos alcance, visualizações, cliques, seguidores, vendas, conversões ou qualquer resultado comercial. Não garantimos que uma plataforma aprove um anúncio, nem prazo de aprovação, nem a disponibilidade contínua das plataformas e das contas de anúncio, que podem suspender ou limitar veiculações por decisão própria.',
          'Se uma campanha aprovada não puder ir ao ar por causa nossa, devolvemos ao saldo o valor integral reservado, inclusive a parte do serviço.',
        ],
      },
      {
        heading: 'Dados enviados às plataformas de anúncio',
        paragraphs: [
          'Para veicular, enviamos ao Google e à Meta o criativo, o texto do anúncio, o endereço da sua página e os critérios de segmentação do briefing (lugar, idioma, faixa etária e interesses). Não enviamos o seu e-mail nem os seus dados de pagamento.',
          'Se você ativar as opções de rastreamento no briefing, a sua página passa a carregar as tags que você indicar (como o Google Analytics, o Google Ads ou o Pixel da Meta), e os visitantes dela ficam sujeitos à política de privacidade dessas plataformas. Sem essa ativação, a sua página não carrega tags de terceiros.',
        ],
      },
      {
        heading: 'Uso aceitável',
        paragraphs: ['Sua página e seus anúncios não podem ser usados para:'],
        bullets: [
          'Conteúdo ilegal, que incite violência ou discriminação, ou material sexual envolvendo menores.',
          'Fraude, phishing, distribuição de malware ou falsa identidade de outra pessoa ou organização.',
          'Violação de direitos autorais ou de marca de terceiros.',
          'Sobrecarregar a infraestrutura de forma automatizada.',
        ],
      },
      {
        heading: 'Suspensão',
        paragraphs: [
          'Podemos suspender ou encerrar uma conta que descumpra o uso aceitável, preferencialmente após aviso. Em casos graves ou de ordem judicial, a suspensão é imediata. Havendo encerramento por nossa iniciativa sem culpa sua, devolvemos a parte proporcional já paga do plano e o crédito de tráfego comprado e não gasto.',
        ],
      },
      {
        heading: 'Disponibilidade',
        paragraphs: [
          'Trabalhamos para manter o serviço no ar, mas não prometemos disponibilidade ininterrupta. Manutenções programadas são avisadas com antecedência sempre que possível. Interrupções causadas por terceiros, como provedores de infraestrutura, de login e as plataformas de anúncio, fogem ao nosso controle direto.',
        ],
      },
      {
        heading: 'Conteúdo e propriedade',
        paragraphs: [
          'O que você publica continua seu. Você nos concede a licença necessária para hospedar e exibir esse conteúdo na sua página e, quando contratar tráfego pago, para reproduzi-lo e adaptá-lo nos criativos e nos anúncios veiculados em seu nome. Os trailers e textos gerados para a sua campanha podem ser usados por você livremente. O software, a marca e o design do LoopGate e da Sylux continuam nossos.',
        ],
      },
      {
        heading: 'Mudanças nos termos',
        paragraphs: [
          'Alterações relevantes, inclusive de preço e da proporção destinada à mídia, são avisadas pelo e-mail cadastrado com pelo menos 30 dias de antecedência. Preço e proporção novos só valem para períodos e campanhas contratados depois do aviso.',
        ],
      },
      {
        heading: 'Lei aplicável',
        paragraphs: [
          'Estes termos seguem a lei brasileira. Fica eleito o foro do domicílio do consumidor para resolver qualquer controvérsia.',
        ],
      },
    ],
  },
};

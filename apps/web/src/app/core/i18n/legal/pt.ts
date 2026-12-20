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
          'Quando você pede a geração de um trailer com IA, o texto que você escreve sobre aquela rede e os dados públicos do link são enviados ao provedor do modelo apenas para produzir o roteiro. Essa chamada não inclui seu e-mail nem seus dados de cobrança.',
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
    eyebrow: 'Termos de serviço',
    title: 'As regras do serviço, em português claro.',
    lead: 'Ao criar uma conta no LoopGate você concorda com os termos abaixo. Eles valem entre você e a Sylux Technologies.',
    updatedAt: LEGAL_UPDATED_AT,
    sections: [
      {
        heading: 'O que o serviço faz',
        paragraphs: [
          'O LoopGate hospeda uma página pública com os seus links, em um endereço único no formato loopgate.sylux.com.br/seunome. Você edita o conteúdo pelo painel e a página fica acessível a qualquer pessoa com o endereço.',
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
          'Teste: R$ 0,00 por 30 dias, com a página pública no ar durante todo o período.',
          'Mensal: R$ 27,00 por mês.',
          'Anual: R$ 270,00 por ano, com personalização estendida. O crédito de tráfego pago não é fixo: ele é acumulado pelo programa de indicação, descrito na página de planos e no painel.',
        ],
      },
      {
        heading: 'Moeda e cobrança internacional',
        paragraphs: [
          'Os preços são cobrados em reais (BRL) e o pagamento é feito por Pix, independentemente do país em que você esteja. A interface pode exibir os valores no formato numérico da sua região, mas a moeda da transação continua sendo o real: não há conversão automática nem cobrança em outra moeda.',
        ],
      },
      {
        heading: 'Pagamento e liberação',
        paragraphs: [
          'O pagamento é por Pix. Ao abrir a cobrança você informa o nome completo do titular da conta que fará a transferência: é por esse nome, somado ao valor exato e ao horário, que o sistema reconhece o pagamento e libera o plano automaticamente.',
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
        heading: 'Reembolso',
        paragraphs: [
          'Pelo Código de Defesa do Consumidor, você pode desistir em até 7 dias corridos do pagamento e receber o valor integral de volta, sem precisar justificar. Depois desse prazo, devolvemos proporcionalmente ao tempo não usado se o serviço tiver ficado indisponível por culpa nossa.',
        ],
      },
      {
        heading: 'Uso aceitável',
        paragraphs: ['Sua página não pode ser usada para:'],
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
          'Podemos suspender ou encerrar uma conta que descumpra o uso aceitável, preferencialmente após aviso. Em casos graves ou de ordem judicial, a suspensão é imediata. Havendo encerramento por nossa iniciativa sem culpa sua, devolvemos a parte proporcional já paga.',
        ],
      },
      {
        heading: 'Disponibilidade',
        paragraphs: [
          'Trabalhamos para manter o serviço no ar, mas não prometemos disponibilidade ininterrupta. Manutenções programadas são avisadas com antecedência sempre que possível. Interrupções causadas por terceiros, como provedores de infraestrutura e de login, fogem ao nosso controle direto.',
        ],
      },
      {
        heading: 'Conteúdo e propriedade',
        paragraphs: [
          'O que você publica continua seu. Você nos concede apenas a licença necessária para hospedar e exibir esse conteúdo na sua página. O software, a marca e o design do LoopGate e da Sylux continuam nossos.',
        ],
      },
      {
        heading: 'Mudanças nos termos',
        paragraphs: [
          'Alterações relevantes, inclusive de preço, são avisadas pelo e-mail cadastrado com pelo menos 30 dias de antecedência. Preço novo só vale para períodos contratados depois do aviso.',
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

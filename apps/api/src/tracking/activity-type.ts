const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/gi;
const MAX_TYPE_LENGTH = 96;

export function routePattern(path: string, apiPrefix: string): string {
  const withoutQuery = path.split('?')[0] ?? '';
  const prefix = `/${apiPrefix}`;
  const trimmed = withoutQuery.startsWith(`${prefix}/`) ? withoutQuery.slice(prefix.length) : withoutQuery;
  return trimmed.replace(UUID, ':id').replace(/\/+$/, '') || '/';
}

export function activityType(method: string, pattern: string): string {
  return `${method.toUpperCase()} ${pattern}`.slice(0, MAX_TYPE_LENGTH);
}

interface LabelRule {
  method: string;
  pattern: RegExp;
  label: string;
}

const RULES: LabelRule[] = [
  { method: 'EVENT', pattern: /^auth\.login$/, label: 'Entrou na conta' },
  { method: 'EVENT', pattern: /^auth\.signup$/, label: 'Criou a conta' },
  { method: 'POST', pattern: /^\/auth\/logout-all$/, label: 'Encerrou todas as sessões' },
  { method: 'POST', pattern: /^\/me\/profile$/, label: 'Criou o perfil' },
  { method: 'PATCH', pattern: /^\/me\/profile$/, label: 'Editou o perfil' },
  { method: 'DELETE', pattern: /^\/me$/, label: 'Excluiu a própria conta' },
  { method: 'POST', pattern: /^\/me\/links$/, label: 'Adicionou uma rede' },
  { method: 'PATCH', pattern: /^\/me\/links\/:id$/, label: 'Editou uma rede' },
  { method: 'DELETE', pattern: /^\/me\/links\/:id$/, label: 'Removeu uma rede' },
  { method: 'PUT', pattern: /^\/me\/links\/order$/, label: 'Reordenou as redes' },
  { method: 'PUT', pattern: /^\/me\/links\/layout$/, label: 'Alterou o layout da página' },
  { method: 'POST', pattern: /^\/me\/links\/:id\/trailer$/, label: 'Gerou um trailer' },
  { method: 'DELETE', pattern: /^\/me\/links\/:id\/trailer$/, label: 'Removeu um trailer' },
  { method: 'POST', pattern: /^\/me\/links\/:id\/preview$/, label: 'Atualizou a prévia de uma rede' },
  { method: 'POST', pattern: /^\/me\/social-icons$/, label: 'Adicionou um ícone social' },
  { method: 'PATCH', pattern: /^\/me\/social-icons\/:id$/, label: 'Editou um ícone social' },
  { method: 'DELETE', pattern: /^\/me\/social-icons\/:id$/, label: 'Removeu um ícone social' },
  { method: 'PUT', pattern: /^\/me\/social-icons\/order$/, label: 'Reordenou os ícones sociais' },
  { method: 'POST', pattern: /^\/me\/uploads$/, label: 'Enviou um arquivo' },
  { method: 'DELETE', pattern: /^\/gallery\/:id$/, label: 'Apagou um item da galeria' },
  { method: 'POST', pattern: /^\/generations$/, label: 'Pediu uma geração com IA' },
  { method: 'POST', pattern: /^\/generations\/:id\/cancel$/, label: 'Cancelou uma geração com IA' },
  { method: 'POST', pattern: /^\/generations\/profile-analysis$/, label: 'Pediu a análise do perfil' },
  { method: 'POST', pattern: /^\/billing\/checkout$/, label: 'Abriu o checkout de um plano' },
  { method: 'POST', pattern: /^\/billing\/credits\/checkout$/, label: 'Abriu o checkout de créditos' },
  { method: 'POST', pattern: /^\/billing\/orders\/:id\/cancel$/, label: 'Cancelou um pedido' },
  { method: 'POST', pattern: /^\/payments\/sync$/, label: 'Conferiu o pagamento' },
  { method: 'PUT', pattern: /^\/campaigns\/current$/, label: 'Editou a campanha' },
  { method: 'POST', pattern: /^\/campaigns\/current\/authorization$/, label: 'Autorizou a campanha' },
  { method: 'POST', pattern: /^\/campaigns\/current\/submit$/, label: 'Enviou a campanha para revisão' },
  { method: 'POST', pattern: /^\/campaigns\/:id\/withdraw$/, label: 'Retirou a campanha da revisão' },
  { method: 'POST', pattern: /^\/campaigns\/:id\/pause$/, label: 'Pausou a campanha' },
  { method: 'POST', pattern: /^\/campaigns\/:id\/resume$/, label: 'Retomou a campanha' },
  { method: 'POST', pattern: /^\/referrals\/:id\/nudge$/, label: 'Lembrou um convidado' },
  { method: 'POST', pattern: /^\/notifications\/read$/, label: 'Marcou as notificações como lidas' },
  { method: 'POST', pattern: /^\/notifications\/:id\/read$/, label: 'Leu uma notificação' },
];

export function activityLabel(type: string): string {
  const space = type.indexOf(' ');
  const method = space > 0 ? type.slice(0, space) : 'EVENT';
  const target = space > 0 ? type.slice(space + 1) : type;
  const rule = RULES.find((entry) => entry.method === method && entry.pattern.test(target));
  return rule?.label ?? type;
}

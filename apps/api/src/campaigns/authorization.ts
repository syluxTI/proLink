export const AD_AUTHORIZATION_VERSION = 'v3';

export const AD_AUTHORIZATION_VERSIONS = ['v1', 'v2', 'v3'] as const;

export type AdAuthorizationVersion = (typeof AD_AUTHORIZATION_VERSIONS)[number];

export const AD_AUTHORIZATION_CONSENTS = ['serving', 'imageRights', 'spend'] as const;

export type AdAuthorizationConsent = (typeof AD_AUTHORIZATION_CONSENTS)[number];

export interface AuthorizationClause {
  key: AdAuthorizationConsent;
  title: string;
  text: string;
}

export interface AuthorizationTerm {
  version: AdAuthorizationVersion;
  clauses: AuthorizationClause[];
}

const V1_CLAUSES: AuthorizationClause[] = [
  {
    key: 'serving',
    title: 'Autorização de veiculação',
    text: 'Autorizo a Sylux a criar e veicular anúncios em meu nome nas plataformas selecionadas, usando o orçamento de tráfego que contratei.',
  },
];

const V2_CLAUSES: AuthorizationClause[] = [
  {
    key: 'serving',
    title: 'Autorização de veiculação em nome da marca',
    text: 'Autorizo a Sylux a criar, configurar e veicular anúncios em meu nome nas plataformas selecionadas, e a usar o meu nome comercial, a minha marca e o meu logo nos anúncios, nas contas de anúncio e nas páginas de destino indicadas por mim. Declaro que tenho poderes para dar essa autorização pelo titular da marca e que o conteúdo enviado respeita as políticas de publicidade das plataformas e a legislação aplicável.',
  },
  {
    key: 'imageRights',
    title: 'Direitos das imagens enviadas',
    text: 'Declaro que detenho os direitos de uso das imagens, vídeos, textos e demais materiais que enviei, ou que tenho licença válida para usá-los em publicidade paga, incluindo o direito de imagem das pessoas retratadas. Respondo por qualquer reclamação de terceiros sobre esses materiais e autorizo a Sylux a enviá-los às plataformas de anúncio.',
  },
  {
    key: 'spend',
    title: 'Uso do orçamento em mídia',
    text: 'Estou ciente de que o orçamento contratado é gasto integralmente na compra de mídia nas plataformas de anúncio, que o valor já veiculado não é reembolsável, e que resultados de alcance, cliques e conversões são estimativas e não são garantidos pela Sylux.',
  },
];

const V3_CLAUSES: AuthorizationClause[] = [
  {
    key: 'serving',
    title: 'Autorização de veiculação em nome da marca',
    text: 'Autorizo a Sylux a criar, configurar e veicular anúncios em meu nome nas plataformas selecionadas, e a usar o meu nome comercial, a minha marca e o meu logo nos anúncios, nas contas de anúncio e nas páginas de destino indicadas por mim. Autorizo também a Sylux a adaptar o criativo às exigências técnicas de cada plataforma, inclusive ajustando a duração e o roteiro do trailer e, quando eu tiver permitido, escrevendo o texto do anúncio com inteligência artificial, sem aviso prévio a cada ajuste. Declaro que tenho poderes para dar essa autorização pelo titular da marca e que o conteúdo enviado respeita as políticas de publicidade das plataformas e a legislação aplicável.',
  },
  {
    key: 'imageRights',
    title: 'Direitos das imagens enviadas',
    text: 'Declaro que detenho os direitos de uso das imagens, vídeos, textos e demais materiais que enviei, ou que tenho licença válida para usá-los em publicidade paga, incluindo o direito de imagem das pessoas retratadas. Respondo por qualquer reclamação de terceiros sobre esses materiais e autorizo a Sylux a enviá-los às plataformas de anúncio.',
  },
  {
    key: 'spend',
    title: 'Uso do orçamento',
    text: 'Estou ciente de que, do valor desta campanha, a parcela destinada à compra de mídia nas plataformas segue a proporção informada nos Termos de uso vigentes, e que o restante remunera a produção do criativo, a configuração e o acompanhamento da campanha pela Sylux. O valor já veiculado não é reembolsável. A parte reservada e ainda não gasta volta ao meu saldo de crédito se a campanha for reprovada, pausada ou encerrada. Alcance, cliques e conversões são estimativas e não são garantidos pela Sylux.',
  },
];

export const AD_AUTHORIZATION_TERMS: Record<AdAuthorizationVersion, AuthorizationTerm> = {
  v1: { version: 'v1', clauses: V1_CLAUSES },
  v2: { version: 'v2', clauses: V2_CLAUSES },
  v3: { version: 'v3', clauses: V3_CLAUSES },
};

export const AD_AUTHORIZATION_TERM = AD_AUTHORIZATION_TERMS[AD_AUTHORIZATION_VERSION];

export interface AuthorizationState {
  authorizedAt: Date | null;
  authorizationVersion: string | null;
}

export interface AuthorizationConsentState extends AuthorizationState {
  policyAcceptedAt: Date | null;
  imageRightsAcceptedAt: Date | null;
  spendAuthorizedAt: Date | null;
}

export function isAcceptedAuthorizationVersion(version: string | null): version is AdAuthorizationVersion {
  return version !== null && (AD_AUTHORIZATION_VERSIONS as readonly string[]).includes(version);
}

export function authorizationTerm(version: string | null): AuthorizationTerm | null {
  return isAcceptedAuthorizationVersion(version) ? AD_AUTHORIZATION_TERMS[version] : null;
}

export function authorizationAccepted(campaign: AuthorizationState): boolean {
  return campaign.authorizedAt !== null && isAcceptedAuthorizationVersion(campaign.authorizationVersion);
}

export function authorizationCurrent(campaign: AuthorizationState): boolean {
  return campaign.authorizedAt !== null && campaign.authorizationVersion === AD_AUTHORIZATION_VERSION;
}

export function authorizationConsents(campaign: AuthorizationConsentState): Record<AdAuthorizationConsent, boolean> {
  const current = authorizationCurrent(campaign);
  return {
    serving: current && campaign.policyAcceptedAt !== null,
    imageRights: current && campaign.imageRightsAcceptedAt !== null,
    spend: current && campaign.spendAuthorizedAt !== null,
  };
}

export function authorizationComplete(campaign: AuthorizationConsentState): boolean {
  const consents = authorizationConsents(campaign);
  return AD_AUTHORIZATION_CONSENTS.every((key) => consents[key]);
}

export function missingAuthorizationConsents(campaign: AuthorizationConsentState): AdAuthorizationConsent[] {
  const consents = authorizationConsents(campaign);
  return AD_AUTHORIZATION_CONSENTS.filter((key) => !consents[key]);
}

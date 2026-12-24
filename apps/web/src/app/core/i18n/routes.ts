import { LOCALE_CODES, type LocaleCode } from './locales';

export type RouteKey =
  | 'login'
  | 'plans'
  | 'privacy'
  | 'terms'
  | 'dashboard'
  | 'billing'
  | 'campaigns'
  | 'onboarding'
  | 'admin'
  | 'invite'
  | 'notFound';

export interface RouteDefinition {
  key: RouteKey;
  slugs: Record<LocaleCode, string>;
  aliases: string[];
  params: string[];
}

function paths(
  slugs: Partial<Record<LocaleCode, string>> & { 'en-US': string },
  options: { aliases?: string[]; params?: string[] } = {},
): Omit<RouteDefinition, 'key'> {
  const resolved = {} as Record<LocaleCode, string>;
  for (const code of LOCALE_CODES) resolved[code] = slugs[code] ?? slugs['en-US'];
  return { slugs: resolved, aliases: options.aliases ?? [], params: options.params ?? [] };
}

export const ROUTE_DEFINITIONS: Record<RouteKey, Omit<RouteDefinition, 'key'>> = {
  login: paths({
    'pt-BR': 'entrar',
    'en-US': 'login',
    'es-ES': 'acceder',
    'fr-FR': 'connexion',
    'de-DE': 'anmelden',
  }),
  plans: paths({
    'pt-BR': 'planos',
    'en-US': 'plans',
    'es-ES': 'planes',
    'fr-FR': 'offres',
    'de-DE': 'tarife',
  }),
  privacy: paths({
    'pt-BR': 'privacidade',
    'en-US': 'privacy',
    'es-ES': 'privacidad',
    'fr-FR': 'confidentialite',
    'de-DE': 'datenschutz',
  }),
  terms: paths({
    'pt-BR': 'termos',
    'en-US': 'terms',
    'es-ES': 'terminos',
    'fr-FR': 'conditions',
    'de-DE': 'agb',
  }),
  dashboard: paths(
    {
      'pt-BR': 'painel',
      'en-US': 'dashboard',
      'es-ES': 'panel',
      'fr-FR': 'tableau-de-bord',
      'de-DE': 'dashboard',
    },
    { aliases: ['app'] },
  ),
  billing: paths(
    {
      'pt-BR': 'painel/assinatura',
      'en-US': 'dashboard/subscription',
      'es-ES': 'panel/suscripcion',
      'fr-FR': 'tableau-de-bord/abonnement',
      'de-DE': 'dashboard/abo',
    },
    { aliases: ['app/assinatura'] },
  ),
  onboarding: paths(
    {
      'pt-BR': 'painel/comecar',
      'en-US': 'dashboard/start',
      'es-ES': 'panel/empezar',
      'fr-FR': 'tableau-de-bord/demarrer',
      'de-DE': 'dashboard/start',
    },
    { aliases: ['app/comecar'] },
  ),
  campaigns: paths(
    {
      'pt-BR': 'painel/campanhas',
      'en-US': 'dashboard/campaigns',
      'es-ES': 'panel/campanas',
      'fr-FR': 'tableau-de-bord/campagnes',
      'de-DE': 'dashboard/kampagnen',
    },
    { aliases: ['app/campanhas'] },
  ),
  admin: paths(
    {
      'pt-BR': 'painel/aprovacoes',
      'en-US': 'dashboard/approvals',
      'es-ES': 'panel/aprobaciones',
      'fr-FR': 'tableau-de-bord/approbations',
      'de-DE': 'dashboard/freigaben',
    },
    { aliases: ['app/aprovacoes'] },
  ),
  invite: paths(
    {
      'pt-BR': 'convite',
      'en-US': 'invite',
      'es-ES': 'invitacion',
      'fr-FR': 'invitation',
      'de-DE': 'einladung',
    },
    { params: [':code'] },
  ),
  notFound: paths({ 'en-US': '404' }),
};

export const ROUTE_KEYS = Object.keys(ROUTE_DEFINITIONS) as RouteKey[];

export function slugFor(key: RouteKey, locale: LocaleCode): string {
  return ROUTE_DEFINITIONS[key].slugs[locale];
}

export function pathFor(key: RouteKey, locale: LocaleCode, ...params: string[]): string {
  const definition = ROUTE_DEFINITIONS[key];
  const segments = [definition.slugs[locale], ...params.slice(0, definition.params.length)];
  return `/${segments.join('/')}`;
}

export function basesFor(key: RouteKey): string[] {
  const definition = ROUTE_DEFINITIONS[key];
  return [...new Set([...Object.values(definition.slugs), ...definition.aliases])];
}

export function routePathsFor(key: RouteKey): { base: string; path: string }[] {
  const suffix = ROUTE_DEFINITIONS[key].params.join('/');
  return basesFor(key).map((base) => ({ base, path: suffix ? `${base}/${suffix}` : base }));
}

export function reservedSlugs(): string[] {
  const all = new Set<string>();
  for (const key of ROUTE_KEYS) {
    for (const base of basesFor(key)) {
      for (const segment of base.split('/')) all.add(segment);
    }
  }
  return [...all].sort();
}

import type { PlanCode } from '../generated/prisma/enums.js';

export interface PlanEntitlements {
  maxLinks: number | null;
  aiTrailers: boolean;
  customBackground: boolean;
  customDomain: boolean;
  prioritySupport: boolean;
}

export interface PlanDefinition {
  code: PlanCode;
  name: string;
  tagline: string;
  priceCents: number;
  period: 'TRIAL' | 'MONTH' | 'YEAR';
  periodLabel: string;
  durationDays: number;
  highlight: boolean;
  referralRewardCents: number;
  features: string[];
  entitlements: PlanEntitlements;
}

const MONTH_DAYS = 31;
const YEAR_DAYS = 365;

export function planCatalog(options: { trialDays: number; referralRewardCents: number }): PlanDefinition[] {
  return [
    {
      code: 'FREE_TRIAL',
      name: 'Teste',
      tagline: 'Para colocar o link no ar hoje.',
      priceCents: 0,
      period: 'TRIAL',
      periodLabel: `por ${options.trialDays} dias`,
      durationDays: options.trialDays,
      highlight: false,
      referralRewardCents: options.referralRewardCents,
      features: [
        'Link público no ar durante todo o teste',
        'Até 8 redes na galeria',
        'Trailers gerados com IA',
        'Fundo e tema personalizáveis',
      ],
      entitlements: {
        maxLinks: 8,
        aiTrailers: true,
        customBackground: true,
        customDomain: false,
        prioritySupport: false,
      },
    },
    {
      code: 'MONTHLY',
      name: 'Mensal',
      tagline: 'A galeria completa, renovada todo mês.',
      priceCents: 2700,
      period: 'MONTH',
      periodLabel: 'por mês',
      durationDays: MONTH_DAYS,
      highlight: true,
      referralRewardCents: options.referralRewardCents,
      features: [
        'Até 30 redes na galeria',
        'Trailers com IA sem limite de regeração',
        'Fundo, tema e capas de vídeo liberados',
        'Métricas de cliques por rede',
      ],
      entitlements: {
        maxLinks: 30,
        aiTrailers: true,
        customBackground: true,
        customDomain: false,
        prioritySupport: false,
      },
    },
    {
      code: 'ANNUAL',
      name: 'Anual',
      tagline: 'Ultra personalizável, com indicações valendo tráfego.',
      priceCents: 27000,
      period: 'YEAR',
      periodLabel: 'por ano',
      durationDays: YEAR_DAYS,
      highlight: false,
      referralRewardCents: options.referralRewardCents,
      features: [
        'Redes ilimitadas e layout sob medida',
        'Domínio próprio apontado para a sua página',
        `${formatBrl(options.referralRewardCents)} de tráfego pago a cada indicação que assinar`,
        'Atendimento prioritário e ajustes de design a pedido',
      ],
      entitlements: {
        maxLinks: null,
        aiTrailers: true,
        customBackground: true,
        customDomain: true,
        prioritySupport: true,
      },
    },
  ];
}

export function formatBrl(cents: number): string {
  return `R$ ${(cents / 100).toFixed(2).replace('.', ',')}`;
}

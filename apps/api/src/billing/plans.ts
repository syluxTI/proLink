import type { PlanCode } from '../generated/prisma/enums.js';

export interface PlanEntitlements {
  maxLinks: number | null;
  aiTrailers: boolean;
  customBackground: boolean;
  customDomain: boolean;
  prioritySupport: boolean;
  paidTrafficBudgetCents: number;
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
  features: string[];
  entitlements: PlanEntitlements;
}

const MONTH_DAYS = 31;
const YEAR_DAYS = 365;

export function planCatalog(options: { trialDays: number; annualTrafficBudgetCents: number }): PlanDefinition[] {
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
        paidTrafficBudgetCents: 0,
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
        paidTrafficBudgetCents: 0,
      },
    },
    {
      code: 'ANNUAL',
      name: 'Anual',
      tagline: 'Ultra personalizável, com tráfego pago incluso.',
      priceCents: 27000,
      period: 'YEAR',
      periodLabel: 'por ano',
      durationDays: YEAR_DAYS,
      highlight: false,
      features: [
        'Redes ilimitadas e layout sob medida',
        'Domínio próprio apontado para a sua página',
        `Tráfego pago gerenciado até ${formatBrl(options.annualTrafficBudgetCents)} por ano`,
        'Atendimento prioritário e ajustes de design a pedido',
      ],
      entitlements: {
        maxLinks: null,
        aiTrailers: true,
        customBackground: true,
        customDomain: true,
        prioritySupport: true,
        paidTrafficBudgetCents: options.annualTrafficBudgetCents,
      },
    },
  ];
}

export function formatBrl(cents: number): string {
  return `R$ ${(cents / 100).toFixed(2).replace('.', ',')}`;
}

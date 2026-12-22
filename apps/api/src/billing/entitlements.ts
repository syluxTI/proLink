import type { PlanCode, SubscriptionStatus } from '../generated/prisma/enums.js';
import type { PlanEntitlements } from './plans.js';

export const PREMIUM_FEATURES = ['VISUAL_EDITING', 'AI_MEDIA_EDITING', 'AI_GENERATION'] as const;
export type PremiumFeature = (typeof PREMIUM_FEATURES)[number];

export const FREE_FEATURES = ['GALLERY_READ', 'GALLERY_DOWNLOAD', 'PROFILE_BACKGROUND_COLOR'] as const;
export type FreeFeature = (typeof FREE_FEATURES)[number];

export type Feature = PremiumFeature | FreeFeature;

export const ACCESS_STATES = [
  'TRIAL_ACTIVE',
  'TRIAL_EXPIRED',
  'SUBSCRIPTION_ACTIVE',
  'PAYMENT_PENDING',
  'PAYMENT_REJECTED',
  'CANCELED',
  'EXPIRED',
] as const;
export type AccessState = (typeof ACCESS_STATES)[number];

export const PREMIUM_STATES: readonly AccessState[] = ['TRIAL_ACTIVE', 'SUBSCRIPTION_ACTIVE'];

export interface AccessView {
  state: AccessState;
  premium: boolean;
  plan: PlanCode;
  planName: string;
  status: SubscriptionStatus;
  startedAt: string;
  currentPeriodEnd: string;
  daysLeft: number;
  trialUsed: boolean;
  trialDays: number;
  features: Record<Feature, boolean>;
  limits: PlanEntitlements;
  reason: string | null;
}

export const LOCKED_LIMITS: PlanEntitlements = {
  maxLinks: 0,
  aiTrailers: false,
  customBackground: false,
  customDomain: false,
  prioritySupport: false,
};

const REASONS: Record<AccessState, string | null> = {
  TRIAL_ACTIVE: null,
  SUBSCRIPTION_ACTIVE: null,
  TRIAL_EXPIRED: 'Seu período de teste terminou. Assine um plano para voltar a usar os recursos premium.',
  PAYMENT_PENDING: 'Estamos aguardando a confirmação do seu Pix. O acesso é liberado assim que o pagamento cair.',
  PAYMENT_REJECTED: 'O último pagamento não foi confirmado. Gere um novo Pix para liberar o acesso.',
  CANCELED: 'Sua assinatura foi cancelada. Assine novamente para liberar os recursos premium.',
  EXPIRED: 'Sua assinatura expirou. Renove para liberar os recursos premium.',
};

export function accessReason(state: AccessState): string | null {
  return REASONS[state];
}

export function isPremiumFeature(feature: Feature): feature is PremiumFeature {
  return (PREMIUM_FEATURES as readonly string[]).includes(feature);
}

export function featureMatrix(premium: boolean, limits: PlanEntitlements): Record<Feature, boolean> {
  return {
    VISUAL_EDITING: premium && limits.customBackground,
    AI_MEDIA_EDITING: premium && limits.aiTrailers,
    AI_GENERATION: premium && limits.aiTrailers,
    GALLERY_READ: true,
    GALLERY_DOWNLOAD: true,
    PROFILE_BACKGROUND_COLOR: true,
  };
}

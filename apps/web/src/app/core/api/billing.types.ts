export type PlanCode = 'FREE_TRIAL' | 'MONTHLY' | 'ANNUAL';
export type SubscriptionStatus = 'TRIALING' | 'ACTIVE' | 'EXPIRED' | 'CANCELED';
export type OrderStatus = 'AWAITING_PAYMENT' | 'PAID' | 'EXPIRED' | 'CANCELED';

export interface PlanEntitlements {
  maxLinks: number | null;
  aiTrailers: boolean;
  customBackground: boolean;
  customDomain: boolean;
  prioritySupport: boolean;
}

export interface Plan {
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

export interface PaymentMethod {
  method: 'PIX';
  bank: string;
  key: string | null;
  receiver: string | null;
  configured: boolean;
}

export interface PlanCatalog {
  plans: Plan[];
  credits: CreditCatalog;
  payment: PaymentMethod;
}

export interface Subscription {
  plan: PlanCode;
  planName: string;
  status: SubscriptionStatus;
  startedAt: string;
  currentPeriodEnd: string;
  daysLeft: number;
  trialUsed: boolean;
  entitlements: PlanEntitlements;
}

export type OrderKind = 'PLAN' | 'TRAFFIC_CREDIT';

export interface CreditPack {
  id: string;
  amountCents: number;
  amountLabel: string;
  reachPeople: number;
  highlight: boolean;
}

export interface CreditCatalog {
  packs: CreditPack[];
  reachPerBrl: number;
  channels: string[];
}

export interface Order {
  id: string;
  reference: string;
  kind: OrderKind;
  plan: PlanCode | null;
  planName: string;
  creditCents: number;
  amountCents: number;
  amountLabel: string;
  payerName: string;
  status: OrderStatus;
  expiresAt: string;
  paidAt: string | null;
  createdAt: string;
}

export interface PixInstructions {
  method: 'PIX';
  bank: string;
  key: string;
  brcode: string | null;
  receiver: string;
  amountCents: number;
  amountLabel: string;
  payerName: string;
  reference: string;
  expiresAt: string;
  windowMinutes: number;
  planName: string;
  kind: OrderKind;
}

export interface CheckoutResponse {
  order: Order;
  instructions: PixInstructions;
}

export interface BillingOverview extends PlanCatalog {
  subscription: Subscription;
  pending: CheckoutResponse | null;
  history: Order[];
}

export const DEFAULT_TRIAL_DAYS = 7;

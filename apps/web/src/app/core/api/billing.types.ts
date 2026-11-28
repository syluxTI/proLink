export type PlanCode = 'FREE_TRIAL' | 'MONTHLY' | 'ANNUAL';
export type SubscriptionStatus = 'TRIALING' | 'ACTIVE' | 'EXPIRED' | 'CANCELED';
export type OrderStatus = 'AWAITING_PAYMENT' | 'PAID' | 'EXPIRED' | 'CANCELED';

export interface PlanEntitlements {
  maxLinks: number | null;
  aiTrailers: boolean;
  customBackground: boolean;
  customDomain: boolean;
  prioritySupport: boolean;
  paidTrafficBudgetCents: number;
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

export interface Order {
  id: string;
  reference: string;
  plan: PlanCode;
  planName: string;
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

export function formatBrl(cents: number): string {
  return `R$ ${(cents / 100).toFixed(2).replace('.', ',')}`;
}

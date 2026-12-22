import type { AdChannel, AdObjective } from '../ads/campaign';

export type CampaignStatus = 'DRAFT' | 'REVIEW' | 'SCHEDULED' | 'RUNNING' | 'PAUSED' | 'FINISHED' | 'REJECTED';

export interface CampaignChannelState {
  channel: AdChannel;
  active: boolean;
  objective: AdObjective;
  interests: string[];
  utm: boolean;
  utmCampaign: string | null;
  ga4Id: string | null;
  googleAdsId: string | null;
  metaPixelId: string | null;
}

export interface Campaign {
  id: string;
  status: CampaignStatus;
  videoLinkId: string | null;
  budgetCents: number;
  heldCents: number;
  spentCents: number;
  city: string | null;
  region: string | null;
  radiusKm: number | null;
  language: string | null;
  ageMin: number | null;
  ageMax: number | null;
  adCopy: string | null;
  aiCopyAllowed: boolean;
  authorizedAt: string | null;
  authorizationVersion: string | null;
  authorizationRequired: string;
  authorized: boolean;
  startsAt: string | null;
  endsAt: string | null;
  reviewNote: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
  channels: CampaignChannelState[];
  minimumCents: number;
  minimumLabel: string;
  createdAt: string;
  updatedAt: string;
}

export interface SaveCampaignPayload {
  videoLinkId: string | null;
  budgetCents: number;
  city: string | null;
  region: string | null;
  radiusKm: number | null;
  language: string | null;
  ageMin: number | null;
  ageMax: number | null;
  adCopy: string | null;
  aiCopyAllowed: boolean;
  startsAt: string | null;
  endsAt: string | null;
  channels: CampaignChannelState[];
}

export interface AuthorizeCampaignPayload {
  accepted: boolean;
  version: string;
}

export type CreditEntryKind = 'PURCHASE' | 'REFERRAL' | 'HOLD' | 'RELEASE' | 'SPEND' | 'REFUND' | 'ADJUSTMENT';

export interface CreditEntry {
  id: string;
  kind: CreditEntryKind;
  amountCents: number;
  amountLabel: string;
  balanceAfter: number;
  heldAfter: number;
  campaignId: string | null;
  note: string | null;
  createdAt: string;
}

export interface CreditStatement {
  availableCents: number;
  heldCents: number;
  totalCents: number;
  availableLabel: string;
  heldLabel: string;
  totalLabel: string;
  entries: CreditEntry[];
}

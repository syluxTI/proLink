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
  startsAt: string | null;
  endsAt: string | null;
  reviewNote: string | null;
  submittedAt: string | null;
  channels: CampaignChannelState[];
  minimumCents: number;
  minimumLabel: string;
  createdAt: string;
  updatedAt: string;
}

export interface SaveCampaignPayload {
  videoLinkId: string | null;
  budgetCents: number;
  channels: CampaignChannelState[];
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

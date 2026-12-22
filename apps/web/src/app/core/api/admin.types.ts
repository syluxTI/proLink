import type { Campaign } from './campaigns.types';

export interface ReviewAdvertiser {
  id: string;
  name: string | null;
  email: string;
  avatarUrl: string | null;
  username: string | null;
  displayName: string | null;
  availableCents: number;
  availableLabel: string;
  heldCents: number;
  heldLabel: string;
}

export interface ReviewCampaign extends Campaign {
  budgetLabel: string;
  heldLabel: string;
  user: ReviewAdvertiser;
}

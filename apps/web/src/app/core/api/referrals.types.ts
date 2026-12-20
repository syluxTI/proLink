export type ReferralStatus = 'VISITED' | 'JOINED' | 'CONVERTED';

export interface ReferralGuest {
  id: string;
  status: ReferralStatus;
  name: string | null;
  avatarUrl: string | null;
  initials: string;
  rewardCents: number;
  visitedAt: string;
  joinedAt: string | null;
  convertedAt: string | null;
  nudgedAt: string | null;
  nudgeCount: number;
  canNudge: boolean;
}

export interface ReferralOverview {
  code: string;
  url: string;
  shareText: string;
  rewardCents: number;
  rewardLabel: string;
  targetPriceCents: number;
  targetPriceLabel: string;
  creditCents: number;
  creditLabel: string;
  pendingCents: number;
  counts: { visits: number; joined: number; converted: number };
  guests: ReferralGuest[];
}

export interface ReferralTrack {
  valid: boolean;
  hostName: string | null;
  rewardCents: number;
  rewardLabel: string;
}

export interface ReferralNudge {
  guest: ReferralGuest;
  shareText: string;
}

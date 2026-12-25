export interface AdsCopySocialLink {
  platform: string;
  handle: string;
}

export interface AdsCopyContext {
  displayName: string;
  profileHeadline?: string | null;
  bio?: string | null;
  tasteNotes?: string | null;
  socialLinks?: AdsCopySocialLink[] | null;
  publicUrl?: string | null;
  campaignGoal?: string | null;
  city?: string | null;
  region?: string | null;
  language?: string | null;
}

export interface AdsCopyAssets {
  headlines: string[];
  longHeadlines: string[];
  descriptions: string[];
  businessName: string;
}

export type AdsCopySource = 'claude' | 'claude+fallback' | 'fallback';

export interface AdsCopyResult {
  assets: AdsCopyAssets;
  source: AdsCopySource;
  model: string | null;
  rounds: number;
  language: string;
  filledByRule: {
    headlines: number;
    longHeadlines: number;
    descriptions: number;
    businessName: boolean;
  };
  rejected: string[];
}

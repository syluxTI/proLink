export type AdChannel = 'GOOGLE_ADS' | 'YOUTUBE' | 'INSTAGRAM' | 'FACEBOOK';

export type AdObjective = 'TRAFFIC' | 'REACH' | 'VIEWS';

export interface ChannelSettings {
  objective: AdObjective;
  interests: string[];
  utm: boolean;
  utmCampaign: string;
  ga4: string;
  googleAdsId: string;
  metaPixel: string;
}

export interface CampaignConfig {
  channels: AdChannel[];
  videoLinkId: string | null;
  settings: Partial<Record<AdChannel, ChannelSettings>>;
}

export const CHANNEL_KEYS: AdChannel[] = ['GOOGLE_ADS', 'YOUTUBE', 'INSTAGRAM', 'FACEBOOK'];

export const OBJECTIVE_KEYS: AdObjective[] = ['TRAFFIC', 'REACH', 'VIEWS'];

export const INTEREST_KEYS = [
  'business',
  'technology',
  'fashion',
  'fitness',
  'travel',
  'food',
  'music',
  'education',
  'beauty',
  'gaming',
] as const;

export type InterestKey = (typeof INTEREST_KEYS)[number];

export const AD_LANGUAGE_KEYS = ['pt', 'en', 'es', 'fr', 'de', 'ja', 'zh', 'ar', 'he'] as const;

export type AdLanguage = (typeof AD_LANGUAGE_KEYS)[number];

export const AGE_STEPS = [18, 25, 35, 45, 55, 65] as const;

export const AGE_MIN = 18;

export const AGE_MAX = 65;

export const RADIUS_STEPS = [5, 10, 25, 50, 100, 250, 500] as const;

export const AD_COPY_MAX = 600;

export function toDateInput(value: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

export function fromDateInput(value: string): string | null {
  if (!value) return null;
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export const GA4_PATTERN = /^G-[A-Z0-9]{6,12}$/i;
export const GOOGLE_ADS_PATTERN = /^AW-\d{6,12}$/i;
export const META_PIXEL_PATTERN = /^\d{13,17}$/;

export function defaultSettings(): ChannelSettings {
  return {
    objective: 'TRAFFIC',
    interests: [],
    utm: true,
    utmCampaign: '',
    ga4: '',
    googleAdsId: '',
    metaPixel: '',
  };
}

export function usesGoogleTags(channel: AdChannel): boolean {
  return channel === 'GOOGLE_ADS' || channel === 'YOUTUBE';
}

export function usesMetaTags(channel: AdChannel): boolean {
  return channel === 'INSTAGRAM' || channel === 'FACEBOOK';
}

const UTM_SOURCE: Record<AdChannel, string> = {
  GOOGLE_ADS: 'google',
  YOUTUBE: 'youtube',
  INSTAGRAM: 'instagram',
  FACEBOOK: 'facebook',
};

function slug(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

export function trackedUrl(baseUrl: string, channel: AdChannel, settings: ChannelSettings): string {
  if (!baseUrl || !settings.utm) return baseUrl;
  const campaign = slug(settings.utmCampaign) || 'loopgate';
  const params = `utm_source=${UTM_SOURCE[channel]}&utm_medium=cpc&utm_campaign=${campaign}`;
  return `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}${params}`;
}

export function normalizeSettings(value: unknown): ChannelSettings {
  const base = defaultSettings();
  if (!value || typeof value !== 'object') return base;
  const raw = value as Partial<ChannelSettings>;
  return {
    objective: OBJECTIVE_KEYS.includes(raw.objective as AdObjective) ? (raw.objective as AdObjective) : base.objective,
    interests: Array.isArray(raw.interests) ? raw.interests.filter((key): key is string => INTEREST_KEYS.includes(key as InterestKey)) : [],
    utm: typeof raw.utm === 'boolean' ? raw.utm : base.utm,
    utmCampaign: typeof raw.utmCampaign === 'string' ? raw.utmCampaign.slice(0, 60) : '',
    ga4: typeof raw.ga4 === 'string' ? raw.ga4.trim().slice(0, 20) : '',
    googleAdsId: typeof raw.googleAdsId === 'string' ? raw.googleAdsId.trim().slice(0, 20) : '',
    metaPixel: typeof raw.metaPixel === 'string' ? raw.metaPixel.replace(/\D/g, '').slice(0, 17) : '',
  };
}

export interface ChannelState {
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

export function settingsFromChannel(state: ChannelState): ChannelSettings {
  return normalizeSettings({
    objective: state.objective,
    interests: state.interests,
    utm: state.utm,
    utmCampaign: state.utmCampaign ?? '',
    ga4: state.ga4Id ?? '',
    googleAdsId: state.googleAdsId ?? '',
    metaPixel: state.metaPixelId ?? '',
  });
}

export function channelFromSettings(channel: AdChannel, settings: ChannelSettings, active: boolean): ChannelState {
  const google = usesGoogleTags(channel);
  const meta = usesMetaTags(channel);
  return {
    channel,
    active,
    objective: settings.objective,
    interests: settings.interests,
    utm: settings.utm,
    utmCampaign: settings.utmCampaign.trim() || null,
    ga4Id: google ? settings.ga4.trim().toUpperCase() || null : null,
    googleAdsId: channel === 'GOOGLE_ADS' ? settings.googleAdsId.trim().toUpperCase() || null : null,
    metaPixelId: meta ? settings.metaPixel.trim() || null : null,
  };
}

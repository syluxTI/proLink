import type { AdChannel, AdObjective } from '../../generated/prisma/enums.js';
import type {
  CreateAdInput,
  CreateAdSetInput,
  CreateCampaignInput,
  CreateVideoCreativeInput,
  MetaBillingEvent,
  MetaObjective,
  MetaOptimizationGoal,
  MetaPublisherPlatform,
  MetaTargetingInput,
} from '../../meta/meta.types.js';
import type { AdsBiddingStrategy, AdsChannelType } from '../../ads/google-ads.types.js';
import { daysInWindow, endOfDayIso, normalizeTimezone, startOfDayIso, zonedDate } from './timezone.js';

export type LaunchPlatform = 'meta' | 'google';

export const CHANNEL_PLATFORM: Record<AdChannel, LaunchPlatform> = {
  GOOGLE_ADS: 'google',
  YOUTUBE: 'google',
  INSTAGRAM: 'meta',
  FACEBOOK: 'meta',
};

export const CHANNEL_PUBLISHER: Record<'INSTAGRAM' | 'FACEBOOK', MetaPublisherPlatform[]> = {
  INSTAGRAM: ['instagram'],
  FACEBOOK: ['facebook'],
};

export const YOUTUBE_UNSUPPORTED =
  'O canal YouTube ainda não entra no ar: o cliente do Google Ads cria campanha e orçamento, mas um anúncio de vídeo exige ad group, video ad e uma estratégia de lance de vídeo (TARGET_CPM ou MANUAL_CPV) que o AdsService ainda não expõe. O crédito reservado continua intacto.';

export const META_OBJECTIVE: Record<AdObjective, MetaObjective> = {
  TRAFFIC: 'OUTCOME_TRAFFIC',
  REACH: 'OUTCOME_AWARENESS',
  VIEWS: 'OUTCOME_AWARENESS',
};

export const META_GOAL: Record<AdObjective, MetaOptimizationGoal> = {
  TRAFFIC: 'LINK_CLICKS',
  REACH: 'REACH',
  VIEWS: 'THRUPLAY',
};

export const META_BILLING: Record<AdObjective, MetaBillingEvent> = {
  TRAFFIC: 'IMPRESSIONS',
  REACH: 'IMPRESSIONS',
  VIEWS: 'IMPRESSIONS',
};

export const ADS_CHANNEL: Record<'GOOGLE_ADS' | 'YOUTUBE', AdsChannelType> = {
  GOOGLE_ADS: 'SEARCH',
  YOUTUBE: 'VIDEO',
};

export const META_LOCALES: Record<string, number> = {
  de: 6,
  en: 11,
  es: 15,
  fr: 21,
  ja: 25,
  pt: 32,
  zh: 42,
  he: 51,
  ar: 56,
};

export const COUNTRY_BY_LANGUAGE: Record<string, string> = {
  pt: 'BR',
  en: 'US',
  es: 'ES',
  fr: 'FR',
  de: 'DE',
  ja: 'JP',
  zh: 'CN',
  ar: 'SA',
  he: 'IL',
};

export const COPY_FALLBACK: Record<string, string> = {
  pt: 'Tudo o que importa sobre mim em um link só.',
  en: 'Everything that matters about me in a single link.',
  es: 'Todo lo que importa sobre mí en un solo enlace.',
  fr: 'Tout ce qui compte sur moi dans un seul lien.',
  de: 'Alles Wichtige über mich in einem einzigen Link.',
  ja: '私のすべてが、ひとつのリンクに。',
  zh: '关于我的一切，尽在一个链接。',
  ar: 'كل ما يهم عني في رابط واحد.',
  he: 'כל מה שחשוב עליי בקישור אחד.',
};

export const MAX_LAUNCH_ERROR_CHARS = 1000;

export interface CampaignBriefing {
  id: string;
  budgetCents: number;
  city: string | null;
  region: string | null;
  radiusKm: number | null;
  language: string | null;
  ageMin: number | null;
  ageMax: number | null;
  adCopy: string | null;
  aiCopyAllowed: boolean;
  startsAt: Date | null;
  endsAt: Date | null;
  timezone: string | null;
}

export interface ChannelBriefing {
  channel: AdChannel;
  objective: AdObjective;
  interests: string[];
  utm: boolean;
  utmCampaign: string | null;
  ga4Id: string | null;
  googleAdsId: string | null;
  metaPixelId: string | null;
}

export interface GeoTarget {
  cityKeys: string[];
  regionKeys: string[];
  countries: string[];
  radiusKm: number | null;
  resolved: boolean;
}

export interface LaunchContext {
  campaign: CampaignBriefing;
  channel: ChannelBriefing;
  destinationUrl: string;
  budgetCents: number;
  geo: GeoTarget;
  accountId?: string;
  metaVideoId?: string | null;
  interestIds?: string[];
  adCopy?: string | null;
}

export interface MetaLaunchPlan {
  name: string;
  campaign: CreateCampaignInput;
  adSet: Omit<CreateAdSetInput, 'campaignId'>;
  creative: Omit<CreateVideoCreativeInput, 'videoId'>;
  videoId: string;
  ad: Omit<CreateAdInput, 'adSetId' | 'creativeId'>;
}

export interface GoogleLaunchPlan {
  name: string;
  dailyBudgetCents: number;
  advertisingChannelType: AdsChannelType;
  biddingStrategy: AdsBiddingStrategy;
  startDate: string;
  endDate: string;
  startPaused: true;
  urlTags: string;
}

export class LaunchPreconditionError extends Error {
  readonly retryable = false;

  constructor(message: string) {
    super(message);
    this.name = 'LaunchPreconditionError';
  }
}

export function campaignLabel(campaign: CampaignBriefing, channel: AdChannel): string {
  return `LoopGate ${campaign.id.slice(0, 8)} ${channel}`.slice(0, 100);
}

export function fallbackAdCopy(language: string | null | undefined): string {
  const base = (language ?? 'pt').trim().toLowerCase().split(/[-_]/)[0] ?? 'pt';
  return COPY_FALLBACK[base] ?? COPY_FALLBACK['pt']!;
}

export function adCopyOf(campaign: CampaignBriefing, generated: string | null = null): string {
  const written = campaign.adCopy?.trim() ?? '';
  if (written.length > 0) return written;
  if (!campaign.aiCopyAllowed) {
    throw new LaunchPreconditionError('A campanha não tem texto de anúncio e não autorizou a LoopGate IA a escrever um.');
  }
  const ai = generated?.trim() ?? '';
  if (ai.length > 0) return ai;
  return fallbackAdCopy(campaign.language);
}

export function trackingTags(campaign: CampaignBriefing, channel: ChannelBriefing): string {
  if (!channel.utm) return '';
  const name = channel.utmCampaign?.trim() || `loopgate-${campaign.id.slice(0, 8)}`;
  const tags = new URLSearchParams({
    utm_source: channel.channel.toLowerCase(),
    utm_medium: 'cpc',
    utm_campaign: name,
    utm_content: campaign.id,
  });
  if (channel.ga4Id) tags.set('ga4_id', channel.ga4Id);
  return tags.toString();
}

export function taggedUrl(destinationUrl: string, tags: string): string {
  if (tags.length === 0) return destinationUrl;
  const separator = destinationUrl.includes('?') ? '&' : '?';
  return `${destinationUrl}${separator}${tags}`;
}

export function windowOf(campaign: CampaignBriefing): { startsAt: Date; endsAt: Date; timezone: string } {
  if (!campaign.startsAt || !campaign.endsAt) {
    throw new LaunchPreconditionError('A campanha não tem período de veiculação definido.');
  }
  return { startsAt: campaign.startsAt, endsAt: campaign.endsAt, timezone: normalizeTimezone(campaign.timezone) };
}

export function metaTargeting(context: LaunchContext): MetaTargetingInput {
  const { campaign, geo } = context;
  const locale = campaign.language ? META_LOCALES[campaign.language] : undefined;
  const targeting: MetaTargetingInput = {
    countries: geo.cityKeys.length > 0 || geo.regionKeys.length > 0 ? undefined : geo.countries,
    ...(geo.regionKeys.length > 0 ? { regionKeys: geo.regionKeys } : {}),
    ...(geo.cityKeys.length > 0
      ? { cityTargets: geo.cityKeys.map((key) => ({ key, radiusKm: geo.radiusKm ?? undefined })) }
      : {}),
    ...(campaign.ageMin !== null ? { ageMin: campaign.ageMin } : {}),
    ...(campaign.ageMax !== null ? { ageMax: campaign.ageMax } : {}),
    ...(locale !== undefined ? { localeIds: [locale] } : {}),
    ...(context.interestIds && context.interestIds.length > 0 ? { interestIds: context.interestIds } : {}),
  };
  if (context.channel.channel === 'INSTAGRAM' || context.channel.channel === 'FACEBOOK') {
    targeting.publisherPlatforms = CHANNEL_PUBLISHER[context.channel.channel];
  }
  return targeting;
}

export function planMeta(context: LaunchContext): MetaLaunchPlan {
  const { campaign, channel } = context;
  if (channel.channel !== 'INSTAGRAM' && channel.channel !== 'FACEBOOK') {
    throw new LaunchPreconditionError(`O canal ${channel.channel} não é veiculado pela Meta.`);
  }
  const videoId = context.metaVideoId?.trim() ?? '';
  if (videoId.length === 0) {
    throw new LaunchPreconditionError('O criativo em vídeo ainda não tem video_id na Meta; a Meta exige um vídeo pronto para criar o anúncio.');
  }
  if (context.budgetCents <= 0) {
    throw new LaunchPreconditionError('O canal ficou sem orçamento depois do rateio.');
  }
  const { startsAt, endsAt, timezone } = windowOf(campaign);
  const name = campaignLabel(campaign, channel.channel);
  const tags = trackingTags(campaign, channel);
  const message = adCopyOf(campaign, context.adCopy ?? null);
  const link = taggedUrl(context.destinationUrl, tags);

  return {
    name,
    videoId,
    campaign: {
      name,
      objective: META_OBJECTIVE[channel.objective],
      status: 'PAUSED',
      specialAdCategories: [],
      startTime: startOfDayIso(startsAt, timezone),
      stopTime: endOfDayIso(endsAt, timezone),
    },
    adSet: {
      name: `${name} — conjunto`,
      objective: META_OBJECTIVE[channel.objective],
      optimizationGoal: META_GOAL[channel.objective],
      billingEvent: META_BILLING[channel.objective],
      bidStrategy: 'LOWEST_COST_WITHOUT_CAP',
      lifetimeBudgetCents: context.budgetCents,
      startTime: startOfDayIso(startsAt, timezone),
      endTime: endOfDayIso(endsAt, timezone),
      status: 'PAUSED',
      targeting: metaTargeting(context),
    },
    creative: {
      name: `${name} — criativo`,
      message,
      link,
      title: name,
      callToAction: 'LEARN_MORE',
      ...(tags.length > 0 ? { urlTags: tags } : {}),
    },
    ad: {
      name: `${name} — anúncio`,
      status: 'PAUSED',
      ...(channel.metaPixelId ? { trackingPixelId: channel.metaPixelId } : {}),
    },
  };
}

export function planGoogle(context: LaunchContext): GoogleLaunchPlan {
  const { campaign, channel } = context;
  if (channel.channel !== 'GOOGLE_ADS' && channel.channel !== 'YOUTUBE') {
    throw new LaunchPreconditionError(`O canal ${channel.channel} não é veiculado pelo Google Ads.`);
  }
  if (channel.channel === 'YOUTUBE') throw new LaunchPreconditionError(YOUTUBE_UNSUPPORTED);
  if (context.budgetCents <= 0) {
    throw new LaunchPreconditionError('O canal ficou sem orçamento depois do rateio.');
  }
  const { startsAt, endsAt, timezone } = windowOf(campaign);
  const days = daysInWindow(startsAt, endsAt, timezone);
  const dailyBudgetCents = Math.max(100, Math.floor(context.budgetCents / days));

  return {
    name: campaignLabel(campaign, channel.channel),
    dailyBudgetCents,
    advertisingChannelType: ADS_CHANNEL[channel.channel],
    biddingStrategy: channel.objective === 'TRAFFIC' ? 'MAXIMIZE_CLICKS' : 'MANUAL_CPC',
    startDate: zonedDate(startsAt, timezone),
    endDate: zonedDate(endsAt, timezone),
    startPaused: true,
    urlTags: trackingTags(campaign, channel),
  };
}

export const DEFAULT_MEDIA_SHARE_PERCENT = 50;

export function mediaBudgetCents(totalCents: number, mediaSharePercent?: number): number {
  if (!Number.isFinite(totalCents) || totalCents <= 0) return 0;
  const raw = Number.isFinite(mediaSharePercent) ? Number(mediaSharePercent) : DEFAULT_MEDIA_SHARE_PERCENT;
  const share = Math.min(100, Math.max(1, Math.round(raw)));
  return Math.floor((totalCents * share) / 100);
}

export function budgetShares(totalCents: number, channels: number): number[] {
  if (channels <= 0) return [];
  const base = Math.floor(totalCents / channels);
  const shares = Array.from({ length: channels }, () => base);
  shares[0] += totalCents - base * channels;
  return shares;
}

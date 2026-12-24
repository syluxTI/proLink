import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { formatBrl } from '../../billing/plans.js';
import type { AdChannel, AdObjective, CampaignStatus, ChannelLaunchStatus } from '../../generated/prisma/enums.js';
import { CHANNEL_PLATFORM, type LaunchPlatform } from './launch.plan.js';
import { normalizeTimezone } from './timezone.js';

export interface ReportFigures {
  impressions: number;
  reach: number;
  clicks: number;
  spentCents: number;
  spentLabel: string;
  cpmCents: number;
  cpmLabel: string;
  cpcCents: number;
  cpcLabel: string;
  ctr: number;
}

export interface ChannelReport extends ReportFigures {
  channel: AdChannel;
  platform: LaunchPlatform;
  active: boolean;
  objective: AdObjective;
  launchStatus: ChannelLaunchStatus;
  externalStatus: string | null;
  externalCampaignId: string | null;
  externalAdSetId: string | null;
  externalCreativeId: string | null;
  externalAdId: string | null;
  launchError: string | null;
  launchedAt: string | null;
  lastSyncedAt: string | null;
}

export interface CampaignReport extends ReportFigures {
  campaignId: string;
  status: CampaignStatus;
  budgetCents: number;
  budgetLabel: string;
  heldCents: number;
  heldLabel: string;
  remainingCents: number;
  remainingLabel: string;
  startsAt: string | null;
  endsAt: string | null;
  timezone: string;
  launchedAt: string | null;
  lastSyncedAt: string | null;
  channels: ChannelReport[];
}

const reportSelect = {
  id: true,
  status: true,
  budgetCents: true,
  heldCents: true,
  spentCents: true,
  startsAt: true,
  endsAt: true,
  timezone: true,
  launchedAt: true,
  lastSyncedAt: true,
  channels: {
    orderBy: { channel: 'asc' },
    select: {
      channel: true,
      active: true,
      objective: true,
      launchStatus: true,
      externalStatus: true,
      externalCampaignId: true,
      externalAdSetId: true,
      externalCreativeId: true,
      externalAdId: true,
      launchError: true,
      launchedAt: true,
      lastSyncedAt: true,
      impressions: true,
      reach: true,
      clicks: true,
      spentCents: true,
    },
  },
} as const;

export function figuresOf(input: { impressions: number; reach: number; clicks: number; spentCents: number }): ReportFigures {
  const cpmCents = input.impressions > 0 ? Math.round((input.spentCents / input.impressions) * 1000) : 0;
  const cpcCents = input.clicks > 0 ? Math.round(input.spentCents / input.clicks) : 0;
  return {
    impressions: input.impressions,
    reach: input.reach,
    clicks: input.clicks,
    spentCents: input.spentCents,
    spentLabel: formatBrl(input.spentCents),
    cpmCents,
    cpmLabel: formatBrl(cpmCents),
    cpcCents,
    cpcLabel: formatBrl(cpcCents),
    ctr: input.impressions > 0 ? (input.clicks / input.impressions) * 100 : 0,
  };
}

@Injectable()
export class CampaignReportService {
  constructor(private readonly prisma: PrismaService) {}

  async forOwner(userId: string, campaignId: string): Promise<CampaignReport> {
    const campaign = await this.prisma.campaign.findFirst({ where: { id: campaignId, userId }, select: reportSelect });
    if (!campaign) throw new NotFoundException('Campanha não encontrada.');

    const channels: ChannelReport[] = campaign.channels.map((channel) => ({
      channel: channel.channel,
      platform: CHANNEL_PLATFORM[channel.channel],
      active: channel.active,
      objective: channel.objective,
      launchStatus: channel.launchStatus,
      externalStatus: channel.externalStatus,
      externalCampaignId: channel.externalCampaignId,
      externalAdSetId: channel.externalAdSetId,
      externalCreativeId: channel.externalCreativeId,
      externalAdId: channel.externalAdId,
      launchError: channel.launchError,
      launchedAt: channel.launchedAt?.toISOString() ?? null,
      lastSyncedAt: channel.lastSyncedAt?.toISOString() ?? null,
      ...figuresOf(channel),
    }));

    const summed = channels.reduce(
      (acc, channel) => ({
        impressions: acc.impressions + channel.impressions,
        reach: acc.reach + channel.reach,
        clicks: acc.clicks + channel.clicks,
        spentCents: acc.spentCents + channel.spentCents,
      }),
      { impressions: 0, reach: 0, clicks: 0, spentCents: 0 },
    );
    const remainingCents = Math.max(0, campaign.budgetCents - campaign.spentCents);

    return {
      campaignId: campaign.id,
      status: campaign.status,
      budgetCents: campaign.budgetCents,
      budgetLabel: formatBrl(campaign.budgetCents),
      heldCents: campaign.heldCents,
      heldLabel: formatBrl(campaign.heldCents),
      remainingCents,
      remainingLabel: formatBrl(remainingCents),
      startsAt: campaign.startsAt?.toISOString() ?? null,
      endsAt: campaign.endsAt?.toISOString() ?? null,
      timezone: normalizeTimezone(campaign.timezone),
      launchedAt: campaign.launchedAt?.toISOString() ?? null,
      lastSyncedAt: campaign.lastSyncedAt?.toISOString() ?? null,
      channels,
      ...figuresOf(summed),
    };
  }
}

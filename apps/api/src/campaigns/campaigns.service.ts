import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreditsService } from '../credits/credits.service.js';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import { formatBrl } from '../billing/plans.js';
import { AdChannel, CampaignStatus } from '../generated/prisma/enums.js';
import type { SaveCampaignDto } from './dto/campaign.dto.js';

const CHANNELS: AdChannel[] = ['GOOGLE_ADS', 'YOUTUBE', 'INSTAGRAM', 'FACEBOOK'];

const EDITABLE: CampaignStatus[] = ['DRAFT', 'REJECTED'];

const campaignSelect = {
  id: true,
  status: true,
  videoLinkId: true,
  budgetCents: true,
  heldCents: true,
  spentCents: true,
  startsAt: true,
  endsAt: true,
  reviewNote: true,
  submittedAt: true,
  createdAt: true,
  updatedAt: true,
  channels: {
    select: {
      channel: true,
      active: true,
      objective: true,
      interests: true,
      utm: true,
      utmCampaign: true,
      ga4Id: true,
      googleAdsId: true,
      metaPixelId: true,
    },
  },
} as const;

@Injectable()
export class CampaignsService {
  private readonly logger = new Logger(CampaignsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly credits: CreditsService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  get minimumCents(): number {
    return this.env.trafficMinCampaignCents;
  }

  async current(userId: string) {
    const existing = await this.prisma.campaign.findFirst({
      where: { userId, status: { in: EDITABLE } },
      orderBy: { updatedAt: 'desc' },
      select: campaignSelect,
    });
    if (existing) return this.view(existing);
    const created = await this.prisma.campaign.create({
      data: {
        userId,
        budgetCents: 0,
        channels: { create: CHANNELS.map((channel) => ({ channel })) },
      },
      select: campaignSelect,
    });
    return this.view(created);
  }

  async save(userId: string, dto: SaveCampaignDto) {
    const campaign = await this.editable(userId);
    await this.prisma.$transaction(async (tx) => {
      await tx.campaign.update({
        where: { id: campaign.id },
        data: { videoLinkId: dto.videoLinkId ?? null, budgetCents: dto.budgetCents, reviewNote: null },
      });
      for (const channel of dto.channels) {
        await tx.campaignChannel.upsert({
          where: { campaignId_channel: { campaignId: campaign.id, channel: channel.channel } },
          create: {
            campaignId: campaign.id,
            channel: channel.channel,
            active: channel.active,
            objective: channel.objective,
            interests: channel.interests,
            utm: channel.utm,
            utmCampaign: channel.utmCampaign ?? null,
            ga4Id: channel.ga4Id ?? null,
            googleAdsId: channel.googleAdsId ?? null,
            metaPixelId: channel.metaPixelId ?? null,
          },
          update: {
            active: channel.active,
            objective: channel.objective,
            interests: channel.interests,
            utm: channel.utm,
            utmCampaign: channel.utmCampaign ?? null,
            ga4Id: channel.ga4Id ?? null,
            googleAdsId: channel.googleAdsId ?? null,
            metaPixelId: channel.metaPixelId ?? null,
          },
        });
      }
    });
    return this.byId(campaign.id);
  }

  async submit(userId: string) {
    const campaign = await this.editable(userId);
    const active = campaign.channels.filter((channel) => channel.active);
    if (active.length === 0) throw new BadRequestException('Escolha ao menos um canal de veiculação.');
    if (campaign.budgetCents < this.minimumCents) {
      throw new BadRequestException(`O orçamento mínimo de uma campanha é ${formatBrl(this.minimumCents)}.`);
    }
    const balance = await this.credits.balance(userId);
    if (balance.availableCents < campaign.budgetCents) {
      throw new BadRequestException('Crédito de tráfego insuficiente para esse orçamento.');
    }
    await this.credits.hold(userId, campaign.budgetCents, { campaignId: campaign.id, note: 'campaign submitted' });
    await this.prisma.campaign.update({
      where: { id: campaign.id },
      data: { status: 'REVIEW', submittedAt: new Date(), reviewNote: null },
    });
    this.logger.log(`Campaign ${campaign.id} submitted with ${formatBrl(campaign.budgetCents)} held for user ${userId}`);
    return this.byId(campaign.id);
  }

  async withdraw(userId: string, id: string) {
    const campaign = await this.prisma.campaign.findFirst({ where: { id, userId }, select: campaignSelect });
    if (!campaign) throw new NotFoundException('Campanha não encontrada.');
    if (campaign.status !== 'REVIEW' && campaign.status !== 'SCHEDULED') {
      throw new BadRequestException('Só dá para retirar uma campanha que ainda não entrou no ar.');
    }
    if (campaign.heldCents > 0) {
      await this.credits.release(userId, campaign.heldCents, { campaignId: campaign.id, note: 'campaign withdrawn' });
    }
    await this.prisma.campaign.update({ where: { id: campaign.id }, data: { status: 'DRAFT', submittedAt: null } });
    return this.byId(campaign.id);
  }

  async history(userId: string) {
    const campaigns = await this.prisma.campaign.findMany({
      where: { userId, status: { notIn: EDITABLE } },
      orderBy: { updatedAt: 'desc' },
      take: 20,
      select: campaignSelect,
    });
    return campaigns.map((campaign) => this.view(campaign));
  }

  private async editable(userId: string) {
    const campaign = await this.prisma.campaign.findFirst({
      where: { userId, status: { in: EDITABLE } },
      orderBy: { updatedAt: 'desc' },
      select: campaignSelect,
    });
    if (campaign) return campaign;
    return this.prisma.campaign.create({
      data: { userId, budgetCents: 0, channels: { create: CHANNELS.map((channel) => ({ channel })) } },
      select: campaignSelect,
    });
  }

  private async byId(id: string) {
    const campaign = await this.prisma.campaign.findUniqueOrThrow({ where: { id }, select: campaignSelect });
    return this.view(campaign);
  }

  private view(campaign: { channels: { channel: AdChannel }[] } & Record<string, unknown>) {
    const present = new Set(campaign.channels.map((channel) => channel.channel));
    const channels = [
      ...campaign.channels,
      ...CHANNELS.filter((channel) => !present.has(channel)).map((channel) => ({
        channel,
        active: false,
        objective: 'TRAFFIC' as const,
        interests: [] as string[],
        utm: true,
        utmCampaign: null,
        ga4Id: null,
        googleAdsId: null,
        metaPixelId: null,
      })),
    ].sort((a, b) => CHANNELS.indexOf(a.channel) - CHANNELS.indexOf(b.channel));
    return { ...campaign, channels, minimumCents: this.minimumCents, minimumLabel: formatBrl(this.minimumCents) };
  }
}

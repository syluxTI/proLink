import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { NotificationType } from '../generated/prisma/enums.js';

const FEED_LIMIT = 30;

export interface NotificationView {
  id: string;
  type: NotificationType;
  titleKey: string;
  bodyKey: string;
  params: Record<string, string | number>;
  referralId: string | null;
  campaignId: string | null;
  read: boolean;
  createdAt: string;
}

export interface NotificationFeed {
  items: NotificationView[];
  unread: number;
}

export interface NotificationDraft {
  userId: string;
  type: NotificationType;
  titleKey: string;
  bodyKey: string;
  params?: Record<string, string | number>;
  referralId?: string | null;
  campaignId?: string | null;
}

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async push(draft: NotificationDraft, tx?: Prisma.TransactionClient): Promise<void> {
    const client = tx ?? this.prisma;
    await client.notification.create({
      data: {
        userId: draft.userId,
        type: draft.type,
        titleKey: draft.titleKey,
        bodyKey: draft.bodyKey,
        params: (draft.params ?? {}) as Prisma.InputJsonValue,
        referralId: draft.referralId ?? null,
        campaignId: draft.campaignId ?? null,
      },
    });
  }

  async feed(userId: string): Promise<NotificationFeed> {
    const [rows, unread] = await Promise.all([
      this.prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: FEED_LIMIT }),
      this.prisma.notification.count({ where: { userId, readAt: null } }),
    ]);
    return { items: rows.map((row) => this.view(row)), unread };
  }

  async markAllRead(userId: string): Promise<NotificationFeed> {
    await this.prisma.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
    return this.feed(userId);
  }

  async markRead(userId: string, id: string): Promise<NotificationFeed> {
    await this.prisma.notification.updateMany({ where: { id, userId, readAt: null }, data: { readAt: new Date() } });
    return this.feed(userId);
  }

  private view(row: {
    id: string;
    type: NotificationType;
    titleKey: string;
    bodyKey: string;
    params: Prisma.JsonValue;
    referralId: string | null;
    campaignId: string | null;
    readAt: Date | null;
    createdAt: Date;
  }): NotificationView {
    const params =
      row.params && typeof row.params === 'object' && !Array.isArray(row.params)
        ? (row.params as Record<string, string | number>)
        : {};
    return {
      id: row.id,
      type: row.type,
      titleKey: row.titleKey,
      bodyKey: row.bodyKey,
      params,
      referralId: row.referralId,
      campaignId: row.campaignId,
      read: row.readAt !== null,
      createdAt: row.createdAt.toISOString(),
    };
  }
}

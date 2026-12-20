export type NotificationType = 'REFERRAL_VISIT' | 'REFERRAL_JOINED' | 'REFERRAL_CONVERTED' | 'REFERRAL_NUDGE';

export interface AppNotification {
  id: string;
  type: NotificationType;
  titleKey: string;
  bodyKey: string;
  params: Record<string, string | number>;
  referralId: string | null;
  read: boolean;
  createdAt: string;
}

export interface NotificationFeed {
  items: AppNotification[];
  unread: number;
}

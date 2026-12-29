export type Platform =
  | 'INSTAGRAM'
  | 'TIKTOK'
  | 'YOUTUBE'
  | 'X'
  | 'LINKEDIN'
  | 'GITHUB'
  | 'WHATSAPP'
  | 'TELEGRAM'
  | 'FACEBOOK'
  | 'THREADS'
  | 'PINTEREST'
  | 'SPOTIFY'
  | 'TWITCH'
  | 'DISCORD'
  | 'BEHANCE'
  | 'DRIBBBLE'
  | 'MEDIUM'
  | 'SUBSTACK'
  | 'ODYSEE'
  | 'BLUESKY'
  | 'SNAPCHAT'
  | 'REDDIT'
  | 'QUORA'
  | 'VIBER'
  | 'BAIDU_TIEBA'
  | 'LINE'
  | 'AMEBA'
  | 'ONLYFANS'
  | 'PRIVACY'
  | 'FANSLY'
  | 'LOYALFANS'
  | 'FANVUE'
  | 'PORNHUB'
  | 'XVIDEOS'
  | 'XHAMSTER'
  | 'EMAIL'
  | 'WEBSITE'
  | 'CUSTOM';

import type { PageLayout } from '../layout/page-layout';
import type { LinkPreview, LinkTrailer, PageBackground, TileSize, TrailerScript } from './trailer.types';

export type Theme = 'LIGHT' | 'DARK' | 'SYSTEM';

export interface SessionUser {
  id: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
  role: 'USER' | 'ADMIN';
  hasProfile: boolean;
  username: string | null;
  adult?: boolean;
}

export interface SessionResponse {
  accessToken: string;
  expiresIn: number;
  user: SessionUser;
}

export interface ProvidersResponse {
  google: { clientId: string } | null;
  dev: boolean;
}

export interface Link {
  id: string;
  platform: Platform;
  label: string | null;
  handle: string | null;
  url: string;
  position: number;
  tileSize: TileSize;
  coverUrl: string | null;
  coverType: 'IMAGE' | 'VIDEO';
  coverMuted: boolean;
  autoCoverUrl: string | null;
  autoCoverType: 'IMAGE' | 'VIDEO' | null;
  preview: LinkPreview | null;
  trailer: LinkTrailer | null;
  isActive: boolean;
  clicks: number;
  createdAt: string;
  updatedAt: string;
}

export interface SavedSocialIcon {
  id: string;
  platform: Platform;
  url: string;
  position: number;
}

export interface Profile {
  id: string;
  username: string;
  displayName: string;
  headline: string | null;
  bio: string | null;
  avatarUrl: string | null;
  theme: Theme;
  accentColor: string;
  tasteNotes: string | null;
  background: PageBackground | null;
  layout: PageLayout | null;
  isPublished: boolean;
  views: number;
  createdAt: string;
  updatedAt: string;
  links: Link[];
  socialIcons: SavedSocialIcon[];
}

export interface PublicLink {
  id: string;
  platform: Platform;
  label: string | null;
  handle: string | null;
  url: string;
  tileSize: TileSize;
  coverUrl?: string | null;
  coverType?: 'IMAGE' | 'VIDEO';
  coverMuted?: boolean;
  autoCoverUrl?: string | null;
  autoCoverType?: 'IMAGE' | 'VIDEO' | null;
  preview: LinkPreview | null;
  trailer: TrailerScript | null;
}

export interface PublicPage {
  username: string;
  displayName: string;
  headline: string | null;
  bio: string | null;
  avatarUrl: string | null;
  theme: Theme;
  accentColor: string;
  background: PageBackground | null;
  layout: PageLayout | null;
  links: PublicLink[];
  socialIcons: SavedSocialIcon[];
}

export interface CreateProfilePayload {
  username: string;
  displayName: string;
  headline?: string | null;
  bio?: string | null;
  avatarUrl?: string | null;
  theme?: Theme;
  accentColor?: string;
  isPublished?: boolean;
  tasteNotes?: string | null;
  background?: PageBackground | null;
  layout?: PageLayout | null;
}

export type UpdateProfilePayload = Partial<CreateProfilePayload>;

export interface CreateLinkPayload {
  platform: Platform;
  label?: string;
  handle?: string;
  url?: string;
  isActive?: boolean;
  tileSize?: TileSize;
  coverUrl?: string | null;
  coverType?: 'IMAGE' | 'VIDEO';
  coverMuted?: boolean;
}

export interface LayoutItem {
  id: string;
  tileSize: TileSize;
}

export interface UpdateLinkPayload {
  platform?: Platform;
  label?: string | null;
  handle?: string | null;
  url?: string;
  isActive?: boolean;
  tileSize?: TileSize;
  coverUrl?: string | null;
  coverType?: 'IMAGE' | 'VIDEO';
  coverMuted?: boolean;
}

export interface ApiError {
  statusCode: number;
  error: string;
  message: string | string[];
  path: string;
}

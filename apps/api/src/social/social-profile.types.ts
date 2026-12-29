import type { Platform } from '../generated/prisma/enums.js';

export interface SocialPostSnapshot {
  caption: string | null;
  imageUrl: string | null;
  pinned: boolean;
  publishedAt: string | null;
  stats: string | null;
}

export interface SocialProfileData {
  platform: Platform;
  url: string;
  handle: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  bio: string | null;
  bioLinks: string[];
  followers: number | null;
  following: number | null;
  posts: number | null;
  category: string | null;
  verified: boolean;
  latestPost: SocialPostSnapshot | null;
  palette: string[];
  source: string;
  fetchedAt: string;
}

export function emptySocialProfile(platform: Platform, url: string): SocialProfileData {
  return {
    platform,
    url,
    handle: null,
    displayName: null,
    avatarUrl: null,
    bio: null,
    bioLinks: [],
    followers: null,
    following: null,
    posts: null,
    category: null,
    verified: false,
    latestPost: null,
    palette: [],
    source: 'none',
    fetchedAt: new Date().toISOString(),
  };
}

export function socialProfileHasData(profile: SocialProfileData | null): profile is SocialProfileData {
  if (!profile) return false;
  return Boolean(
    profile.displayName ||
      profile.bio ||
      profile.avatarUrl ||
      profile.followers !== null ||
      profile.following !== null ||
      profile.posts !== null ||
      profile.category ||
      profile.bioLinks.length > 0 ||
      profile.latestPost,
  );
}

export function formatCount(value: number | null): string | null {
  if (value === null || !Number.isFinite(value) || value < 0) return null;
  if (value < 1000) return String(value);
  if (value < 1_000_000) {
    const k = value / 1000;
    return `${k < 10 ? k.toFixed(1).replace(/\.0$/, '') : Math.round(k)} mil`;
  }
  const m = value / 1_000_000;
  return `${m < 10 ? m.toFixed(1).replace(/\.0$/, '') : Math.round(m)} mi`;
}

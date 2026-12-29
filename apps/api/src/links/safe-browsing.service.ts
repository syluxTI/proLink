import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';

const ENDPOINT = 'https://safebrowsing.googleapis.com/v4/threatMatches:find';
const TIMEOUT_MS = 4000;
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const CACHE_MAX = 2000;
const CLIENT_ID = 'loopgate';
const CLIENT_VERSION = '1.0.0';

const THREAT_TYPES = ['MALWARE', 'SOCIAL_ENGINEERING', 'UNWANTED_SOFTWARE', 'POTENTIALLY_HARMFUL_APPLICATION'];

interface ThreatMatch {
  threatType?: string | null;
}

interface MatchResponse {
  matches?: ThreatMatch[] | null;
}

@Injectable()
export class SafeBrowsingService {
  private readonly logger = new Logger(SafeBrowsingService.name);
  private readonly cache = new Map<string, { flagged: boolean; at: number }>();

  constructor(@Inject(APP_ENV) private readonly env: AppEnv) {}

  get enabled(): boolean {
    return Boolean(this.env.safeBrowsingKey);
  }

  async flagged(url: string): Promise<boolean> {
    if (!this.enabled || !/^https?:\/\//i.test(url)) return false;
    const key = url.slice(0, 2048);
    const cached = this.cache.get(key);
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.flagged;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await fetch(`${ENDPOINT}?key=${encodeURIComponent(this.env.safeBrowsingKey as string)}`, {
        method: 'POST',
        signal: controller.signal,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          client: { clientId: CLIENT_ID, clientVersion: CLIENT_VERSION },
          threatInfo: {
            threatTypes: THREAT_TYPES,
            platformTypes: ['ANY_PLATFORM'],
            threatEntryTypes: ['URL'],
            threatEntries: [{ url: key }],
          },
        }),
      });
      if (!response.ok) {
        this.logger.warn(`Safe Browsing respondeu ${response.status} para ${key}`);
        return false;
      }
      const payload = (await response.json()) as MatchResponse;
      const hit = Array.isArray(payload.matches) && payload.matches.length > 0;
      if (hit) {
        this.logger.warn(`Safe Browsing marcou ${key} como ${payload.matches?.[0]?.threatType ?? 'ameaca'}`);
      }
      this.remember(key, hit);
      return hit;
    } catch (error) {
      this.logger.warn(`Safe Browsing falhou para ${key}: ${(error as Error).message}`);
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  private remember(key: string, flagged: boolean): void {
    if (this.cache.size >= CACHE_MAX) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) this.cache.delete(oldest);
    }
    this.cache.set(key, { flagged, at: Date.now() });
  }
}

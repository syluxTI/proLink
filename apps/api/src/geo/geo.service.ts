import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Request } from 'express';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import type { GeoLocation, GeoResponse } from './geo.types.js';

const EMPTY: GeoLocation = {
  ip: null,
  country: null,
  region: null,
  city: null,
  timezone: null,
  latitude: null,
  longitude: null,
  source: 'none',
};
const COUNTRY = /^[A-Za-z]{2}$/;
const PRIVATE_V4 = /^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;
const MAX_CACHE_ENTRIES = 5_000;
const PROVIDER_TIMEOUT_MS = 1_500;
const MAX_LANGUAGES = 10;

interface CacheEntry {
  value: GeoLocation;
  expiresAt: number;
}

interface ProviderPayload {
  country?: unknown;
  country_code?: unknown;
  countryCode?: unknown;
  region?: unknown;
  region_name?: unknown;
  regionName?: unknown;
  region_code?: unknown;
  city?: unknown;
  timezone?: unknown;
  time_zone?: unknown;
  latitude?: unknown;
  longitude?: unknown;
  lat?: unknown;
  lon?: unknown;
  status?: unknown;
  success?: unknown;
  error?: unknown;
}

@Injectable()
export class GeoService {
  private readonly logger = new Logger(GeoService.name);
  private readonly cache = new Map<string, CacheEntry>();

  constructor(@Inject(APP_ENV) private readonly env: AppEnv) {}

  async resolve(req: Request): Promise<GeoResponse> {
    const ip = this.clientIp(req);
    const languages = this.acceptLanguages(req);
    const fromHeaders = this.fromEdgeHeaders(req, ip);
    if (fromHeaders) return { ...fromHeaders, languages, resolvedAt: new Date().toISOString() };

    const located = ip && this.isPublic(ip) ? await this.lookup(ip) : null;
    return { ...(located ?? { ...EMPTY, ip }), languages, resolvedAt: new Date().toISOString() };
  }

  clientIp(req: Request): string | null {
    const direct = typeof req.ip === 'string' ? req.ip : null;
    const forwarded = req.headers['x-forwarded-for'];
    const chain = Array.isArray(forwarded) ? forwarded[0] : forwarded;
    const candidate = direct ?? chain?.split(',')[0] ?? null;
    const trimmed = candidate?.trim().replace(/^::ffff:/i, '') ?? '';
    return trimmed.length > 0 ? trimmed : null;
  }

  private isPublic(ip: string): boolean {
    if (ip === '::1' || ip === 'localhost' || PRIVATE_V4.test(ip)) return false;
    return !/^(fc|fd|fe80)/i.test(ip);
  }

  private fromEdgeHeaders(req: Request, ip: string | null): GeoLocation | null {
    const country = this.header(req, 'cf-ipcountry') ?? this.header(req, 'x-vercel-ip-country') ?? this.header(req, 'x-appengine-country');
    if (!country || !COUNTRY.test(country) || country.toUpperCase() === 'XX') return null;
    return {
      ip,
      country: country.toUpperCase(),
      region:
        this.header(req, 'cf-region') ??
        this.header(req, 'x-vercel-ip-country-region') ??
        this.header(req, 'x-appengine-region') ??
        null,
      city: this.header(req, 'cf-ipcity') ?? this.header(req, 'x-vercel-ip-city') ?? this.header(req, 'x-appengine-city') ?? null,
      timezone: this.header(req, 'cf-timezone') ?? this.header(req, 'x-vercel-ip-timezone') ?? null,
      latitude: this.coordinate(this.header(req, 'cf-iplatitude') ?? this.header(req, 'x-vercel-ip-latitude'), 90),
      longitude: this.coordinate(this.header(req, 'cf-iplongitude') ?? this.header(req, 'x-vercel-ip-longitude'), 180),
      source: 'header',
    };
  }

  private header(req: Request, name: string): string | null {
    const raw = req.headers[name];
    const value = Array.isArray(raw) ? raw[0] : raw;
    const trimmed = value?.trim();
    return trimmed ? decodeURIComponent(trimmed) : null;
  }

  private acceptLanguages(req: Request): string[] {
    const raw = this.header(req, 'accept-language');
    if (!raw) return [];
    return raw
      .split(',')
      .map((part) => {
        const [tag, ...params] = part.split(';');
        const quality = params.find((p) => p.trim().startsWith('q='))?.split('=')[1];
        return { tag: tag?.trim() ?? '', quality: quality ? Number.parseFloat(quality) : 1 };
      })
      .filter((entry) => entry.tag.length > 0 && entry.tag !== '*' && Number.isFinite(entry.quality))
      .sort((a, b) => b.quality - a.quality)
      .slice(0, MAX_LANGUAGES)
      .map((entry) => entry.tag);
  }

  private async lookup(ip: string): Promise<GeoLocation | null> {
    const cached = this.cache.get(ip);
    if (cached && cached.expiresAt > Date.now()) return cached.value;
    if (cached) this.cache.delete(ip);

    const template = this.env.geo.providerUrl;
    if (!template) return null;

    const url = template.replaceAll('{ip}', encodeURIComponent(ip)).replaceAll('{token}', encodeURIComponent(this.env.geo.providerToken ?? ''));
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PROVIDER_TIMEOUT_MS);
    try {
      const response = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
      if (!response.ok) {
        this.logger.warn(`Geo provider answered ${response.status} for ${this.mask(ip)}`);
        return null;
      }
      const value = this.normalize(ip, (await response.json()) as ProviderPayload);
      if (value) this.remember(ip, value);
      return value;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Geo lookup failed for ${this.mask(ip)}: ${message}`);
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  private normalize(ip: string, payload: ProviderPayload): GeoLocation | null {
    if (payload.status === 'fail' || payload.success === false || payload.error) return null;
    const country = [payload.country_code, payload.countryCode, payload.country].find(
      (value): value is string => typeof value === 'string' && COUNTRY.test(value),
    );
    if (!country) return null;
    const region = [payload.region_name, payload.regionName, payload.region, payload.region_code].find(
      (value): value is string => typeof value === 'string' && value.trim().length > 0,
    );
    const city = typeof payload.city === 'string' && payload.city.trim() ? payload.city.trim() : null;
    return {
      ip,
      country: country.toUpperCase(),
      region: region?.trim() ?? null,
      city,
      timezone: this.timezoneOf(payload),
      latitude: this.coordinate(payload.latitude ?? payload.lat, 90),
      longitude: this.coordinate(payload.longitude ?? payload.lon, 180),
      source: 'provider',
    };
  }

  private coordinate(raw: unknown, limit: number): number | null {
    const value = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() ? Number.parseFloat(raw) : Number.NaN;
    if (!Number.isFinite(value) || Math.abs(value) > limit) return null;
    return Math.round(value * 100) / 100;
  }

  private timezoneOf(payload: ProviderPayload): string | null {
    const candidates = [payload.timezone, payload.time_zone];
    for (const candidate of candidates) {
      if (typeof candidate === 'string' && candidate.includes('/')) return candidate;
      const nested = (candidate as { id?: unknown; name?: unknown } | null)?.id ?? (candidate as { name?: unknown } | null)?.name;
      if (typeof nested === 'string' && nested.includes('/')) return nested;
    }
    return null;
  }

  private remember(ip: string, value: GeoLocation): void {
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      const oldest = this.cache.keys().next();
      if (!oldest.done) this.cache.delete(oldest.value);
    }
    this.cache.set(ip, { value, expiresAt: Date.now() + this.env.geo.cacheTtlMinutes * 60_000 });
  }

  private mask(ip: string): string {
    const parts = ip.split('.');
    return parts.length === 4 ? `${parts[0]}.${parts[1]}.x.x` : `${ip.split(':').slice(0, 2).join(':')}::`;
  }
}

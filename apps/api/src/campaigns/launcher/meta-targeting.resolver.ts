import { Injectable, Logger } from '@nestjs/common';
import { MetaGraphClient } from '../../meta/meta.client.js';
import { COUNTRY_BY_LANGUAGE, type GeoTarget } from './launch.plan.js';

const GEO_LIMIT = 5;
const INTEREST_LIMIT = 3;
const MAX_INTERESTS = 10;

interface GeoRow {
  key?: string;
  name?: string;
  type?: string;
  country_code?: string;
  region?: string;
  supports_region?: boolean;
  supports_city?: boolean;
}

interface InterestRow {
  id?: string;
  name?: string;
  audience_size_lower_bound?: number;
}

interface SearchResponse<T> {
  data?: T[];
}

export interface GeoQuery {
  city: string | null;
  region: string | null;
  radiusKm: number | null;
  language: string | null;
}

@Injectable()
export class MetaTargetingResolver {
  private readonly logger = new Logger(MetaTargetingResolver.name);

  constructor(private readonly client: MetaGraphClient) {}

  async resolveGeo(query: GeoQuery): Promise<GeoTarget> {
    const countries = this.countriesFor(query.language);
    const empty: GeoTarget = { cityKeys: [], regionKeys: [], countries, radiusKm: query.radiusKm, resolved: false };
    const city = query.city?.trim() ?? '';
    const region = query.region?.trim() ?? '';
    if (city.length === 0 && region.length === 0) return { ...empty, resolved: true };

    if (city.length > 0) {
      const key = await this.lookupGeo(city, 'city', countries[0]);
      if (key) return { ...empty, cityKeys: [key], resolved: true };
    }
    if (region.length > 0) {
      const key = await this.lookupGeo(region, 'region', countries[0]);
      if (key) return { ...empty, regionKeys: [key], resolved: true };
    }
    this.logger.warn(
      `Meta nao resolveu "${city || region}" em chave de geo_locations; o conjunto vai nascer com segmentacao por pais (${countries.join(', ')})`,
    );
    return empty;
  }

  async resolveInterests(keys: string[]): Promise<string[]> {
    const wanted = keys.slice(0, MAX_INTERESTS);
    const ids: string[] = [];
    for (const key of wanted) {
      const found = await this.lookupInterest(key);
      if (found) ids.push(found);
    }
    return ids;
  }

  private countriesFor(language: string | null): string[] {
    const fromLanguage = language ? COUNTRY_BY_LANGUAGE[language] : undefined;
    if (fromLanguage) return [fromLanguage];
    return this.client.defaultCountries;
  }

  private async lookupGeo(term: string, type: 'city' | 'region', country: string | undefined): Promise<string | null> {
    try {
      const response = await this.client.get<SearchResponse<GeoRow>>('search', {
        type: 'adgeolocation',
        location_types: [type],
        q: term,
        limit: GEO_LIMIT,
        ...(country ? { country_code: country } : {}),
      });
      const rows = response.data ?? [];
      const exact = rows.find((row) => (row.name ?? '').toLowerCase() === term.toLowerCase());
      const picked = exact ?? rows[0];
      return picked?.key ?? null;
    } catch (error) {
      this.logger.warn(`Busca de ${type} "${term}" na Meta falhou: ${(error as Error).message}`);
      return null;
    }
  }

  private async lookupInterest(term: string): Promise<string | null> {
    try {
      const response = await this.client.get<SearchResponse<InterestRow>>('search', {
        type: 'adinterest',
        q: term,
        limit: INTEREST_LIMIT,
      });
      return response.data?.[0]?.id ?? null;
    } catch (error) {
      this.logger.warn(`Busca do interesse "${term}" na Meta falhou: ${(error as Error).message}`);
      return null;
    }
  }
}

export type GeoSource = 'header' | 'provider' | 'none';

export interface GeoLocation {
  ip: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
  timezone: string | null;
  source: GeoSource;
}

export interface GeoResponse extends GeoLocation {
  languages: string[];
  resolvedAt: string;
}

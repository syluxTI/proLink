import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Request } from 'express';
import { GeoService } from './geo.service.js';
import type { AppEnv } from '../config/env.js';

const env = {
  geo: { providerUrl: undefined, providerToken: undefined, cacheTtlMinutes: 720 },
} as AppEnv;

const withProvider = {
  geo: { providerUrl: 'https://geo.test/{ip}?key={token}', providerToken: 'secret', cacheTtlMinutes: 720 },
} as AppEnv;

function request(headers: Record<string, string>, ip?: string): Request {
  return { headers, ip } as unknown as Request;
}

function answer(body: unknown): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })),
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('GeoService', () => {
  it('reads the country from edge headers', async () => {
    const service = new GeoService(env);
    const result = await service.resolve(request({ 'cf-ipcountry': 'pt', 'cf-ipcity': 'Lisboa', 'cf-timezone': 'Europe/Lisbon' }, '203.0.113.7'));
    expect(result.country).toBe('PT');
    expect(result.city).toBe('Lisboa');
    expect(result.timezone).toBe('Europe/Lisbon');
    expect(result.source).toBe('header');
  });

  it('ignores the placeholder country sent for unknown regions', async () => {
    const service = new GeoService(env);
    const result = await service.resolve(request({ 'cf-ipcountry': 'XX' }, '203.0.113.7'));
    expect(result.country).toBeNull();
    expect(result.source).toBe('none');
  });

  it('never looks up private addresses', async () => {
    const service = new GeoService({ ...env, geo: { ...env.geo, providerUrl: 'https://example.test/{ip}' } } as AppEnv);
    const result = await service.resolve(request({}, '192.168.0.10'));
    expect(result.ip).toBe('192.168.0.10');
    expect(result.country).toBeNull();
    expect(result.source).toBe('none');
  });

  it('sorts the accepted languages by quality', async () => {
    const service = new GeoService(env);
    const result = await service.resolve(request({ 'accept-language': 'fr;q=0.4, en-GB;q=0.9, pt-BR' }, '10.0.0.1'));
    expect(result.languages).toEqual(['pt-BR', 'en-GB', 'fr']);
  });

  it('takes the first address of the forwarded chain', async () => {
    const service = new GeoService(env);
    const result = await service.resolve(request({ 'x-forwarded-for': '198.51.100.9, 70.41.3.18' }));
    expect(result.ip).toBe('198.51.100.9');
  });

  it('reads the provider answer and fills the template', async () => {
    answer({ success: true, country_code: 'jp', region: 'Tokyo', city: 'Tokyo', timezone: { id: 'Asia/Tokyo' } });
    const service = new GeoService(withProvider);
    const result = await service.resolve(request({}, '198.51.100.9'));
    expect(result.country).toBe('JP');
    expect(result.timezone).toBe('Asia/Tokyo');
    expect(result.source).toBe('provider');
    expect(vi.mocked(fetch).mock.calls[0]?.[0]).toBe('https://geo.test/198.51.100.9?key=secret');
  });

  it('keeps coordinates at city precision and drops impossible ones', async () => {
    answer({ success: true, country_code: 'BR', city: 'Brasília', latitude: -15.779722, longitude: -47.929722 });
    const located = await new GeoService(withProvider).resolve(request({}, '198.51.100.9'));
    expect(located.latitude).toBe(-15.78);
    expect(located.longitude).toBe(-47.93);
    answer({ success: true, country_code: 'BR', latitude: 123, longitude: 'abc' });
    const broken = await new GeoService(withProvider).resolve(request({}, '198.51.100.10'));
    expect(broken.latitude).toBeNull();
    expect(broken.longitude).toBeNull();
  });

  it('reuses the cached answer for the same address', async () => {
    answer({ success: true, country_code: 'FR', timezone: 'Europe/Paris' });
    const service = new GeoService(withProvider);
    await service.resolve(request({}, '198.51.100.9'));
    const again = await service.resolve(request({}, '198.51.100.9'));
    expect(again.country).toBe('FR');
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
  });

  it('gives up quietly when the provider reports a failure', async () => {
    answer({ success: false, message: 'reserved range' });
    const service = new GeoService(withProvider);
    const result = await service.resolve(request({}, '198.51.100.9'));
    expect(result.country).toBeNull();
    expect(result.source).toBe('none');
  });
});

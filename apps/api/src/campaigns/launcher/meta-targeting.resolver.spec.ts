import { describe, expect, it, vi } from 'vitest';
import { MetaTargetingResolver } from './meta-targeting.resolver.js';
import type { MetaGraphClient } from '../../meta/meta.client.js';

function harness(get = vi.fn()) {
  const client = { get, defaultCountries: ['BR'] };
  const resolver = new MetaTargetingResolver(client as unknown as MetaGraphClient);
  return { resolver, get };
}

describe('MetaTargetingResolver geo', () => {
  it('turns the city name into a geo_locations key', async () => {
    const { resolver, get } = harness(vi.fn(async () => ({ data: [{ key: '2420379', name: 'São Paulo', type: 'city' }] })));

    const geo = await resolver.resolveGeo({ city: 'São Paulo', region: null, radiusKm: 25, language: 'pt' });

    expect(geo).toMatchObject({ cityKeys: ['2420379'], regionKeys: [], radiusKm: 25, resolved: true });
    expect(get.mock.calls[0]?.[1]).toMatchObject({ type: 'adgeolocation', location_types: ['city'], q: 'São Paulo', country_code: 'BR' });
  });

  it('prefers the exact name over the first suggestion', async () => {
    const { resolver } = harness(
      vi.fn(async () => ({ data: [{ key: '1', name: 'São Paulo de Olivença' }, { key: '2', name: 'São Paulo' }] })),
    );

    const geo = await resolver.resolveGeo({ city: 'são paulo', region: null, radiusKm: 10, language: 'pt' });

    expect(geo.cityKeys).toEqual(['2']);
  });

  it('falls back to the region when the city has no key', async () => {
    const get = vi
      .fn()
      .mockResolvedValueOnce({ data: [] })
      .mockResolvedValueOnce({ data: [{ key: '456', name: 'Sudeste', type: 'region' }] });
    const { resolver } = harness(get);

    const geo = await resolver.resolveGeo({ city: 'Nenhures', region: 'Sudeste', radiusKm: null, language: 'pt' });

    expect(geo).toMatchObject({ regionKeys: ['456'], cityKeys: [], resolved: true });
  });

  it('degrades to country targeting instead of breaking the launch', async () => {
    const { resolver } = harness(vi.fn(async () => ({ data: [] })));

    const geo = await resolver.resolveGeo({ city: 'Nenhures', region: null, radiusKm: 5, language: 'pt' });

    expect(geo).toMatchObject({ cityKeys: [], regionKeys: [], countries: ['BR'], resolved: false });
  });

  it('never lets a Meta failure bubble out of the lookup', async () => {
    const { resolver } = harness(vi.fn(async () => Promise.reject(new Error('limite de requisições'))));

    const geo = await resolver.resolveGeo({ city: 'São Paulo', region: null, radiusKm: 5, language: 'pt' });

    expect(geo.resolved).toBe(false);
    expect(geo.countries).toEqual(['BR']);
  });

  it('skips the lookup entirely when the briefing has no place', async () => {
    const { resolver, get } = harness();

    const geo = await resolver.resolveGeo({ city: null, region: '  ', radiusKm: null, language: 'en' });

    expect(geo).toMatchObject({ countries: ['US'], resolved: true });
    expect(get).not.toHaveBeenCalled();
  });
});

describe('MetaTargetingResolver interests', () => {
  it('turns the published interest keys into Meta interest ids', async () => {
    const { resolver, get } = harness(vi.fn(async () => ({ data: [{ id: '6003107902433', name: 'Business' }] })));

    const ids = await resolver.resolveInterests(['business', 'technology']);

    expect(ids).toEqual(['6003107902433', '6003107902433']);
    expect(get.mock.calls[0]?.[1]).toMatchObject({ type: 'adinterest', q: 'business' });
  });

  it('drops the interests Meta could not match', async () => {
    const get = vi.fn().mockResolvedValueOnce({ data: [] }).mockResolvedValueOnce({ data: [{ id: '42' }] });
    const { resolver } = harness(get);

    expect(await resolver.resolveInterests(['nada', 'music'])).toEqual(['42']);
  });

  it('never lets a Meta failure bubble out of the lookup', async () => {
    const { resolver } = harness(vi.fn(async () => Promise.reject(new Error('limite'))));

    expect(await resolver.resolveInterests(['business'])).toEqual([]);
  });
});

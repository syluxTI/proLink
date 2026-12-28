import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service.js';
import {
  MAX_STORED_LOCATIONS,
  UserLocationsService,
  appendLocation,
  parseStoredLocations,
  toStoredLocation,
  type StoredLocation,
} from './user-locations.service.js';

function entry(index: number): StoredLocation {
  return { latitude: index, longitude: -index, accuracy: null, recordedAt: `2026-12-28T00:00:${String(index % 60).padStart(2, '0')}.000Z` };
}

describe('user locations', () => {
  it('rounds coordinates and stamps the time', () => {
    const stored = toStoredLocation({ latitude: -23.55052012, longitude: -46.63330894, accuracy: 12.345 }, new Date('2026-12-28T15:00:00Z'));
    expect(stored).toEqual({ latitude: -23.55052, longitude: -46.633309, accuracy: 12.3, recordedAt: '2026-12-28T15:00:00.000Z' });
  });

  it('keeps only the most recent entries', () => {
    const existing = Array.from({ length: MAX_STORED_LOCATIONS }, (_, index) => entry(index));
    const next = appendLocation(existing, entry(999));
    expect(next).toHaveLength(MAX_STORED_LOCATIONS);
    expect(next[0]).toEqual(entry(1));
    expect(next[next.length - 1]).toEqual(entry(999));
  });

  it('ignores malformed rows already stored in the column', () => {
    const parsed = parseStoredLocations([entry(1), { latitude: 'x' }, null, 'junk', { latitude: 2, longitude: 3, recordedAt: 'now' }]);
    expect(parsed).toEqual([entry(1), { latitude: 2, longitude: 3, accuracy: null, recordedAt: 'now' }]);
    expect(parseStoredLocations('[]')).toEqual([]);
  });

  it('appends inside a transaction and reports the history size', async () => {
    const tx = {
      user: {
        findUniqueOrThrow: vi.fn(async () => ({ locations: [entry(1)] })),
        update: vi.fn(async () => ({})),
      },
    };
    const prisma = { $transaction: vi.fn(async (run: (client: typeof tx) => Promise<unknown>) => run(tx)) };
    const service = new UserLocationsService(prisma as unknown as PrismaService);

    const result = await service.record('user-1', { latitude: 10, longitude: 20, accuracy: 5 }, new Date('2026-12-28T15:00:00Z'));

    expect(result.count).toBe(2);
    expect(result.latest).toEqual({ latitude: 10, longitude: 20, accuracy: 5, recordedAt: '2026-12-28T15:00:00.000Z' });
    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: { locations: [entry(1), result.latest] },
    });
  });
});

import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { RecordLocationDto } from './dto/record-location.dto.js';

export const MAX_STORED_LOCATIONS = 100;

export interface StoredLocation {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  recordedAt: string;
}

export interface LocationHistory {
  count: number;
  latest: StoredLocation;
}

function round(value: number, places: number): number {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

export function parseStoredLocations(value: unknown): StoredLocation[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const entry = item as Partial<StoredLocation>;
    if (typeof entry.latitude !== 'number' || typeof entry.longitude !== 'number' || typeof entry.recordedAt !== 'string') return [];
    return [
      {
        latitude: entry.latitude,
        longitude: entry.longitude,
        accuracy: typeof entry.accuracy === 'number' ? entry.accuracy : null,
        recordedAt: entry.recordedAt,
      },
    ];
  });
}

export function appendLocation(existing: StoredLocation[], entry: StoredLocation, limit = MAX_STORED_LOCATIONS): StoredLocation[] {
  return [...existing, entry].slice(-limit);
}

export function toStoredLocation(dto: RecordLocationDto, now = new Date()): StoredLocation {
  return {
    latitude: round(dto.latitude, 6),
    longitude: round(dto.longitude, 6),
    accuracy: typeof dto.accuracy === 'number' ? round(dto.accuracy, 1) : null,
    recordedAt: now.toISOString(),
  };
}

@Injectable()
export class UserLocationsService {
  private readonly logger = new Logger(UserLocationsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async record(userId: string, dto: RecordLocationDto, now = new Date()): Promise<LocationHistory> {
    const entry = toStoredLocation(dto, now);
    const history = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { locations: true } });
      const next = appendLocation(parseStoredLocations(user.locations), entry);
      await tx.user.update({ where: { id: userId }, data: { locations: next as unknown as Prisma.InputJsonValue } });
      return next;
    });
    this.logger.log(`Localização registrada para o usuário ${userId} (${history.length} no histórico)`);
    return { count: history.length, latest: entry };
  }
}

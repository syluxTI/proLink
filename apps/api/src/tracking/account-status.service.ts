import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

const CACHE_TTL_MS = 30_000;
const MAX_ENTRIES = 20_000;

interface Entry {
  blocked: boolean;
  expiresAt: number;
}

@Injectable()
export class AccountStatusService {
  private readonly cache = new Map<string, Entry>();

  constructor(private readonly prisma: PrismaService) {}

  async isBlocked(userId: string): Promise<boolean> {
    const cached = this.cache.get(userId);
    if (cached && cached.expiresAt > Date.now()) return cached.blocked;
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { suspendedAt: true, deletedAt: true },
    });
    const blocked = !user || user.suspendedAt !== null || user.deletedAt !== null;
    this.remember(userId, blocked);
    return blocked;
  }

  invalidate(userId: string): void {
    this.cache.delete(userId);
  }

  private remember(userId: string, blocked: boolean): void {
    if (this.cache.size >= MAX_ENTRIES) {
      const oldest = this.cache.keys().next();
      if (!oldest.done) this.cache.delete(oldest.value);
    }
    this.cache.set(userId, { blocked, expiresAt: Date.now() + CACHE_TTL_MS });
  }
}

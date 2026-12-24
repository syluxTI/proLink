import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service.js';
import { releaseRenderLease } from './render-lease.js';

interface ReleaseArgs {
  where: Record<string, unknown>;
  data: Record<string, unknown> & { nextAttemptAt: Date };
}

function prismaOf(count: number) {
  const updateMany = vi.fn(async (_args: ReleaseArgs) => ({ count }));
  return { prisma: { creativeRender: { updateMany } } as unknown as PrismaService, updateMany };
}

describe('releaseRenderLease', () => {
  it('puts the row back in QUEUED without burning the attempt', async () => {
    const { prisma, updateMany } = prismaOf(1);
    expect(await releaseRenderLease(prisma, 'render-1', 'worker-7')).toBe(true);
    const args = updateMany.mock.calls[0][0];
    expect(args.where).toEqual({ id: 'render-1', status: 'RENDERING', lockedBy: 'worker-7' });
    expect(args.data.status).toBe('QUEUED');
    expect(args.data.attempts).toEqual({ decrement: 1 });
    expect(args.data.lockedAt).toBeNull();
    expect(args.data.lockedBy).toBeNull();
  });

  it('makes the job claimable right away instead of waiting out the backoff', async () => {
    const { prisma, updateMany } = prismaOf(1);
    const before = Date.now();
    await releaseRenderLease(prisma, 'render-1', 'worker-7');
    const args = updateMany.mock.calls[0][0];
    expect(args.data.nextAttemptAt.getTime()).toBeGreaterThanOrEqual(before);
    expect(args.data.nextAttemptAt.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it('reports false when another worker already owns the row', async () => {
    const { prisma } = prismaOf(0);
    expect(await releaseRenderLease(prisma, 'render-1', 'worker-7')).toBe(false);
  });
});

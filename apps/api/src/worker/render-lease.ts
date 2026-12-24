import type { PrismaService } from '../prisma/prisma.service.js';

export async function releaseRenderLease(prisma: PrismaService, id: string, workerId: string): Promise<boolean> {
  const released = await prisma.creativeRender.updateMany({
    where: { id, status: 'RENDERING', lockedBy: workerId },
    data: {
      status: 'QUEUED',
      attempts: { decrement: 1 },
      nextAttemptAt: new Date(),
      lockedAt: null,
      lockedBy: null,
    },
  });
  return released.count > 0;
}

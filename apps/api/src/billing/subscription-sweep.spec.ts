import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BillingService, SUBSCRIPTION_SWEEP_LIMIT } from './billing.service.js';
import type { TrialEndMailService } from './trial-end-mail.service.js';
import {
  SUBSCRIPTION_SWEEP_BOOT_DELAY_MS,
  SUBSCRIPTION_SWEEP_TICK_MS,
  SubscriptionSweepService,
} from './subscription-sweep.service.js';
import type { AppEnv } from '../config/env.js';
import type { PrismaService } from '../prisma/prisma.service.js';

function billing(prisma: Record<string, Record<string, ReturnType<typeof vi.fn>>>): BillingService {
  return new BillingService(
    { trialDays: 7, referral: { rewardCents: 2000 } } as unknown as AppEnv,
    prisma as unknown as PrismaService,
    { send: vi.fn(async () => undefined) } as never,
    { nudge: vi.fn() } as never,
    { convert: vi.fn(async () => undefined) } as never,
    { purchase: vi.fn(async () => undefined) } as never,
    { enabled: false, purchase: vi.fn(async () => false) } as never,
  );
}

describe('expiracao em lote das assinaturas vencidas', () => {
  const now = new Date('2026-12-27T12:00:00Z');

  it('marca como EXPIRED somente o que ja venceu e devolve a contagem', async () => {
    const prisma = {
      subscription: {
        findMany: vi.fn(async (_args: Record<string, unknown>) => [{ id: 'sub-1' }, { id: 'sub-2' }]),
        updateMany: vi.fn(async (_args: Record<string, unknown>) => ({ count: 2 })),
      },
    };

    const expired = await billing(prisma).expireDueSubscriptions(now);

    expect(expired).toBe(2);
    expect(prisma.subscription.findMany.mock.calls[0][0]).toMatchObject({
      where: { status: { in: ['TRIALING', 'ACTIVE'] }, currentPeriodEnd: { lte: now } },
      take: SUBSCRIPTION_SWEEP_LIMIT,
    });
    expect(prisma.subscription.updateMany.mock.calls[0][0]).toMatchObject({
      where: { id: { in: ['sub-1', 'sub-2'] }, status: { in: ['TRIALING', 'ACTIVE'] } },
      data: { status: 'EXPIRED' },
    });
  });

  it('nao escreve nada quando nenhuma assinatura venceu', async () => {
    const prisma = {
      subscription: {
        findMany: vi.fn(async (_args: Record<string, unknown>) => []),
        updateMany: vi.fn(async (_args: Record<string, unknown>) => ({ count: 0 })),
      },
    };

    const expired = await billing(prisma).expireDueSubscriptions(now);

    expect(expired).toBe(0);
    expect(prisma.subscription.updateMany).not.toHaveBeenCalled();
  });

  it('respeita o limite recebido para nao varrer a tabela inteira de uma vez', async () => {
    const prisma = {
      subscription: {
        findMany: vi.fn(async (_args: Record<string, unknown>) => []),
        updateMany: vi.fn(async (_args: Record<string, unknown>) => ({ count: 0 })),
      },
    };

    await billing(prisma).expireDueSubscriptions(now, 50);

    expect(prisma.subscription.findMany.mock.calls[0][0]).toMatchObject({ take: 50 });
  });
});

describe('agendamento da varredura', () => {
  let service: SubscriptionSweepService;
  let expireDueSubscriptions: ReturnType<typeof vi.fn>;
  let run: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    expireDueSubscriptions = vi.fn(async () => 0);
    run = vi.fn(async () => ({ claimed: 0, sent: 0, personalized: 0, skipped: 0, failed: 0 }));
    service = new SubscriptionSweepService({ expireDueSubscriptions } as unknown as BillingService, {
      run,
    } as unknown as TrialEndMailService);
  });

  afterEach(() => {
    service.onModuleDestroy();
    vi.useRealTimers();
  });

  it('espera o atraso de boot antes da primeira passada', async () => {
    service.onModuleInit();

    expect(expireDueSubscriptions).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(SUBSCRIPTION_SWEEP_BOOT_DELAY_MS);
    expect(expireDueSubscriptions).toHaveBeenCalledTimes(1);
  });

  it('reagenda a cada tick depois da primeira passada', async () => {
    service.onModuleInit();

    await vi.advanceTimersByTimeAsync(SUBSCRIPTION_SWEEP_BOOT_DELAY_MS);
    await vi.advanceTimersByTimeAsync(SUBSCRIPTION_SWEEP_TICK_MS * 2);

    expect(expireDueSubscriptions).toHaveBeenCalledTimes(3);
  });

  it('uma falha nao derruba o ciclo', async () => {
    expireDueSubscriptions.mockRejectedValueOnce(new Error('banco fora do ar'));
    service.onModuleInit();

    await vi.advanceTimersByTimeAsync(SUBSCRIPTION_SWEEP_BOOT_DELAY_MS);
    await vi.advanceTimersByTimeAsync(SUBSCRIPTION_SWEEP_TICK_MS);

    expect(expireDueSubscriptions).toHaveBeenCalledTimes(2);
  });

  it('parar o modulo cancela o proximo tick', async () => {
    service.onModuleInit();
    service.onModuleDestroy();

    await vi.advanceTimersByTimeAsync(SUBSCRIPTION_SWEEP_BOOT_DELAY_MS * 4);

    expect(expireDueSubscriptions).not.toHaveBeenCalled();
  });

  it('a mesma passada expira e depois dispara os e-mails de fim de teste', async () => {
    service.onModuleInit();

    await vi.advanceTimersByTimeAsync(SUBSCRIPTION_SWEEP_BOOT_DELAY_MS);

    expect(expireDueSubscriptions).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledTimes(1);
    expect(expireDueSubscriptions.mock.invocationCallOrder[0]!).toBeLessThan(run.mock.invocationCallOrder[0]!);
  });
});

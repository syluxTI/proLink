import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { MailService } from '../mail/mail.service.js';
import { buildTrialEndMail, type TrialEndPlanOffer } from '../mail/templates/trial-end.js';
import { BillingService } from './billing.service.js';
import { TrialEndCopyService } from './trial-end-copy.service.js';

export const TRIAL_END_MAIL_BATCH = 5;

export interface TrialEndMailReport {
  claimed: number;
  sent: number;
  personalized: number;
  skipped: number;
  failed: number;
}

@Injectable()
export class TrialEndMailService {
  private readonly logger = new Logger(TrialEndMailService.name);

  constructor(
    @Inject(APP_ENV) private readonly env: AppEnv,
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly billing: BillingService,
    private readonly copy: TrialEndCopyService,
  ) {}

  async run(limit = TRIAL_END_MAIL_BATCH): Promise<TrialEndMailReport> {
    const report: TrialEndMailReport = { claimed: 0, sent: 0, personalized: 0, skipped: 0, failed: 0 };
    const pending = await this.prisma.subscription.findMany({
      where: {
        plan: 'FREE_TRIAL',
        status: { in: ['EXPIRED', 'CANCELED'] },
        trialEndMailedAt: null,
        user: { deletedAt: null },
      },
      orderBy: { currentPeriodEnd: 'asc' },
      take: limit,
      select: { id: true, userId: true },
    });

    for (const subscription of pending) {
      if (!(await this.claim(subscription.id))) {
        report.skipped += 1;
        continue;
      }
      report.claimed += 1;
      try {
        const outcome = await this.sendFor(subscription.userId);
        if (outcome === 'sent') {
          report.sent += 1;
        } else if (outcome === 'personalized') {
          report.sent += 1;
          report.personalized += 1;
        } else {
          await this.release(subscription.id);
          report.skipped += 1;
        }
      } catch (error) {
        await this.release(subscription.id);
        report.failed += 1;
        this.logger.error(
          `Nao consegui enviar o e-mail de fim de teste para o usuario ${subscription.userId}: ${(error as Error).message}`,
        );
      }
    }

    if (report.sent > 0 || report.failed > 0) {
      this.logger.log(
        `Fim de teste: ${report.sent} e-mail(s) enviado(s), ${report.personalized} personalizado(s) por IA, ` +
          `${report.skipped} adiado(s), ${report.failed} com falha`,
      );
    }
    return report;
  }

  async sendFor(userId: string): Promise<'sent' | 'personalized' | 'skipped'> {
    const dossier = await this.copy.collect(userId);
    if (!dossier || !dossier.email) return 'skipped';

    const plans = this.billing.plans;
    const paid = plans.filter((plan) => plan.priceCents > 0);
    if (paid.length === 0) return 'skipped';

    const written = await this.copy.write(dossier, paid);
    const recommended = paid.find((plan) => plan.code === written.copy.recommendedPlan) ?? paid[0]!;
    const alternatives: TrialEndPlanOffer[] = paid
      .filter((plan) => plan.code !== recommended.code)
      .map((plan) => ({
        code: plan.code,
        name: plan.name,
        priceCents: plan.priceCents,
        periodLabel: plan.periodLabel,
      }));

    const base = this.env.publicUrl;
    const sent = await this.mail.send(
      buildTrialEndMail({
        to: dossier.email,
        firstName: dossier.firstName,
        copy: written.copy,
        recommended: {
          code: recommended.code,
          name: recommended.name,
          priceCents: recommended.priceCents,
          periodLabel: recommended.periodLabel,
        },
        alternatives,
        checkoutUrl: `${base}/app/assinatura?plano=${recommended.code}`,
        plansUrl: `${base}/planos`,
        dashboardUrl: `${base}/app`,
        pageUrl: dossier.pageUrl,
      }),
    );
    if (!sent) throw new Error('o provedor de e-mail recusou a entrega');

    this.logger.log(
      `E-mail de fim de teste entregue para o usuario ${userId} (${written.source}` +
        `${written.readAs ? `, lido como: ${written.readAs}` : ''})`,
    );
    return written.source === 'claude' ? 'personalized' : 'sent';
  }

  private async claim(subscriptionId: string): Promise<boolean> {
    const { count } = await this.prisma.subscription.updateMany({
      where: { id: subscriptionId, trialEndMailedAt: null },
      data: { trialEndMailedAt: new Date() },
    });
    return count === 1;
  }

  private async release(subscriptionId: string): Promise<void> {
    await this.prisma.subscription
      .update({ where: { id: subscriptionId }, data: { trialEndMailedAt: null } })
      .catch((error: Error) => {
        this.logger.warn(`Nao consegui liberar a assinatura ${subscriptionId} para nova tentativa: ${error.message}`);
        return null;
      });
  }
}

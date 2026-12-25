import { Inject, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { GoogleAdsClient, type ClickConversion, type UploadClickConversionsResponse } from '../ads/google-ads.client.js';
import { parseGoogleAdsError, type GoogleRpcStatus } from '../ads/google-ads.errors.js';
import { CONVERSIONS_ENV, type ConversionsEnv } from './conversions.config.js';
import { conversionDateTime } from './conversion-time.js';

export const UPLOAD_BATCH_LIMIT = 2000;
export const CONVERSION_WINDOW_DAYS = 90;
export const CONVERSION_WINDOW_MS = CONVERSION_WINDOW_DAYS * 86_400_000;
export const UPLOAD_ERROR_CHARS = 500;
export const EXPIRED_ERROR = `gclid com mais de ${CONVERSION_WINDOW_DAYS} dias: o Google recusa o upload e a visita foi descartada`;
export const UNCONFIGURED_ERROR = 'Credenciais ou conversao de visita do Google Ads ausentes';

const CONVERSION_INDEX = /conversions\[(\d+)\]/;

export interface PendingVisit {
  id: string;
  gclid: string;
  reference: string;
  visitedAt: Date;
}

export interface VisitUploadReport {
  pending: number;
  uploaded: number;
  failed: number;
  expired: number;
  batches: number;
  skipped: boolean;
}

interface BatchOutcome {
  uploaded: number;
  failed: number;
}

interface PartialFailure {
  byIndex: Map<number, string>;
  batch: string | null;
}

export function partialFailureMessages(status: GoogleRpcStatus | undefined): PartialFailure {
  const result: PartialFailure = { byIndex: new Map(), batch: null };
  if (!status) return result;
  const parsed = parseGoogleAdsError({ error: status });
  for (const detail of parsed.errors) {
    const message = `${detail.code}: ${detail.message}`;
    const match = detail.fieldPath ? CONVERSION_INDEX.exec(detail.fieldPath) : null;
    const index = match ? Number.parseInt(match[1], 10) : detail.operationIndex;
    if (index === null || Number.isNaN(index)) {
      result.batch = result.batch ?? message;
      continue;
    }
    if (!result.byIndex.has(index)) result.byIndex.set(index, message);
  }
  if (result.byIndex.size === 0 && result.batch === null) {
    result.batch = parsed.fallback ?? status.message ?? 'partialFailureError sem detalhes';
  }
  return result;
}

@Injectable()
export class VisitConversionsService {
  private readonly logger = new Logger(VisitConversionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ads: GoogleAdsClient,
    @Inject(CONVERSIONS_ENV) private readonly env: ConversionsEnv,
  ) {}

  get configured(): boolean {
    return Boolean(this.env.visitActionId) && this.ads.credentialsConfigured && this.ads.operationalAccountConfigured;
  }

  conversionActionResource(): string {
    const customerId = this.env.conversionCustomerId ?? this.ads.loginCustomerId ?? this.ads.resolveCustomerId();
    return `customers/${customerId}/conversionActions/${this.env.visitActionId}`;
  }

  payloadFor(visit: PendingVisit): ClickConversion {
    return {
      gclid: visit.gclid,
      conversionAction: this.conversionActionResource(),
      conversionDateTime: conversionDateTime(visit.visitedAt, this.env.timezone),
      conversionValue: this.env.visitValue,
      currencyCode: this.env.currencyCode,
      orderId: visit.reference,
    };
  }

  expired(visitedAt: Date, now: Date): boolean {
    return now.getTime() - visitedAt.getTime() > CONVERSION_WINDOW_MS;
  }

  async uploadPending(now = new Date(), limit = UPLOAD_BATCH_LIMIT): Promise<VisitUploadReport> {
    const report: VisitUploadReport = { pending: 0, uploaded: 0, failed: 0, expired: 0, batches: 0, skipped: false };
    if (!this.configured) {
      this.logger.warn(`${UNCONFIGURED_ERROR}: nenhuma visita de anuncio sera enviada ao Google Ads`);
      report.skipped = true;
      return report;
    }

    const visits = (await this.prisma.adVisit.findMany({
      where: { uploadedAt: null },
      orderBy: { visitedAt: 'asc' },
      take: Math.max(1, limit),
      select: { id: true, gclid: true, reference: true, visitedAt: true },
    })) as PendingVisit[];

    report.pending = visits.length;
    if (visits.length === 0) return report;

    const fresh: PendingVisit[] = [];
    const stale: PendingVisit[] = [];
    for (const visit of visits) {
      if (this.expired(visit.visitedAt, now)) stale.push(visit);
      else fresh.push(visit);
    }

    if (stale.length > 0) {
      await this.prisma.adVisit.updateMany({
        where: { id: { in: stale.map((visit) => visit.id) } },
        data: { uploadedAt: now, uploadError: EXPIRED_ERROR },
      });
      report.expired = stale.length;
      this.logger.warn(`${stale.length} visita(s) de anuncio passaram de ${CONVERSION_WINDOW_DAYS} dias e foram descartadas`);
    }

    for (let start = 0; start < fresh.length; start += UPLOAD_BATCH_LIMIT) {
      const batch = fresh.slice(start, start + UPLOAD_BATCH_LIMIT);
      const outcome = await this.uploadBatch(batch, now);
      report.batches += 1;
      report.uploaded += outcome.uploaded;
      report.failed += outcome.failed;
    }

    if (report.uploaded > 0 || report.failed > 0) {
      this.logger.log(
        `Visitas de anuncio: ${report.uploaded} enviada(s), ${report.failed} com erro, ${report.expired} descartada(s) em ${report.batches} lote(s)`,
      );
    }
    return report;
  }

  private async uploadBatch(batch: PendingVisit[], now: Date): Promise<BatchOutcome> {
    const conversions = batch.map((visit) => this.payloadFor(visit));
    let response: UploadClickConversionsResponse;
    try {
      response = await this.ads.uploadClickConversions(undefined, conversions, { partialFailure: true });
    } catch (error) {
      const message = (error as Error).message;
      this.logger.warn(`Upload de ${batch.length} visita(s) de anuncio falhou: ${message}`);
      await this.markFailed(batch.map((visit) => ({ id: visit.id, message })));
      return { uploaded: 0, failed: batch.length };
    }

    const failures = response.partialFailureError ? partialFailureMessages(response.partialFailureError) : null;
    const uploadedIds: string[] = [];
    const failed: { id: string; message: string }[] = [];

    batch.forEach((visit, index) => {
      const message = failures ? (failures.byIndex.get(index) ?? failures.batch) : null;
      if (message) failed.push({ id: visit.id, message });
      else uploadedIds.push(visit.id);
    });

    if (uploadedIds.length > 0) {
      await this.prisma.adVisit.updateMany({ where: { id: { in: uploadedIds } }, data: { uploadedAt: now, uploadError: null } });
    }
    if (failed.length > 0) {
      await this.markFailed(failed);
      this.logger.warn(`${failed.length} visita(s) de anuncio recusadas pelo Google Ads: ${failed[0].message}`);
    }
    return { uploaded: uploadedIds.length, failed: failed.length };
  }

  private async markFailed(failures: { id: string; message: string }[]): Promise<void> {
    const grouped = new Map<string, string[]>();
    for (const failure of failures) {
      const message = failure.message.slice(0, UPLOAD_ERROR_CHARS);
      const ids = grouped.get(message) ?? [];
      ids.push(failure.id);
      grouped.set(message, ids);
    }
    for (const [message, ids] of grouped) {
      await this.prisma.adVisit.updateMany({ where: { id: { in: ids } }, data: { uploadError: message } });
    }
  }
}

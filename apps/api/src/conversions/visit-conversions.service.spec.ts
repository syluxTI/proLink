import { describe, expect, it, vi } from 'vitest';
import {
  CONVERSION_WINDOW_MS,
  EXPIRED_ERROR,
  UPLOAD_BATCH_LIMIT,
  VisitConversionsService,
  partialFailureMessages,
} from './visit-conversions.service.js';
import { conversionDateTime } from './conversion-time.js';
import { DEFAULT_CONVERSION_TIMEZONE, validateConversionsEnv, type ConversionsEnv } from './conversions.config.js';
import type { GoogleAdsClient, ClickConversion, UploadClickConversionsResponse } from '../ads/google-ads.client.js';
import type { PrismaService } from '../prisma/prisma.service.js';

type Row = Record<string, unknown>;

const NOW = new Date('2026-12-25T18:00:00Z');
const ACTION_ID = '7962472547';

function env(overrides: Partial<ConversionsEnv> = {}): ConversionsEnv {
  return {
    visitActionId: ACTION_ID,
    visitLabel: 'XfdNCOPg5tQdENf5qbxF',
    conversionCustomerId: null,
    timezone: DEFAULT_CONVERSION_TIMEZONE,
    currencyCode: 'BRL',
    visitValue: 1,
    ...overrides,
  };
}

function visit(overrides: Row = {}): Row {
  return {
    id: 'visit-1',
    gclid: 'Cj0KCQiA-gclid-1',
    reference: 'av_11111111-1111-4111-8111-111111111111',
    visitedAt: new Date('2026-12-25T17:30:00Z'),
    ...overrides,
  };
}

function prismaStub(rows: Row[]) {
  const adVisit = {
    findMany: vi.fn(async () => rows),
    updateMany: vi.fn(async () => ({ count: 0 })),
    create: vi.fn(async () => ({})),
  };
  return { adVisit } as unknown as PrismaService & { adVisit: typeof adVisit };
}

function adsStub(response: UploadClickConversionsResponse | Error, overrides: Row = {}) {
  const uploadClickConversions = vi.fn(async () => {
    if (response instanceof Error) throw response;
    return response;
  });
  return {
    uploadClickConversions,
    credentialsConfigured: true,
    operationalAccountConfigured: true,
    loginCustomerId: '5628193164',
    resolveCustomerId: () => '6090531954',
    ...overrides,
  } as unknown as GoogleAdsClient & { uploadClickConversions: typeof uploadClickConversions };
}

function sentConversions(ads: { uploadClickConversions: { mock: { calls: unknown[][] } } }): ClickConversion[] {
  return ads.uploadClickConversions.mock.calls[0]?.[1] as ClickConversion[];
}

function updates(prisma: { adVisit: { updateMany: { mock: { calls: Row[][] } } } }): Row[] {
  return prisma.adVisit.updateMany.mock.calls.map((call) => call[0]);
}

function failure(index: number, message: string): Row {
  return {
    errorCode: { conversionUploadError: 'EXPIRED_CLICK' },
    message,
    location: { fieldPathElements: [{ fieldName: 'conversions', index }, { fieldName: 'gclid' }] },
  };
}

describe('VisitConversionsService.payloadFor', () => {
  it('mounts the click conversion the way uploadClickConversions expects', () => {
    const service = new VisitConversionsService(prismaStub([]), adsStub({}), env());
    const payload = service.payloadFor(visit() as never);

    expect(payload).toEqual({
      gclid: 'Cj0KCQiA-gclid-1',
      conversionAction: `customers/5628193164/conversionActions/${ACTION_ID}`,
      conversionDateTime: '2026-12-25 14:30:00-03:00',
      conversionValue: 1,
      currencyCode: 'BRL',
      orderId: 'av_11111111-1111-4111-8111-111111111111',
    });
  });

  it('formats the conversion time in the account time zone, with the offset the API demands', () => {
    expect(conversionDateTime(new Date('2026-12-25T17:30:00Z'), 'America/Sao_Paulo')).toBe('2026-12-25 14:30:00-03:00');
    expect(conversionDateTime(new Date('2026-12-25T17:30:00Z'), 'UTC')).toBe('2026-12-25 17:30:00+00:00');
    expect(conversionDateTime(new Date('2026-07-10T03:05:09Z'), 'Asia/Tokyo')).toBe('2026-07-10 12:05:09+09:00');
  });

  it('prefers the conversion customer id from the environment over the manager account', () => {
    const service = new VisitConversionsService(prismaStub([]), adsStub({}), env({ conversionCustomerId: '1234567890' }));
    expect(service.conversionActionResource()).toBe(`customers/1234567890/conversionActions/${ACTION_ID}`);
  });

  it('reads the visit conversion action and label from the environment', () => {
    const parsed = validateConversionsEnv({
      GOOGLE_ADS_VISIT_CONVERSION_ACTION_ID: ACTION_ID,
      GOOGLE_ADS_VISIT_CONVERSION_LABEL: 'XfdNCOPg5tQdENf5qbxF',
    } as NodeJS.ProcessEnv);
    expect(parsed.visitActionId).toBe(ACTION_ID);
    expect(parsed.visitLabel).toBe('XfdNCOPg5tQdENf5qbxF');
    expect(parsed.currencyCode).toBe('BRL');
    expect(parsed.timezone).toBe(DEFAULT_CONVERSION_TIMEZONE);
  });
});

describe('VisitConversionsService.uploadPending', () => {
  it('only picks visits that were never uploaded and sends the reference as orderId', async () => {
    const rows = [visit(), visit({ id: 'visit-2', reference: 'av_2', gclid: 'gclid-2' })];
    const prisma = prismaStub(rows);
    const ads = adsStub({ results: [{}, {}] });
    const service = new VisitConversionsService(prisma, ads, env());

    const report = await service.uploadPending(NOW);

    const query = prisma.adVisit.findMany.mock.calls[0][0] as Row;
    expect(query).toMatchObject({ where: { uploadedAt: null }, orderBy: { visitedAt: 'asc' }, take: UPLOAD_BATCH_LIMIT });
    expect(sentConversions(ads).map((conversion) => conversion.orderId)).toEqual(['av_11111111-1111-4111-8111-111111111111', 'av_2']);
    expect(ads.uploadClickConversions.mock.calls[0][2]).toEqual({ partialFailure: true });
    expect(report).toMatchObject({ pending: 2, uploaded: 2, failed: 0, expired: 0, batches: 1, skipped: false });
  });

  it('stamps uploadedAt on everything the API accepted', async () => {
    const prisma = prismaStub([visit(), visit({ id: 'visit-2', reference: 'av_2' })]);
    const service = new VisitConversionsService(prisma, adsStub({ results: [{}, {}] }), env());

    await service.uploadPending(NOW);

    expect(updates(prisma)).toEqual([{ where: { id: { in: ['visit-1', 'visit-2'] } }, data: { uploadedAt: NOW, uploadError: null } }]);
  });

  it('keeps the accepted rows and records uploadError only on the ones inside partialFailureError', async () => {
    const prisma = prismaStub([visit(), visit({ id: 'visit-2', reference: 'av_2' }), visit({ id: 'visit-3', reference: 'av_3' })]);
    const response: UploadClickConversionsResponse = {
      results: [{}, {}, {}],
      partialFailureError: {
        code: 3,
        message: 'partial failure',
        details: [{ '@type': 'type.googleapis.com/google.ads.googleads.v26.errors.GoogleAdsFailure', errors: [failure(1, 'This click is too old.')] }],
      },
    };
    const service = new VisitConversionsService(prisma, adsStub(response), env());

    const report = await service.uploadPending(NOW);

    expect(report).toMatchObject({ uploaded: 2, failed: 1 });
    const applied = updates(prisma);
    expect(applied[0]).toEqual({ where: { id: { in: ['visit-1', 'visit-3'] } }, data: { uploadedAt: NOW, uploadError: null } });
    expect(applied[1].where).toEqual({ id: { in: ['visit-2'] } });
    expect((applied[1].data as Row).uploadError).toContain('This click is too old.');
    expect((applied[1].data as Row).uploadedAt).toBeUndefined();
  });

  it('marks the whole batch with the error when the request itself fails, without throwing', async () => {
    const prisma = prismaStub([visit(), visit({ id: 'visit-2', reference: 'av_2' })]);
    const service = new VisitConversionsService(prisma, adsStub(new Error('Google Ads indisponivel')), env());

    const report = await service.uploadPending(NOW);

    expect(report).toMatchObject({ uploaded: 0, failed: 2 });
    expect(updates(prisma)).toEqual([
      { where: { id: { in: ['visit-1', 'visit-2'] } }, data: { uploadError: 'Google Ads indisponivel' } },
    ]);
  });

  it('discards visits older than 90 days instead of sending a gclid the Google refuses', async () => {
    const old = new Date(NOW.getTime() - CONVERSION_WINDOW_MS - 60_000);
    const prisma = prismaStub([visit({ id: 'visit-old', visitedAt: old }), visit({ id: 'visit-2', reference: 'av_2' })]);
    const ads = adsStub({ results: [{}] });
    const service = new VisitConversionsService(prisma, ads, env());

    const report = await service.uploadPending(NOW);

    expect(report).toMatchObject({ pending: 2, uploaded: 1, expired: 1, failed: 0 });
    expect(sentConversions(ads).map((conversion) => conversion.orderId)).toEqual(['av_2']);
    expect(updates(prisma)[0]).toEqual({
      where: { id: { in: ['visit-old'] } },
      data: { uploadedAt: NOW, uploadError: EXPIRED_ERROR },
    });
  });

  it('keeps a visit that is exactly inside the 90 day window', async () => {
    const edge = new Date(NOW.getTime() - CONVERSION_WINDOW_MS);
    const ads = adsStub({ results: [{}] });
    const service = new VisitConversionsService(prismaStub([visit({ visitedAt: edge })]), ads, env());

    const report = await service.uploadPending(NOW);

    expect(report).toMatchObject({ uploaded: 1, expired: 0 });
  });

  it('splits the sweep into batches of at most 2000 conversions per call', async () => {
    const rows = Array.from({ length: UPLOAD_BATCH_LIMIT + 5 }, (_, index) => visit({ id: `visit-${index}`, reference: `av_${index}` }));
    const ads = adsStub({ results: [] });
    const service = new VisitConversionsService(prismaStub(rows), ads, env());

    const report = await service.uploadPending(NOW, UPLOAD_BATCH_LIMIT * 2);

    expect(report.batches).toBe(2);
    expect(ads.uploadClickConversions.mock.calls).toHaveLength(2);
    expect((ads.uploadClickConversions.mock.calls[0][1] as ClickConversion[]).length).toBe(UPLOAD_BATCH_LIMIT);
    expect((ads.uploadClickConversions.mock.calls[1][1] as ClickConversion[]).length).toBe(5);
  });

  it('only warns when the Google Ads credentials are missing', async () => {
    const prisma = prismaStub([visit()]);
    const ads = adsStub({}, { credentialsConfigured: false });
    const service = new VisitConversionsService(prisma, ads, env());

    const report = await service.uploadPending(NOW);

    expect(report).toMatchObject({ skipped: true, pending: 0, uploaded: 0 });
    expect(prisma.adVisit.findMany).not.toHaveBeenCalled();
    expect(ads.uploadClickConversions).not.toHaveBeenCalled();
  });

  it('stays quiet when the visit conversion action is not configured', async () => {
    const prisma = prismaStub([visit()]);
    const service = new VisitConversionsService(prisma, adsStub({}), env({ visitActionId: null }));

    expect(service.configured).toBe(false);
    await expect(service.uploadPending(NOW)).resolves.toMatchObject({ skipped: true });
  });
});

describe('partialFailureMessages', () => {
  it('reads the conversion index out of the field path', () => {
    const parsed = partialFailureMessages({
      code: 3,
      details: [{ errors: [failure(0, 'bad gclid'), failure(2, 'duplicate order id')] }],
    });
    expect(parsed.byIndex.get(0)).toContain('bad gclid');
    expect(parsed.byIndex.get(2)).toContain('duplicate order id');
    expect(parsed.batch).toBeNull();
  });

  it('falls back to a batch wide message when no index comes back', () => {
    const parsed = partialFailureMessages({ code: 3, message: 'nothing worked', details: [] });
    expect(parsed.byIndex.size).toBe(0);
    expect(parsed.batch).toBeTruthy();
  });
});

import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma as PrismaNs, PrismaClient, type Prisma } from '../generated/prisma/client.js';
import {
  TrailerScriptSchema,
  normalizeStoredTrailer,
  trailerDurationOptionsFor,
  trailerTotalMs,
} from './trailer.schema.js';

export interface TrailerDurationAudit {
  linkId: string;
  scenesBefore: number;
  scenesAfter: number;
  totalMsBefore: number;
  totalMsAfter: number;
  target: string;
  minSceneMs: number;
  changed: boolean;
}

export function auditStoredScript(linkId: string, script: unknown): TrailerDurationAudit | null {
  const parsed = TrailerScriptSchema.safeParse(script);
  if (!parsed.success) return null;
  const before = parsed.data;
  const after = normalizeStoredTrailer(before);
  const options = trailerDurationOptionsFor(before);
  return {
    linkId,
    scenesBefore: before.scenes.length,
    scenesAfter: after.scenes.length,
    totalMsBefore: trailerTotalMs(before),
    totalMsAfter: trailerTotalMs(after),
    target: options.target,
    minSceneMs: options.minSceneMs,
    changed: JSON.stringify(before) !== JSON.stringify(after),
  };
}

async function main(): Promise<void> {
  const apply = process.argv.includes('--apply');
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL nao esta definida');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString, max: 2 }), log: ['error'] });
  try {
    const trailers = await prisma.linkTrailer.findMany({
      where: { script: { not: PrismaNs.DbNull } },
      select: { linkId: true, script: true },
    });
    let unreadable = 0;
    let unchanged = 0;
    const pending: TrailerDurationAudit[] = [];
    for (const trailer of trailers) {
      const audit = auditStoredScript(trailer.linkId, trailer.script);
      if (!audit) {
        unreadable += 1;
        continue;
      }
      if (!audit.changed) {
        unchanged += 1;
        continue;
      }
      pending.push(audit);
    }
    for (const audit of pending) {
      process.stdout.write(
        `${audit.linkId}: ${audit.totalMsBefore}ms/${audit.scenesBefore} cenas -> ${audit.totalMsAfter}ms/${audit.scenesAfter} cenas (alvo ${audit.target}, piso ${audit.minSceneMs}ms)\n`,
      );
    }
    process.stdout.write(
      `${trailers.length} trailer(s): ${pending.length} fora do alvo, ${unchanged} ja normalizado(s), ${unreadable} ilegivel(is)\n`,
    );
    if (!apply) {
      process.stdout.write('dry-run: nada foi gravado. Rode de novo com --apply para persistir.\n');
      return;
    }
    for (const audit of pending) {
      const row = await prisma.linkTrailer.findUnique({ where: { linkId: audit.linkId }, select: { script: true } });
      const parsed = TrailerScriptSchema.safeParse(row?.script);
      if (!parsed.success) continue;
      const normalized = normalizeStoredTrailer(parsed.data);
      await prisma.linkTrailer.update({
        where: { linkId: audit.linkId },
        data: { script: normalized as unknown as Prisma.InputJsonValue },
      });
      process.stdout.write(`${audit.linkId}: gravado\n`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

const invokedDirectly = process.argv[1]?.replace(/\\/g, '/').endsWith('/trailers/backfill-durations.js') ?? false;
if (invokedDirectly) {
  main().catch((error: unknown) => {
    process.stderr.write(`${(error as Error).message}\n`);
    process.exitCode = 1;
  });
}

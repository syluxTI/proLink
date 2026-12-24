import { readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { StorageDriverName } from '../storage/storage.types.js';
import type { WorkerConfig } from './worker.config.js';

export function renderScratchDir(config: Pick<WorkerConfig, 'uploadsDir' | 'outputSubdir'>): string {
  return join(config.uploadsDir, config.outputSubdir);
}

export async function sweepRenderScratch(root: string, driver: StorageDriverName): Promise<number> {
  if (driver !== 's3') return 0;
  const entries = await readdir(root, { withFileTypes: true }).catch(() => []);
  let removed = 0;
  for (const entry of entries) {
    await rm(join(root, entry.name), { recursive: true, force: true });
    removed += 1;
  }
  return removed;
}

import { readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';

export const CPU_MAX_V2 = '/sys/fs/cgroup/cpu.max';
export const CPU_QUOTA_V1 = '/sys/fs/cgroup/cpu/cpu.cfs_quota_us';
export const CPU_PERIOD_V1 = '/sys/fs/cgroup/cpu/cpu.cfs_period_us';
export const MEMORY_MAX_V2 = '/sys/fs/cgroup/memory.max';
export const MEMORY_LIMIT_V1 = '/sys/fs/cgroup/memory/memory.limit_in_bytes';

const UNLIMITED_MEMORY_BYTES = 1 << 30;

export type CgroupReader = (path: string) => string | null;

export function readCgroupFile(path: string): string | null {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
}

function positive(value: string | null | undefined): number | null {
  if (!value) return null;
  const parsed = Number.parseInt(value.trim(), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return parsed;
}

export function detectCpuLimit(read: CgroupReader = readCgroupFile, reported: number = availableParallelism()): number {
  const fallback = Math.max(1, reported);
  const v2 = read(CPU_MAX_V2)?.trim().split(/\s+/);
  if (v2 && v2.length >= 2 && v2[0] !== 'max') {
    const quota = positive(v2[0]);
    const period = positive(v2[1]);
    if (quota && period) return Math.min(fallback, quota / period);
  }
  const quota = positive(read(CPU_QUOTA_V1));
  const period = positive(read(CPU_PERIOD_V1));
  if (quota && period) return Math.min(fallback, quota / period);
  return fallback;
}

export function detectMemoryLimitMb(read: CgroupReader = readCgroupFile): number | null {
  for (const path of [MEMORY_MAX_V2, MEMORY_LIMIT_V1]) {
    const raw = read(path)?.trim();
    if (!raw || raw === 'max') continue;
    const bytes = Number.parseInt(raw, 10);
    if (!Number.isFinite(bytes) || bytes <= 0) continue;
    if (bytes >= Number.MAX_SAFE_INTEGER || bytes / UNLIMITED_MEMORY_BYTES > 1024) continue;
    return Math.round(bytes / 1024 / 1024);
  }
  return null;
}

export function defaultEncodeThreads(cpuLimit: number, max = 4): number {
  const usable = Math.floor(cpuLimit) - 1;
  return Math.min(max, Math.max(1, usable));
}

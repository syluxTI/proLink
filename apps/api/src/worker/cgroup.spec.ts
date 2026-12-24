import { describe, expect, it } from 'vitest';
import {
  CPU_MAX_V2,
  CPU_PERIOD_V1,
  CPU_QUOTA_V1,
  MEMORY_LIMIT_V1,
  MEMORY_MAX_V2,
  defaultEncodeThreads,
  detectCpuLimit,
  detectMemoryLimitMb,
  type CgroupReader,
} from './cgroup.js';

function reader(files: Record<string, string>): CgroupReader {
  return (path: string) => files[path] ?? null;
}

describe('detectCpuLimit', () => {
  it('reads the cgroup v2 quota instead of believing nproc', () => {
    expect(detectCpuLimit(reader({ [CPU_MAX_V2]: '200000 100000\n' }), 12)).toBe(2);
  });

  it('falls back to the reported cpus when v2 says max', () => {
    expect(detectCpuLimit(reader({ [CPU_MAX_V2]: 'max 100000\n' }), 12)).toBe(12);
  });

  it('reads the cgroup v1 quota and period', () => {
    expect(detectCpuLimit(reader({ [CPU_QUOTA_V1]: '150000', [CPU_PERIOD_V1]: '100000' }), 12)).toBe(1.5);
  });

  it('ignores the v1 files when the quota is unlimited', () => {
    expect(detectCpuLimit(reader({ [CPU_QUOTA_V1]: '-1', [CPU_PERIOD_V1]: '100000' }), 8)).toBe(8);
  });

  it('never reports more cpus than the host exposes', () => {
    expect(detectCpuLimit(reader({ [CPU_MAX_V2]: '800000 100000' }), 2)).toBe(2);
  });

  it('never drops below one cpu', () => {
    expect(detectCpuLimit(reader({}), 0)).toBe(1);
  });

  it('survives a garbage quota', () => {
    expect(detectCpuLimit(reader({ [CPU_MAX_V2]: 'banana 100000' }), 4)).toBe(4);
  });
});

describe('detectMemoryLimitMb', () => {
  it('reads the cgroup v2 limit', () => {
    expect(detectMemoryLimitMb(reader({ [MEMORY_MAX_V2]: `${2 * 1024 * 1024 * 1024}\n` }))).toBe(2048);
  });

  it('reads the cgroup v1 limit when v2 is absent', () => {
    expect(detectMemoryLimitMb(reader({ [MEMORY_LIMIT_V1]: `${512 * 1024 * 1024}` }))).toBe(512);
  });

  it('treats max and the v1 sentinel as no limit at all', () => {
    expect(detectMemoryLimitMb(reader({ [MEMORY_MAX_V2]: 'max' }))).toBeNull();
    expect(detectMemoryLimitMb(reader({ [MEMORY_LIMIT_V1]: '9223372036854771712' }))).toBeNull();
  });

  it('returns null outside a container', () => {
    expect(detectMemoryLimitMb(reader({}))).toBeNull();
  });
});

describe('defaultEncodeThreads', () => {
  it('leaves a cpu for the capture when the container has two', () => {
    expect(defaultEncodeThreads(2)).toBe(1);
  });

  it('never asks for less than one thread', () => {
    expect(defaultEncodeThreads(1)).toBe(1);
    expect(defaultEncodeThreads(0.5)).toBe(1);
  });

  it('grows with the plan but stops at the cap', () => {
    expect(defaultEncodeThreads(4)).toBe(3);
    expect(defaultEncodeThreads(32)).toBe(4);
  });

  it('ignores the fractional part of the quota', () => {
    expect(defaultEncodeThreads(2.5)).toBe(1);
  });
});

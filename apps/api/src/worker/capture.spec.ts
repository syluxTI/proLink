import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { chromiumArgs } from './capture.js';

const PROFILE = join('/tmp', 'loopgate-chromium-abc');

describe('chromiumArgs', () => {
  it('keeps chromium off /dev/shm, which railway sizes in megabytes', () => {
    expect(chromiumArgs({ chromiumSandbox: false }, PROFILE)).toContain('--disable-dev-shm-usage');
  });

  it('drops the sandbox when the container runs without one', () => {
    const args = chromiumArgs({ chromiumSandbox: false }, PROFILE);
    expect(args).toContain('--no-sandbox');
    expect(args).toContain('--disable-setuid-sandbox');
  });

  it('keeps the sandbox when the host can afford it', () => {
    const args = chromiumArgs({ chromiumSandbox: true }, PROFILE);
    expect(args).not.toContain('--no-sandbox');
    expect(args).not.toContain('--disable-setuid-sandbox');
    expect(args).toContain('--disable-dev-shm-usage');
  });

  it('never asks for a gpu it does not have', () => {
    const args = chromiumArgs({ chromiumSandbox: false }, PROFILE);
    expect(args).toContain('--disable-gpu');
    expect(args).toContain('--disable-software-rasterizer');
  });

  it('writes the profile, the crashes and the cache inside the throwaway dir', () => {
    const args = chromiumArgs({ chromiumSandbox: false }, PROFILE);
    expect(args).toContain(`--user-data-dir=${join(PROFILE, 'profile')}`);
    expect(args).toContain(`--crash-dumps-dir=${join(PROFILE, 'crash')}`);
    expect(args).toContain(`--disk-cache-dir=${join(PROFILE, 'cache')}`);
  });

  it('keeps the frame pacing flags that the capture loop depends on', () => {
    const args = chromiumArgs({ chromiumSandbox: false }, PROFILE);
    expect(args).toContain('--disable-background-timer-throttling');
    expect(args).toContain('--disable-renderer-backgrounding');
    expect(args).toContain('--force-color-profile=srgb');
  });
});

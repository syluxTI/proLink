import { describe, expect, it } from 'vitest';
import { loadWorkerConfig } from './worker.config.js';

const LIMITS = { cpuLimit: 2, memoryLimitMb: 2048 };

function configOf(raw: NodeJS.ProcessEnv = {}) {
  return loadWorkerConfig(raw, LIMITS);
}

describe('worker config: render url', () => {
  it('defaults to the compose service name', () => {
    expect(configOf().renderUrl).toBe('http://web:8080/_render/trailer');
  });

  it('joins the railway private domain with the route without doubling slashes', () => {
    const config = configOf({
      RENDER_BASE_URL: 'http://web.railway.internal:8080/',
      RENDER_ROUTE: '/_render/trailer',
    });
    expect(config.renderUrl).toBe('http://web.railway.internal:8080/_render/trailer');
  });

  it('rejects a base url that is not absolute', () => {
    expect(() => configOf({ RENDER_BASE_URL: 'web:8080' })).toThrow(/RENDER_BASE_URL precisa ser uma URL absoluta/);
  });

  it('rejects loopback in production because the web runs in another container', () => {
    for (const host of ['http://localhost:8080', 'http://127.0.0.1:8080', 'http://[::1]:8080']) {
      expect(() => configOf({ NODE_ENV: 'production', RENDER_BASE_URL: host })).toThrow(/web.railway.internal/);
    }
  });

  it('still allows loopback outside production', () => {
    expect(configOf({ RENDER_BASE_URL: 'http://localhost:4200' }).renderUrl).toBe('http://localhost:4200/_render/trailer');
  });

  it('accepts an ipv6 private host in production', () => {
    const config = configOf({ NODE_ENV: 'production', RENDER_BASE_URL: 'http://web.railway.internal:8080' });
    expect(config.renderUrl).toBe('http://web.railway.internal:8080/_render/trailer');
  });
});

describe('worker config: cpu and threads', () => {
  it('derives the encode threads from the container quota, not from nproc', () => {
    expect(configOf().encodeThreads).toBe(1);
    expect(loadWorkerConfig({}, { cpuLimit: 8 }).encodeThreads).toBe(4);
  });

  it('keeps the explicit override above the detected default', () => {
    expect(loadWorkerConfig({ RENDER_ENCODE_THREADS: '3' }, LIMITS).encodeThreads).toBe(3);
  });

  it('treats an empty override as absent', () => {
    expect(loadWorkerConfig({ RENDER_ENCODE_THREADS: '  ' }, LIMITS).encodeThreads).toBe(1);
  });

  it('rejects a threads value out of range', () => {
    expect(() => configOf({ RENDER_ENCODE_THREADS: '64' })).toThrow(/RENDER_ENCODE_THREADS/);
  });

  it('carries the detected limits so the boot log can show them', () => {
    const config = configOf();
    expect(config.cpuLimit).toBe(2);
    expect(config.memoryLimitMb).toBe(2048);
  });
});

describe('worker config: the rest of the knobs', () => {
  it('normalizes the output subdir', () => {
    expect(configOf({ RENDER_OUTPUT_SUBDIR: '/renders/' }).outputSubdir).toBe('renders');
  });

  it('keeps the chromium sandbox off by default', () => {
    expect(configOf().chromiumSandbox).toBe(false);
    expect(configOf({ CHROMIUM_SANDBOX: 'true' }).chromiumSandbox).toBe(true);
  });

  it('only accepts jpeg or png frames', () => {
    expect(configOf({ RENDER_CAPTURE_FORMAT: 'PNG' }).captureFormat).toBe('png');
    expect(() => configOf({ RENDER_CAPTURE_FORMAT: 'webp' })).toThrow(/jpeg ou png/);
  });

  it('derives the gop of each variant from the fps', () => {
    const config = configOf({ RENDER_FPS: '24' });
    expect(config.youtube.gop).toBe(12);
    expect(config.meta.gop).toBe(48);
  });

  it('bounds the shutdown grace', () => {
    expect(configOf({ RENDER_SHUTDOWN_GRACE_MS: '45000' }).shutdownGraceMs).toBe(45_000);
    expect(() => configOf({ RENDER_SHUTDOWN_GRACE_MS: '999' })).toThrow(/RENDER_SHUTDOWN_GRACE_MS/);
  });
});

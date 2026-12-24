import { describe, expect, it, vi } from 'vitest';
import type { RenderArtifacts, RenderPipeline } from './render.pipeline.js';
import type { RenderJob, RenderQueuePort } from './render-queue.js';
import { WorkerRunner } from './worker.runner.js';
import type { WorkerConfig } from './worker.config.js';

const JOB: RenderJob = {
  id: 'render-1',
  linkId: 'link-1',
  scriptHash: 'hash-1',
  format: '9:16',
  targetDurationMs: 15_000,
  attempts: 1,
};

const ARTIFACTS: RenderArtifacts = {
  filePath: 'renders/render-1/meta.mp4',
  bytes: 2_400_000,
  durationMs: 15_000,
  width: 1080,
  height: 1920,
  youtubeFilePath: 'renders/render-1/youtube.mp4',
  metaFilePath: 'renders/render-1/meta.mp4',
  thumbnailPath: 'renders/render-1/thumb.jpg',
  frames: 450,
};

function config(overrides: Partial<WorkerConfig> = {}): WorkerConfig {
  return {
    workerId: 'worker-7',
    uploadsDir: '/app/uploads',
    outputSubdir: 'renders',
    renderUrl: 'http://web.railway.internal:8080/_render/trailer',
    fps: 30,
    pollIntervalMs: 5,
    jobTimeoutMs: 60_000,
    navigationTimeoutMs: 45_000,
    frameTimeoutMs: 20_000,
    shutdownGraceMs: 30_000,
    chromiumPath: '/usr/bin/chromium',
    chromiumSandbox: false,
    ffmpegPath: 'ffmpeg',
    ffprobePath: 'ffprobe',
    captureFormat: 'jpeg',
    captureQuality: 95,
    encodeThreads: 1,
    cpuLimit: 2,
    memoryLimitMb: 2048,
    youtube: { crf: 18, preset: 'slow', gop: 15 },
    meta: { crf: 20, preset: 'slow', gop: 60 },
    ...overrides,
  };
}

interface Harness {
  runner: WorkerRunner;
  queue: {
    claim: ReturnType<typeof vi.fn>;
    complete: ReturnType<typeof vi.fn>;
    fail: ReturnType<typeof vi.fn>;
    release: ReturnType<typeof vi.fn>;
  };
  run: ReturnType<typeof vi.fn>;
}

function harness(options: {
  pipeline: (runner: () => WorkerRunner, job: RenderJob, signal: AbortSignal) => Promise<RenderArtifacts>;
  release?: (id: string, workerId: string) => Promise<boolean>;
  withRelease?: boolean;
  config?: Partial<WorkerConfig>;
}): Harness {
  let runner: WorkerRunner | null = null;
  const get = (): WorkerRunner => {
    if (!runner) throw new Error('runner ainda nao existe');
    return runner;
  };
  let claims = 0;
  const queue = {
    claim: vi.fn(async (): Promise<RenderJob | null> => {
      claims += 1;
      if (claims === 1) return JOB;
      get().stop();
      return null;
    }),
    complete: vi.fn(async () => undefined),
    fail: vi.fn(async () => undefined),
    release: vi.fn(options.release ?? (async () => true)),
  };
  const run = vi.fn(async (job: RenderJob, signal: AbortSignal) => options.pipeline(get, job, signal));
  const port: RenderQueuePort = options.withRelease === false ? { ...queue, release: undefined } : queue;
  runner = new WorkerRunner(config(options.config), port, { run } as unknown as RenderPipeline);
  return { runner, queue, run };
}

function aborted(signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve(), { once: true }));
}

describe('WorkerRunner', () => {
  it('completes the job and keeps polling', async () => {
    const h = harness({ pipeline: async () => ARTIFACTS });
    await h.runner.run();
    expect(h.queue.complete).toHaveBeenCalledWith(JOB.id, ARTIFACTS);
    expect(h.queue.fail).not.toHaveBeenCalled();
    expect(h.queue.release).not.toHaveBeenCalled();
    expect(h.runner.idle).toBe(true);
  });

  it('releases the lease on SIGTERM instead of burning an attempt', async () => {
    const h = harness({
      pipeline: async (get, _job, signal) => {
        get().stop();
        await aborted(signal);
        return ARTIFACTS;
      },
    });
    await h.runner.run();
    expect(h.queue.release).toHaveBeenCalledWith(JOB.id, 'worker-7');
    expect(h.queue.fail).not.toHaveBeenCalled();
    expect(h.queue.complete).not.toHaveBeenCalled();
  });

  it('releases the lease even when the pipeline throws on the abort', async () => {
    const h = harness({
      pipeline: async (get, _job, signal) => {
        get().stop();
        await aborted(signal);
        throw new Error('Render interrompido antes de terminar os frames');
      },
    });
    await h.runner.run();
    expect(h.queue.release).toHaveBeenCalledWith(JOB.id, 'worker-7');
    expect(h.queue.fail).not.toHaveBeenCalled();
  });

  it('falls back to fail when the row is no longer ours', async () => {
    const h = harness({
      release: async () => false,
      pipeline: async (get, _job, signal) => {
        get().stop();
        await aborted(signal);
        return ARTIFACTS;
      },
    });
    await h.runner.run();
    expect(h.queue.fail).toHaveBeenCalledTimes(1);
    expect(String(h.queue.fail.mock.calls[0]?.[1])).toMatch(/SIGTERM/);
  });

  it('falls back to fail when the release itself blows up', async () => {
    const h = harness({
      release: async () => {
        throw new Error('database is gone');
      },
      pipeline: async (get, _job, signal) => {
        get().stop();
        await aborted(signal);
        return ARTIFACTS;
      },
    });
    await h.runner.run();
    expect(h.queue.fail).toHaveBeenCalledTimes(1);
  });

  it('falls back to fail when the queue has no release at all', async () => {
    const h = harness({
      withRelease: false,
      pipeline: async (get, _job, signal) => {
        get().stop();
        await aborted(signal);
        return ARTIFACTS;
      },
    });
    await h.runner.run();
    expect(h.queue.fail).toHaveBeenCalledTimes(1);
  });

  it('counts a timeout as a real failure, lease and all', async () => {
    const h = harness({
      config: { jobTimeoutMs: 5 },
      pipeline: async (_get, _job, signal) => {
        await aborted(signal);
        return ARTIFACTS;
      },
    });
    await h.runner.run();
    expect(h.queue.release).not.toHaveBeenCalled();
    expect(h.queue.fail).toHaveBeenCalledTimes(1);
    expect(String(h.queue.fail.mock.calls[0]?.[1])).toMatch(/passou de 5ms/);
  });

  it('counts a broken render as a real failure', async () => {
    const h = harness({
      pipeline: async () => {
        throw new Error('A rota de render respondeu 502');
      },
    });
    await h.runner.run();
    expect(h.queue.release).not.toHaveBeenCalled();
    expect(h.queue.fail).toHaveBeenCalledWith(JOB.id, 'A rota de render respondeu 502');
  });

  it('truncates a huge error before touching the queue', async () => {
    const h = harness({
      pipeline: async () => {
        throw new Error('x'.repeat(5000));
      },
    });
    await h.runner.run();
    expect(String(h.queue.fail.mock.calls[0]?.[1])).toHaveLength(1000);
  });

  it('survives a queue that cannot even hand out jobs', async () => {
    let calls = 0;
    const queue: RenderQueuePort = {
      claim: vi.fn(async () => {
        calls += 1;
        if (calls === 1) throw new Error('connection refused');
        runner.stop();
        return null;
      }),
      complete: vi.fn(async () => undefined),
      fail: vi.fn(async () => undefined),
    };
    const runner = new WorkerRunner(config(), queue, { run: vi.fn() } as unknown as RenderPipeline);
    await runner.run();
    expect(calls).toBe(2);
  });
});

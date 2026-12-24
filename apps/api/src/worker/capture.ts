import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Logger } from '@nestjs/common';
import puppeteer, { type Browser, type BrowserContext, type ScreenshotOptions } from 'puppeteer-core';
import { DEVICE_SCALE_FACTOR, type FormatSpec, type RenderFormat } from './formats.js';
import { buildFrameCues, type TrailerPlan } from './timeline.js';
import type { WorkerConfig } from './worker.config.js';

declare global {
  interface Window {
    __TRAILER__?: unknown;
    __RENDER_FORMAT__?: string;
    __RENDER_PLATFORM__?: string;
    __RENDER_CLOCK__?: { nowMs: number };
    __RENDER_ENGINE_OWNER__?: string;
    __renderReady?: Promise<unknown>;
    __setFrame?: (sceneIndex: number, sceneTimeMs: number) => Promise<void>;
    __trailerPlan?: () => TrailerPlan;
  }
}

export interface CaptureRequest {
  script: unknown;
  format: RenderFormat;
  platform: string;
  spec: FormatSpec;
  signal: AbortSignal;
  onFrame: (frame: Buffer, index: number) => Promise<void>;
}

export interface CaptureSummary {
  frames: number;
  plannedMs: number;
  width: number;
  height: number;
  evaluateMs: number;
  screenshotMs: number;
  sinkMs: number;
  bytes: number;
}

export function chromiumArgs(config: Pick<WorkerConfig, 'chromiumSandbox'>, profileDir: string): string[] {
  const args = [
    '--disable-gpu',
    '--disable-software-rasterizer',
    '--disable-dev-shm-usage',
    '--hide-scrollbars',
    '--mute-audio',
    '--force-color-profile=srgb',
    '--disable-lcd-text',
    '--font-render-hinting=none',
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    '--disable-ipc-flooding-protection',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-crash-reporter',
    '--disable-breakpad',
  ];
  if (!config.chromiumSandbox) args.push('--no-sandbox', '--disable-setuid-sandbox');
  args.push(
    `--user-data-dir=${join(profileDir, 'profile')}`,
    `--crash-dumps-dir=${join(profileDir, 'crash')}`,
    `--disk-cache-dir=${join(profileDir, 'cache')}`,
  );
  return args;
}

export class TrailerCapturer {
  private readonly logger = new Logger(TrailerCapturer.name);
  private browser: Browser | null = null;
  private profileDir: string | null = null;

  constructor(private readonly config: WorkerConfig) {}

  async close(): Promise<void> {
    const browser = this.browser;
    const profileDir = this.profileDir;
    this.browser = null;
    this.profileDir = null;
    if (browser) {
      await browser.close().catch((error: Error) => this.logger.warn(`Chromium nao encerrou limpo: ${error.message}`));
    }
    if (profileDir) {
      await rm(profileDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  async capture(request: CaptureRequest): Promise<CaptureSummary> {
    const browser = await this.browser_();
    const context = await browser.createBrowserContext();
    try {
      return await this.captureIn(context, request);
    } finally {
      await context.close().catch(() => undefined);
    }
  }

  private async browser_(): Promise<Browser> {
    if (this.browser?.connected) return this.browser;
    this.browser = null;
    const profileDir = await mkdtemp(join(tmpdir(), 'loopgate-chromium-'));
    this.profileDir = profileDir;
    const args = chromiumArgs(this.config, profileDir);
    const browser = await puppeteer.launch({
      executablePath: this.config.chromiumPath,
      headless: true,
      protocolTimeout: this.config.jobTimeoutMs,
      args,
      env: { ...process.env, HOME: profileDir },
    });
    this.browser = browser;
    this.logger.log(`Chromium ${await browser.version()} pronto em ${this.config.chromiumPath}`);
    return browser;
  }

  private async captureIn(context: BrowserContext, request: CaptureRequest): Promise<CaptureSummary> {
    const page = await context.newPage();
    const faults: string[] = [];
    page.on('pageerror', (error: unknown) => faults.push((error as Error).message));
    page.on('requestfailed', (failed) => faults.push(`${failed.url()} ${failed.failure()?.errorText ?? 'falhou'}`));
    page.setDefaultTimeout(this.config.frameTimeoutMs);
    page.setDefaultNavigationTimeout(this.config.navigationTimeoutMs);
    await page.setCacheEnabled(false);
    await page.setViewport({
      width: request.spec.cssWidth,
      height: request.spec.cssHeight,
      deviceScaleFactor: DEVICE_SCALE_FACTOR,
    });
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
    await page.evaluateOnNewDocument(
      (script: unknown, format: string, platform: string) => {
        window.__TRAILER__ = script;
        window.__RENDER_FORMAT__ = format;
        window.__RENDER_PLATFORM__ = platform;
      },
      request.script,
      request.format,
      request.platform,
    );

    const response = await page.goto(this.config.renderUrl, { waitUntil: 'load' });
    if (response && !response.ok()) {
      throw new Error(`A rota de render respondeu ${response.status()} em ${this.config.renderUrl}`);
    }

    try {
      await page.evaluate(async () => {
        if (!window.__renderReady) throw new Error('window.__renderReady ausente na rota de render');
        await window.__renderReady;
      });
    } catch (error) {
      throw new Error(this.withFaults(`A rota de render nao ficou pronta: ${(error as Error).message}`, faults));
    }

    const bootstrap = await page.evaluate(() => ({
      owner: window.__RENDER_ENGINE_OWNER__ ?? null,
      epochMs: window.__RENDER_CLOCK__?.nowMs ?? null,
    }));
    if (bootstrap.epochMs === null) {
      throw new Error('window.__RENDER_CLOCK__ ausente: o bootstrap do <head> da rota de render nao rodou');
    }
    if (bootstrap.owner !== 'route') {
      this.logger.warn(
        `A rota de render nao se declarou dona do loop do anime.js (__RENDER_ENGINE_OWNER__=${bootstrap.owner ?? 'ausente'})`,
      );
    }
    const epochMs = bootstrap.epochMs;

    const plan = await page.evaluate(() => {
      if (!window.__trailerPlan) throw new Error('window.__trailerPlan ausente na rota de render');
      return window.__trailerPlan();
    });
    const cues = buildFrameCues(plan, this.config.fps);

    const shotOptions: ScreenshotOptions =
      this.config.captureFormat === 'jpeg'
        ? { type: 'jpeg', quality: this.config.captureQuality, optimizeForSpeed: true, captureBeyondViewport: false }
        : { type: 'png', optimizeForSpeed: true, captureBeyondViewport: false };

    let evaluateMs = 0;
    let screenshotMs = 0;
    let sinkMs = 0;
    let bytes = 0;

    for (const cue of cues) {
      if (request.signal.aborted) throw new Error('Render interrompido antes de terminar os frames');
      const beforeEvaluate = performance.now();
      try {
        await page.evaluate(
          async (sceneIndex: number, sceneTimeMs: number, clockMs: number) => {
            const clock = window.__RENDER_CLOCK__;
            if (!clock) throw new Error('window.__RENDER_CLOCK__ sumiu no meio do render');
            clock.nowMs = clockMs;
            if (!window.__setFrame) throw new Error('window.__setFrame ausente na rota de render');
            await window.__setFrame(sceneIndex, sceneTimeMs);
            await new Promise<void>((done) => requestAnimationFrame(() => done()));
          },
          cue.sceneIndex,
          cue.sceneTimeMs,
          epochMs + Math.round(cue.timeMs),
        );
      } catch (error) {
        throw new Error(this.withFaults(`Frame ${cue.frame} falhou: ${(error as Error).message}`, faults));
      }
      const afterEvaluate = performance.now();
      const shot = await page.screenshot(shotOptions);
      const afterShot = performance.now();
      const frame = Buffer.from(shot);
      bytes += frame.byteLength;
      await request.onFrame(frame, cue.frame);
      const afterSink = performance.now();
      evaluateMs += afterEvaluate - beforeEvaluate;
      screenshotMs += afterShot - afterEvaluate;
      sinkMs += afterSink - afterShot;
    }

    const perFrame = (total: number) => (total / cues.length).toFixed(1);
    this.logger.log(
      `Captura ${request.format} em ${this.config.captureFormat}${this.config.captureFormat === 'jpeg' ? ` q${this.config.captureQuality}` : ''}: ${cues.length} frames | evaluate ${evaluateMs.toFixed(0)}ms (${perFrame(evaluateMs)}ms/frame) | ` +
        `screenshot ${screenshotMs.toFixed(0)}ms (${perFrame(screenshotMs)}ms/frame) | ` +
        `sink ${sinkMs.toFixed(0)}ms (${perFrame(sinkMs)}ms/frame) | ` +
        `${(bytes / 1024 / 1024).toFixed(1)}MB brutos (${Math.round(bytes / cues.length / 1024)}KB/frame)`,
    );

    return {
      frames: cues.length,
      plannedMs: plan.totalMs,
      width: request.spec.outputWidth,
      height: request.spec.outputHeight,
      evaluateMs,
      screenshotMs,
      sinkMs,
      bytes,
    };
  }

  private withFaults(message: string, faults: string[]): string {
    if (faults.length === 0) return message;
    return `${message} | pagina: ${faults.slice(0, 5).join(' ; ')}`;
  }
}

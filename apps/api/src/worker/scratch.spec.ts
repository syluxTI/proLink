import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { renderScratchDir, sweepRenderScratch } from './scratch.js';

describe('renderScratchDir', () => {
  it('points at the render subdir inside the uploads dir', () => {
    expect(renderScratchDir({ uploadsDir: join('/app', 'uploads'), outputSubdir: 'renders' })).toBe(
      join('/app', 'uploads', 'renders'),
    );
  });
});

describe('sweepRenderScratch', () => {
  let root = '';

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'loopgate-scratch-'));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  async function leftover(name: string): Promise<void> {
    await mkdir(join(root, name), { recursive: true });
    await writeFile(join(root, name, 'meta.mp4'), 'nao e um mp4 de verdade');
  }

  it('removes what a killed process left behind when the bucket is the source of truth', async () => {
    await leftover('render-1');
    await leftover('render-2');
    expect(await sweepRenderScratch(root, 's3')).toBe(2);
    expect(await readdir(root)).toHaveLength(0);
  });

  it('never touches the disk when the local driver serves those files', async () => {
    await leftover('render-1');
    expect(await sweepRenderScratch(root, 'local')).toBe(0);
    expect(await readdir(root)).toEqual(['render-1']);
  });

  it('does not complain when the dir was never created', async () => {
    expect(await sweepRenderScratch(join(root, 'ainda-nao-existe'), 's3')).toBe(0);
  });

  it('is a no-op on an empty scratch dir', async () => {
    expect(await sweepRenderScratch(root, 's3')).toBe(0);
  });
});

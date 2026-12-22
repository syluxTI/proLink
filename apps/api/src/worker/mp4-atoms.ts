import { open } from 'node:fs/promises';

const HEAD_BYTES = 8 * 1024 * 1024;

export interface AtomReport {
  bytes: number;
  faststart: boolean;
  editList: boolean;
}

export async function inspectMp4(file: string): Promise<AtomReport> {
  const handle = await open(file, 'r');
  try {
    const stats = await handle.stat();
    const length = Math.min(stats.size, HEAD_BYTES);
    const head = Buffer.alloc(length);
    await handle.read(head, 0, length, 0);
    const moov = head.indexOf('moov', 0, 'ascii');
    const mdat = head.indexOf('mdat', 0, 'ascii');
    const elst = head.indexOf('elst', 0, 'ascii');
    const boundary = mdat >= 0 ? mdat : length;
    return {
      bytes: stats.size,
      faststart: moov >= 0 && (mdat < 0 || moov < mdat),
      editList: elst >= 0 && elst < boundary,
    };
  } finally {
    await handle.close();
  }
}

export const EDIT_LIST_TOLERANCE_MS = 100;

export function assertDeliverable(file: string, report: AtomReport, shiftedMs = 0): void {
  if (!report.faststart) {
    throw new Error(`O moov de ${file} nao ficou antes do mdat: o +faststart nao foi aplicado`);
  }
  if (report.editList && shiftedMs > EDIT_LIST_TOLERANCE_MS) {
    throw new Error(
      `Sobrou uma edit list (elst) deslocando ${shiftedMs}ms em ${file}: a Meta rejeita esse MP4 em silencio`,
    );
  }
}

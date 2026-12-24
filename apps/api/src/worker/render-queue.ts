export interface RenderJob {
  id: string;
  linkId: string;
  scriptHash: string;
  format: string;
  targetDurationMs: number;
  attempts: number;
}

export interface RenderResult {
  filePath: string;
  bytes: number;
  durationMs: number;
  width: number;
  height: number;
}

export interface RenderQueuePort {
  claim(workerId: string): Promise<RenderJob | null>;
  complete(id: string, result: RenderResult): Promise<unknown>;
  fail(id: string, error: string): Promise<unknown>;
  release?(id: string, workerId: string): Promise<boolean>;
}

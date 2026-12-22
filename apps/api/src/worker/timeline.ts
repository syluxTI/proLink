export interface PlanScene {
  index: number;
  durationMs: number;
}

export interface TrailerPlan {
  scenes: PlanScene[];
  totalMs: number;
}

export interface FrameCue {
  frame: number;
  timeMs: number;
  sceneIndex: number;
  sceneTimeMs: number;
}

export function buildFrameCues(plan: TrailerPlan, fps: number): FrameCue[] {
  if (plan.scenes.length === 0) {
    throw new Error('O roteiro chegou sem cenas para renderizar');
  }
  const totalMs = plan.totalMs > 0 ? plan.totalMs : plan.scenes.reduce((total, scene) => total + scene.durationMs, 0);
  if (totalMs <= 0) {
    throw new Error('O roteiro chegou com duracao total zerada');
  }
  const starts: number[] = [];
  let cursor = 0;
  for (const scene of plan.scenes) {
    starts.push(cursor);
    cursor += Math.max(0, scene.durationMs);
  }
  const frameCount = Math.max(1, Math.round((totalMs / 1000) * fps));
  const cues: FrameCue[] = [];
  let sceneAt = 0;
  for (let frame = 0; frame < frameCount; frame++) {
    const timeMs = (frame * 1000) / fps;
    while (sceneAt + 1 < plan.scenes.length && timeMs >= starts[sceneAt + 1]!) sceneAt += 1;
    const scene = plan.scenes[sceneAt]!;
    const sceneTimeMs = Math.min(Math.max(0, timeMs - starts[sceneAt]!), Math.max(0, scene.durationMs));
    cues.push({ frame, timeMs, sceneIndex: scene.index, sceneTimeMs });
  }
  return cues;
}

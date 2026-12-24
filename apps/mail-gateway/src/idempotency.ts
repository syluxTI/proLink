export type IdempotencyState =
  | { state: 'unknown' }
  | { state: 'in-flight' }
  | { state: 'accepted'; messageId: string };

interface Entry {
  expiresAt: number;
  accepted?: string;
}

export interface IdempotencyOptions {
  ttlMs: number;
  maxEntries: number;
  now?: () => number;
}

export class IdempotencyStore {
  private readonly entries = new Map<string, Entry>();

  constructor(private readonly options: IdempotencyOptions) {}

  private clock(): number {
    return this.options.now ? this.options.now() : Date.now();
  }

  private prune(current: number): void {
    for (const [key, entry] of this.entries) {
      if (entry.expiresAt <= current) this.entries.delete(key);
    }
    while (this.entries.size > this.options.maxEntries) {
      const oldest = this.entries.keys().next();
      if (oldest.done) break;
      this.entries.delete(oldest.value);
    }
  }

  inspect(key: string): IdempotencyState {
    const current = this.clock();
    this.prune(current);
    const entry = this.entries.get(key);
    if (!entry) return { state: 'unknown' };
    if (entry.accepted !== undefined) return { state: 'accepted', messageId: entry.accepted };
    return { state: 'in-flight' };
  }

  reserve(key: string): boolean {
    const current = this.clock();
    this.prune(current);
    const entry = this.entries.get(key);
    if (entry) return false;
    this.entries.set(key, { expiresAt: current + this.options.ttlMs });
    return true;
  }

  commit(key: string, messageId: string): void {
    const current = this.clock();
    this.entries.set(key, { expiresAt: current + this.options.ttlMs, accepted: messageId });
  }

  release(key: string): void {
    const entry = this.entries.get(key);
    if (entry && entry.accepted === undefined) this.entries.delete(key);
  }
}

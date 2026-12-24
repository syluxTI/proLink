export interface RateLimiterOptions {
  windowMs: number;
  max: number;
  now?: () => number;
}

export class RateLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(private readonly options: RateLimiterOptions) {}

  private clock(): number {
    return this.options.now ? this.options.now() : Date.now();
  }

  consume(key: string): boolean {
    const current = this.clock();
    const floor = current - this.options.windowMs;
    const timestamps = (this.hits.get(key) ?? []).filter((stamp) => stamp > floor);
    if (timestamps.length >= this.options.max) {
      this.hits.set(key, timestamps);
      return false;
    }
    timestamps.push(current);
    this.hits.set(key, timestamps);
    if (this.hits.size > 1000) this.prune(floor);
    return true;
  }

  private prune(floor: number): void {
    for (const [key, timestamps] of this.hits) {
      const kept = timestamps.filter((stamp) => stamp > floor);
      if (kept.length === 0) this.hits.delete(key);
      else this.hits.set(key, kept);
    }
  }
}

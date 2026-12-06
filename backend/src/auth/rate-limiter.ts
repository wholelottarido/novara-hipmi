/**
 * Fixed-window limiter for failed authentication attempts.
 *
 * In-memory by design: the MVP runs as a single backend instance on the VPS.
 * State resets on restart; if the backend is ever scaled horizontally this
 * must move to a shared store (PostgreSQL/Redis).
 */
export interface RateLimitDecision {
  allowed: boolean;
  retryAfterMs: number;
}

export interface FailureLimiterOptions {
  maxFailures: number;
  windowMs: number;
  now?: () => number;
  maxKeys?: number;
}

interface Bucket {
  failures: number;
  windowStartedAt: number;
}

export class FailureLimiter {
  private readonly buckets = new Map<string, Bucket>();
  private readonly maxFailures: number;
  private readonly windowMs: number;
  private readonly now: () => number;
  private readonly maxKeys: number;

  constructor(options: FailureLimiterOptions) {
    this.maxFailures = options.maxFailures;
    this.windowMs = options.windowMs;
    this.now = options.now ?? (() => Date.now());
    this.maxKeys = options.maxKeys ?? 10_000;
  }

  check(key: string): RateLimitDecision {
    const bucket = this.activeBucket(key);
    if (!bucket || bucket.failures < this.maxFailures) return { allowed: true, retryAfterMs: 0 };
    return { allowed: false, retryAfterMs: bucket.windowStartedAt + this.windowMs - this.now() };
  }

  recordFailure(key: string): void {
    const bucket = this.activeBucket(key);
    if (bucket) {
      bucket.failures += 1;
      return;
    }
    if (this.buckets.size >= this.maxKeys) this.prune();
    this.buckets.set(key, { failures: 1, windowStartedAt: this.now() });
  }

  reset(key: string): void {
    this.buckets.delete(key);
  }

  private activeBucket(key: string): Bucket | undefined {
    const bucket = this.buckets.get(key);
    if (bucket && this.now() - bucket.windowStartedAt >= this.windowMs) {
      this.buckets.delete(key);
      return undefined;
    }
    return bucket;
  }

  private prune(): void {
    const now = this.now();
    for (const [key, bucket] of this.buckets) {
      if (now - bucket.windowStartedAt >= this.windowMs) this.buckets.delete(key);
    }
    if (this.buckets.size >= this.maxKeys) {
      const oldest = this.buckets.keys().next();
      if (!oldest.done) this.buckets.delete(oldest.value);
    }
  }
}

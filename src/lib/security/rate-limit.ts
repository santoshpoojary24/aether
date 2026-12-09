import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

export type RateLimitBucket = "chat" | "upload" | "mcp" | "billing" | "otp" | "general";

const LIMITS: Record<RateLimitBucket, number> = {
  chat: 30,
  upload: 15,
  mcp: 20,
  billing: 10,
  otp: 10,
  general: 45,
};

interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
}

const memoryBuckets = new Map<string, { count: number; resetAt: number }>();

let redisInstance: Redis | null = null;
const upstashLimiters = new Map<RateLimitBucket, Ratelimit>();

if (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) {
  redisInstance = new Redis({
    url: process.env.UPSTASH_REDIS_REST_URL,
    token: process.env.UPSTASH_REDIS_REST_TOKEN,
  });
}

function getUpstashLimiter(bucket: RateLimitBucket): Ratelimit | null {
  if (!redisInstance) return null;
  let lim = upstashLimiters.get(bucket);
  if (!lim) {
    lim = new Ratelimit({
      redis: redisInstance,
      limiter: Ratelimit.slidingWindow(LIMITS[bucket], "1 m"),
      prefix: `aether:rl:${bucket}`,
    });
    upstashLimiters.set(bucket, lim);
  }
  return lim;
}

export async function checkRateLimit(
  identifier: string,
  bucket: RateLimitBucket = "chat"
): Promise<RateLimitResult> {
  const upstash = getUpstashLimiter(bucket);
  if (upstash) {
    const res = await upstash.limit(identifier);
    return {
      allowed: res.success,
      remaining: res.remaining,
      resetAt: res.reset,
    };
  }

  const key = `${bucket}:${identifier}`;
  const now = Date.now();
  const windowMs = 60_000;
  const maxReqs = LIMITS[bucket];
  const existing = memoryBuckets.get(key);

  if (!existing || existing.resetAt <= now) {
    memoryBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: maxReqs - 1, resetAt: now + windowMs };
  }

  if (existing.count >= maxReqs) {
    return { allowed: false, remaining: 0, resetAt: existing.resetAt };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: maxReqs - existing.count,
    resetAt: existing.resetAt,
  };
}

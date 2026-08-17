/**
 * Minimal in-memory rate limiter, keyed by IP + action.
 *
 * NOTE: This works for a single Node.js process. In a serverless / multi-
 * instance production deployment (e.g. Vercel), replace this with a shared
 * store such as Upstash Redis (`@upstash/ratelimit`) so limits are enforced
 * consistently across instances. The interface below is intentionally kept
 * simple so swapping the implementation later requires no call-site changes.
 */

type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();

export function rateLimit(
  key: string,
  { limit, windowMs }: { limit: number; windowMs: number }
): { allowed: boolean; remaining: number } {
  const now = Date.now();
  const bucket = buckets.get(key);

  if (!bucket || bucket.resetAt < now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: limit - 1 };
  }

  if (bucket.count >= limit) {
    return { allowed: false, remaining: 0 };
  }

  bucket.count += 1;
  return { allowed: true, remaining: limit - bucket.count };
}

export function getClientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("x-real-ip") ?? "unknown";
}

// In-process fixed-window limiter (single-user local app). Bounded map size.
const buckets = new Map<string, { count: number; resetAt: number }>();
export function rateLimit(key: string, limit: number, windowSec: number): boolean {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.resetAt < now) {
    if (buckets.size > 5000) buckets.clear();
    buckets.set(key, { count: 1, resetAt: now + windowSec * 1000 });
    return true;
  }
  b.count++;
  return b.count <= limit;
}

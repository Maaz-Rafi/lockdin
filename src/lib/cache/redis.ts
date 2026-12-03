import 'server-only';

const redisUrl = () => (process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/$/, '');
const redisToken = () => process.env.UPSTASH_REDIS_REST_TOKEN || '';

export function isRedisConfigured() {
  return Boolean(redisUrl() && redisToken());
}

async function redisCommand<T = unknown>(...parts: (string | number)[]): Promise<T | null> {
  const url = redisUrl();
  const token = redisToken();
  if (!url || !token) return null;
  try {
    const res = await fetch(`${url}/${parts.map((p) => encodeURIComponent(String(p))).join('/')}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(1500),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { result?: T };
    return body.result ?? null;
  } catch {
    return null;
  }
}

export async function redisGetJson<T>(key: string): Promise<T | null> {
  const raw = await redisCommand<string>('get', key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function redisSetJson(key: string, value: unknown, ttlSeconds: number) {
  await redisCommand('set', key, JSON.stringify(value), 'EX', Math.max(1, Math.floor(ttlSeconds)));
}

export async function redisRateLimit(key: string, limit: number, windowSeconds: number): Promise<boolean | null> {
  const count = await redisCommand<number>('incr', key);
  if (count === null) return null;
  if (count === 1) await redisCommand('expire', key, Math.max(1, Math.floor(windowSeconds)));
  return count <= limit;
}

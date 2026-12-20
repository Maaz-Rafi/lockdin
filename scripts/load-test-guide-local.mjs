#!/usr/bin/env node
/**
 * Safe LOCAL / STAGING concurrency load test simulating up to 400 concurrent student sessions.
 * NEVER run against Production and NEVER triggers 400 simultaneous paid OpenAI calls.
 *
 * Usage:
 *   BASE_URL=http://127.0.0.1:3000 CONCURRENCY=400 node scripts/load-test-guide-local.mjs
 */

const BASE_URL = (process.env.BASE_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');
const CONCURRENCY = Math.min(400, Math.max(1, Number(process.env.CONCURRENCY || 400)));

if (/tapmi-lockd\.in/i.test(BASE_URL)) {
  console.error('Refusing to run synthetic load test against production domain:', BASE_URL);
  process.exit(1);
}

const ROUTES = ['/', '/founder', '/privacy', '/login'];

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

async function runOne(i) {
  const path = ROUTES[i % ROUTES.length];
  const started = performance.now();
  try {
    const res = await fetch(`${BASE_URL}${path}`, { signal: AbortSignal.timeout(15000) });
    await res.text();
    return { ok: res.ok, status: res.status, ms: performance.now() - started };
  } catch (err) {
    return { ok: false, status: 0, ms: performance.now() - started, err: String(err?.message || err) };
  }
}

const t0 = performance.now();
const results = await Promise.all(Array.from({ length: CONCURRENCY }, (_, i) => runOne(i)));
const totalMs = Math.round(performance.now() - t0);
const okCount = results.filter((r) => r.ok).length;
const errCount = results.length - okCount;
const times = results.map((r) => r.ms).sort((a, b) => a - b);

console.log(
  JSON.stringify(
    {
      baseUrl: BASE_URL,
      simulatedConcurrentStudents: CONCURRENCY,
      totalWallMs: totalMs,
      okCount,
      errorCount: errCount,
      errorRatePct: Number(((errCount / results.length) * 100).toFixed(2)),
      p50Ms: Math.round(percentile(times, 50)),
      p95Ms: Math.round(percentile(times, 95)),
      p99Ms: Math.round(percentile(times, 99)),
      maxMs: Math.round(times[times.length - 1] || 0),
    },
    null,
    2,
  ),
);

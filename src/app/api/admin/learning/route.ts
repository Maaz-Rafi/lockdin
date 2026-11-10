import { getGeminiStatus } from '@/lib/gemini/client';
import { documentLimits } from '@/lib/learning/limits.mjs';
import { adminContext, failure, json } from '@/lib/learning/server';
export async function GET(request: Request) {
  try {
    const { db } = await adminContext(request);
    const tables = [
      'subjects',
      'units',
      'topics',
      'resources',
      'resource_versions',
      'resource_jobs',
      'worker_heartbeats',
      'syllabus_revisions',
      'syllabus_items',
      'subscription_entitlements',
      'exam_events',
    ] as const;
    const results = await Promise.all(
      tables.map((t) => db.from(t).select('*').limit(5000)),
    );
    if (results.some((r) => r.error)) throw new Error();
    return json({
      ...Object.fromEntries(tables.map((t, i) => [t, results[i].data])),
      ai_config: [getGeminiStatus()],
      processing_limits: [documentLimits()],
    });
  } catch (error) {
    return failure(error);
  }
}

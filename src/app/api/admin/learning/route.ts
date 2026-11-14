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
      tables.map((t) => t === 'syllabus_revisions'
        ? db.from(t).select('*,document:syllabus_documents(file_name,file_size)').limit(5000)
        : db.from(t).select('*').limit(5000)),
    );
    if (results.some((r) => r.error)) throw new Error();
    const collections = Object.fromEntries(tables.map((t, i) => [t, results[i].data]));
    return json({
      ...collections,
      syllabus_revisions: collections.syllabus_revisions?.map(({ document, ...revision }) => ({
        ...revision, document_name: document?.file_name ?? null, document_size: document?.file_size ?? null,
      })),
      ai_config: [getGeminiStatus()],
      processing_limits: [documentLimits()],
    });
  } catch (error) {
    return failure(error);
  }
}

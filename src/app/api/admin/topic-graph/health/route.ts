import { adminContext, failure, json } from '@/lib/learning/server';
import { computeChapterRetrievalHealth } from '@/lib/guide/retrieval-health';

export async function GET(request: Request) {
  try {
    const { db } = await adminContext(request);
    const report = await computeChapterRetrievalHealth(db);
    return json(report);
  } catch (error) {
    return failure(error);
  }
}

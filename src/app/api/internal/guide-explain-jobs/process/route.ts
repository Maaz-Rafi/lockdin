import { failure, json, workerContext } from '@/lib/learning/server';
import { processDocumentExplainWorkerTick } from '@/lib/guide/explain-server';

export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const { db } = await workerContext(request);
    const result = await processDocumentExplainWorkerTick(db);
    return json({ ok: true, ...result });
  } catch (error) {
    return failure(error);
  }
}

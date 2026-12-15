import { failure, json, studentContext } from '@/lib/learning/server';
import { readSafeBatchInsights } from '@/lib/guide/batch-insights-server';

export async function GET(request: Request) {
  try {
    const context = await studentContext();
    const url = new URL(request.url);
    const days = Number(url.searchParams.get('days') || '7');
    const subjectId = url.searchParams.get('subjectId') || null;
    return json(await readSafeBatchInsights(context.db, { days, subjectId }));
  } catch (error) {
    return failure(error);
  }
}

import { adminContext, body, failure, json, LearningError } from '@/lib/learning/server';
import { runContentPreparationJob } from '@/lib/guide/admin-content-pipeline';

export async function GET(request: Request) {
  try {
    const { db } = await adminContext(request);
    const url = new URL(request.url);
    const subjectId = url.searchParams.get('subjectId');

    const [jobsRes, itemsRes] = await Promise.all([
      db.from('guide_content_jobs').select('*').order('created_at', { ascending: false }).limit(20),
      subjectId
        ? db
            .from('guide_content_items')
            .select('*')
            .eq('subject_id', subjectId)
            .order('created_at', { ascending: false })
            .limit(80)
        : db.from('guide_content_items').select('*').order('created_at', { ascending: false }).limit(80),
    ]);

    return json({
      jobs: jobsRes.data ?? [],
      items: itemsRes.data ?? [],
    });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    const { db, actor } = await adminContext(request);
    const input = (await body(request, 2048)) as { subjectId?: string };
    const subjectId = String(input.subjectId || '').trim();
    if (!subjectId) throw new LearningError(400, 'Select a subject before starting content preparation.');

    const result = await runContentPreparationJob(db, actor, subjectId);
    return json(result);
  } catch (error) {
    return failure(error);
  }
}

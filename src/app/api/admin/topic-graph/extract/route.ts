import { adminContext, audit, body, failure, json, LearningError } from '@/lib/learning/server';
import { extractChapterTopicsAsDrafts } from '@/lib/guide/topic-extraction';

export async function POST(request: Request) {
  try {
    const { db, actor } = await adminContext(request);
    const input = (await body(request, 8192)) as {
      scope?: 'chapter' | 'subject' | 'all';
      chapterId?: string;
      subjectId?: string;
    };

    const scope = input.scope ?? 'chapter';
    if (scope === 'chapter') {
      const chapterId = typeof input.chapterId === 'string' ? input.chapterId.trim() : '';
      if (!chapterId) throw new LearningError(400, 'chapterId is required for chapter scope.');
      const result = await extractChapterTopicsAsDrafts({
        db,
        actor,
        chapterId,
        signal: request.signal,
      });
      await audit(
        db,
        actor,
        'guide.topic_graph.extract',
        `units:${chapterId}`,
        `Extracted ${result.createdCount} draft topic(s) for chapter`,
      );
      return json(result);
    }

    // Multi-chapter scopes enqueue background jobs so one HTTP call never times out
    let unitsQuery = db.from('units').select('id, subject_id, name').eq('status', 'published');
    if (scope === 'subject') {
      const subjectId = typeof input.subjectId === 'string' ? input.subjectId.trim() : '';
      if (!subjectId) throw new LearningError(400, 'subjectId is required for subject scope.');
      unitsQuery = unitsQuery.eq('subject_id', subjectId);
    }
    const { data: units, error } = await unitsQuery.limit(120);
    if (error) throw new LearningError(503, 'Could not load chapters for topic extraction.');

    const queued: string[] = [];
    for (const u of units ?? []) {
      const { data: job } = await db
        .from('guide_generation_jobs')
        .insert({
          job_type: 'topic_extraction',
          status: 'queued',
          payload: { chapterId: u.id, subjectId: u.subject_id, chapterName: u.name, requestedBy: actor },
        })
        .select('id')
        .maybeSingle();
      if (job?.id) queued.push(String(job.id));
    }

    await audit(
      db,
      actor,
      'guide.topic_graph.extract_queue',
      `scope:${scope}`,
      `Queued ${queued.length} chapter topic extraction job(s)`,
    );

    return json({ scope, queuedCount: queued.length, jobIds: queued });
  } catch (error) {
    return failure(error);
  }
}

import { failure, json, workerContext } from '@/lib/learning/server';
import { buildDraftTopicGraphProposal } from '@/lib/guide/topic-graph';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ action: string }> },
) {
  try {
    const { db } = await workerContext(request);
    const { action } = await params;

    if (action !== 'process') {
      return json({ error: 'Unknown guide graph job action.' }, 404);
    }

    const { data: job, error } = await db
      .from('topic_graph_jobs')
      .select('id, subject_id, requested_by')
      .eq('status', 'queued')
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (error || !job) {
      return json({ processed: false });
    }

    await db
      .from('topic_graph_jobs')
      .update({ status: 'running' })
      .eq('id', job.id)
      .eq('status', 'queued');

    try {
      const counts = await buildDraftTopicGraphProposal(
        db,
        job.subject_id as string,
        job.requested_by as string,
      );
      await db
        .from('topic_graph_jobs')
        .update({
          status: 'completed',
          topics_drafted: counts.topicsDrafted,
          resources_linked: counts.resourcesLinked,
          questions_linked: counts.questionsLinked,
          completed_at: new Date().toISOString(),
        })
        .eq('id', job.id);
      return json({ processed: true, jobId: job.id, ...counts });
    } catch (jobError) {
      await db
        .from('topic_graph_jobs')
        .update({
          status: 'failed',
          error_message: jobError instanceof Error ? jobError.message.slice(0, 240) : 'worker_failed',
          completed_at: new Date().toISOString(),
        })
        .eq('id', job.id);
      return json({ processed: false, error: 'topic_graph_job_failed' }, 500);
    }
  } catch (error) {
    return failure(error);
  }
}

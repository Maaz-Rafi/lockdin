import { adminContext, failure, json } from '@/lib/learning/server';

export async function GET(request: Request) {
  try {
    const { db } = await adminContext(request);
    const { data, error } = await db
      .from('guide_generation_jobs')
      .select('id, job_type, status, payload, error_message, created_at, updated_at')
      .eq('job_type', 'topic_extraction')
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) return json({ jobs: [], unavailable: true });
    return json({ jobs: data ?? [], unavailable: false });
  } catch (error) {
    return failure(error);
  }
}

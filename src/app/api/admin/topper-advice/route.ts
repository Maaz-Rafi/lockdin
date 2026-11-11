import { adminContext, body, failure, json, LearningError } from '@/lib/learning/server';
import { studyUuid } from '@/lib/learning/study-sources';

export async function GET() {
  try {
    const { db } = await adminContext();
    const { data, error } = await db.from('community_posts')
      .select('id,title,content,display_name,status,created_at').eq('kind', 'topper')
      .order('created_at', { ascending: false }).limit(150);
    if (error) throw error;
    return json({ posts: data });
  } catch (error) { return failure(error); }
}

export async function PATCH(request: Request) {
  try {
    const { db } = await adminContext(request);
    const { id, status } = await body(request);
    if (typeof id !== 'string' || !studyUuid.test(id) || (status !== 'published' && status !== 'rejected'))
      throw new LearningError(400, 'Choose an advice submission and a decision.');
    const result = await db.from('community_posts').update({ status }).eq('id', id)
      .eq('kind', 'topper').eq('status', 'pending').select('id').maybeSingle();
    if (result.error) throw result.error;
    if (!result.data) throw new LearningError(404, 'Pending advice not found.');
    return json({ saved: true });
  } catch (error) { return failure(error); }
}

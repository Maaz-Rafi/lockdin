import { adminContext, body, failure, json, LearningError } from '@/lib/learning/server';
import { studyUuid } from '@/lib/learning/study-sources';

const pageSize = 50;

export async function GET(request: Request) {
  try {
    const { db } = await adminContext();
    const after = new URL(request.url).searchParams.get('after');
    const query = db.from('community_posts')
      .select('id,title,content,display_name,status,created_at').eq('kind', 'topper')
      .is('deleted_at', null);
    if (after !== null) {
      if (!studyUuid.test(after)) throw new LearningError(400, 'Invalid advice page.');
      // A deleted post still provides a stable boundary for the next page.
      const { data: cursor, error } = await db.from('community_posts').select('id,created_at')
        .eq('kind', 'topper').eq('id', after).maybeSingle();
      if (error) throw error;
      if (!cursor) throw new LearningError(404, 'Advice page not found. Reload the list.');
      query.or(`created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.lt.${cursor.id})`);
    }
    const { data, error } = await query.order('created_at', { ascending: false })
      .order('id', { ascending: false }).limit(pageSize + 1);
    if (error) throw error;
    const posts = data.slice(0, pageSize);
    return json({ posts, nextCursor: data.length > pageSize ? posts.at(-1)?.id : null });
  } catch (error) { return failure(error); }
}

export async function PATCH(request: Request) {
  try {
    const { db } = await adminContext(request);
    const { id, status } = await body(request);
    if (typeof id !== 'string' || !studyUuid.test(id) || (status !== 'published' && status !== 'rejected'))
      throw new LearningError(400, 'Choose an advice submission and a decision.');
    const result = await db.from('community_posts').update({ status }).eq('id', id)
      .eq('kind', 'topper').eq('status', 'pending').is('deleted_at', null).select('id').maybeSingle();
    if (result.error) throw result.error;
    if (!result.data) throw new LearningError(404, 'Pending advice not found.');
    return json({ saved: true });
  } catch (error) { return failure(error); }
}

export async function DELETE(request: Request) {
  try {
    const { db } = await adminContext(request);
    const { id } = await body(request);
    if (typeof id !== 'string' || !studyUuid.test(id)) {
      throw new LearningError(400, 'Choose a valid advice post.');
    }
    const { data, error } = await db.from('community_posts')
      .update({ deleted_at: new Date().toISOString() }).eq('id', id).eq('kind', 'topper')
      .is('deleted_at', null).select('id').maybeSingle();
    if (error) throw error;
    if (!data) {
      const existing = await db.from('community_posts').select('id')
        .eq('id', id).eq('kind', 'topper').not('deleted_at', 'is', null).maybeSingle();
      if (existing.error) throw existing.error;
      if (!existing.data) throw new LearningError(404, 'Advice post not found.');
    }
    return json({ deleted: true });
  } catch (error) { return failure(error); }
}

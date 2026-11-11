import {
  body,
  failure,
  json,
  LearningError,
  mutationOrigin,
  rateLimit,
  studentContext,
} from '@/lib/learning/server';
export async function GET(request: Request) {
  try {
    const { db, profile } = await studentContext(true);
    const id = new URL(request.url).searchParams.get('id');
    let query = db
      .from('study_personal_sources')
      .select(id ? 'id,title,content' : 'id,title,created_at')
      .eq('user_id', profile.id);
    if (id) query = query.eq('id', id);
    const { data, error } = await query
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) throw new Error();
    if (id && !data?.length)
      throw new LearningError(404, 'Personal note not found.');
    return json({ notes: data });
  } catch (error) {
    return failure(error);
  }
}
export async function POST(request: Request) {
  try {
    const { db, profile } = await studentContext(true);
    mutationOrigin(request);
    await rateLimit(db, `personal-note:${profile.id}`, 10);
    const { title, content } = await body(request, 24000);
    if (
      typeof title !== 'string' ||
      !title.trim() ||
      title.length > 200 ||
      typeof content !== 'string' ||
      !content.trim() ||
      content.length > 20000
    )
      throw new LearningError(
        400,
        'Use a title up to 200 characters and note text up to 20,000 characters.',
      );
    const { data, error } = await db
      .from('study_personal_sources')
      .insert({
        user_id: profile.id,
        title: title.trim(),
        content: content.trim(),
      })
      .select('id,title,created_at')
      .single();
    if (error) throw new Error();
    return json({ note: data });
  } catch (error) {
    return failure(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const { db, profile } = await studentContext();
    mutationOrigin(request);
    const id = new URL(request.url).searchParams.get('id') || '';
    if (!/^[a-zA-Z0-9_-]{1,100}$/.test(id))
      throw new LearningError(400, 'Choose a personal note to delete.');
    const { data, error } = await db.from('study_personal_sources')
      .delete().eq('user_id', profile.id).eq('id', id).select('id').maybeSingle();
    if (error) throw new LearningError(503, 'The note could not be deleted. Try again.');
    if (!data) throw new LearningError(404, 'Personal note not found.');
    return json({ deletedId: data.id });
  } catch (error) {
    return failure(error);
  }
}

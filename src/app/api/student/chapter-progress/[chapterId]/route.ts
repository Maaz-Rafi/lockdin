import { body, failure, json, LearningError, mutationOrigin, studentContext } from '@/lib/learning/server';

export async function PATCH(request: Request, { params }: { params: Promise<{ chapterId: string }> }) {
  try {
    mutationOrigin(request);
    const { db, profile } = await studentContext();
    const { completed } = await body(request);
    const { chapterId } = await params;
    if (typeof completed !== 'boolean' || !/^[\da-f-]{36}$/i.test(chapterId))
      throw new LearningError(400, 'Choose a chapter and completion state.');
    const chapter = await db.from('units').select('id,subjects!inner(status)')
      .eq('id', chapterId).eq('status', 'published').eq('subjects.status', 'published').maybeSingle();
    if (chapter.error) throw new Error();
    if (!chapter.data) throw new LearningError(404, 'Published chapter not found.');
    const table = db.from('student_chapter_progress');
    const result = completed
      ? await table.upsert({ student_id: profile.id, chapter_id: chapterId })
      : await table.delete().eq('student_id', profile.id).eq('chapter_id', chapterId);
    if (result.error) throw new Error();
    return json({ completed });
  } catch (error) {
    return failure(error);
  }
}

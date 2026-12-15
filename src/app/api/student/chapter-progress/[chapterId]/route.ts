import { body, failure, json, LearningError, mutationOrigin, studentContext } from '@/lib/learning/server';
import { getCanonicalChapterProgress } from '@/lib/learning/progress-server';

export async function PATCH(request: Request, { params }: { params: Promise<{ chapterId: string }> }) {
  try {
    mutationOrigin(request);
    const { db, profile } = await studentContext();
    const { completed } = await body(request);
    const { chapterId } = await params;
    if (typeof completed !== 'boolean' || !/^[\da-f-]{36}$/i.test(chapterId))
      throw new LearningError(400, 'Choose a chapter and completion state.');
    const chapter = await db.from('units').select('id,subject_id,subjects!inner(status)')
      .eq('id', chapterId).eq('status', 'published').eq('subjects.status', 'published').maybeSingle();
    if (chapter.error) throw new Error();
    if (!chapter.data) throw new LearningError(404, 'Published chapter not found.');
    const table = db.from('student_chapter_progress');
    const result = completed
      ? await table.upsert(
          {
            student_id: profile.id,
            chapter_id: chapterId,
            manually_completed: true,
            completed_by_source: 'manual',
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'student_id,chapter_id' },
        )
      : await table.delete().eq('student_id', profile.id).eq('chapter_id', chapterId);
    if (result.error) throw new Error();
    const canonical = await getCanonicalChapterProgress(db, profile.id, chapter.data.subject_id);
    const chapterRow = canonical.chapters.find((c) => c.chapter_id === chapterId);
    return json({
      completed: Boolean(chapterRow?.chapter_completed ?? completed),
      manuallyCompleted: Boolean(chapterRow?.manually_completed ?? completed),
      topicsAllLocked: Boolean(chapterRow?.topics_all_locked),
      summary: canonical.summary,
    });
  } catch (error) {
    return failure(error);
  }
}

import {
  body,
  failure,
  json,
  LearningError,
  mutationOrigin,
  studentContext,
} from '@/lib/learning/server';
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ topicId: string }> },
) {
  try {
    const context = await studentContext();
    mutationOrigin(request);
    const { completed } = await body(request);
    if (typeof completed !== 'boolean')
      throw new LearningError(400, 'Choose a completion state.');
    const { topicId } = await params,
      data = await import('@/lib/learning/server').then((m) =>
        m.catalog(context),
      );
    if (!data.topics.some((t) => t.id === topicId))
      throw new LearningError(404, 'Published topic not found.');
    const { error } = await context.db
      .from('student_topic_progress')
      .upsert(
        { student_id: context.profile.id, topic_id: topicId, completed },
        { onConflict: 'student_id,topic_id' },
      );
    if (error) throw new Error();
    return json({ success: true, completed });
  } catch (error) {
    return failure(error);
  }
}

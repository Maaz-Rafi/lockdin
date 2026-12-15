import { body, failure, json, LearningError, mutationOrigin, studentContext } from '@/lib/learning/server';
import { logActivity } from '@/lib/learning/activity-log';
import { buildBattleHandoffUrl, buildQuizHandoffUrl } from '@/lib/guide/quiz-handoff.mjs';

export async function POST(request: Request) {
  try {
    mutationOrigin(request);
    const context = await studentContext();
    const input = await body(request, 1024);
    const target = input.target === 'battle' ? 'battle' : 'quiz';
    const topicId = typeof input.topicId === 'string' ? input.topicId.trim() : '';
    const difficulty =
      input.difficulty === 'easy' || input.difficulty === 'hard' ? input.difficulty : 'medium';
    const count =
      typeof input.count === 'number' && [5, 10, 15].includes(input.count) ? input.count : 5;

    if (!topicId) throw new LearningError(400, 'topicId is required.');

    const { data: topic, error } = await context.db
      .from('topics')
      .select('id, subject_id, unit_id, name, status')
      .eq('id', topicId)
      .in('status', ['approved', 'published'])
      .maybeSingle();

    if (error) throw error;
    if (!topic) throw new LearningError(404, 'Approved topic not found.');

    const { data: subject } = await context.db
      .from('subjects')
      .select('id, slug, name')
      .eq('id', topic.subject_id)
      .maybeSingle();

    const url =
      target === 'battle'
        ? buildBattleHandoffUrl({
            subjectId: topic.subject_id,
            chapterId: topic.unit_id ?? undefined,
            difficulty,
            count,
          })
        : buildQuizHandoffUrl({
            subjectSlug: subject?.slug ?? '',
            chapterId: topic.unit_id ?? undefined,
            topicId: topic.id,
            difficulty,
            count,
          });

    await logActivity(context.db, {
      userId: context.profile.id,
      feature: 'guide_mode',
      action: target === 'battle' ? 'guide:battle_handoff' : 'guide:quiz_handoff',
      status: 'completed',
      summary: `Opened ${target === 'battle' ? 'Battle' : 'Quiz'} for ${topic.name}`.slice(0, 120),
      metadata: { topicId: topic.id, target, difficulty, count },
    });

    return json({ url, target, topicId: topic.id });
  } catch (error) {
    return failure(error);
  }
}

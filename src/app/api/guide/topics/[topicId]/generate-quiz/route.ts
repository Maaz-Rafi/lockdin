import { randomUUID } from 'node:crypto';
import { body, failure, json, LearningError, mutationOrigin, studentContext } from '@/lib/learning/server';
import { checkEntitlement, consumeEntitlement } from '@/lib/guide/entitlements-server';
import { buildQuizHandoffUrl } from '@/lib/guide/quiz-handoff.mjs';
import { quizArena } from '@/lib/learning/quiz-arena';

export const maxDuration = 180;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ topicId: string }> },
) {
  try {
    mutationOrigin(request);
    const { topicId } = await params;
    const context = await studentContext();
    const input = await body(request, 2048);
    const difficulty =
      input.difficulty === 'easy' || input.difficulty === 'hard' ? input.difficulty : 'medium';
    const count =
      typeof input.count === 'number' && Number.isInteger(input.count) && input.count >= 1 && input.count <= 15
        ? input.count
        : 5;
    const requestId =
      typeof input.requestId === 'string' && input.requestId.trim()
        ? input.requestId.trim()
        : randomUUID();

    const { data: topic, error } = await context.db
      .from('topics')
      .select('id, subject_id, unit_id, name, status')
      .eq('id', topicId)
      .in('status', ['approved', 'published'])
      .maybeSingle();

    if (error) throw error;
    if (!topic || !topic.unit_id) {
      throw new LearningError(404, 'Approved topic with chapter linkage not found.');
    }

    const { data: subject } = await context.db
      .from('subjects')
      .select('id, slug, name')
      .eq('id', topic.subject_id)
      .maybeSingle();

    // Check approved bank availability first
    const { count: bankCount } = await context.db
      .from('battle_bank')
      .select('id', { count: 'exact', head: true })
      .eq('subject_id', topic.subject_id)
      .eq('status', 'approved')
      .or(`topic_id.eq.${topicId},chapter_id.eq.${topic.unit_id}`);

    const hasEnoughApproved = (bankCount ?? 0) >= count;
    const entitlement = await checkEntitlement(context.db, context.profile.id, 'quiz_generation');

    if (!hasEnoughApproved && !entitlement.allowed) {
      throw new LearningError(
        403,
        entitlement.reason || 'Upgrade to LOCKD+ or use a free trial credit for AI quiz generation.',
        'SUBSCRIPTION_REQUIRED',
      );
    }

    const quizResult = await quizArena(
      context,
      {
        subjectId: topic.subject_id,
        chapterId: topic.unit_id,
        difficulty,
        count,
        requestId,
      },
      request.signal,
    );

    if (!hasEnoughApproved) {
      await consumeEntitlement(context.db, context.profile.id, 'quiz_generation', requestId);
    }

    return json({
      ...quizResult,
      topicId,
      topicName: topic.name,
      source: hasEnoughApproved ? 'approved_bank' : 'ai_generated',
      handoffUrl: buildQuizHandoffUrl({
        subjectSlug: subject?.slug ?? '',
        chapterId: topic.unit_id,
        topicId,
        difficulty,
        count,
      }),
    });
  } catch (error) {
    return failure(error);
  }
}

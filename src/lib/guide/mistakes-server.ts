import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { logActivity } from '@/lib/learning/activity-log';
import { LearningError, type StudentContext } from '@/lib/learning/server';
import { computeNextMistakeSchedule, MISTAKE_OUTCOMES } from './mistakes.mjs';

export async function listMistakesForStudent(context: StudentContext) {
  const { data, error } = await context.db
    .from('mistake_items')
    .select('*, topics(id, name, subject_id, unit_id)')
    .eq('user_id', context.profile.id)
    .neq('status', 'dismissed')
    .order('next_review_at', { ascending: true })
    .limit(100);

  if (error) throw error;
  const items = data ?? [];
  const nowMs = Date.now();

  const due = items.filter(
    (item) => item.status === 'due' || (item.status === 'scheduled' && Date.parse(item.next_review_at) <= nowMs),
  );
  const upcoming = items.filter(
    (item) => item.status === 'scheduled' && Date.parse(item.next_review_at) > nowMs,
  );
  const recentlyCorrected = items.filter((item) => item.status === 'mastered');

  const topicCounts = new Map<string, { topicId: string; topicName: string; count: number }>();
  for (const item of items) {
    if (!item.topic_id) continue;
    const topicName = (item.topics as { name?: string } | null)?.name || 'Topic';
    const curr = topicCounts.get(item.topic_id) ?? { topicId: item.topic_id, topicName, count: 0 };
    curr.count += 1;
    topicCounts.set(item.topic_id, curr);
  }
  const forgottenTopics = Array.from(topicCounts.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  return {
    due,
    upcoming,
    recentlyCorrected,
    forgottenTopics,
    totalCount: items.length,
  };
}

export async function reviewMistakeItem(
  context: StudentContext,
  mistakeId: string,
  outcome: string,
  requestId: string,
) {
  if (!MISTAKE_OUTCOMES.includes(outcome)) {
    throw new LearningError(400, 'Choose again, difficult, understood, or easy.');
  }

  const { data: item, error } = await context.db
    .from('mistake_items')
    .select('*')
    .eq('id', mistakeId)
    .eq('user_id', context.profile.id)
    .maybeSingle();

  if (error) throw error;
  if (!item) throw new LearningError(404, 'Mistake item not found.');

  // Idempotency check
  const { data: existingReview } = await context.db
    .from('mistake_reviews')
    .select('*')
    .eq('user_id', context.profile.id)
    .eq('request_id', requestId)
    .maybeSingle();

  if (existingReview) {
    return { item, review: existingReview, deduplicated: true };
  }

  // Check nearest exam for this subject so pre-exam interval stays reasonable
  let nearestExamAt: string | null = null;
  if (item.subject_id) {
    const today = new Date().toISOString().slice(0, 10);
    const { data: exam } = await context.db
      .from('exam_events')
      .select('start_date')
      .eq('subject_id', item.subject_id)
      .gte('start_date', today)
      .order('start_date', { ascending: true })
      .limit(1)
      .maybeSingle();
    nearestExamAt = exam?.start_date ?? null;
  }

  const schedule = (
    computeNextMistakeSchedule as (args: {
      outcome: string;
      intervalDays?: number;
      repetitionCount?: number;
      easeFactor?: number;
      nearestExamAt?: string | null;
    }) => ReturnType<typeof computeNextMistakeSchedule>
  )({
    outcome,
    intervalDays: item.interval_days,
    repetitionCount: item.repetition_count,
    easeFactor: Number(item.ease_factor ?? 2.3),
    nearestExamAt,
  });

  const { data: review, error: revErr } = await context.db
    .from('mistake_reviews')
    .insert({
      mistake_item_id: mistakeId,
      user_id: context.profile.id,
      outcome,
      next_interval_days: schedule.nextIntervalDays,
      short_feedback: `Scheduled next review in ${schedule.nextIntervalDays} day(s).`,
      request_id: requestId,
    })
    .select('*')
    .single();
  if (revErr) throw revErr;

  const { data: updated, error: updErr } = await context.db
    .from('mistake_items')
    .update({
      last_reviewed_at: new Date().toISOString(),
      next_review_at: schedule.nextReviewAt,
      interval_days: schedule.nextIntervalDays,
      repetition_count: schedule.nextRepetitionCount,
      ease_factor: schedule.nextEaseFactor,
      status: schedule.nextStatus,
      updated_at: new Date().toISOString(),
    })
    .eq('id', mistakeId)
    .eq('user_id', context.profile.id)
    .select('*')
    .single();
  if (updErr) throw updErr;

  if (item.topic_id) {
    const delta = outcome === 'easy' ? 8 : outcome === 'understood' ? 5 : outcome === 'again' ? -6 : 1;
    const { data: currMastery } = await context.db
      .from('topic_mastery')
      .select('mastery_score')
      .eq('user_id', context.profile.id)
      .eq('topic_id', item.topic_id)
      .maybeSingle();
    const nextScore = Math.max(0, Math.min(100, Number(currMastery?.mastery_score ?? 40) + delta));
    await context.db.from('topic_mastery').upsert(
      {
        user_id: context.profile.id,
        topic_id: item.topic_id,
        mastery_score: nextScore,
        last_assessed_at: new Date().toISOString(),
        evidence_metadata: { source_kind: 'mistake_review', mistake_id: mistakeId, outcome },
      },
      { onConflict: 'user_id,topic_id' },
    );
  }

  await logActivity(context.db, {
    userId: context.profile.id,
    feature: 'guide_mode',
    action: 'guide:mistake_review',
    status: 'completed',
    summary: `Reviewed mistake (${outcome}, next ${schedule.nextIntervalDays}d)`.slice(0, 120),
    correlationId: `guide:mistake_review:${requestId}`,
    metadata: { mistakeId, outcome },
  });

  return { item: updated, review, deduplicated: false };
}

export async function updateMistakeItemStatus(
  context: StudentContext,
  mistakeId: string,
  status: 'due' | 'dismissed',
) {
  const { data, error } = await context.db
    .from('mistake_items')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', mistakeId)
    .eq('user_id', context.profile.id)
    .select('*')
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new LearningError(404, 'Mistake item not found.');
  return data;
}

export async function recordMistakeFromQuizAnswer(
  db: SupabaseClient,
  {
    userId,
    requestId,
    questionIndex,
    chapterId,
    questionText,
    incorrectOption,
    correctOption,
    explanation,
    source,
  }: {
    userId: string;
    requestId: string;
    questionIndex: number;
    chapterId?: string | null;
    questionText: string;
    incorrectOption: string;
    correctOption: string;
    explanation: string;
    source?: { title?: string; page?: number | null };
  },
) {
  const { data: topic } = chapterId
    ? await db
        .from('topics')
        .select('id, subject_id')
        .eq('unit_id', chapterId)
        .in('status', ['approved', 'published'])
        .limit(1)
        .maybeSingle()
    : { data: null };

  await db.from('mistake_items').upsert(
    {
      user_id: userId,
      topic_id: topic?.id ?? null,
      subject_id: topic?.subject_id ?? null,
      source_kind: 'quiz_arena',
      source_ref: `${requestId}:${questionIndex}`,
      source_reference: source ?? {},
      original_question: questionText.slice(0, 600),
      incorrect_answer: incorrectOption.slice(0, 300),
      misconception_summary: `Selected "${incorrectOption.slice(0, 140)}" instead of "${correctOption.slice(0, 140)}"`,
      correct_concept_summary: `${correctOption}. ${explanation}`.slice(0, 700),
      status: 'due',
      next_review_at: new Date().toISOString(),
    },
    { onConflict: 'user_id,source_kind,source_ref', ignoreDuplicates: true },
  );
}

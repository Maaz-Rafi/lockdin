import 'server-only';
import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { logActivity } from '@/lib/learning/activity-log';
import { LearningError, rateLimit } from '@/lib/learning/server';
import { readRescueKitWindowState } from './content-server';
import { checkEntitlement, consumeEntitlement } from './entitlements-server';
import { istDateKey } from './entitlements.mjs';

function daysUntilIstDate(dateStr?: string | null): number | null {
  if (!dateStr) return null;
  const nowIst = istDateKey();
  const d = Math.round(
    (Date.parse(`${String(dateStr).slice(0, 10)}T00:00:00Z`) - Date.parse(`${nowIst}T00:00:00Z`)) /
      86_400_000,
  );
  return Number.isFinite(d) && d >= 0 ? d : null;
}
import { gradeSessionQuestion } from './session-machine.mjs';
import { readApprovedSubjectGraph } from './topic-graph';

export interface StoredPaperQuestion {
  id: string;
  topicId: string | null;
  topicTitle: string;
  questionType: 'mcq' | 'short_answer';
  marks: number;
  prompt: string;
  options?: string[];
  correctIndex?: number;
  keywords?: string[];
  explanation: string;
  sourceLabel: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v);

async function checkSamplePaperKillSwitch(db: SupabaseClient) {
  try {
    const { data } = await db
      .from('guide_session_settings')
      .select('kill_switch_sample_papers')
      .eq('singleton', true)
      .maybeSingle();
    if (data?.kill_switch_sample_papers) {
      throw new LearningError(503, 'Timed Sample Papers are temporarily paused by administrators.');
    }
  } catch (err) {
    if (err instanceof LearningError) throw err;
  }
}

export async function createSamplePaper(
  db: SupabaseClient,
  profile: { id: string; semester: number },
  input: {
    subjectId: string;
    examId?: string | null;
    questionCount?: number;
    durationMinutes?: number;
    requestId?: string | null;
  },
) {
  await checkSamplePaperKillSwitch(db);
  await rateLimit(db, `sample-paper:${profile.id}`, 8);

  const requestId = input.requestId?.trim() || randomUUID();
  const entitlement = await consumeEntitlement(db, profile.id, 'sample_paper', `sp:${requestId}`);
  if (!entitlement.allowed) {
    return { blocked: true, entitlement };
  }

  const [{ data: subject }, graph, bankRes, suggestionsRes] = await Promise.all([
    db.from('subjects').select('id, code, name').eq('id', input.subjectId).maybeSingle(),
    readApprovedSubjectGraph(db, input.subjectId, profile.id),
    db
      .from('battle_bank')
      .select('id, topic_id, question, options, correct, explanation, source, difficulty')
      .eq('subject_id', input.subjectId)
      .eq('status', 'approved')
      .limit(20),
    db
      .from('topic_exam_question_suggestions')
      .select('id, topic_id, question_text, suggested_marks, relevance_reason')
      .eq('status', 'approved')
      .limit(10),
  ]);

  if (!subject) throw new LearningError(404, 'Subject not found.');

  const topicNameById = new Map(graph.topics.map((t) => [t.id, t.name]));
  const maxQ = Math.max(3, Math.min(15, Number(input.questionCount) || 8));
  const storedQuestions: StoredPaperQuestion[] = [];

  for (const row of (bankRes.data ?? []).slice(0, maxQ)) {
    const src = row.source && typeof row.source === 'object' ? (row.source as Record<string, unknown>) : {};
    const tId = row.topic_id ? String(row.topic_id) : null;
    storedQuestions.push({
      id: String(row.id),
      topicId: tId,
      topicTitle: (tId && topicNameById.get(tId)) || subject.name,
      questionType: 'mcq',
      marks: 2,
      prompt: String(row.question),
      options: Array.isArray(row.options) ? row.options.map(String) : [],
      correctIndex: Number(row.correct) || 0,
      explanation: String(row.explanation || 'Review course notes.'),
      sourceLabel: typeof src.label === 'string' ? src.label : 'Approved question bank',
    });
  }

  // Fill remaining slots with approved short-answer exam suggestions from this subject's topics
  const subjectTopicIds = new Set(graph.topics.map((t) => t.id));
  for (const s of suggestionsRes.data ?? []) {
    if (storedQuestions.length >= maxQ) break;
    if (s.topic_id && !subjectTopicIds.has(String(s.topic_id))) continue;
    const tTitle = String((s.topic_id && topicNameById.get(String(s.topic_id))) || subject.name);
    storedQuestions.push({
      id: `sug-${s.id}`,
      topicId: s.topic_id ? String(s.topic_id) : null,
      topicTitle: tTitle,
      questionType: 'short_answer',
      marks: Number(s.suggested_marks) || 5,
      prompt: String(s.question_text),
      keywords: tTitle
        .toLowerCase()
        .split(/\s+/)
        .filter((w: string) => w.length >= 4)
        .slice(0, 3),
      explanation: String(s.relevance_reason || `Explain core concept & example for ${tTitle}.`),
      sourceLabel: 'Syllabus exam question',
    });
  }

  if (storedQuestions.length === 0) {
    // Fallback comprehension questions per topic/unit so paper works cleanly
    const { data: units } = await db
      .from('units')
      .select('id, name, unit_number')
      .eq('subject_id', input.subjectId)
      .eq('status', 'published')
      .order('unit_number')
      .limit(4);

    for (const u of units ?? []) {
      storedQuestions.push({
        id: `unit-q-${u.id}`,
        topicId: null,
        topicTitle: `Chapter ${u.unit_number}: ${u.name}`,
        questionType: 'short_answer',
        marks: 5,
        prompt: `Outline the core principles, formula, and one practical case application from Chapter ${u.unit_number}: ${u.name}.`,
        keywords: String(u.name)
          .toLowerCase()
          .split(/\s+/)
          .filter((w: string) => w.length >= 4)
          .slice(0, 3),
        explanation: `Cover key terminology and practical management logic for ${u.name}.`,
        sourceLabel: `Chapter ${u.unit_number}`,
      });
    }
  }

  if (storedQuestions.length === 0) {
    throw new LearningError(404, 'Not enough published syllabus units or questions to build a sample paper yet.');
  }

  const maxScore = storedQuestions.reduce((acc, q) => acc + q.marks, 0);
  const durationMinutes = Math.max(10, Math.min(120, Number(input.durationMinutes) || storedQuestions.length * 3));

  const { data: attempt, error } = await db
    .from('sample_paper_attempts')
    .insert({
      user_id: profile.id,
      subject_id: input.subjectId,
      exam_id: isUuid(input.examId) ? input.examId : null,
      title: `${subject.code} · Timed Sample Paper`,
      duration_minutes: durationMinutes,
      questions: storedQuestions,
      max_score: maxScore,
      status: 'in_progress',
    })
    .select('id, title, duration_minutes, max_score, started_at, status')
    .single();

  if (error || !attempt) throw new LearningError(500, 'Could not create timed sample paper.');

  // Strip answer keys cleanly before returning to client
  const sanitizedQuestions = storedQuestions.map((q) => ({
    id: q.id,
    topicId: q.topicId,
    topicTitle: q.topicTitle,
    questionType: q.questionType,
    marks: q.marks,
    prompt: q.prompt,
    options: q.options,
    sourceLabel: q.sourceLabel,
  }));

  return {
    attempt,
    questions: sanitizedQuestions,
    entitlement,
  };
}

export async function submitSamplePaper(
  db: SupabaseClient,
  profile: { id: string },
  attemptId: string,
  answers: Record<string, string | number>,
) {
  const { data: attempt } = await db
    .from('sample_paper_attempts')
    .select('*')
    .eq('id', attemptId)
    .eq('user_id', profile.id)
    .maybeSingle();

  if (!attempt) throw new LearningError(404, 'Sample paper attempt not found.');
  if (attempt.status === 'submitted') {
    return {
      attemptId: attempt.id,
      score: attempt.score,
      maxScore: attempt.max_score,
      topicBreakdown: attempt.topic_breakdown,
      idempotent: true,
    };
  }

  const questions = (attempt.questions ?? []) as StoredPaperQuestion[];
  let totalEarned = 0;
  const topicBuckets = new Map<
    string,
    { topicId: string | null; topicTitle: string; earned: number; possible: number }
  >();
  const questionResults: Array<{
    questionId: string;
    correct: boolean;
    earned: number;
    possible: number;
    explanation: string;
  }> = [];

  for (const q of questions) {
    const ans = answers[q.id];
    const graded = gradeSessionQuestion({
      question: {
        question_type: q.questionType,
        correctIndex: q.correctIndex,
        keywords: q.keywords,
        explanation: q.explanation,
      },
      studentAnswer: ans ?? '',
    });

    const earned = graded.correct ? q.marks : 0;
    totalEarned += earned;
    questionResults.push({
      questionId: q.id,
      correct: graded.correct,
      earned,
      possible: q.marks,
      explanation: q.explanation,
    });

    const key = q.topicId || q.topicTitle;
    const bucket = topicBuckets.get(key) ?? {
      topicId: q.topicId,
      topicTitle: q.topicTitle,
      earned: 0,
      possible: 0,
    };
    bucket.earned += earned;
    bucket.possible += q.marks;
    topicBuckets.set(key, bucket);

    if (!graded.correct) {
      try {
        await db.from('mistake_items').upsert(
          {
            user_id: profile.id,
            topic_id: isUuid(q.topicId) ? q.topicId : null,
            subject_id: attempt.subject_id,
            question_id: isUuid(q.id) ? q.id : null,
            source_kind: 'other',
            source_ref: `sample:${attemptId}:${q.id}`,
            source_reference: { attemptId, label: 'Timed Sample Paper' },
            original_question: q.prompt.slice(0, 800),
            incorrect_answer: String(ans ?? 'Skipped').slice(0, 200),
            misconception_summary: `Sample paper gap in ${q.topicTitle}`,
            correct_concept_summary: q.explanation.slice(0, 500),
            status: 'due',
            next_review_at: new Date().toISOString(),
          },
          { onConflict: 'user_id,source_kind,source_ref' },
        );
      } catch {
        // Non-fatal
      }
    }
  }

  const breakdown = [...topicBuckets.values()].map((b) => {
    const pct = b.possible > 0 ? Math.round((b.earned * 100) / b.possible) : 0;
    return {
      ...b,
      percent: pct,
      weak: pct < 70,
    };
  });

  // Update topic_mastery only for assessed topics
  for (const b of breakdown) {
    if (isUuid(b.topicId)) {
      await db.from('topic_mastery').upsert(
        {
          user_id: profile.id,
          topic_id: b.topicId,
          mastery_score: b.percent,
          mastery_level: b.percent >= 80 ? 'strong' : 'shaky',
          confidence: Math.min(1, b.percent / 100),
          last_assessed_at: new Date().toISOString(),
          evidence_metadata: { source: 'sample_paper', attemptId },
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,topic_id' },
      );
    }
  }

  await db
    .from('sample_paper_attempts')
    .update({
      answers,
      score: totalEarned,
      topic_breakdown: breakdown,
      status: 'submitted',
      submitted_at: new Date().toISOString(),
    })
    .eq('id', attempt.id)
    .eq('user_id', profile.id);

  await logActivity(db, {
    userId: profile.id,
    feature: 'guide_mode',
    action: 'sample_paper:submit',
    status: 'completed',
    summary: `Scored ${totalEarned}/${attempt.max_score} on sample paper`.slice(0, 120),
    metadata: { attemptId: attempt.id, subjectId: attempt.subject_id },
  });

  return {
    attemptId: attempt.id,
    score: totalEarned,
    maxScore: attempt.max_score,
    topicBreakdown: breakdown,
    results: questionResults,
    idempotent: false,
  };
}

export async function readLastPoints(
  db: SupabaseClient,
  studentId: string,
  subjectId: string,
) {
  const entitlement = await checkEntitlement(db, studentId, 'last_points');
  if (!entitlement.allowed) {
    throw new LearningError(403, entitlement.message || 'Last-minute points are unavailable.');
  }

  const [subjectRes, itemsRes, topicsRes, mistakesRes] = await Promise.all([
    db.from('subjects').select('id, code, name').eq('id', subjectId).maybeSingle(),
    db
      .from('guide_content_items')
      .select('id, title, content, item_kind, source_references')
      .eq('subject_id', subjectId)
      .eq('status', 'approved')
      .in('item_kind', ['one_liner', 'lesson_chunk'])
      .limit(20),
    db
      .from('topics')
      .select('id, name, description, exam_weightage, admin_pin')
      .eq('subject_id', subjectId)
      .in('status', ['approved', 'published'])
      .order('exam_weightage', { ascending: false })
      .limit(12),
    db
      .from('mistake_items')
      .select('id, misconception_summary, correct_concept_summary')
      .eq('user_id', studentId)
      .eq('subject_id', subjectId)
      .in('status', ['due', 'scheduled'])
      .order('created_at', { ascending: false })
      .limit(8),
  ]);

  return {
    subject: subjectRes.data ?? null,
    oneLiners: itemsRes.data ?? [],
    highWeightageTopics: topicsRes.data ?? [],
    personalTraps: mistakesRes.data ?? [],
  };
}

export async function readLastNightPlan(
  db: SupabaseClient,
  profile: { id: string; semester: number },
  subjectId: string,
) {
  const todayIst = istDateKey();
  const [graph, examRes, mistakesRes, rescueKit] = await Promise.all([
    readApprovedSubjectGraph(db, subjectId, profile.id),
    db
      .from('exam_events')
      .select('id, name, start_date, exam_type')
      .eq('status', 'published')
      .eq('active', true)
      .gte('start_date', todayIst)
      .order('start_date', { ascending: true })
      .limit(6),
    db
      .from('mistake_items')
      .select('id, misconception_summary, correct_concept_summary')
      .eq('user_id', profile.id)
      .eq('subject_id', subjectId)
      .in('status', ['due', 'scheduled'])
      .limit(5),
    readRescueKitWindowState(db),
  ]);

  const exam =
    (examRes.data ?? []).find((e) => !('semester' in e)) ?? (examRes.data ?? [])[0] ?? null;
  const daysLeft = exam ? daysUntilIstDate(exam.start_date) : null;

  const focusTopics = [...graph.topics]
    .map((t) => {
      const m = graph.masteryByTopic.get(t.id);
      const score = Number(m?.mastery_score ?? 0);
      const priority = (t.admin_pin ? 100 : 0) + Number(t.exam_weightage || 1) * 2 - score;
      return { id: t.id, name: t.name, score, examWeightage: t.exam_weightage, priority };
    })
    .sort((a, b) => b.priority - a.priority)
    .slice(0, 4);

  return {
    exam: exam ? { ...exam, daysRemaining: daysLeft } : null,
    focusTopics,
    mistakesToClear: mistakesRes.data ?? [],
    rescueKitAvailable: Boolean(rescueKit?.available),
    calmGuidance:
      'Focus cleanly for 60–90 minutes on your top high-weightage topics above, review your saved mistake traps, then get full sleep before the paper.',
  };
}

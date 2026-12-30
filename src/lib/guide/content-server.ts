import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { sha256 } from '@/lib/hub/server';
import { aiOperation, getStudentAIAvailability } from '@/lib/ai/gateway';
import { budgetedOpenAI } from '@/lib/ai/budgeted-openai';
import { openAIModels, openAIRequest, openAITaskLimits } from '@/lib/ai/openai-responses.mjs';
import { logActivity } from '@/lib/learning/activity-log';
import { LearningError, rateLimit, type StudentContext } from '@/lib/learning/server';
import { rescuePortalStatus } from '@/lib/rescue/availability.mjs';
import { checkEntitlement, consumeEntitlement } from './entitlements-server';
import { formatSourceCitation } from './explain.mjs';
import { mergeLikelyExamQuestions } from './exam-questions.mjs';
import { computeMasteryUpdate } from './quiz-handoff.mjs';
import { runStudentReplan } from './plans-server';

async function loadApprovedTopic(db: SupabaseClient, topicId: string) {
  const { data: topic, error } = await db
    .from('topics')
    .select('id, subject_id, unit_id, name, description, importance, exam_weightage, status')
    .eq('id', topicId)
    .in('status', ['approved', 'published'])
    .maybeSingle();
  if (error) throw error;
  if (!topic) throw new LearningError(404, 'Approved topic not found.');

  const { data: subject } = await db
    .from('subjects')
    .select('id, name, code, slug')
    .eq('id', topic.subject_id)
    .maybeSingle();

  return { topic, subject };
}

async function gatherTopicPassages(db: SupabaseClient, topicId: string, subjectId: string, unitId: string | null) {
  const { data: links } = await db
    .from('topic_resources')
    .select('resource_id, page_start, page_end')
    .eq('topic_id', topicId)
    .limit(8);

  const linkedIds = (links ?? []).map((l) => l.resource_id);
  let resourcesQuery = db
    .from('resources')
    .select('id, title, active_version_id, subject_id, unit_id, status, preview_enabled, is_ai_enabled')
    .eq('subject_id', subjectId)
    .eq('status', 'published')
    .eq('is_ai_enabled', true);

  if (linkedIds.length > 0) {
    resourcesQuery = resourcesQuery.in('id', linkedIds);
  } else if (unitId) {
    resourcesQuery = resourcesQuery.eq('unit_id', unitId);
  }

  const { data: resources } = await resourcesQuery.limit(6);
  const validResources = (resources ?? []).filter((r) => r.active_version_id);
  if (!validResources.length) return { passages: [], refs: [] };

  const versionIds = validResources.map((r) => r.active_version_id as string);
  const byId = new Map(validResources.map((r) => [r.id, r]));

  const { data: chunks } = await db
    .from('document_chunks')
    .select('resource_id, page_number, content')
    .in('version_id', versionIds)
    .order('page_number', { ascending: true })
    .limit(18);

  const passages: string[] = [];
  const refs: Array<{ resource_id: string; title: string; page: number | null; citation: string }> = [];
  const seenRef = new Set<string>();

  for (const chunk of chunks ?? []) {
    const res = byId.get(chunk.resource_id);
    const text = String(chunk.content || '').trim();
    if (!res || text.length < 30) continue;
    passages.push(`[${res.title} · page ${chunk.page_number}]\n${text.slice(0, 900)}`);
    const refKey = `${res.id}:${chunk.page_number}`;
    if (!seenRef.has(refKey)) {
      seenRef.add(refKey);
      refs.push({
        resource_id: res.id,
        title: res.title,
        page: Number(chunk.page_number) || null,
        citation: formatSourceCitation({ title: res.title, page: Number(chunk.page_number) || null }),
      });
    }
  }

  return { passages: passages.slice(0, 10), refs: refs.slice(0, 8) };
}

export async function getTopicConceptNotes(context: StudentContext, topicId: string) {
  const { topic, subject } = await loadApprovedTopic(context.db, topicId);
  const [noteRes, entitlement] = await Promise.all([
    context.db
      .from('topic_concept_notes')
      .select('id, topic_id, title, content, source_references, version, approved_at, updated_at')
      .eq('topic_id', topicId)
      .eq('status', 'approved')
      .maybeSingle(),
    checkEntitlement(context.db, context.profile.id, 'concept_notes'),
  ]);
  if (noteRes.error) throw noteRes.error;

  return {
    topic: {
      id: topic.id,
      name: topic.name,
      description: topic.description,
      subjectName: subject?.name ?? 'Subject',
      subjectSlug: subject?.slug ?? '',
      chapterId: topic.unit_id,
    },
    note: noteRes.data
      ? {
          id: noteRes.data.id,
          title: noteRes.data.title || topic.name,
          content: noteRes.data.content,
          sourceReferences: Array.isArray(noteRes.data.source_references)
            ? noteRes.data.source_references
            : [],
          version: noteRes.data.version,
          approvedAt: noteRes.data.approved_at,
          status: 'approved' as const,
        }
      : null,
    entitlement,
  };
}

export async function generateTopicConceptNotesDraft(
  context: StudentContext,
  topicId: string,
  requestId: string,
  signal: AbortSignal,
) {
  const { topic, subject } = await loadApprovedTopic(context.db, topicId);
  const existing = await getTopicConceptNotes(context, topicId);
  if (existing.note) {
    return { ...existing, generated: false };
  }

  if (!existing.entitlement.allowed) {
    throw new LearningError(
      403,
      existing.entitlement.reason || 'Upgrade to LOCKD+ or use a free trial credit to draft Concept Notes.',
      'SUBSCRIPTION_REQUIRED',
    );
  }

  const aiState = await getStudentAIAvailability(context.db, context.profile.id);
  if (!aiState.enabled) {
    throw new LearningError(503, aiState.message || 'AI generation is temporarily paused.', 'AI_DISABLED');
  }

  await rateLimit(context.db, `guide-concept-notes:${context.profile.id}`, 12, 3600);
  const { passages, refs } = await gatherTopicPassages(
    context.db,
    topicId,
    topic.subject_id,
    topic.unit_id,
  );

  if (!passages.length) {
    throw new LearningError(
      422,
      'No readable approved course materials are linked to this topic yet.',
    );
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new LearningError(503, 'AI provider is not configured.', 'AI_NOT_CONFIGURED');

  const operation = aiOperation(context.db, context.profile.id, 'study', requestId);
  try {
    const client = budgetedOpenAI({ db: context.db, studentId: context.profile.id, task: 'study-pack' });
    const [maxOutput] = openAITaskLimits('study-pack', openAIModels[0]);
    const prompt = [
      `Create complete, detailed BBA revision Concept Notes for "${topic.name}" (${subject?.name ?? 'TAPMI BBA'}).`,
      `Use ONLY the provided course excerpts. Include:`,
      `1. Core Definition & Key Terms`,
      `2. Step-by-step Concept Breakdown`,
      `3. Grounded Application / Example from the notes`,
      `4. Citations referencing the exact slide/page numbers provided.`,
      `4b. Common mix-ups, exam traps and a model exam answer, where the excerpts support them`,
      `Explain every idea fully in simple words: what it means, why it is so, and what it looks like in practice. There is no word limit, and a one-line bullet is not an explanation. Do not invent external facts.`,
      ``,
      `Sources:\n${passages.join('\n\n')}`,
    ].join('\n');

    const response = await client.responses.create(
      {
        ...openAIRequest({
          model: openAIModels[0],
          prompt,
          schema: null,
          maxOutput: Math.min(maxOutput, 9000),
          effort: 'low',
        }),
        text: { format: { type: 'text' } },
      } as Parameters<typeof client.responses.create>[0],
      { signal: AbortSignal.any([signal, AbortSignal.timeout(50000)]) },
    );

    const content = String((response as { output_text?: string }).output_text ?? '').trim();
    if (!content) throw new LearningError(502, 'Empty concept notes returned.', 'AI_EMPTY_RESPONSE');

    await operation.complete();

    const consumed = await consumeEntitlement(context.db, context.profile.id, 'concept_notes', requestId);
    const sourceHash = sha256(`${topicId}:${refs.map((r) => r.citation).join('|')}`);

    const { data: draft } = await context.db
      .from('topic_concept_notes')
      .insert({
        topic_id: topicId,
        title: `${topic.name} — Revision Notes`,
        content,
        source_references: refs,
        source_hash: sourceHash,
        status: 'draft',
        created_by: context.profile.id,
        version: 1,
      })
      .select('id, title, content, source_references, version, status')
      .maybeSingle();

    await logActivity(context.db, {
      userId: context.profile.id,
      feature: 'guide_mode',
      action: 'guide:concept_notes_draft',
      status: 'completed',
      summary: `Drafted concept notes: ${topic.name}`.slice(0, 120),
      correlationId: `guide:concept_notes:${requestId}`,
      metadata: { topicId },
    });

    return {
      topic: existing.topic,
      note: draft
        ? {
            id: draft.id,
            title: draft.title,
            content: draft.content,
            sourceReferences: draft.source_references,
            version: draft.version,
            approvedAt: null,
            status: 'draft' as const,
          }
        : null,
      entitlement: consumed,
      generated: true,
    };
  } catch (err) {
    await context.db.from('guide_generation_jobs').insert({
      job_type: 'concept_note',
      target_key: topicId,
      user_id: context.profile.id,
      status: 'failed',
      attempts: 1,
      error_message: err instanceof Error ? err.message.slice(0, 300) : 'Concept notes failed',
      payload: { topicId },
    });
    throw err;
  }
}

export async function getTopicExamQuestions(context: StudentContext, topicId: string) {
  const { topic, subject } = await loadApprovedTopic(context.db, topicId);

  const [bankRes, suggestionsRes, entitlement] = await Promise.all([
    context.db
      .from('battle_bank')
      .select('id, question, difficulty, source')
      .eq('subject_id', topic.subject_id)
      .eq('status', 'approved')
      .or(topic.unit_id ? `topic_id.eq.${topicId},chapter_id.eq.${topic.unit_id}` : `topic_id.eq.${topicId}`)
      .limit(10),
    context.db
      .from('topic_exam_question_suggestions')
      .select('*')
      .eq('topic_id', topicId)
      .eq('status', 'approved')
      .order('updated_at', { ascending: false })
      .limit(12),
    checkEntitlement(context.db, context.profile.id, 'likely_questions'),
  ]);

  if (bankRes.error) throw bankRes.error;
  if (suggestionsRes.error) throw suggestionsRes.error;

  const questions = (mergeLikelyExamQuestions as (args: {
    approvedBank: unknown[];
    suggestions: unknown[];
    limit: number;
  }) => unknown[])({
    approvedBank: bankRes.data ?? [],
    suggestions: suggestionsRes.data ?? [],
    limit: 12,
  });

  return {
    topic: {
      id: topic.id,
      name: topic.name,
      importance: topic.importance,
      examWeightage: topic.exam_weightage,
      subjectId: topic.subject_id,
      subjectSlug: subject?.slug ?? '',
      chapterId: topic.unit_id,
    },
    questions,
    entitlement,
  };
}

export async function generateTopicExamQuestionsDraft(
  context: StudentContext,
  topicId: string,
  requestId: string,
  signal: AbortSignal,
) {
  const { topic, subject } = await loadApprovedTopic(context.db, topicId);
  const entitlement = await checkEntitlement(context.db, context.profile.id, 'likely_questions');

  if (!entitlement.allowed) {
    throw new LearningError(
      403,
      entitlement.reason || 'Upgrade to LOCKD+ or use a free trial credit to draft likely exam questions.',
      'SUBSCRIPTION_REQUIRED',
    );
  }

  const aiState = await getStudentAIAvailability(context.db, context.profile.id);
  if (!aiState.enabled) {
    throw new LearningError(503, aiState.message || 'AI generation is paused.', 'AI_DISABLED');
  }

  await rateLimit(context.db, `guide-exam-q:${context.profile.id}`, 10, 3600);
  const { passages, refs } = await gatherTopicPassages(
    context.db,
    topicId,
    topic.subject_id,
    topic.unit_id,
  );
  if (!passages.length) {
    throw new LearningError(422, 'No readable course material is linked to this topic yet.');
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new LearningError(503, 'AI provider is not configured.', 'AI_NOT_CONFIGURED');

  const operation = aiOperation(context.db, context.profile.id, 'admin', requestId);
  try {
    const client = budgetedOpenAI({ db: context.db, studentId: context.profile.id, task: 'admin-questions' });
    const [maxOutput] = openAITaskLimits('admin-questions', openAIModels[0]);
    const schema = {
      type: 'object',
      properties: {
        questions: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              question_text: { type: 'string' },
              suggested_marks: { type: 'number' },
              expected_length: { type: 'string' },
              difficulty: { type: 'string' },
              relevance_reason: { type: 'string' },
            },
          },
        },
      },
    };

    const prompt = [
      `Draft 3 grounded BBA exam practice questions for "${topic.name}" (${subject?.name ?? ''}).`,
      `Topic importance: ${topic.importance}/5, syllabus weightage: ${topic.exam_weightage}%.`,
      `Never claim a question was hinted by a professor or guaranteed on an exam.`,
      `expected_length must be one of: short, medium, long. difficulty must be: easy, medium, hard.`,
      `Ground every question strictly in:\n${passages.join('\n\n')}`,
    ].join('\n');

    const response = await client.responses.create(
      openAIRequest({
        model: openAIModels[0],
        prompt,
        schema,
        maxOutput: Math.min(maxOutput, 1600),
        effort: 'low',
      }) as Parameters<typeof client.responses.create>[0],
      { signal: AbortSignal.any([signal, AbortSignal.timeout(45000)]) },
    );

    const parsed = JSON.parse(String((response as { output_text?: string }).output_text ?? '{}')) as {
      questions?: Array<{
        question_text?: string;
        suggested_marks?: number;
        expected_length?: string;
        difficulty?: string;
        relevance_reason?: string;
      }>;
    };

    const items = (parsed.questions ?? []).filter((q) => q.question_text?.trim()).slice(0, 3);
    if (!items.length) throw new LearningError(502, 'No valid questions generated.', 'AI_EMPTY_RESPONSE');

    await operation.complete();

    const consumed = await consumeEntitlement(context.db, context.profile.id, 'likely_questions', requestId);

    const rows = items.map((q) => ({
      topic_id: topicId,
      question_text: q.question_text!.trim(),
      suggested_marks: Number.isInteger(q.suggested_marks) ? Math.min(20, Math.max(2, q.suggested_marks!)) : 5,
      expected_length: ['short', 'medium', 'long'].includes(q.expected_length ?? '')
        ? q.expected_length!
        : 'medium',
      difficulty: ['easy', 'medium', 'hard'].includes(q.difficulty ?? '') ? q.difficulty! : 'medium',
      source_kind: 'ai_draft',
      source_references: refs,
      relevance_reason:
        q.relevance_reason?.trim() || `Based on syllabus weightage (${topic.exam_weightage}%) and linked notes.`,
      professor_hinted: false,
      status: 'draft',
      created_by: context.profile.id,
    }));

    const { data: inserted } = await context.db
      .from('topic_exam_question_suggestions')
      .insert(rows)
      .select('*');

    await logActivity(context.db, {
      userId: context.profile.id,
      feature: 'guide_mode',
      action: 'guide:exam_questions_draft',
      status: 'completed',
      summary: `Drafted ${rows.length} exam questions: ${topic.name}`.slice(0, 120),
      correlationId: `guide:exam_questions:${requestId}`,
      metadata: { topicId, count: rows.length },
    });

    return {
      drafts: (mergeLikelyExamQuestions as (args: {
        approvedBank: unknown[];
        suggestions: unknown[];
      }) => unknown[])({ approvedBank: [], suggestions: inserted ?? [] }),
      entitlement: consumed,
    };
  } catch (err) {
    await context.db.from('guide_generation_jobs').insert({
      job_type: 'exam_questions',
      target_key: topicId,
      user_id: context.profile.id,
      status: 'failed',
      attempts: 1,
      error_message: err instanceof Error ? err.message.slice(0, 300) : 'Exam questions failed',
      payload: { topicId },
    });
    throw err;
  }
}

export async function recordQuizOrBattleMasteryFeedback(
  db: SupabaseClient,
  {
    userId,
    sourceKind,
    sourceRef,
    subjectId,
    chapterIds,
    score,
    total,
  }: {
    userId: string;
    sourceKind: 'quiz_arena' | 'battle_arena' | 'guide_quiz';
    sourceRef: string;
    subjectId: string | null;
    chapterIds: string[];
    score: number;
    total: number;
  },
) {
  if (!total || total <= 0 || !chapterIds.length) return { recorded: false, replanned: false };

  // Cheap early exit for repeats. The claim below is what guarantees once per (user_id, source_kind, source_ref).
  const { data: existingEvent } = await db
    .from('quiz_mastery_events')
    .select('id')
    .eq('user_id', userId)
    .eq('source_kind', sourceKind)
    .eq('source_ref', sourceRef)
    .maybeSingle();

  if (existingEvent) return { recorded: false, replanned: false };

  const { data: topics, error: topicsError } = await db
    .from('topics')
    .select('id, subject_id, unit_id')
    .in('unit_id', chapterIds)
    .in('status', ['approved', 'published']);
  if (topicsError) throw topicsError;

  const topicIds = (topics ?? []).map((t) => t.id);
  const resolvedSubjectId = subjectId ?? topics?.[0]?.subject_id ?? null;

  const { data: existingMastery, error: masteryError } = topicIds.length
    ? await db
        .from('topic_mastery')
        .select('topic_id, mastery_score')
        .eq('user_id', userId)
        .in('topic_id', topicIds)
    : { data: [], error: null };
  if (masteryError) throw masteryError;

  const prevMap = new Map(
    (existingMastery ?? []).map((m) => [m.topic_id, Number(m.mastery_score ?? 0)]),
  );

  let needsReplan = false;
  const weakTopicIds: string[] = [];
  const upserts = topicIds.map((topicId) => {
    const update = computeMasteryUpdate({
      previousScore: prevMap.get(topicId) ?? 0,
      correctCount: score,
      totalCount: total,
    });
    if (update.needsRevision) {
      needsReplan = true;
      weakTopicIds.push(topicId);
    }
    return {
      user_id: userId,
      topic_id: topicId,
      mastery_score: update.nextScore,
      confidence: update.status === 'strong' ? 0.85 : update.status === 'shaky' ? 0.55 : 0.3,
      last_assessed_at: new Date().toISOString(),
      evidence_metadata: {
        source_kind: sourceKind,
        source_ref: sourceRef,
        session_pct: update.sessionPct,
      },
    };
  });

  // Claim the event before touching mastery, so two finishes at the same moment cannot both apply it.
  const { data: claimed, error: claimError } = await db
    .from('quiz_mastery_events')
    .upsert(
      {
        user_id: userId,
        source_kind: sourceKind,
        source_ref: sourceRef,
        subject_id: resolvedSubjectId,
        score,
        total,
        weak_topic_ids: weakTopicIds,
        replanned: false,
      },
      { onConflict: 'user_id,source_kind,source_ref', ignoreDuplicates: true },
    )
    .select('id')
    .maybeSingle();
  if (claimError) throw claimError;
  if (!claimed) return { recorded: false, replanned: false };

  if (upserts.length) {
    const { error: upsertError } = await db
      .from('topic_mastery')
      .upsert(upserts, { onConflict: 'user_id,topic_id' });
    if (upsertError) {
      // Give the claim back so a repeated finish can still record it.
      await db.from('quiz_mastery_events').delete().eq('id', claimed.id);
      throw upsertError;
    }
  }

  let replanned = false;
  if (needsReplan && resolvedSubjectId) {
    try {
      const { data: prof } = await db
        .from('profiles')
        .select('semester')
        .eq('id', userId)
        .maybeSingle();
      await runStudentReplan(db, userId, resolvedSubjectId, Number(prof?.semester ?? 1), {
        force: true,
      });
      replanned = true;
    } catch {
      replanned = false;
    }
  }

  if (replanned) {
    await db.from('quiz_mastery_events').update({ replanned }).eq('id', claimed.id);
  }

  return { recorded: true, replanned, weakTopicIds };
}

export async function readRescueKitWindowState(db: SupabaseClient) {
  try {
    const [settingsRes, subjectsRes] = await Promise.all([
      db.from('rescue_settings').select('*').limit(1).maybeSingle(),
      db.from('rescue_subjects').select('enabled, published, opens_at, closes_at'),
    ]);
    if (settingsRes.error || !settingsRes.data) {
      return { status: 'Closed', available: false, opensAt: null, closesAt: null };
    }
    const status = rescuePortalStatus(settingsRes.data, subjectsRes.data ?? []);
    return {
      status,
      available: status === 'Open' || status === 'Scheduled',
      isOpen: status === 'Open',
      opensAt: settingsRes.data.opens_at ?? null,
      closesAt: settingsRes.data.closes_at ?? null,
    };
  } catch {
    return { status: 'Closed', available: false, opensAt: null, closesAt: null };
  }
}

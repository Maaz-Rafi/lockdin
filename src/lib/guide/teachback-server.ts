import 'server-only';
import { boardNotes } from '@/lib/tutor/board-notes';
import { SHORT_VOICE } from './lockie-voice.mjs';
import type { SupabaseClient } from '@supabase/supabase-js';
import { aiOperation, getStudentAIAvailability } from '@/lib/ai/gateway';
import { budgetedOpenAI } from '@/lib/ai/budgeted-openai';
import { openAIModels, openAIRequest, openAITaskLimits } from '@/lib/ai/openai-responses.mjs';
import { logActivity } from '@/lib/learning/activity-log';
import { LearningError, rateLimit, type StudentContext } from '@/lib/learning/server';
import { formatSourceCitation } from './explain.mjs';
import {
  computeTeachBackMastery,
  MAX_TEACHBACK_STUDENT_TURNS,
  sanitizeTeachBackTurnSummary,
  TEACHBACK_OPENING_PROMPT,
} from './teachback.mjs';

async function loadTopicAndSources(db: SupabaseClient, topicId: string) {
  const { data: topic, error } = await db
    .from('topics')
    .select('id, subject_id, unit_id, name, description, status')
    .eq('id', topicId)
    .in('status', ['approved', 'published'])
    .maybeSingle();
  if (error) throw error;
  if (!topic) throw new LearningError(404, 'Approved topic not found.');

  const { data: links } = await db
    .from('topic_resources')
    .select('resource_id')
    .eq('topic_id', topicId)
    .limit(6);

  const linkedIds = (links ?? []).map((l) => l.resource_id);
  let resQuery = db
    .from('resources')
    .select('id, title, active_version_id')
    .eq('subject_id', topic.subject_id)
    .eq('status', 'published')
    .eq('is_ai_enabled', true);
  if (linkedIds.length) resQuery = resQuery.in('id', linkedIds);
  else if (topic.unit_id) resQuery = resQuery.eq('unit_id', topic.unit_id);

  const { data: resources } = await resQuery.limit(5);
  const valid = (resources ?? []).filter((r) => r.active_version_id);
  const versionIds = valid.map((r) => r.active_version_id as string);
  const byId = new Map(valid.map((r) => [r.id, r]));

  const { data: chunks } = versionIds.length
    ? await db
        .from('document_chunks')
        .select('resource_id, page_number, content')
        .in('version_id', versionIds)
        .order('page_number', { ascending: true })
        .limit(12)
    : { data: [] };

  const passages: string[] = [];
  const refs: Array<{ resource_id: string; title: string; page: number | null; citation: string }> = [];
  const seen = new Set<string>();

  for (const c of chunks ?? []) {
    const r = byId.get(c.resource_id);
    const txt = String(c.content || '').trim();
    if (!r || txt.length < 30) continue;
    passages.push(`[${r.title} · p.${c.page_number}] ${txt.slice(0, 750)}`);
    const k = `${r.id}:${c.page_number}`;
    if (!seen.has(k)) {
      seen.add(k);
      refs.push({
        resource_id: r.id,
        title: r.title,
        page: Number(c.page_number) || null,
        citation: formatSourceCitation({ title: r.title, page: Number(c.page_number) || null }),
      });
    }
  }

  // What Lockie taught on the whiteboard is what the student is most likely to teach back.
  const board = topic.unit_id ? await boardNotes(db, { units: [topic.unit_id] }, topic.name, 2500) : [];
  return { topic, passages: [...board, ...passages.slice(0, 8)], refs: refs.slice(0, 6) };
}

export async function startTeachBackSession(context: StudentContext, topicId: string) {
  const { topic, refs } = await loadTopicAndSources(context.db, topicId);
  const { data: mastery } = await context.db
    .from('topic_mastery')
    .select('mastery_score')
    .eq('user_id', context.profile.id)
    .eq('topic_id', topicId)
    .maybeSingle();

  const previousMastery = Number(mastery?.mastery_score ?? 0);
  const { data: session, error } = await context.db
    .from('teachback_sessions')
    .insert({
      user_id: context.profile.id,
      topic_id: topicId,
      status: 'active',
      previous_mastery: previousMastery,
      source_references: refs,
    })
    .select('*')
    .single();
  if (error || !session) throw error || new Error('Could not start teach-back session.');

  const opening = `${TEACHBACK_OPENING_PROMPT} Explain "${topic.name}" in your own words.`;
  const { data: turn } = await context.db
    .from('teachback_turns')
    .insert({
      session_id: session.id,
      user_id: context.profile.id,
      speaker: 'lockie',
      message_content: opening,
      safe_summary: `Started teach-back: ${topic.name}`.slice(0, 120),
      turn_index: 0,
      source_references: refs,
    })
    .select('*')
    .single();

  await logActivity(context.db, {
    userId: context.profile.id,
    feature: 'guide_mode',
    action: 'guide:teachback_start',
    status: 'completed',
    summary: `Started Teach-Back: ${topic.name}`.slice(0, 120),
    metadata: { topicId, sessionId: session.id },
  });

  return { session, topic, turns: turn ? [turn] : [] };
}

export async function getTeachBackSession(context: StudentContext, sessionId: string) {
  const { data: session, error } = await context.db
    .from('teachback_sessions')
    .select('*')
    .eq('id', sessionId)
    .eq('user_id', context.profile.id)
    .maybeSingle();
  if (error) throw error;
  if (!session) throw new LearningError(404, 'Teach-back session not found.');

  const [{ data: turns }, { data: topic }] = await Promise.all([
    context.db
      .from('teachback_turns')
      .select('*')
      .eq('session_id', sessionId)
      .eq('user_id', context.profile.id)
      .order('turn_index', { ascending: true }),
    context.db
      .from('topics')
      .select('id, name, description, subject_id, unit_id')
      .eq('id', session.topic_id)
      .maybeSingle(),
  ]);

  return { session, topic, turns: turns ?? [] };
}

export async function respondTeachBackTurn(
  context: StudentContext,
  sessionId: string,
  answerText: string,
  requestId: string,
  signal: AbortSignal,
) {
  const trimmed = answerText.trim();
  if (!trimmed || trimmed.length > 4000) {
    throw new LearningError(400, 'Write a short explanation (1–4000 characters).');
  }

  const { session, turns } = await getTeachBackSession(context, sessionId);
  if (session.status !== 'active') {
    throw new LearningError(409, 'This teach-back session is already finished.');
  }

  // Idempotency check
  const existingTurn = turns.find((t) => t.request_id === requestId);
  if (existingTurn) {
    return getTeachBackSession(context, sessionId);
  }

  const studentTurnCount = turns.filter((t) => t.speaker === 'student').length;
  if (studentTurnCount >= MAX_TEACHBACK_STUDENT_TURNS) {
    throw new LearningError(400, 'Ready for final feedback. Click Finish & get feedback.');
  }

  const aiState = await getStudentAIAvailability(context.db, context.profile.id);
  if (!aiState.enabled) {
    throw new LearningError(503, aiState.message || 'AI tutor is currently paused.', 'AI_DISABLED');
  }

  await rateLimit(context.db, `teachback-turn:${context.profile.id}`, 30, 3600);

  const { topic, passages, refs } = await loadTopicAndSources(context.db, session.topic_id);
  const nextIndex = turns.length;

  await context.db.from('teachback_turns').insert({
    session_id: sessionId,
    user_id: context.profile.id,
    speaker: 'student',
    message_content: trimmed,
    safe_summary: sanitizeTeachBackTurnSummary(`Turn ${studentTurnCount + 1}`),
    turn_index: nextIndex,
    request_id: requestId,
  });

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new LearningError(503, 'AI provider is not configured.', 'AI_NOT_CONFIGURED');

  const operation = aiOperation(context.db, context.profile.id, 'study', requestId);
  const client = budgetedOpenAI({ db: context.db, studentId: context.profile.id, task: 'study-basic' });
  const [maxOutput] = openAITaskLimits('study-basic', openAIModels[0]);

  const schema = {
    type: 'object',
    properties: {
      reply: { type: 'string' },
      followup_question: { type: 'string' },
      ready_to_complete: { type: 'boolean' },
    },
  };

  const historyText = turns
    .map((t) => `${t.speaker === 'lockie' ? 'Lockie' : 'Student'}: ${t.message_content}`)
    .join('\n');

  const prompt = [
    `You are Lockie acting as a friendly, slightly confused BBA student learning "${topic.name}" from the user.`,
    SHORT_VOICE,
    `Rules:`,
    `- Acknowledge what the student explained accurately according to the approved notes.`,
    `- Never shame or grade their intelligence or English style; simple English is great.`,
    `- If something they said is wrong or incomplete, explain the right idea fully and kindly: what it is, why it is so, and a small everyday example. No word limit.`,
    `- Ask AT MOST ONE helpful follow-up question about a missing or unclear point.`,
    `- If studentTurnCount + 1 >= ${MAX_TEACHBACK_STUDENT_TURNS}, set ready_to_complete = true and keep followup_question empty.`,
    ``,
    `Approved Course Notes:\n${passages.join('\n\n') || topic.description || topic.name}`,
    `\nConversation so far:\n${historyText}\nStudent: ${trimmed}`,
  ].join('\n');

  const response = await client.responses.create(
    openAIRequest({
      model: openAIModels[0],
      prompt,
      schema,
      maxOutput: Math.min(maxOutput, 4000),
      effort: 'low',
    }) as Parameters<typeof client.responses.create>[0],
    { signal: AbortSignal.any([signal, AbortSignal.timeout(60000)]) },
  );

  await operation.complete();
  const parsed = JSON.parse(String((response as { output_text?: string }).output_text ?? '{}')) as {
    reply?: string;
    followup_question?: string;
    ready_to_complete?: boolean;
  };

  const lockieMsg = [parsed.reply?.trim(), parsed.followup_question?.trim()]
    .filter(Boolean)
    .join('\n\n') || 'Got it! Want to wrap up and see your feedback?';

  await context.db.from('teachback_turns').insert({
    session_id: sessionId,
    user_id: context.profile.id,
    speaker: 'lockie',
    message_content: lockieMsg,
    safe_summary: `Lockie follow-up on ${topic.name}`.slice(0, 120),
    turn_index: nextIndex + 1,
    source_references: refs,
  });

  await logActivity(context.db, {
    userId: context.profile.id,
    feature: 'guide_mode',
    action: 'guide:teachback_turn',
    status: 'completed',
    summary: `Teach-Back turn ${studentTurnCount + 1}: ${topic.name}`.slice(0, 120),
    correlationId: `guide:teachback_turn:${requestId}`,
    metadata: { sessionId, topicId: topic.id },
  });

  return {
    ...(await getTeachBackSession(context, sessionId)),
    readyToComplete: Boolean(parsed.ready_to_complete) || studentTurnCount + 1 >= MAX_TEACHBACK_STUDENT_TURNS,
  };
}

export async function completeTeachBackSession(
  context: StudentContext,
  sessionId: string,
  requestId: string,
  signal: AbortSignal,
) {
  const { session, turns } = await getTeachBackSession(context, sessionId);
  if (session.status === 'completed' && session.assessment_summary) {
    return { session, alreadyCompleted: true };
  }

  const studentTurns = turns.filter((t) => t.speaker === 'student');
  if (!studentTurns.length) {
    throw new LearningError(400, 'Explain the topic in at least one turn before completing.');
  }

  const aiState = await getStudentAIAvailability(context.db, context.profile.id);
  if (!aiState.enabled) {
    throw new LearningError(503, aiState.message || 'AI evaluation is paused.', 'AI_DISABLED');
  }

  const { topic, passages, refs } = await loadTopicAndSources(context.db, session.topic_id);
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new LearningError(503, 'AI provider is not configured.', 'AI_NOT_CONFIGURED');

  const operation = aiOperation(context.db, context.profile.id, 'evaluation', requestId);
  const client = budgetedOpenAI({ db: context.db, studentId: context.profile.id, task: 'study-basic' });
  const [maxOutput] = openAITaskLimits('study-basic', openAIModels[0]);

  const schema = {
    type: 'object',
    properties: {
      coreConceptUnderstood: { type: 'boolean' },
      terminologyUsedCorrectly: { type: 'boolean' },
      logicallyStructured: { type: 'boolean' },
      applicationIncluded: { type: 'boolean' },
      whatUnderstoodWell: { type: 'string' },
      whatNeedsImprovement: { type: 'string' },
      missingPoint: { type: 'string' },
      modelAnswer: { type: 'string' },
      recommendedNextAction: { type: 'string' },
    },
  };

  const studentTranscript = studentTurns.map((t, i) => `Turn ${i + 1}: ${t.message_content}`).join('\n');
  const prompt = [
    `Assess a student's Teach-Back explanation of "${topic.name}" strictly against the approved notes.`,
    `Be kind, clear, and encouraging. Simple English is valid if conceptually accurate.`,
    `Write every text field in full detail: whatUnderstoodWell and whatNeedsImprovement name the exact ideas and explain why, missingPoint explains the missing idea from zero with a small example, modelAnswer is a complete exam answer, recommendedNextAction says what to do and how.`,
    `Never mark coreConceptUnderstood = true unless supported by the student's actual explanation and the sources.`,
    ``,
    `Approved Notes:\n${passages.join('\n\n') || topic.description || topic.name}`,
    `\nStudent Explanation:\n${studentTranscript}`,
  ].join('\n');

  const response = await client.responses.create(
    openAIRequest({
      model: openAIModels[0],
      prompt,
      schema,
      maxOutput: Math.min(maxOutput, 5000),
      effort: 'low',
    }) as Parameters<typeof client.responses.create>[0],
    { signal: AbortSignal.any([signal, AbortSignal.timeout(75000)]) },
  );

  await operation.complete();
  const rubric = JSON.parse(String((response as { output_text?: string }).output_text ?? '{}')) as {
    coreConceptUnderstood?: boolean;
    terminologyUsedCorrectly?: boolean;
    logicallyStructured?: boolean;
    applicationIncluded?: boolean;
    whatUnderstoodWell?: string;
    whatNeedsImprovement?: string;
    missingPoint?: string;
    modelAnswer?: string;
    recommendedNextAction?: string;
  };

  const masteryUpdate = computeTeachBackMastery({
    previousMastery: Number(session.previous_mastery ?? 0),
    rubric,
  });

  const assessmentSummary = {
    ...rubric,
    ...masteryUpdate,
    sourceReferences: refs,
  };

  const { data: updatedSession } = await context.db
    .from('teachback_sessions')
    .update({
      status: 'completed',
      completed_at: new Date().toISOString(),
      assessment_summary: assessmentSummary,
      resulting_mastery: masteryUpdate.resultingMastery,
      updated_at: new Date().toISOString(),
    })
    .eq('id', sessionId)
    .eq('user_id', context.profile.id)
    .select('*')
    .single();

  await context.db.from('topic_mastery').upsert(
    {
      user_id: context.profile.id,
      topic_id: topic.id,
      mastery_score: masteryUpdate.resultingMastery,
      confidence: masteryUpdate.evidencePassed ? 0.8 : 0.45,
      last_assessed_at: new Date().toISOString(),
      evidence_metadata: {
        source_kind: 'teachback',
        source_ref: sessionId,
        rubric_score: masteryUpdate.rubricScore,
      },
    },
    { onConflict: 'user_id,topic_id' },
  );

  // Record a mistake notebook item if a key point was missed
  if (!masteryUpdate.evidencePassed && rubric.missingPoint?.trim()) {
    await context.db.from('mistake_items').upsert(
      {
        user_id: context.profile.id,
        topic_id: topic.id,
        subject_id: topic.subject_id,
        source_kind: 'teachback',
        source_ref: sessionId,
        source_reference: refs[0] ?? { title: topic.name },
        original_question: `Teach-Back: Explain ${topic.name}`,
        incorrect_answer: rubric.whatNeedsImprovement || 'Partial explanation',
        misconception_summary: rubric.missingPoint.trim().slice(0, 400),
        correct_concept_summary: (rubric.modelAnswer || topic.description || topic.name).slice(0, 600),
        status: 'due',
        next_review_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,source_kind,source_ref', ignoreDuplicates: true },
    );
  }

  await logActivity(context.db, {
    userId: context.profile.id,
    feature: 'guide_mode',
    action: 'guide:teachback_complete',
    status: 'completed',
    summary: `Completed Teach-Back (${masteryUpdate.resultingMastery}%): ${topic.name}`.slice(0, 120),
    correlationId: `guide:teachback_complete:${sessionId}`,
    metadata: { sessionId, topicId: topic.id },
  });

  return { session: updatedSession, assessment: assessmentSummary, alreadyCompleted: false };
}

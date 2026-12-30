import 'server-only';
import { randomUUID } from 'node:crypto';
import type OpenAI from 'openai';
import { budgetedOpenAI } from '@/lib/ai/budgeted-openai';
import { getStudentAIAvailability } from '@/lib/ai/gateway';
import { openAIModels, openAIUsage } from '@/lib/ai/openai-responses.mjs';
import { checkMinorPromptSafety } from '@/lib/ai/safety.mjs';
import { LearningError, rateLimit } from '@/lib/learning/server';
import { logActivity } from '@/lib/learning/activity-log';
import { consumeEntitlement } from './entitlements-server';
import { guideContext, guideDisabledResponse } from './server';
import { buildLockieSystemInstructions, evaluateAssistantQuestionGuard, evaluateUpgradeNudgeEligibility, sanitizeLockieText } from './persona.mjs';
import { CAPABILITY_OPENAI_TOOLS, executeRegisteredCapability } from './capability-registry';
import { type GuideToolRuntimeContext } from './tools';
import { validateGuideAgentOutput } from './agent-cards.mjs';

const MAX_TOOL_ROUNDS = 4;

function resolveGuideModel(): string {
  const configured = process.env.OPENAI_GUIDE_MODEL?.trim();
  if (configured) return configured;
  return openAIModels[0]; // 'gpt-6-luna' approved fallback
}

function encodeSse(event: string, data: unknown) {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

export async function handleGuideChatRequest(request: Request) {
  const started = performance.now();
  const context = await guideContext();
  if (!context.guideSettings.enabled) return guideDisabledResponse();

  let input: Record<string, unknown>;
  try {
    input = (await request.json()) as Record<string, unknown>;
  } catch {
    throw new LearningError(400, 'Invalid request payload.');
  }

  const message = typeof input.message === 'string' ? input.message.trim().slice(0, 2000) : '';
  if (!message) throw new LearningError(400, 'Please enter a message for Lockie.');

  const requestId =
    typeof input.requestId === 'string' && input.requestId.trim()
      ? input.requestId.trim().slice(0, 120)
      : randomUUID();
  const sessionKey =
    typeof input.sessionKey === 'string' && input.sessionKey.trim()
      ? input.sessionKey.trim().slice(0, 100)
      : requestId;
  const subjectId = typeof input.subjectId === 'string' ? input.subjectId : null;
  const conversationIdInput = typeof input.conversationId === 'string' ? input.conversationId : null;

  await rateLimit(context.db, `guide-chat:${context.profile.id}`, 10);

  // Check authoritative student AI gate (never bypass global pause / eligibility)
  const aiStatus = await getStudentAIAvailability(context.db, context.profile.id);
  if (!aiStatus.enabled) {
    await logActivity(context.db, {
      userId: context.profile.id,
      feature: 'guide_mode',
      action: 'chat:paused',
      status: 'blocked_limit',
      summary: message.slice(0, 120),
      correlationId: `guide-chat:${context.profile.id}:${requestId}`,
      metadata: { errorCode: aiStatus.code },
    });
    return new Response(
      JSON.stringify({
        aiPaused: true,
        code: aiStatus.code,
        reply: aiStatus.message || 'AI tutor responses are paused right now. Your roadmap and materials are still available below.',
        lockieState: 'concerned',
        cards: [],
        citations: [],
      }),
      { status: 503, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' } },
    );
  }

  if (aiStatus.pathway === 'minor') {
    const safety = checkMinorPromptSafety(message);
    if (!safety.safe) {
      throw new LearningError(422, safety.reason ?? 'Request blocked by student safety policy.');
    }
  }

  // Canonical single entitlement & atomic trial credit / daily limit consumption
  const entitlement = await consumeEntitlement(
    context.db,
    context.profile.id,
    'guide_chat',
    requestId,
  );
  if (!entitlement.allowed) {
    await logActivity(context.db, {
      userId: context.profile.id,
      feature: 'guide_mode',
      action: 'chat:entitlement_blocked',
      status: 'blocked_limit',
      summary: message.slice(0, 120),
      correlationId: `guide-chat:${context.profile.id}:${requestId}`,
      metadata: { errorCode: entitlement.reason },
    });
    return new Response(
      JSON.stringify({
        error: entitlement.message || 'Usage limit reached.',
        entitlement,
        lockieState: 'concerned',
        cards: entitlement.requiresUpgrade
          ? [{ type: 'upgrade', title: 'Unlock unlimited Lockie sessions', subtitle: entitlement.message, href: '/premium', actionLabel: 'See LOCKD+' }]
          : [],
      }),
      { status: 403, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' } },
    );
  }

  // Load/verify user-owned conversation + persona + nudge history
  let conversation: {
    id: string;
    questions_asked_first_session: number;
    last_asked_question_hash: string | null;
  } | null = null;

  if (conversationIdInput) {
    const { data } = await context.db
      .from('guide_conversations')
      .select('id, user_id, questions_asked_first_session, last_asked_question_hash')
      .eq('id', conversationIdInput)
      .eq('user_id', context.profile.id)
      .maybeSingle();
    if (data) conversation = data;
  }

  if (!conversation) {
    const { data: createdConv, error: convErr } = await context.db
      .from('guide_conversations')
      .insert({ user_id: context.profile.id, subject_id: subjectId })
      .select('id, questions_asked_first_session, last_asked_question_hash')
      .single();
    if (convErr || !createdConv) throw new LearningError(503, 'Could not initialize Guide conversation.');
    conversation = createdConv;
  }

  // Save user turn (with request_id idempotency check)
  await context.db.from('guide_messages').insert({
    conversation_id: conversation.id,
    user_id: context.profile.id,
    role: 'user',
    content: message,
    request_id: `user:${requestId}`,
  });

  const [personaRes, historyRes, nudgeRes] = await Promise.all([
    context.db
      .from('guide_persona_versions')
      .select('*')
      .eq('is_active', true)
      .maybeSingle(),
    context.db
      .from('guide_messages')
      .select('role, content')
      .eq('conversation_id', conversation.id)
      .order('created_at', { ascending: false })
      .limit(8),
    context.db
      .from('guide_nudge_events')
      .select('session_key, feature_key, event_type, created_at')
      .eq('user_id', context.profile.id)
      .order('created_at', { ascending: false })
      .limit(20),
  ]);

  const nudgeEligibility = evaluateUpgradeNudgeEligibility({
    events: nudgeRes.data ?? [],
    sessionKey,
    featureKey: 'guide_chat',
  });

  const toolCtx: GuideToolRuntimeContext = {
    db: context.db,
    studentId: context.profile.id,
    semester: context.profile.semester,
    paid: context.paid,
    authorizedResourceIds: new Set<string>(),
    authorizedResourceTitles: new Map<string, string>(),
  };

  // Preload calendar & progress summary once so Lockie never asks redundant questions
  const [cal, prog] = await Promise.all([
    executeRegisteredCapability('get_exam_calendar', { subjectId }, toolCtx),
    executeRegisteredCapability('get_progress', { subjectId }, toolCtx),
  ]);

  const hoursToNearestExam =
    typeof cal.daysRemaining === 'number' ? cal.daysRemaining * 24 : null;
  const studentContextSummary = [
    `Student: ${context.profile.full_name || context.profile.nickname || 'Student'}`,
    `Semester: ${context.profile.semester}`,
    `Membership tier: ${context.paid ? 'LOCKD+ / Launch Pass active' : 'Free tier'}`,
    `Nearest exam: ${cal.nearestExam ? JSON.stringify(cal.nearestExam) : 'None scheduled'}`,
    `Days remaining: ${cal.daysRemaining ?? 'Unknown'}`,
    `Plan readiness: ${prog.readiness ? JSON.stringify(prog.readiness) : 'Not started'}`,
    `Structured response requirement: Always return a single valid JSON object matching {"reply": "<the full explanation in Markdown>", "lockieState": "talking|pointing|thinking|thumbsup|concerned|focused", "citations": [{"resourceId": "...", "title": "...", "label": "Session X, p. Y", "pageNumber": 1, "excerpt": "..."}], "cards": [{"type": "mission|roadmap|mindmap|resource|quiz|upgrade", "title": "...", "subtitle": "...", "resourceId": "...", "href": "...", "actionLabel": "..."}]}.`,
  ].join('\n');

  const questionsAsked = conversation.questions_asked_first_session ?? 0;
  const instructions = buildLockieSystemInstructions({
    persona: personaRes.data,
    studentContextSummary,
    hoursToNearestExam,
    questionsAskedInSession: questionsAsked,
    canAskQuestion: questionsAsked < 2,
  });

  const priorTurns = [...(historyRes.data ?? [])]
    .reverse()
    .map((m) => ({ role: m.role as 'user' | 'assistant', content: String(m.content || '').slice(0, 4000) }));

  const model = resolveGuideModel();
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (ev: string, data: unknown) => {
        controller.enqueue(encoder.encode(encodeSse(ev, data)));
      };

      try {
        send('lockie_state', { state: 'thinking' });
        const client = budgetedOpenAI({ db: context.db, studentId: context.profile.id, task: 'source-guide' });

        let conversationItems: OpenAI.Responses.ResponseInputItem[] = priorTurns.map((t) => ({
          role: t.role,
          content: t.content,
        }));
        let finalRawText = '';
        const totalUsageTokens = { input: 0, output: 0 };

        for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
          const roundSignal = AbortSignal.any([request.signal, AbortSignal.timeout(75000)]);
          const responseStream = await client.responses.create(
            {
              model,
              instructions,
              input: conversationItems,
              tools: CAPABILITY_OPENAI_TOOLS,
              stream: true,
              store: false,
              max_output_tokens: 8000,
            },
            { signal: roundSignal, maxRetries: 0 },
          );

          const pendingCalls: Array<{ id: string; call_id: string; name: string; arguments: string }> = [];
          let roundText = '';

          for await (const event of responseStream) {
            if (event.type === 'response.output_text.delta') {
              roundText += event.delta;
            } else if (event.type === 'response.completed') {
              if (!roundText && typeof event.response.output_text === 'string') {
                roundText = event.response.output_text;
              }
              const usage = openAIUsage(event.response.usage);
              totalUsageTokens.input += usage.promptTokenCount ?? 0;
              totalUsageTokens.output += (usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0);
              for (const item of event.response.output ?? []) {
                if (item.type === 'function_call') {
                  pendingCalls.push({
                    id: item.id ?? randomUUID(),
                    call_id: item.call_id,
                    name: item.name,
                    arguments: item.arguments || '{}',
                  });
                }
              }
            }
          }

          if (pendingCalls.length === 0) {
            finalRawText = roundText;
            break;
          }

          send('lockie_state', { state: 'working', message: 'Checking your syllabus and notes...' });

          const nextItems: OpenAI.Responses.ResponseInputItem[] = [...conversationItems];
          for (const call of pendingCalls) {
            let parsedArgs: Record<string, unknown> = {};
            try {
              parsedArgs = JSON.parse(call.arguments) as Record<string, unknown>;
            } catch {
              parsedArgs = {};
            }
            const toolOutput = await executeRegisteredCapability(call.name, parsedArgs, toolCtx);
            nextItems.push({
              type: 'function_call',
              call_id: call.call_id,
              name: call.name,
              arguments: call.arguments,
            });
            nextItems.push({
              type: 'function_call_output',
              call_id: call.call_id,
              output: JSON.stringify(toolOutput),
            });
          }
          conversationItems = nextItems;
        }

        const validated = validateGuideAgentOutput({
          rawText: finalRawText,
          authorizedResourceIds: toolCtx.authorizedResourceIds,
          authorizedResourceTitles: toolCtx.authorizedResourceTitles,
          allowUpgradeCard: !context.paid && nudgeEligibility.allowed,
        });

        let cleanReply = sanitizeLockieText(
          validated.replyText,
          Array.isArray(personaRes.data?.banned_phrases) ? personaRes.data.banned_phrases : [],
        );

        // Check question cap / duplicate question suppression
        const questionMatch = cleanReply.match(/[^.!?]*\?/);
        let nextQuestionCount = questionsAsked;
        let nextQuestionHash = conversation!.last_asked_question_hash;
        if (questionMatch) {
          const qGuard = evaluateAssistantQuestionGuard({
            questionsAskedCount: questionsAsked,
            lastAskedHash: conversation!.last_asked_question_hash,
            candidateQuestion: questionMatch[0],
            knownContextFields: { hasSemester: true, hasSubjects: true },
          });
          if (!qGuard.allowed) {
            cleanReply = cleanReply.replace(questionMatch[0], '').trim() || cleanReply;
          } else {
            nextQuestionCount += 1;
            nextQuestionHash = qGuard.questionHash ?? nextQuestionHash;
          }
        }

        send('lockie_state', { state: validated.lockieState || 'talking' });
        send('delta', { text: cleanReply });
        for (const card of validated.cards) {
          send('card', card);
        }

        const { data: savedMsg } = await context.db
          .from('guide_messages')
          .insert({
            conversation_id: conversation!.id,
            user_id: context.profile.id,
            role: 'assistant',
            content: cleanReply,
            cards: validated.cards,
            citations: validated.citations,
            lockie_state: validated.lockieState,
            request_id: `assistant:${requestId}`,
          })
          .select('id')
          .single();

        if (nextQuestionCount !== questionsAsked || nextQuestionHash !== conversation!.last_asked_question_hash) {
          await context.db
            .from('guide_conversations')
            .update({
              questions_asked_first_session: nextQuestionCount,
              last_asked_question_hash: nextQuestionHash,
              updated_at: new Date().toISOString(),
            })
            .eq('id', conversation!.id);
        }

        if (validated.cards.some((c) => c.type === 'upgrade')) {
          await context.db.from('guide_nudge_events').insert({
            user_id: context.profile.id,
            session_key: sessionKey,
            feature_key: 'guide_chat',
            event_type: 'shown',
          });
        }

        await logActivity(context.db, {
          userId: context.profile.id,
          feature: 'guide_mode',
          action: 'chat:reply',
          status: 'completed',
          summary: message.slice(0, 120),
          durationMs: Math.round(performance.now() - started),
          correlationId: `guide-chat:${context.profile.id}:${requestId}`,
          metadata: { model, sourceCount: validated.citations.length },
        });

        send('done', {
          conversationId: conversation!.id,
          messageId: savedMsg?.id ?? null,
          citations: validated.citations,
          cards: validated.cards,
          entitlement,
          usageTokens: totalUsageTokens,
        });
      } catch (err) {
        const isAbort = err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError');
        const msg = isAbort
          ? 'Lockie took longer than expected. Tap Retry to continue cleanly without double-charging.'
          : 'Lockie had a temporary hiccup reaching your notes. Please retry.';
        await logActivity(context.db, {
          userId: context.profile.id,
          feature: 'guide_mode',
          action: 'chat:error',
          status: 'failed',
          summary: message.slice(0, 120),
          durationMs: Math.round(performance.now() - started),
          correlationId: `guide-chat:${context.profile.id}:${requestId}`,
          metadata: { errorCode: isAbort ? 'GUIDE_CHAT_TIMEOUT' : 'GUIDE_CHAT_FAILED' },
        });
        send('lockie_state', { state: 'concerned' });
        send('error', { message: msg.slice(0, 200) });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'private, no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}

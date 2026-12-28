import 'server-only';
import { aiOperation } from '@/lib/ai/gateway';
import {
  approvedQuiz,
  evidence,
  generate,
  mergeQuizResults,
  seenQuizQuestions,
  type Result,
} from './question-generation';
import { provider } from '@/lib/ai/provider';
import { recordQuizOrBattleMasteryFeedback } from '@/lib/guide/content-server';
import { recordMistakeFromQuizAnswer } from '@/lib/guide/mistakes-server';
import { logActivity } from './activity-log';
import { recordLastActivityBestEffort } from './last-activity';
import { catalog, LearningError, rateLimit, studentContext } from './server';
import { studyUuid } from './study-sources';

type Context = Awaited<ReturnType<typeof studentContext>>;
type Catalog = Awaited<ReturnType<typeof catalog>>;
function selection(input: Record<string, unknown>) {
  const { subjectId, chapterId, difficulty, count, requestId } = input;
  if (typeof subjectId !== 'string' || !studyUuid.test(subjectId) ||
      typeof chapterId !== 'string' || (chapterId !== 'all' && !studyUuid.test(chapterId)) ||
      typeof requestId !== 'string' || !studyUuid.test(requestId) ||
      (difficulty !== 'easy' && difficulty !== 'medium' && difficulty !== 'hard') ||
      typeof count !== 'number' || !Number.isInteger(count) || count < 1 || count > 60)
    throw new LearningError(400, 'Choose a subject, chapter, difficulty, and valid question count.');
  return { requestId, subjectId, chapterId, difficulty, count };
}

function visible(result: Result, course: Catalog) {
  return result.chapterIds.every(id => course.chapters.some(chapter => chapter.id === id)) &&
    Object.values(result.sources).every(source =>
      source.kind === 'uploaded-bank' || source.id === 'uploaded-bank' || source.id === source.chapter
        ? course.chapters.some(chapter => chapter.id === source.chapter)
        : source.version
          ? course.resources.some(resource => resource.id === source.id && resource.active_version_id === source.version &&
              resource.accessible && resource.is_ai_enabled && resource.unit_id === source.chapter)
          : course.topics.some(topic => topic.id === source.id && topic.unit_id === source.chapter));
}

function feedback(result: Result, index: number, choice: number) {
  const question = result.questions[index];
  return { choice, correctAnswer: question.correctIndex, explanation: question.explanation,
    source: result.sources[question.citation] };
}

function response(requestId: string, result: Result, difficulty: string, answers: Record<string, number> = {}, score: number | null = null, xp = 0) {
  return { requestId, questions: result.questions.map(question => ({
    question_text: question.question, options: question.options, difficulty, chapterId: result.sources[question.citation]?.chapter,
  })), feedback: Object.fromEntries(Object.entries(answers).map(([index, choice]) =>
    [index, feedback(result, Number(index), choice)])),
    completed: score === null ? null : { score, total: result.questions.length, xp },
  };
}

export async function scoreQuiz(context: Context, raw: Record<string, unknown>) {
  const { requestId, action, index, choice } = raw;
  if (typeof requestId !== 'string' || !studyUuid.test(requestId) ||
    (action === 'answer' && (!Number.isInteger(index) || !Number.isInteger(choice))))
    throw new LearningError(400, 'Choose a valid quiz answer.');
  const { data: saved, error } = await context.db.from('quiz_arena_requests').select('result,free')
    .eq('student_id', context.profile.id).eq('request_id', requestId).maybeSingle();
  if (error) throw error;
  if (!saved?.result) throw new LearningError(404, 'Quiz not found.');
  if (!saved.free && !context.paid) throw new LearningError(403, 'An active subscription is required.', 'SUBSCRIPTION_REQUIRED');
  const result = saved.result as Result;
  if (!visible(result, await catalog({ ...context, paid: context.paid && !saved.free })))
    throw new LearningError(409, 'The quiz uses material that has changed or is no longer available.');
  const submitted = await context.db.rpc('score_quiz_arena', {
    p_student: context.profile.id, p_request: requestId,
    p_index: action === 'answer' ? index : null, p_option: action === 'answer' ? choice : null,
  });
  if (submitted.error) {
    const status = { P0002: 404, '42501': 403, '22023': 400, '23514': 409 }[submitted.error.code];
    if (status) throw new LearningError(status, submitted.error.message);
    throw submitted.error;
  }
  // Finishing returns {score, total, xp, capped}. A repeated finish returns the same score again:
  // the mastery event and the activity correlation id are unique, so each is still stored once.
  if (action === 'finish' && typeof submitted.data?.score === 'number') {
    const score = submitted.data.score;
    await recordQuizOrBattleMasteryFeedback(context.db, {
      userId: context.profile.id,
      sourceKind: 'quiz_arena',
      sourceRef: requestId,
      subjectId: null,
      chapterIds: result.chapterIds ?? [],
      score,
      total: result.questions.length,
    }).catch(() => {});
    await logActivity(context.db, {
      userId: context.profile.id,
      feature: 'quiz_arena',
      action: 'quiz:finish',
      status: 'completed',
      summary: `Completed Quiz Arena (${score}/${result.questions.length})`,
      correlationId: `quiz:finish:${requestId}`,
      metadata: { questionCount: result.questions.length },
    });
  }
  if (action === 'answer') {
    const fb = feedback(result, Number(index), submitted.data.choice);
    const q = result.questions[Number(index)];
    if (q && submitted.data.choice !== q.correctIndex) {
      await recordMistakeFromQuizAnswer(context.db, {
        userId: context.profile.id,
        requestId,
        questionIndex: Number(index),
        chapterId: fb.source?.chapter ?? null,
        questionText: q.question,
        incorrectOption: q.options[submitted.data.choice] ?? String(submitted.data.choice),
        correctOption: q.options[q.correctIndex] ?? String(q.correctIndex),
        explanation: q.explanation,
        source: fb.source,
      }).catch(() => {});
    }
    return fb;
  }
  return submitted.data;
}

export async function quizStatus(context: Context) {
  const own = () => context.db.from('quiz_arena_requests').select('request_id,selection')
    .eq('student_id', context.profile.id).not('result', 'is', null);
  const inProgress = own().is('completed_at', null);
  if (!context.paid) inProgress.eq('free', true);
  const [saved, resume] = await Promise.all([
    own().eq('free', true).maybeSingle(),
    inProgress.order('lease_until', { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (saved.error || resume.error) throw saved.error || resume.error;
  const selection = (row: typeof saved.data) => row ? { requestId: row.request_id, ...row.selection } : null;
  return { paid: context.paid, freeUsed: Boolean(saved.data), saved: selection(saved.data), resume: selection(resume.data) };
}

export async function quizArena(context: Context, raw: Record<string, unknown>, signal: AbortSignal) {
  const { requestId, ...criteria } = selection(raw);
  const { subjectId, chapterId, difficulty, count } = criteria;
  if (chapterId !== 'all' && count > 15)
    throw new LearningError(400, 'Choose up to 15 questions for a single chapter.');
  const claim = await context.db.rpc('claim_quiz_arena', { p_student: context.profile.id, p_request: requestId, p_selection: criteria });
  if (claim.error) throw claim.error;
  const reservation = claim.data?.[0];
  if (!reservation) throw new Error('Quiz reservation missing.');
  if (reservation.state === 'subscription')
    throw new LearningError(403, 'Your free quiz has been used. Subscribe for more quizzes.', 'SUBSCRIPTION_REQUIRED');
  if (reservation.state === 'busy') throw new LearningError(409, 'A quiz is already generating. Wait briefly and try again.', 'QUIZ_BUSY');
  if (reservation.state === 'conflict') throw new LearningError(409, 'This request belongs to a different quiz selection.');
  if (reservation.state === 'ready') {
    const saved = reservation.result as Result;
    if (!visible(saved, await catalog({ ...context, paid: context.paid && !reservation.free })))
      throw new LearningError(409, 'The saved quiz uses material that has changed or is no longer available.');
    const progress = await context.db.from('quiz_arena_requests').select('submitted_answers,completed_score')
      .eq('student_id', context.profile.id).eq('request_id', requestId).single();
    if (progress.error) throw progress.error;
    const paid = progress.data.completed_score === null ? null : await context.db.from('student_xp_awards').select('points')
      .eq('kind', 'quiz').eq('source_id', requestId).eq('student_id', context.profile.id).maybeSingle();
    return response(requestId, saved, difficulty, progress.data.submitted_answers, progress.data.completed_score, paid?.data?.points ?? 0);
  }
  try {
    await rateLimit(context.db, `quiz-arena:${context.profile.id}`, 6, 3600);
    const course = await catalog({ ...context, paid: context.paid && !reservation.free });
    const subject = course.subjects.find(item => item.id === subjectId);
    const chapters = course.chapters.filter(chapter => chapter.subject_id === subjectId && (chapterId === 'all' || chapter.id === chapterId));
    if (!subject || !chapters.length) throw new LearningError(404, 'Choose a published subject and chapter.');
    if (count > Math.max(15, chapters.length))
      throw new LearningError(400, 'Choose a question count shown in Quiz Arena.');

    const chapterIds = chapters.map((chapter) => chapter.id);
    const uploadedOnly = await approvedQuiz(
      context.db,
      context.profile.id,
      subjectId,
      chapters,
      [],
      difficulty,
      count,
      false,
      true,
    );
    let result: Result | null =
      uploadedOnly && uploadedOnly.questions.length >= count ? uploadedOnly : null;
    const neededFull = !result;
    const operation = neededFull ? aiOperation(context.db, context.profile.id, 'quiz', requestId) : null;
    let usedAi = false;

    if (!result) {
      const remainingBeforeEvidence = count - (uploadedOnly?.questions.length ?? 0);
      const targetChapters =
        chapters.length <= remainingBeforeEvidence
          ? chapters
          : Array.from(
              { length: remainingBeforeEvidence },
              (_, index) =>
                chapters[
                  Math.round(
                    (index * (chapters.length - 1)) / Math.max(remainingBeforeEvidence - 1, 1),
                  )
                ],
            );

      const sources = await evidence(context.db, course, targetChapters);
      const usablePairs = targetChapters
        .map((chapter, index) => ({ chapter, passages: sources[index] }))
        .filter((entry) => entry.passages.length > 0);
      if (!usablePairs.length) {
        throw new LearningError(
          422,
          `There is too little readable course material or uploaded questions for ${targetChapters
            .map((chapter) => chapter.name)
            .join(', ')}. Upload chapter questions or publish eligible material.`,
        );
      }

      const reviewedMore = await approvedQuiz(
        context.db,
        context.profile.id,
        subjectId,
        usablePairs.map((entry) => entry.chapter),
        usablePairs.map((entry) => entry.passages),
        difficulty,
        remainingBeforeEvidence,
        false,
        true,
        uploadedOnly?.questions.map((q) => q.question) ?? [],
      );
      const combined = reviewedMore
        ? mergeQuizResults(uploadedOnly, reviewedMore, chapterIds)
        : uploadedOnly;

      if (combined && combined.questions.length >= count) {
        result = combined;
      } else {
        if (provider() === 'openai' && reservation.free && !combined?.questions.length) {
          throw new LearningError(
            422,
            'Reviewed questions are unavailable for this selection. Your free quiz is still available. Try another chapter.',
          );
        }
        const rem = count - (combined?.questions.length ?? 0);
        const genPairs =
          usablePairs.length <= rem
            ? usablePairs
            : usablePairs.slice(0, rem);
        const seenStems = await seenQuizQuestions(context.db, context.profile.id);
        const excluded = [
          ...seenStems.slice(0, 60),
          ...(combined?.questions.map((q) => q.question) ?? []),
        ];
        const quizSignal = AbortSignal.any([signal, AbortSignal.timeout(150000)]);
        const runGen = (repair = false) =>
          generate(
            context.profile.id,
            operation!,
            quizSignal,
            subject.name,
            genPairs.map((entry) => entry.chapter),
            genPairs.map((entry) => entry.passages),
            difficulty,
            rem,
            excluded,
            false,
            repair,
          );
        const generated = await runGen(false).catch((err) => {
          if (
            !quizSignal.aborted &&
            err instanceof LearningError &&
            (['QUESTION_SET_INVALID', 'AI_RESPONSE_INVALID', 'AI_EMPTY_RESPONSE'].includes(
              err.code ?? '',
            ) ||
              err.status >= 500)
          ) {
            return runGen(true);
          }
          throw err;
        });
        usedAi = true;
        result = mergeQuizResults(combined, generated, chapterIds);
      }
    }

    const current = await studentContext(!reservation.free);
    if (current.profile.id !== context.profile.id || !visible(result, await catalog({ ...current, paid: current.paid && !reservation.free })))
      throw new LearningError(409, 'Course access changed during generation. Retry with an available chapter.');
    const saved = await context.db.from('quiz_arena_requests').update({ result })
      .eq('student_id', context.profile.id).eq('request_id', requestId).eq('lease_token', reservation.lease_token)
      .gt('lease_until', new Date().toISOString()).select('request_id').maybeSingle();
    if (saved.error || !saved.data) throw new LearningError(503, 'The quiz could not be saved. Retry this request.');
    if (operation && usedAi) await operation.complete();
    await logActivity(context.db, {
      userId: context.profile.id,
      feature: 'quiz_arena',
      action: 'quiz:create',
      status: 'completed',
      summary: `${subject.name} (${difficulty}, ${count} questions)`,
      correlationId: `quiz:create:${requestId}`,
      metadata: { subjectId, subjectName: subject.name, difficulty, questionCount: count, costEstimated: usedAi },
    });
    await recordLastActivityBestEffort(context.db, context.profile.id, {
      activityType: 'quiz',
      subjectId,
      chapterId: chapterId === 'all' ? null : chapterId,
      title: `Quiz Arena · ${subject.name}`,
      subtitle: `${count} questions · ${difficulty}`,
      href: '/quiz',
    });
    return response(requestId, result, difficulty);
  } catch (error) {
    const code = error instanceof LearningError ? error.code : 'QUIZ_FAILED';
    const isLimit = ['AI_QUOTA_EXCEEDED', 'AI_OUTPUT_LIMIT', 'AI_DISABLED', 'RATE_LIMITED', 'SUBSCRIPTION_REQUIRED', 'AI_ADULT_VERIFICATION_REQUIRED'].includes(code);
    await logActivity(context.db, {
      userId: context.profile.id,
      feature: 'quiz_arena',
      action: 'quiz:create',
      status: isLimit ? 'blocked_limit' : 'failed',
      summary: `Quiz ${difficulty} (${count}q)`,
      correlationId: `quiz:create:${requestId}`,
      metadata: { subjectId, difficulty, questionCount: count, errorCode: code },
    });
    await context.db.from('quiz_arena_requests').delete()
      .eq('student_id', context.profile.id).eq('request_id', requestId).eq('lease_token', reservation.lease_token).is('result', null);
    throw error;
  }
}

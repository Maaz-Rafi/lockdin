import { failure, json, LearningError, mutationOrigin } from '@/lib/learning/server';
import { requireGuideSessionContext } from '@/lib/guide/session-engine';
import { createSamplePaper } from '@/lib/guide/exam-finishing';

export async function POST(request: Request) {
  try {
    mutationOrigin(request);
    const { ctx, disabledResponse } = await requireGuideSessionContext();
    if (!ctx) return disabledResponse!;

    const body = (await request.json().catch(() => ({}))) as {
      subjectId?: string;
      examId?: string | null;
      examType?: string | null;
      questionCount?: number;
      durationMinutes?: number;
      requestId?: string | null;
    };

    const subjectId = String(body.subjectId || '').trim();
    if (!subjectId) throw new LearningError(400, 'Please select a subject first.');

    const result = await createSamplePaper(ctx.db, ctx.profile, {
      subjectId,
      examId: body.examId ?? null,
      examType: body.examType ?? null,
      questionCount: body.questionCount,
      durationMinutes: body.durationMinutes,
      requestId: body.requestId,
    });

    if ('blocked' in result && result.blocked) {
      return json(result, 402);
    }
    return json(result);
  } catch (error) {
    return failure(error);
  }
}

import { body, failure, json, LearningError, mutationOrigin, studentContext } from '@/lib/learning/server';
import { getEffectiveStudentSemester } from '@/lib/learning/semester-scope';
import { recordLastActivity, type LastActivityType } from '@/lib/learning/last-activity';

const ALLOWED_TYPES = new Set<LastActivityType>(['document', 'guide_concept', 'quiz', 'session']);

export async function GET() {
  try {
    const context = await studentContext();
    const { data, error } = await context.db
      .from('student_last_activity')
      .select('user_id, activity_type, resource_id, session_id, subject_id, chapter_id, topic_id, page_number, step_key, title, subtitle, href, metadata, updated_at')
      .eq('user_id', context.profile.id)
      .maybeSingle();

    if (error && String(error.message || '').includes('student_last_activity')) {
      return json({ lastActivity: null });
    }
    if (error) throw error;

    if (data?.subject_id) {
      const effective = await getEffectiveStudentSemester(context.db, context.profile);
      if (!effective.allowedSubjectIds.has(String(data.subject_id))) {
        return json({ lastActivity: null });
      }
    }

    return json({ lastActivity: data ?? null });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    mutationOrigin(request);
    const context = await studentContext();
    const input = (await body(request, 2048)) as Record<string, unknown>;
    const activityType = String(input.activityType || '') as LastActivityType;
    if (!ALLOWED_TYPES.has(activityType)) {
      throw new LearningError(400, 'Invalid activity type.');
    }
    const href = String(input.href || '').trim();
    if (!href.startsWith('/') || href.startsWith('//')) {
      throw new LearningError(400, 'Invalid activity link.');
    }
    const subjectId = typeof input.subjectId === 'string' && input.subjectId ? input.subjectId : null;
    if (subjectId) {
      const effective = await getEffectiveStudentSemester(context.db, context.profile);
      if (!effective.allowedSubjectIds.has(subjectId)) {
        throw new LearningError(403, 'Subject belongs to another semester.');
      }
    }
    const res = await recordLastActivity(context.db, context.profile.id, {
      activityType,
      resourceId: typeof input.resourceId === 'string' ? input.resourceId : null,
      sessionId: typeof input.sessionId === 'string' ? input.sessionId : null,
      subjectId,
      chapterId: typeof input.chapterId === 'string' ? input.chapterId : null,
      topicId: typeof input.topicId === 'string' ? input.topicId : null,
      pageNumber: typeof input.pageNumber === 'number' ? input.pageNumber : null,
      stepKey: typeof input.stepKey === 'string' ? input.stepKey : null,
      title: String(input.title || 'Continue learning'),
      subtitle: typeof input.subtitle === 'string' ? input.subtitle : '',
      href,
    });
    return json({ saved: res.ok });
  } catch (error) {
    return failure(error);
  }
}

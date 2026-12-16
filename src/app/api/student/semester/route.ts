import { failure, json, mutationOrigin, studentContext } from '@/lib/learning/server';
import { checkCrossSemesterDeepLink, getEffectiveStudentSemester } from '@/lib/learning/semester-scope';

export async function GET(request: Request) {
  try {
    const context = await studentContext();
    const effective = await getEffectiveStudentSemester(context.db, context.profile);
    const checkSlug = new URL(request.url).searchParams.get('checkSlug')?.trim();

    let crossSemester = null;
    if (checkSlug) {
      const { data: targetSub } = await context.db
        .from('subjects')
        .select('id')
        .eq('slug', checkSlug)
        .eq('status', 'published')
        .maybeSingle();
      if (targetSub?.id) {
        const res = await checkCrossSemesterDeepLink(context.db, effective, targetSub.id);
        if (!res.allowed) crossSemester = res;
      }
    }

    return json({
      semesterId: effective.semesterId,
      semesterNumber: effective.semesterNumber,
      semesterName: effective.semesterName,
      publishedSemesters: effective.publishedSemesters,
      pendingNotice: effective.pendingNotice,
      crossSemester,
    });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    mutationOrigin(request);
    const context = await studentContext();
    const body = (await request.json().catch(() => ({}))) as { rolloutSeq?: number };
    const seq = Number(body.rolloutSeq);
    if (!Number.isInteger(seq) || seq < 1) {
      return json({ dismissed: false });
    }
    await context.db
      .from('student_semester_notices')
      .update({ dismissed_at: new Date().toISOString() })
      .eq('user_id', context.profile.id)
      .eq('rollout_seq', seq);
    return json({ dismissed: true });
  } catch (error) {
    return failure(error);
  }
}

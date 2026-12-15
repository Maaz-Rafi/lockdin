import { failure, json, studentContext } from '@/lib/learning/server';
import { getCanonicalChapterProgress } from '@/lib/learning/progress-server';

export async function GET(request: Request) {
  try {
    const { db, profile } = await studentContext();
    const subjectId = new URL(request.url).searchParams.get('subjectId');
    return json(await getCanonicalChapterProgress(db, profile.id, subjectId));
  } catch (error) {
    return failure(error);
  }
}

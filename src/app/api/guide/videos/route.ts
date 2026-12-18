import { failure, json, studentContext } from '@/lib/learning/server';
import { listApprovedVideosForStudent } from '@/lib/guide/video-library';

export async function GET(request: Request) {
  try {
    const context = await studentContext();
    const url = new URL(request.url);
    const subjectId = url.searchParams.get('subjectId');
    const unitId = url.searchParams.get('unitId');
    const query = url.searchParams.get('q');

    const data = await listApprovedVideosForStudent(context.db, context.profile, {
      subjectId,
      unitId,
      query,
    });
    return json(data);
  } catch (error) {
    return failure(error);
  }
}

import { failure, json, LearningError, mutationOrigin, rateLimit, studentContext } from '@/lib/learning/server';
import { generatePersonalMemoryAid, listApprovedMemoryAidsForStudent } from '@/lib/guide/memory-lab';

export async function GET(request: Request) {
  try {
    const context = await studentContext();
    const url = new URL(request.url);
    const subjectId = url.searchParams.get('subjectId');
    const unitId = url.searchParams.get('unitId');
    const query = url.searchParams.get('q');

    const data = await listApprovedMemoryAidsForStudent(context.db, context.profile, {
      subjectId,
      unitId,
      query,
    });
    return json(data);
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    mutationOrigin(request);
    const context = await studentContext();
    await rateLimit(context.db, `memory-lab:${context.profile.id}`, 8);

    const body = (await request.json().catch(() => ({}))) as {
      subjectName?: string;
      topicTitle?: string;
      conceptSummary?: string;
    };

    const topicTitle = String(body.topicTitle || '').trim().slice(0, 140);
    if (topicTitle.length < 2) {
      throw new LearningError(400, 'Enter a concept or formula name first.');
    }

    const generated = await generatePersonalMemoryAid({
      db: context.db,
      studentId: context.profile.id,
      subjectName: String(body.subjectName || 'Course Concept').slice(0, 120),
      topicTitle,
      conceptSummary: String(body.conceptSummary || '').slice(0, 400),
    });

    return json({ aid: generated });
  } catch (error) {
    return failure(error);
  }
}

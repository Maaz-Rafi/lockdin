import { body, failure, json, LearningError, mutationOrigin, studentContext } from '@/lib/learning/server';
import { studyEvents } from '@/lib/learning/study-events';
import { openStudyPack, prepareStudyPack, stepStudyPack } from '@/lib/learning/study-packs';
import { studyUuid } from '@/lib/learning/study-sources';

export const maxDuration = 90;

export async function GET(request: Request) {
  try {
    const context = await studentContext(true);
    const id = new URL(request.url).searchParams.get('id') ?? undefined;
    if (id && !studyUuid.test(id)) throw new LearningError(400, 'Choose a study pack.');
    return json(await openStudyPack(context, id));
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    const context = await studentContext(true);
    mutationOrigin(request);
    const input = await body(request);
    if (input.action === 'prepare') return json(await prepareStudyPack(context, input));
    if (input.action !== 'step') throw new LearningError(400, 'Choose a study pack action.');
    const deadline = AbortSignal.timeout(80000);
    return studyEvents(request.signal, (signal, report) => stepStudyPack(context, input, AbortSignal.any([signal, deadline]), report));
  } catch (error) {
    return failure(error);
  }
}

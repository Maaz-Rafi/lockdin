import { body, failure, json, LearningError, mutationOrigin, studentContext } from '@/lib/learning/server';
import { snoozeOrDismissNudge } from '@/lib/guide/nudges-server';

export async function POST(request: Request) {
  try {
    mutationOrigin(request);
    const context = await studentContext();
    const input = await body(request, 1024);
    const id = typeof input.id === 'string' ? input.id : '';
    const action = input.action === 'dismiss' ? 'dismiss' : input.action === 'snooze' ? 'snooze' : null;
    if (!id || !action) throw new LearningError(400, 'id and valid action (dismiss|snooze) required.');
    const hours = typeof input.hours === 'number' ? input.hours : 3;
    return json({ delivery: await snoozeOrDismissNudge(context, id, action, hours) });
  } catch (error) {
    return failure(error);
  }
}

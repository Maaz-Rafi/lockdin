import { body, failure, json, mutationOrigin, studentContext } from '@/lib/learning/server';
import { listEligibleInAppNudges, updateNudgePreferences } from '@/lib/guide/nudges-server';

export async function GET() {
  try {
    const context = await studentContext();
    return json(await listEligibleInAppNudges(context));
  } catch (error) {
    return failure(error);
  }
}

export async function PATCH(request: Request) {
  try {
    mutationOrigin(request);
    const context = await studentContext();
    const input = await body(request, 1024);
    return json({ preferences: await updateNudgePreferences(context, input) });
  } catch (error) {
    return failure(error);
  }
}

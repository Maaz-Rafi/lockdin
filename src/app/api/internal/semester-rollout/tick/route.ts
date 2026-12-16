import { failure, json, workerContext } from '@/lib/learning/server';

export async function POST(request: Request) {
  try {
    const { db } = await workerContext(request);
    const { data, error } = await db.rpc('tick_batch_semester_rollouts');
    if (error) {
      const legacy = await db.rpc('apply_latest_semester_rollout');
      if (legacy.error) {
        return json({ ok: false, error: legacy.error.message }, 503);
      }
      return json({ ok: true, result: legacy.data });
    }
    return json({ ok: true, result: data });
  } catch (error) {
    return failure(error);
  }
}

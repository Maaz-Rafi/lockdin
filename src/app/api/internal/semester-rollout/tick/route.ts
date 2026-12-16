import { failure, json, workerContext } from '@/lib/learning/server';

export async function POST(request: Request) {
  try {
    const { db } = await workerContext(request);
    const { data, error } = await db.rpc('apply_latest_semester_rollout');
    if (error) {
      return json({ ok: false, error: error.message }, 503);
    }
    return json({ ok: true, result: data });
  } catch (error) {
    return failure(error);
  }
}

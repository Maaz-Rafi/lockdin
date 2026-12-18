import { failure, json, workerContext } from '@/lib/learning/server';

export const maxDuration = 30;

export async function POST(request: Request) {
  try {
    const { db } = await workerContext(request);
    const { data: deletedCount, error } = await db.rpc('purge_expired_guide_sessions');
    if (error) {
      return json({ ok: false, purged: 0, error: error.message }, 500);
    }
    return json({ ok: true, purged: Number(deletedCount ?? 0) });
  } catch (error) {
    return failure(error);
  }
}

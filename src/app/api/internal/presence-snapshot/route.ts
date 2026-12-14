import { body, failure, json, workerContext } from '@/lib/learning/server';

export async function POST(request: Request) {
  try {
    const { db } = await workerContext(request);
    const input = (await body(request, 512).catch(() => ({}))) as Record<string, unknown>;
    const source = input.source === 'manual' ? 'manual' : 'worker_collector';
    const { data, error } = await db.rpc('capture_presence_snapshot', { p_source: source });
    if (error) {
      return json({ ok: false, recorded: false, code: error.code ?? 'UNAVAILABLE' }, 503);
    }
    return json({ ok: true, recorded: true, activeCount: Number(data ?? 0) });
  } catch (error) {
    return failure(error);
  }
}

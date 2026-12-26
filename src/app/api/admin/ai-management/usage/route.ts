import { adminContext, failure, json, LearningError } from '@/lib/learning/server';

/** What LOCKD.IN itself used in one month (Indian time), apart from what students used. */
export async function GET(request: Request) {
  try {
    const { db } = await adminContext(request);
    const month = new URL(request.url).searchParams.get('month') ?? '';
    if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)) throw new LearningError(400, 'Pick a month.');
    const { data, error } = await db.rpc('admin_ai_usage', { p_month: `${month}-01` });
    if (error) throw new LearningError(503, 'Admin usage is not ready yet. The newest database update has to be run first.');
    return json(data);
  } catch (error) {
    return failure(error);
  }
}

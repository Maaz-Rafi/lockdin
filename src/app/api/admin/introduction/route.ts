import { adminContext, body, failure, json, LearningError } from '@/lib/learning/server';
import { TOUR } from '@/lib/experience/shared';

export async function GET(request: Request) {
  try {
    const { db } = await adminContext(request);
    const [settings, completed, skipped] = await Promise.all([
      db.from('student_introduction_settings').select('enabled').eq('singleton', true).single(),
      db.from('student_introduction').select('student_id', { count: 'exact', head: true }).eq('outcome', 'completed').gte('tour', TOUR),
      db.from('student_introduction').select('student_id', { count: 'exact', head: true }).eq('outcome', 'skipped').gte('tour', TOUR),
    ]);
    if (settings.error || completed.error || skipped.error) throw settings.error ?? completed.error ?? skipped.error;
    return json({ enabled: settings.data.enabled, completed: completed.count, skipped: skipped.count });
  } catch (error) { return failure(error); }
}

export async function PATCH(request: Request) {
  try {
    const { db } = await adminContext(request);
    const input = await body(request, 512);
    if (typeof input.enabled !== 'boolean')
      throw new LearningError(400, 'Choose if the tour is on or off.');
    const result = await db.from('student_introduction_settings').update({ enabled: input.enabled }).eq('singleton', true);
    if (result.error) throw result.error;
    return json({ ok: true });
  } catch (error) { return failure(error); }
}

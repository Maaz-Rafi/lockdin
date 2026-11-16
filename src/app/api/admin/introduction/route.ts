import { adminContext, body, failure, json, LearningError } from '@/lib/learning/server';
import { plain } from '@/lib/experience/server';
import { defaultIntroduction } from '@/lib/experience/shared';

export async function GET(request: Request) {
  try {
    const { db } = await adminContext(request);
    const [settings, completed, skipped] = await Promise.all([
      db.from('student_introduction_settings').select('enabled,steps').eq('singleton', true).single(),
      db.from('student_introduction').select('student_id', { count: 'exact', head: true }).eq('outcome', 'completed'),
      db.from('student_introduction').select('student_id', { count: 'exact', head: true }).eq('outcome', 'skipped'),
    ]);
    if (settings.error || completed.error || skipped.error) throw settings.error ?? completed.error ?? skipped.error;
    return json({ enabled: settings.data.enabled, steps: settings.data.steps ?? defaultIntroduction, completed: completed.count, skipped: skipped.count });
  } catch (error) { return failure(error); }
}

export async function PATCH(request: Request) {
  try {
    const { db } = await adminContext(request);
    const input = await body(request, 6000);
    if (typeof input.enabled !== 'boolean' || !Array.isArray(input.steps) || input.steps.length !== 3)
      throw new LearningError(400, 'Enter all three introduction steps.');
    const steps = input.steps.map(step => ({ heading: plain(step?.heading, 80, true), description: plain(step?.description, 350, true) }));
    const result = await db.from('student_introduction_settings').update({ enabled: input.enabled, steps }).eq('singleton', true);
    if (result.error) throw result.error;
    return json({ ok: true });
  } catch (error) { return failure(error); }
}

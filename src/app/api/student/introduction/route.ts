import { body, failure, json, LearningError, mutationOrigin, studentContext } from '@/lib/learning/server';
import { TOUR } from '@/lib/experience/shared';

export async function GET() {
  try {
    const { db, profile } = await studentContext();
    const [config, seen] = await Promise.all([
      db.from('student_introduction_settings').select('enabled').eq('singleton', true).single(),
      db.from('student_introduction').select('tour').eq('student_id', profile.id).gte('tour', TOUR).maybeSingle(),
    ]);
    if (config.error || seen.error) throw config.error ?? seen.error;
    return json({ available: config.data.enabled && !seen.data });
  } catch (error) { return failure(error); }
}

export async function POST(request: Request) {
  try {
    mutationOrigin(request);
    const { db, profile } = await studentContext();
    const { outcome } = await body(request, 512);
    if (outcome !== 'completed' && outcome !== 'skipped') throw new LearningError(400, 'Choose a valid introduction outcome.');
    const result = await db.from('student_introduction').upsert({ student_id: profile.id, outcome, tour: TOUR, recorded_at: new Date().toISOString() }, { onConflict: 'student_id' });
    if (result.error) throw result.error;
    return json({ ok: true });
  } catch (error) { return failure(error); }
}

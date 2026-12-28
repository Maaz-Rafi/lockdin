import { body, failure, json, LearningError, mutationOrigin, studentContext } from '@/lib/learning/server';

export async function GET() {
  try {
    const { db, profile } = await studentContext();
    const [config, outcome] = await Promise.all([
      db.from('student_introduction_settings').select('enabled').eq('singleton', true).single(),
      db.from('student_introduction').select('outcome').eq('student_id', profile.id).maybeSingle(),
    ]);
    if (config.error || outcome.error) throw config.error ?? outcome.error;
    return json({ available: config.data.enabled && !outcome.data });
  } catch (error) { return failure(error); }
}

export async function POST(request: Request) {
  try {
    mutationOrigin(request);
    const { db, profile } = await studentContext();
    const { outcome } = await body(request, 512);
    if (outcome !== 'completed' && outcome !== 'skipped') throw new LearningError(400, 'Choose a valid introduction outcome.');
    const result = await db.from('student_introduction').upsert({ student_id: profile.id, outcome }, { onConflict: 'student_id', ignoreDuplicates: true });
    if (result.error) throw result.error;
    return json({ ok: true });
  } catch (error) { return failure(error); }
}

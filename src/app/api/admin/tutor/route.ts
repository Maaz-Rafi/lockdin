import { adminContext, audit, body, failure, json, LearningError } from '@/lib/learning/server';
import { adminOverview } from '@/lib/tutor/admin';
import { saveGoogleKey, testVoice } from '@/lib/tutor/voice';

export async function GET(request: Request) {
  try {
    const { db } = await adminContext(request);
    return json(await adminOverview(db));
  } catch (error) {
    return failure(error);
  }
}

/** "Test this voice": says one short line with the real company, so a wrong key shows up before students arrive. */
export async function POST(request: Request) {
  try {
    const { db, actor } = await adminContext(request);
    const input = await body(request, 8000);
    if (input.action === 'save-google-key') {
      const result = await saveGoogleKey(db, typeof input.key === 'string' ? input.key : '');
      // The key itself is never logged, stored in the database or sent back.
      if (result.ok) await audit(db, actor, 'tutor_google_key', 'tutor_voice', 'google');
      return json(result);
    }
    if (input.action !== 'test-voice' || (input.voice !== 'google' && input.voice !== 'puck')) throw new LearningError(400, 'Unknown action.');
    return json(await testVoice(db, input.voice));
  } catch (error) {
    return failure(error);
  }
}

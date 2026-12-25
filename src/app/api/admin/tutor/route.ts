import { adminContext, body, failure, json, LearningError } from '@/lib/learning/server';
import { adminOverview } from '@/lib/tutor/admin';
import { testVoice } from '@/lib/tutor/voice';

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
    const { db } = await adminContext(request);
    const input = await body(request, 1000);
    if (input.action !== 'test-voice' || (input.voice !== 'google' && input.voice !== 'puck')) throw new LearningError(400, 'Unknown action.');
    return json(await testVoice(db, input.voice));
  } catch (error) {
    return failure(error);
  }
}

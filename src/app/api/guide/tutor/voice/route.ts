import { failure } from '@/lib/learning/server';
import { voiceForRef } from '@/lib/tutor/server';
import { media, tutorViewer } from '@/lib/tutor/viewer';

/** 204 means "no voice for this line": the board keeps going with captions. */
export async function GET(request: Request) {
  try {
    const query = new URL(request.url).searchParams;
    const { db, who } = await tutorViewer(query.get('preview') === '1');
    const audio = await voiceForRef(db, { topic: query.get('topic'), doubt: query.get('doubt'), say: query.get('say'), ref: query.get('ref') }, who);
    return audio ? media(audio, 'audio/mpeg') : new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return failure(error);
  }
}

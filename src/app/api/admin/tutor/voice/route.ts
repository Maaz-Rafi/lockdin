import { adminContext, audit, body, failure, json, LearningError } from '@/lib/learning/server';
import { cloneFile, cloneOverview, forgetClone, missingLines, saveLine, saveRecording, switchClone } from '@/lib/tutor/clone';
import { isId } from '@/lib/tutor/server';

/** The cloned voice: its state, the lines of one chapter that are missing, or a file the browser needs to speak. */
export async function GET(request: Request) {
  try {
    const { db } = await adminContext(request);
    const query = new URL(request.url).searchParams;
    const file = query.get('file');
    if (file) return cloneFile(file);
    const unit = query.get('unit');
    if (unit === null) return json(await cloneOverview(db));
    if (!isId(unit)) throw new LearningError(404, 'That chapter was not found.');
    return json(await missingLines(db, unit));
  } catch (error) {
    return failure(error);
  }
}

async function bytes(request: Request, limit: number) {
  const parts: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  for (let part = await reader?.read(); part && !part.done; part = await reader!.read()) {
    size += part.value.byteLength;
    if (size > limit) {
      await reader!.cancel();
      throw new LearningError(413, 'That sound is too long.');
    }
    parts.push(part.value);
  }
  return Buffer.concat(parts);
}

/** A new recording, or one finished line. */
export async function PUT(request: Request) {
  try {
    const { db, actor } = await adminContext(request);
    const query = new URL(request.url).searchParams;
    const line = query.get('line');
    if (line) {
      await saveLine(query.get('voice') ?? '', line, await bytes(request, 1500000));
      return json({ saved: true });
    }
    if (query.get('consent') !== 'yes') throw new LearningError(400, 'Tick the box first: the voice must be yours, or its owner must have agreed.');
    const voice = await saveRecording(await bytes(request, 1200000));
    await audit(db, actor, 'tutor_voice_saved', 'tutor_voice', voice.id);
    return json({ voice });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    const { db, actor } = await adminContext(request);
    const input = await body(request, 1000);
    if (input.action === 'switch' && typeof input.on === 'boolean') await switchClone(input.on);
    else if (input.action === 'forget') await forgetClone();
    else throw new LearningError(400, 'Unknown action.');
    await audit(db, actor, `tutor_voice_${input.action}`, 'tutor_voice', 'own');
    return json({ saved: true });
  } catch (error) {
    return failure(error);
  }
}

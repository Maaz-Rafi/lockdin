import { after } from 'next/server';
import { adminContext, audit, body, failure, json, LearningError } from '@/lib/learning/server';
import { adminChapter, editTopic, publishChapter, redrawPicture } from '@/lib/tutor/admin';
import { runChapterJob, runRewrite, startChapterJob, startRewrite } from '@/lib/tutor/generate';
import { recordEdits, runRecording } from '@/lib/tutor/record';
import { isId } from '@/lib/tutor/server';

export const maxDuration = 300;

type Params = { params: Promise<{ unitId: string }> };

export async function GET(request: Request, { params }: Params) {
  try {
    const { db } = await adminContext(request);
    return json(await adminChapter(db, (await params).unitId));
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request, { params }: Params) {
  try {
    const { db, actor } = await adminContext(request);
    const { unitId } = await params;
    if (!isId(unitId)) throw new LearningError(404, 'That chapter was not found.');
    const input = await body(request, 200000);
    const log = (action: string) => audit(db, actor, action, 'tutor_chapter', unitId);
    switch (input.action) {
      case 'write': {
        const job = await startChapterJob(db, unitId);
        // The page gets its answer now; the writing goes on in the background and reports its progress.
        after(() => runChapterJob(job));
        await log('tutor_write');
        return json({ started: true });
      }
      case 'publish':
      case 'record':
      case 'hide': {
        const recording = await publishChapter(db, unitId, input.action);
        if (recording) after(() => runRecording(recording));
        await log(`tutor_${input.action}`);
        return json({ saved: true, recording: Boolean(recording) });
      }
      case 'edit': {
        const lesson = await editTopic(db, unitId, input.topicId, input.title, input.lesson);
        after(() => recordEdits(db, String(input.topicId)));
        await log('tutor_edit');
        return json({ lesson });
      }
      case 'rewrite': {
        if (!isId(input.topicId)) throw new LearningError(404, 'That topic was not found.');
        const topicId = input.topicId;
        const job = await startRewrite(db, unitId, topicId);
        after(async () => { if (await runRewrite(job)) await recordEdits(db, topicId); });
        await log('tutor_rewrite');
        return json({ started: true });
      }
      case 'redraw':
        return json({ lesson: await redrawPicture(db, unitId, input.topicId, input.beat) });
      case 'forget': {
        if (!isId(input.doubtId)) throw new LearningError(404, 'That answer was not found.');
        const { error } = await db.from('tutor_doubts').update({ shared: false }).eq('id', input.doubtId);
        if (error) throw new LearningError(503, 'That answer could not be removed. Please try again.');
        await log('tutor_forget_doubt');
        return json({ saved: true });
      }
      default:
        throw new LearningError(400, 'Unknown action.');
    }
  } catch (error) {
    return failure(error);
  }
}

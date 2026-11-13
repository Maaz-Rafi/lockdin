import { body, failure, json, mutationOrigin } from '@/lib/learning/server';
import { change } from '@/lib/hub/actions';
import { history, overview } from '@/lib/hub/read';
import { hubContext, uuid, verifyAccess, value, people } from '@/lib/hub/server';
import { draftUploads, uploadStatus } from '@/lib/hub/media';

export async function GET(request: Request) {
  try {
    const context = await hubContext();
    const params = new URL(request.url).searchParams;
    if (params.has('hidden')) {
      const rows = value(await context.db.from('hub_hidden').select('hidden_id').eq('student_id',context.profile.id)) ?? [];
      return json({ hidden:[...(await people(context.db,rows.map(row=>row.hidden_id))).values()] });
    }
    const space = params.get('space');
    if (space) {
      const id = uuid(space,'discussion');
      if (!params.has('upload') && !params.has('uploads')) return json(await history(context,id,params));
      await verifyAccess(context.db,context.profile.id,id);
      const result = params.has('upload') ? await uploadStatus(context,id,uuid(params.get('upload'),'attachment')) : await draftUploads(context,id);
      await verifyAccess(context.db,context.profile.id,id);
      return json(result);
    }
    const result = await overview(context);
    await verifyAccess(context.db,context.profile.id);
    return json(result);
  } catch (error) { return failure(error); }
}

export async function POST(request: Request) {
  try {
    mutationOrigin(request);
    return json(await change(await hubContext(),await body(request,14000)));
  } catch (error) { return failure(error); }
}

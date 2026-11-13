import { failure, LearningError } from '@/lib/learning/server';
import { hubContext, uuid, value, verifyAccess } from '@/lib/hub/server';
import { streamMedia } from '@/lib/hub/media';

export async function GET(request:Request,{params}:{params:Promise<{id:string}>}) {
  try {
    const {db,profile} = await hubContext();
    const id = uuid((await params).id,'attachment');
    const item = value(await db.from('hub_media').select('id,space_id,student_id,message_id,lease,kind,page_count')
      .eq('id',id).eq('state','ready').gt('expires_at',new Date().toISOString()).maybeSingle());
    if (!item || !item.lease || (!item.message_id && item.student_id!==profile.id))
      throw new LearningError(404,'Attachment not available.');
    await verifyAccess(db,profile.id,item.space_id);
    if (item.message_id) {
      const parent = value(await db.from('hub_messages').select('author_id').eq('id',item.message_id)
        .eq('space_id',item.space_id).is('deleted_at',null).maybeSingle());
      if (!parent) throw new LearningError(404,'Attachment not available.');
      if (parent.author_id) {
        const hidden = value(await db.from('hub_hidden').select('student_id').eq('student_id',profile.id)
          .eq('hidden_id',parent.author_id).maybeSingle());
        if (hidden) throw new LearningError(404,'Attachment not available.');
      }
    }
    return await streamMedia(db,item,request);
  } catch (error) { return failure(error); }
}

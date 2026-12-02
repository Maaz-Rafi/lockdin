import { after } from 'next/server';
import { body, failure, json, LearningError, mutationOrigin, rateLimit, studentContext } from '@/lib/learning/server';
import { documentFields, originalBucket, originalPath, ownedDocument, privateFormats, removeDocumentObjects } from '@/lib/learning/private-documents';
import { triggerProductionWorker } from '@/lib/learning/trigger-worker';

export async function GET(request:Request) {
  try {
    const manage=new URL(request.url).searchParams.has('manage');
    const { db, profile } = await studentContext(!manage);
    const result = await db.from('study_personal_documents').select(manage?'id,title':documentFields).eq('user_id', profile.id)
      .in('status', ['queued', 'processing', 'ready', 'failed']).order('created_at', { ascending: false }).limit(250);
    if (result.error) throw new Error();
    return json({ documents: result.data });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    mutationOrigin(request);
    const context = await studentContext(true);
    const { db, profile } = context;
    const input = await body(request, 4096);
    if (input.id) {
      const doc = await ownedDocument(db, profile.id, String(input.id));
      if (doc.status !== 'uploading') return json({ id: input.id, status: doc.status });
      if (Date.now() - Date.parse(doc.created_at) > 10 * 60_000)
        throw new LearningError(409, 'This upload expired. Select the file again.');
      const bucket = db.storage.from(originalBucket);
      const path = originalPath(profile.id, doc.id);
      const uploaded = await bucket.info(path);
      const info = uploaded.data;
      if (uploaded.error || !info) throw new LearningError(409, 'The file has not finished uploading.');
      if (Number(info.size) !== doc.file_size || info.contentType !== doc.mime_type) {
        await bucket.remove([path]);
        throw new LearningError(400, 'The uploaded file size or format did not match the ticket.');
      }
      const queued = await db.from('study_personal_documents').update({ status: 'queued', purge_after: null })
        .eq('id', doc.id).eq('user_id', profile.id).eq('status', 'uploading').select('id').maybeSingle();
      if (queued.error) throw new Error();
      if (!queued.data) throw new LearningError(409, 'The upload state changed. Refresh your sources.');
      after(async () => {
        await triggerProductionWorker();
      });
      return json({ id: input.id, status: 'queued' });
    }
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    const extension = name.split('.').at(-1)?.toLowerCase() || '';
    const mime = Object.hasOwn(privateFormats, extension) ? privateFormats[extension as keyof typeof privateFormats] : '';
    const size = Number(input.size);
    if (!name || name.length > 240 || /[\\/\x00-\x1f]/.test(name) || !mime ||
        !Number.isInteger(size) || size < 1 || size > 20 * 1024 * 1024)
      throw new LearningError(400, 'Choose a PDF, PPT, PPTX, DOCX, TXT, JPG or PNG file up to 20 MB.');
    await rateLimit(db, `private-upload:${profile.id}`, 12, 3600);
    const reservation = await db.rpc('reserve_study_document', {
      p_owner: profile.id, p_title: name, p_mime: mime, p_size: size,
    });
    if (reservation.error) throw new Error();
    if (!reservation.data) throw new LearningError(409, 'Your private document storage limit has been reached. Delete a source or wait for expired uploads to clear.');
    const id = reservation.data;
    const path = originalPath(profile.id, id);
    const ticket = await db.storage.from(originalBucket).createSignedUploadUrl(path);
    if (ticket.error) {
      await db.from('study_personal_documents').delete().eq('id', id).eq('status', 'uploading');
      throw new Error();
    }
    return json({ id: `document-${id}`, path, token: ticket.data.token, mime }, 201);
  } catch (error) {
    return failure(error);
  }
}

export async function PATCH(request:Request){
  try {
    mutationOrigin(request);
    const {db,profile}=await studentContext(true);
    const doc=await ownedDocument(db,profile.id,new URL(request.url).searchParams.get('id')||'');
    const {title}=await body(request,1000);
    if(typeof title!=='string'||!title.trim()||title.trim().length>200)throw new LearningError(400,'Enter a source name up to 200 characters.');
    const result=await db.from('study_personal_documents').update({title:title.trim()}).eq('id',doc.id).eq('user_id',profile.id)
      .neq('status','deleted').select('id,title').maybeSingle();
    if(result.error)throw result.error;
    if(!result.data)throw new LearningError(404,'Document not found.');
    return json({document:result.data});
  }catch(error){return failure(error);}
}

export async function DELETE(request: Request) {
  try {
    mutationOrigin(request);
    const { db, profile } = await studentContext();
    const doc = await ownedDocument(db, profile.id, new URL(request.url).searchParams.get('id') || '');
    const removed = await db.rpc('delete_study_document', { p_id: doc.id, p_owner: profile.id });
    if (removed.error) throw new Error();
    if (removed.data) {
      // The worker repeats cleanup after all outstanding signed upload tickets expire.
      await removeDocumentObjects(db, profile.id, doc.id).catch(() => {});
    }
    return json({ deleted: true });
  } catch (error) {
    return failure(error);
  }
}

import 'server-only';
import { LearningError } from '@/lib/learning/server';
import { integer, plain, posting, uuid, required, value, verifyAccess, type HubContext } from './server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { communityPdfUnavailable } from './shared';

export const quarantine = 'hub-quarantine';
export const previews = 'hub-previews';
const formats: Record<string,string> = {
  'image/jpeg':'image','image/png':'image','image/webp':'image',
  'audio/webm':'voice','audio/ogg':'voice','audio/mp4':'voice',
};
export const previewPath = (id:string, lease:string, kind:string, page = 1) =>
  `${id}/${lease}/${kind==='voice' ? 'audio.m4a' : `page-${page}.jpg`}`;

export async function uploadStatus(context: HubContext, space: string, id: string) {
  const row = value(await context.db.from('hub_media').select('id,filename,kind,state,page_count,bytes,expires_at')
    .eq('student_id',context.profile.id).eq('space_id',space).eq('id',id).maybeSingle());
  if (!row || Date.parse(row.expires_at)<=Date.now()) throw new LearningError(404,'Attachment not available.');
  return { media:row };
}

export async function draftUploads(context:HubContext, space:string) {
  return { media:value(await context.db.from('hub_media').select('id,filename,kind,state,page_count,bytes,expires_at')
    .eq('student_id',context.profile.id).eq('space_id',space).is('message_id',null)
    .in('state',['queued','processing','ready','failed']).gt('expires_at',new Date().toISOString())
    .order('created_at',{ascending:false}).limit(20)) ?? [] };
}

export async function manageUpload(context:HubContext, space:string, input:Record<string,unknown>) {
  const { db, profile } = context;
  if (input.action!=='mediaRemove') await posting(context,space);
  else await verifyAccess(db,profile.id,space);
  if (input.action==='upload') {
    const filename = plain(input.filename,200,'filename',true);
    const mime = plain(input.mime,50,'file type').toLowerCase().split(';')[0];
    if (mime==='application/pdf' || /\.pdf$/i.test(filename.trim()))
      throw new LearningError(400,communityPdfUnavailable);
    const kind = formats[mime];
    if (!kind || input.rights!==true || /[\u0000-\u001f\\/]/.test(filename))
      throw new LearningError(400,'Choose a supported file and confirm you have permission to share it.');
    const bytes = integer(input.bytes,1,10485760,'file size');
    const id = value(await db.rpc('hub_media_reserve',{p_student:profile.id,p_space:space,p_values:{filename,mime,kind,bytes}}));
    const path = `${profile.id}/${id}`;
    const ticket = required(await db.storage.from(quarantine).createSignedUploadUrl(path));
    return { id, uploadUrl:ticket.signedUrl };
  }
  const id = uuid(input.media,'attachment');
  const row = value(await db.from('hub_media').select('kind,state,bytes,original_path,created_at,expires_at')
    .eq('id',id).eq('space_id',space).eq('student_id',profile.id).maybeSingle());
  if (!row || Date.parse(row.expires_at)<=Date.now()) throw new LearningError(404,'Attachment not available.');
  if (input.action==='mediaRemove') {
    const removal=db.from('hub_media').update({state:'removed'}).eq('id',id).eq('student_id',profile.id).neq('state','purged');
    if (input.draftOnly===true) removal.is('message_id',null);
    value(await removal);
    return {};
  }
  if (row.kind==='pdf') throw new LearningError(400,communityPdfUnavailable);
  if (row.state!=='uploading') return uploadStatus(context,space,id);
  if (Date.now()-Date.parse(row.created_at)>10*60_000) throw new LearningError(410,'This upload ticket has expired.');
  const info = required(await db.storage.from(quarantine).info(row.original_path));
  if (Number(info.size)!==row.bytes) {
    value(await db.from('hub_media').update({state:'failed'}).eq('id',id).eq('state','uploading'));
    throw new LearningError(400,'The uploaded file size did not match.');
  }
  value(await db.from('hub_media').update({state:'queued'}).eq('id',id).eq('state','uploading'));
  return uploadStatus(context,space,id);
}

export async function streamMedia(db:SupabaseClient, row:{id:string;lease:string;kind:string;page_count:number}, request:Request) {
  const page = Number(new URL(request.url).searchParams.get('page') ?? 1);
  if (!Number.isInteger(page) || page<1 || page>Math.max(1,row.page_count))
    throw new LearningError(404,'Preview page not found.');
  const object = previewPath(row.id,row.lease,row.kind,page);
  const headers = new Headers({'Content-Type':row.kind==='voice'?'audio/mp4':'image/jpeg',
    'Cache-Control':'private, no-store','Content-Disposition':'inline','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});
  const range = request.headers.get('range');
  if (row.kind==='voice' && range && /^bytes=(?:\d+-\d*|-\d+)$/.test(range)) {
    const {signedUrl} = required(await db.storage.from(previews).createSignedUrl(object,30));
    const upstream = await fetch(signedUrl,{headers:{Range:range},signal:request.signal,cache:'no-store',redirect:'error'});
    if (!upstream.ok && upstream.status!==416) throw new LearningError(503,'The recording is unavailable.');
    for (const key of ['accept-ranges','content-length','content-range']) {
      const header = upstream.headers.get(key);
      if (header) headers.set(key,header);
    }
    return new Response(upstream.body,{status:upstream.status,headers});
  }
  const {data,error} = await db.storage.from(previews).download(object,{}, {signal:request.signal}).asStream();
  if (error || !data) throw new LearningError(503,'The preview is unavailable.');
  return new Response(data,{headers});
}

import 'server-only';
import { LearningError } from '@/lib/learning/server';
import { uuid, required, value, verifyAccess, type HubContext } from './server';
import type { SupabaseClient } from '@supabase/supabase-js';

export const quarantine = 'hub-quarantine';
export const previews = 'hub-previews';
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
    .in('state',['uploading','queued','processing','ready','failed']).gt('expires_at',new Date().toISOString())
    .order('created_at',{ascending:false}).limit(20)) ?? [] };
}

export async function removeDraftUpload(context:HubContext, space:string, media:unknown) {
  const {db,profile}=context;
  await verifyAccess(db,profile.id,space);
  const id=uuid(media,'attachment');
  const row=value(await db.from('hub_media').update({state:'removed'}).eq('id',id).eq('space_id',space)
    .eq('student_id',profile.id).is('message_id',null).neq('state','purged').select('id').maybeSingle());
  if(!row)throw new LearningError(404,'Attachment not available.');
  return {};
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

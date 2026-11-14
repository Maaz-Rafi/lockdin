import { body, failure, json, LearningError, workerContext } from '@/lib/learning/server';
import { canDownloadProfessor } from '@/lib/learning/materials.mjs';
import { integer, plain, required, uuid, value } from '@/lib/hub/server';
import { previewPath, previews, quarantine } from '@/lib/hub/media';

async function purge(db:Awaited<ReturnType<typeof workerContext>>['db']) {
  const now = new Date();
  const stale = new Date(now.getTime()-2.25*3600_000).toISOString();
  const ready = value(await db.from('hub_media').select('id,original_path').eq('state','ready').is('source_purged_at',null)
    .lt('created_at',stale).limit(10)) ?? [];
  for (const row of ready) {
    value(await db.storage.from(quarantine).remove([row.original_path]));
    value(await db.from('hub_media').update({source_purged_at:now.toISOString()}).eq('id',row.id));
  }
  const rows = value(await db.from('hub_media').select('id,original_path,state,lease,created_at,expires_at,lease_until')
    .neq('state','purged').lt('created_at',stale)
    .or(`expires_at.lte.${now.toISOString()},state.in.(uploading,failed,removed)`).limit(10)) ?? [];
  for (const row of rows) {
    if (row.lease_until && Date.parse(row.lease_until)>now.getTime()-2.25*3600_000) continue;
    const folders = value(await db.storage.from(previews).list(row.id,{limit:10})) ?? [];
    for (const folder of folders) {
      const prefix = `${row.id}/${folder.name}`;
      const files = value(await db.storage.from(previews).list(prefix,{limit:50})) ?? [];
      if (files.length) value(await db.storage.from(previews).remove(files.map(file=>`${prefix}/${file.name}`)));
    }
    value(await db.storage.from(quarantine).remove([row.original_path]));
    value(await db.from('hub_media').update({state:'purged'}).eq('id',row.id).eq('state',row.state));
  }
}

export async function POST(request:Request) {
  try {
    const {db} = await workerContext(request);
    const input = await body(request,8000);
    if (input.action==='purge') { await purge(db); return json({}); }
    if (input.action==='claim') {
      value(await db.from('worker_heartbeats').upsert({
        id:'community-media',last_seen_at:new Date().toISOString(),
        supported_mimes:input.voice===true?['audio/mp4']:[],
      }));
      const jobs = value(await db.rpc('hub_media_claim',{p_voice:input.voice===true})) ?? [];
      const job = jobs[0];
      if (!job) return json({ job:null });
      const settings = required(await db.from('hub_settings').select('voice_seconds,file_kinds,image_mb,pdf_mb,voice_mb').single());
      const signed = required(await db.storage.from(quarantine).createSignedUrl(job.original_path,120));
      return json({ job:{id:job.id,lease:job.lease,mime:job.mime,kind:job.kind,bytes:job.bytes,
        download:signed.signedUrl, voiceSeconds:settings.voice_seconds,
        allowed:settings.file_kinds.includes(job.kind) && job.bytes<=(job.kind==='image'?settings.image_mb:job.kind==='pdf'?settings.pdf_mb:settings.voice_mb)*1048576} });
    }
    const id = uuid(input.id,'job');
    const lease = uuid(input.lease,'lease');
    const job = value(await db.from('hub_media').select('id,kind,lease,original_path,state')
      .eq('id',id).eq('lease',lease).eq('state','processing').gt('lease_until',new Date().toISOString()).maybeSingle());
    if (!job) throw new LearningError(409,'The worker lease expired.');
    if (input.action==='fail') {
      value(await db.from('hub_media').update({state:'failed'}).eq('id',id).eq('lease',lease).eq('state','processing'));
      return json({});
    }
    if (input.action==='prepare') {
      const checksum = plain(input.checksum,64,'checksum',true);
      if (!/^[a-f0-9]{64}$/.test(checksum)) throw new LearningError(400,'Invalid checksum.');
      const versions = value(await db.from('resource_versions').select('id,resource_id,status,permission')
        .eq('checksum',checksum).limit(100)) ?? [];
      const blocked = await Promise.all(versions.map(async version=>{
        const resource = value(await db.from('resources').select('category,status,preview_enabled,distribution_approved,distribution_permission,file_kind,active_version_id,subject_id,unit_id')
          .eq('id',version.resource_id).maybeSingle());
        if (!resource || !canDownloadProfessor(resource,version) || !resource.unit_id) return true;
        const [subject,chapter] = await Promise.all([
          db.from('subjects').select('id').eq('id',resource.subject_id).eq('status','published').maybeSingle(),
          db.from('units').select('id').eq('id',resource.unit_id).eq('status','published').maybeSingle(),
        ]);
        return !value(subject) || !value(chapter);
      }));
      if (versions.length===100 || blocked.some(Boolean)) throw new LearningError(403,'This file is a protected Vault original.');
      const count = integer(input.pages,1,job.kind==='pdf'?40:1,'preview count');
      const tickets = await Promise.all(Array.from({length:count},async(_,index)=>
        required(await db.storage.from(previews).createSignedUploadUrl(previewPath(id,lease,job.kind,index+1))).signedUrl));
      return json({tickets});
    }
    if (input.action==='complete') {
      const count = integer(input.pages,1,job.kind==='pdf'?40:1,'preview count');
      const files = value(await db.storage.from(previews).list(`${id}/${lease}`,{limit:41})) ?? [];
      let bytes = 0;
      for (let page=1;page<=count;page++) {
        const expected = previewPath(id,lease,job.kind,page).split('/').at(-1);
        const size = Number(files.find(file=>file.name===expected)?.metadata?.size);
        if (!Number.isSafeInteger(size) || size<=0) throw new LearningError(409,'Processed files are incomplete.');
        bytes += size;
      }
      if (bytes>10*1048576) throw new LearningError(400,'Rendered files exceeded the storage limit.');
      const saved = value(await db.rpc('hub_media_publish',{p_id:id,p_lease:lease,p_pages:count,p_bytes:bytes}));
      if (!saved) throw new LearningError(409,'The attachment could not be published.');
      return json({});
    }
    throw new LearningError(400,'Unknown worker action.');
  } catch (error) { return failure(error); }
}

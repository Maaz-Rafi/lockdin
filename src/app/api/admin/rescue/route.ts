import { audit, adminContext, body, failure, json, LearningError, rateLimit } from '@/lib/learning/server';
import { matchesSyllabusFormat } from '@/lib/learning/syllabus-document-formats.mjs';
import { checked, deliverFile, fileDetails, rescueFile, rescueBucket, verifyContent, verifyFiles } from '@/lib/rescue/server';
import { contentOf, id, int, invalid, paperOf, windowOf } from '@/lib/rescue/validation';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';

export async function GET(request:Request) {
  try {
    const {db}=await adminContext(request);
    const file=new URL(request.url).searchParams.get('file');
    if(file) return deliverFile(db,await rescueFile(db,file),request,false);
    const results=await Promise.all([
      db.from('rescue_settings').select('*').single(),
      db.from('subjects').select('id,name,code,status').eq('status','published').order('sort_order'),
      db.from('rescue_subjects').select('*'),
      db.from('rescue_papers').select('*,version:rescue_versions!rescue_papers_active_version_fkey(created_at)').order('updated_at',{ascending:false}),
      db.from('resources').select('id,title,subject_id').eq('category','short_written').eq('status','published'),
      db.from('rescue_attempts').select('id,paper_id,state,attempt_no,updated_at,evaluation_failed,evaluation_until,has_feedback:evaluation->total').order('updated_at',{ascending:false}).limit(100),
      db.from('rescue_files').select('id,subject_id,name,purpose,mime,size,verified,render_state').order('created_at',{ascending:false}).limit(500),
      db.from('units').select('id,subject_id,name').eq('status','published').order('sort_order'),
    ]);
    const [settings,subjects,content,papers,notes,attempts,files,chapters]=results.map(result=>checked(result));
    return json({settings,subjects,content,papers,notes,attempts,files,chapters});
  } catch(error){return failure(error);}
}
export async function POST(request:Request) {
  try {
    const {db,actor}=await adminContext(request);
    const input=await body(request,750000);
    const action=input.action;
    if(action==='settings'){
      const {opensAt,closesAt}=windowOf(input);
      if(!['closed','schedule'].includes(String(input.override))) invalid('Use the schedule or close the portal. A permanent open override is not supported.');
      if(input.enabled===true&&input.override==='schedule'&&(!opensAt||!closesAt))
        invalid('Set both opening and closing dates before enabling the scheduled Rescue Kit.');
      checked(await db.from('rescue_settings').update({enabled:input.enabled===true,opens_at:opensAt,closes_at:closesAt,
        override:input.override,show_history:input.history===true,show_countdown:input.countdown===true,
        grace_minutes:int(input.grace,0,30)}).eq('id',true));
      await audit(db,actor,'rescue.settings','rescue','schedule');
      return json({ok:true});
    }
    const subject=id(input.subject);
    if(!checked(await db.from('subjects').select('id').eq('id',subject).eq('status','published').maybeSingle())) invalid('Choose a published subject.');
    if(action==='subject'){
      const {opensAt,closesAt}=windowOf(input);
      const publish=input.publish===true;
      const content=contentOf(input.content,publish);
      if(publish)await verifyContent(db,subject,content);
      checked(await db.from('rescue_subjects').upsert({subject_id:subject,enabled:input.enabled===true,
        opens_at:opensAt,closes_at:closesAt,draft:content,...(publish?{published:content}:input.unpublish===true?{published:null}:{})}));
    } else if(action==='ticket'){
      const file=fileDetails(input), size=int(input.size,1,20*1024*1024);
      if(input.rights!==true) invalid('Confirm you are authorized to upload and distribute this material.');
      await rateLimit(db,'rescue-upload:'+actor,30);
      const fileId=randomUUID();
      const ticket=checked(await db.storage.from(rescueBucket).createSignedUploadUrl(fileId,{upsert:false}));
      checked(await db.from('rescue_files').insert({id:fileId,subject_id:subject,name:file.name,mime:file.mime,purpose:file.purpose,size}));
      return json({id:fileId,uploadUrl:ticket?.signedUrl,mime:file.mime});
    } else if(action==='complete'){
      const file=await rescueFile(db,input.file);
      if(file.subject_id!==subject) invalid('Choose a file from this subject.');
      if(!file.verified){
        const blob=checked(await db.storage.from(rescueBucket).download(file.id));
        if(!blob||blob.size!==file.size) invalid('The upload size could not be verified.');
        const bytes=Buffer.from(await blob!.arrayBuffer());
        const ext=file.name.split('.').pop()?.toLowerCase();
        let valid=false;
        if(ext==='pdf'||ext==='docx') valid=matchesSyllabusFormat(bytes,ext);
        else if(file.mime.startsWith('image/')){
          const image=await sharp(bytes,{limitInputPixels:25_000_000}).metadata().catch(()=>null);
          valid=image?.format===(ext==='png'?'png':'jpeg')&&(image.pages??1)===1;
        } else if(ext==='mp3') valid=bytes.length>10 && (bytes.subarray(0,3).toString()==='ID3'||(bytes[0]===255&&(bytes[1]&224)===224));
        else if(ext==='m4a') valid=bytes.length>16&&bytes.subarray(4,8).toString()==='ftyp';
        if(!valid) invalid('The file does not match the declared format.');
        checked(await db.from('rescue_files').update({verified:true,...(file.purpose==='quiz'?{render_state:'queued'}:{})}).eq('id',file.id));
      }
    } else if(action==='retryPreview'){
      const retried=checked(await db.from('rescue_files').update({render_state:'queued',render_lease:null,render_until:null})
        .eq('id',id(input.file)).eq('subject_id',subject).eq('purpose','quiz').eq('verified',true).eq('render_state','failed').select('id').maybeSingle());
      if(!retried)throw new LearningError(409,'Preview retry is only available for a verified quiz PDF whose previous render failed. Refresh the file status.');
    } else if(action==='paper'){
      const publish=input.publish===true;
      const definition=paperOf(input.definition,publish);
      if(publish&&definition.keyFile&&input.keyReviewed!==true) invalid('Confirm the uploaded answer key was mapped to the questions.');
      if(publish) await verifyFiles(db,subject,[[definition.keyFile,'key'],...definition.sections.flatMap(s=>s.questions.map(q=>[q.illustration,'illustration'] as [string|undefined,string]))]);
      let paperId=input.paper?id(input.paper):null;
      if(!paperId){
        const inserted=checked(await db.from('rescue_papers').insert({subject_id:subject,draft:definition}).select('id,updated_at').single());
        if(!inserted) throw new LearningError(503,'Could not create paper.');
        paperId=inserted.id;
        input.expected=inserted.updated_at;
      } else {
        const row=checked(await db.from('rescue_papers').update({draft:definition,updated_at:new Date().toISOString()})
          .eq('id',paperId).eq('subject_id',subject).eq('updated_at',String(input.expected)).eq('archived',false).select('updated_at').maybeSingle());
        if(!row) throw new LearningError(409,'This paper changed. Reload before saving.');
        input.expected=row.updated_at;
      }
      if(publish&&!checked(await db.rpc('rescue_publish_paper',{p_paper:paperId,p_expected:input.expected,p_definition:definition})))
        throw new LearningError(409,'The paper changed before publication.');
      await audit(db,actor,publish?'rescue.publish':'rescue.draft','rescue',paperId!);
      return json({id:paperId});
    } else if(action==='archive'||action==='unpublish'){
      const updated=checked(await db.from('rescue_papers').update({active_version:null,archived:action==='archive',updated_at:new Date().toISOString()})
        .eq('id',id(input.paper)).eq('subject_id',subject).select('id').maybeSingle());
      if(!updated)throw new LearningError(404,'This mock paper is no longer available. Refresh the paper list.');
    } else if(action==='deletePaper'){
      if(input.confirmed!==true) invalid('Confirm permanent deletion before removing this mock paper.');
      const paperId=id(input.paper);
      const found=checked(await db.from('rescue_papers').select('id').eq('id',paperId).eq('subject_id',subject).maybeSingle());
      if(!found)throw new LearningError(404,'This mock paper is no longer available.');
      const {deleteRescuePapersCascade}=await import('@/lib/learning/cascade-delete');
      await deleteRescuePapersCascade(db,[paperId]);
    } else if(action==='deleteFile'){
      if(input.confirmed!==true) invalid('Confirm permanent deletion before removing this file.');
      const fileId=id(input.file);
      const found=checked(await db.from('rescue_files').select('id').eq('id',fileId).eq('subject_id',subject).maybeSingle());
      if(!found)throw new LearningError(404,'This Rescue Kit file is no longer available.');
      const {deleteRescueFilesCascade}=await import('@/lib/learning/cascade-delete');
      await deleteRescueFilesCascade(db,[fileId]);
    } else return invalid('Choose a valid Rescue Kit action.');
    await audit(db,actor,'rescue.'+action,'rescue',subject);
    return json({ok:true});
  } catch(error){return failure(error);}
}

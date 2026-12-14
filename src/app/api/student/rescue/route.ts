import { body, catalog, failure, json, LearningError, mutationOrigin, studentContext, type StudentContext } from '@/lib/learning/server';
import { logActivity } from '@/lib/learning/activity-log';
import {
  applyPreviewWatermarkToImageBuffer,
  serveWatermarkedPdf,
  studentDisplayForWatermark,
} from '@/lib/learning/watermarks-server';
import { formatIstAccessDate, isPdfPayload } from '@/lib/learning/watermarks.mjs';
import { checked, deliverFile, gate, requireOpen, rescueBucket, rescueFile, versionFor } from '@/lib/rescue/server';
import { answersOf, id, int, studentPaper, uuidPattern } from '@/lib/rescue/validation';
import { evaluate } from '@/lib/rescue/evaluation';
import type { Content } from '@/lib/rescue/types';

export const maxDuration=100;

async function attempt(context:StudentContext, attemptId:string) {
  const row=checked(await context.db.from('rescue_attempts').select('id,version_id,paper_id,state').eq('id',attemptId)
    .eq('student_id',context.profile.id).maybeSingle());
  if(!row) throw new LearningError(404,'Attempt unavailable.');
  const version=await versionFor(context.db,row.version_id);
  return {row,paper:version.definition};
}

async function change(context:StudentContext, attemptId:string, action:string, revision?:number, answers?:object) {
  const row=checked(await context.db.rpc('rescue_attempt_change',{p_student:context.profile.id,p_attempt:attemptId,
    p_action:action,p_revision:revision??null,p_answers:answers??null}));
  if(row.error) throw new LearningError(row.error==='missing'?404:row.error==='closed'?403:409,
    row.error==='stale'?'Another tab saved a newer version. Reload before continuing.':
    row.error==='closed'?'This exam is currently outside its availability window.':'This attempt cannot be changed.');
  return row;
}

function view(row:Record<string,unknown>) {
  const {id,paper_id,attempt_no,state,remaining,deadline,revision,answers,submitted_at,submission_reason,evaluation,evaluation_failed,updated_at}=row;
  return {id,paper_id,attempt_no,state,remaining,deadline,revision,answers,submitted_at,submission_reason,evaluation,evaluation_failed,updated_at,serverNow:new Date().toISOString()};
}
export async function GET(request:Request){
  try{
    const context=await studentContext(true),{db,profile}=context;
    const params=new URL(request.url).searchParams;
    if(params.has('attempt')){
      const attemptId=id(params.get('attempt'));
      const {paper}=await attempt(context,attemptId);
      const row=await change(context,attemptId,'read');
      if(params.has('file')){
        const file=id(params.get('file'));
        const illustration=paper.sections.some(s=>s.questions.some(q=>q.illustration===file));
        const key=row.state==='submitted'&&paper.reveal&&paper.keyFile===file;
        if(!illustration&&!key) throw new LearningError(404,'File unavailable.');
        const stored = await rescueFile(db, file);
        if (key && isPdfPayload(stored.mime, stored.name)) {
          return await serveWatermarkedPdf({
            db,
            profile: context.profile,
            sourceBucket: rescueBucket,
            sourcePath: stored.id,
            sourceId: stored.id,
            versionOrChecksum: stored.render_lease || stored.id,
            downloadName: stored.name,
            signal: request.signal,
            metadata: { purpose: 'rescue_answer_key' },
          });
        }
        return deliverFile(db,stored,request,key);
      }
      if(params.has('export')){
        if(row.state!=='submitted') throw new LearningError(403,'Submit your exam first.');
        const footer = `Exported by ${studentDisplayForWatermark(context.profile)} · ${context.profile.email} · ${formatIstAccessDate()} · tapmi-lockd.in`;
        const text=[paper.title,...paper.sections.flatMap(section=>section.questions.map(q=>
          q.text+' ('+q.marks+' marks)\n'+(row.answers[q.id]?.text||'Unanswered'))), footer].join('\n\n');
        await logActivity(db, {
          userId: context.profile.id,
          feature: 'notes_download',
          action: 'rescue:export',
          status: 'completed',
          summary: `Exported ${paper.title}`,
        });
        return new Response(text,{headers:{'Content-Type':'text/plain; charset=utf-8','Content-Disposition':'attachment; filename="answer-sheet.txt"','Cache-Control':'private, no-store'}});
      }
      return json({attempt:view(row),paper:studentPaper(paper,row.state==='submitted'&&paper.reveal),
        ...(row.state==='submitted'&&paper.reveal&&paper.keyFile?{keyFile:paper.keyFile}:{})});
    }
    const status=await gate(context,null);
    const responseStatus={...status,serverNow:new Date().toISOString()};
    if(params.has('file')) requireOpen(status);
    if(!status.history&&status.state!=='open') return json({status:responseStatus,subjects:[]});
    const subjects=checked(await db.from('rescue_subjects').select('subject_id,subject:subjects!inner(id,name,code,slug,sort_order)')
      .eq('enabled',true).not('published','is',null).eq('subject.status','published'))??[];
    const order=subjects.map(entry=>entry.subject as unknown as {id:string;name:string;code:string;slug:string;sort_order:number})
      .filter(Boolean).sort((a,b)=>a.sort_order-b.sort_order||a.name.localeCompare(b.name));
    if(!params.has('subject')) return json({status:responseStatus,subjects:order});
    const selected=params.get('subject')??'';
    if(!uuidPattern.test(selected)||!order.some(item=>item.id===selected)){
      if(params.has('file'))throw new LearningError(404,'Subject unavailable.');
      return json({status:responseStatus,subjects:order});
    }
    const subject=selected;
    const subjectStatus=await gate(context,subject);
    if(params.has('file')) requireOpen(subjectStatus);
    const responseSubjectStatus={...subjectStatus,serverNow:new Date().toISOString()};
    if(!subjectStatus.history&&subjectStatus.state!=='open')return json({status:responseSubjectStatus,subjects:order});
    const history=checked(await db.from('rescue_attempts').select('id,version_id,paper_id,attempt_no,state,deadline,remaining,revision,updated_at,submitted_at,submission_reason,score:evaluation->total,paper:rescue_papers!inner(subject_id)')
      .eq('student_id',profile.id).eq('paper.subject_id',subject).order('updated_at',{ascending:false}).limit(50))??[];
    if(subjectStatus.state!=='open') return json({status:responseSubjectStatus,subjects:order,history:history.filter(row=>row.state==='submitted')});
    const info=checked(await db.from('rescue_subjects').select('published').eq('subject_id',subject).single());
    const content=info?.published as Content|null;
    if(params.has('file')){
      const file=id(params.get('file'));
      if(!content) throw new LearningError(404,'File unavailable.');
      const quiz=content.quizzes.find(q=>q.file===file);
      if(quiz)requireOpen(await gate(context,subject,quiz));
      if(!quiz&&file!==content.pack&&file!==content.audio)throw new LearningError(404,'File unavailable.');
      const stored=await rescueFile(db,file);
      if(quiz&&params.has('page')){
        const page=int(Number(params.get('page')),1,40);
        if(stored.render_state!=='ready'||page>stored.page_count)throw new LearningError(404,'Preview page unavailable.');
        const previewPath = file+'/'+stored.render_lease+'/'+page+'.jpg';
        const imgDownload = await db.storage.from(rescueBucket).download(previewPath, {}, { signal: request.signal });
        if (imgDownload.error || !imgDownload.data) throw new LearningError(503, 'Preview page is temporarily unavailable.');
        const stampedImg = await applyPreviewWatermarkToImageBuffer(
          Buffer.from(await imgDownload.data.arrayBuffer()),
          { studentName: studentDisplayForWatermark(context.profile) },
        );
        return new Response(new Uint8Array(stampedImg), {
          headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
        });
      }
      if(quiz&&!quiz.download)throw new LearningError(404,'Original unavailable.');
      if ((file === content.pack || Boolean(quiz)) && isPdfPayload(stored.mime, stored.name)) {
        return await serveWatermarkedPdf({
          db,
          profile: context.profile,
          sourceBucket: rescueBucket,
          sourcePath: stored.id,
          sourceId: stored.id,
          versionOrChecksum: stored.render_lease || stored.id,
          downloadName: stored.name,
          signal: request.signal,
          metadata: { subjectId: subject, purpose: stored.purpose },
        });
      }
      return deliverFile(db,stored,request,file===content.pack||Boolean(quiz));
    }
    const papers=checked(await db.from('rescue_papers').select('id,active_version').eq('subject_id',subject).eq('archived',false).not('active_version','is',null))??[];
    const visiblePapers=(await Promise.all(papers.map(async row=>{
      const {definition}=await versionFor(db,row.active_version);
      return (await gate(context,subject,definition)).state==='open'?{id:row.id,...studentPaper(definition)}:null;
    }))).filter(Boolean);
    const course=content ? await catalog(context) : null;
    const chapters=course?.chapters.filter(chapter=>chapter.subject_id===subject&&!content?.hiddenChapters?.includes(chapter.id))??[];
    const notes=course?.resources.filter(item=>content?.notes.includes(item.id)&&item.accessible&&chapters.some(chapter=>chapter.id===item.unit_id))??[];
    const checks=checked(await db.from('rescue_checks').select('item_id').eq('student_id',profile.id).eq('subject_id',subject));
    const quizzes=(await Promise.all((content?.quizzes??[]).map(async q=>{
      if((await gate(context,subject,q)).state!=='open')return null;
      const file=await rescueFile(db,q.file);
      return {...q,pageCount:file.render_state==='ready'?file.page_count:0};
    }))).filter(Boolean);
    const subjectMeta=order.find(item=>item.id===subject);
    const istHour=new Date().toISOString().slice(0,13);
    await logActivity(db,{
      userId:profile.id,
      feature:'rescue_kit',
      action:'rescue:open',
      status:'completed',
      summary:subjectMeta?`Opened ${subjectMeta.name} Rescue Kit`:'Opened Rescue Kit',
      correlationId:`rescue:open:${profile.id}:${subject}:${istHour}`,
      metadata:{subjectId:subject,subjectName:subjectMeta?.name},
    });
    return json({status:responseSubjectStatus,subjects:order,content:content?{...content,notes:undefined,quizzes}:null,chapters,notes,
      checks:checks?.map(row=>row.item_id),papers:visiblePapers,history});
  }catch(error){return failure(error);}
}

export async function POST(request:Request){
  try{
    mutationOrigin(request);
    const context=await studentContext(true),{db,profile}=context;
    const input=await body(request,550000);
    if(input.action==='check'){
      const subject=id(input.subject),item=id(input.item);
      requireOpen(await gate(context,subject));
      const info=checked(await db.from('rescue_subjects').select('published').eq('subject_id',subject).single());
      if(!(info?.published as Content|null)?.checks.some(check=>check.id===item)) throw new LearningError(404,'Checklist item unavailable.');
      if(input.done===true) checked(await db.from('rescue_checks').upsert({student_id:profile.id,subject_id:subject,item_id:item}));
      else checked(await db.from('rescue_checks').delete().eq('student_id',profile.id).eq('subject_id',subject).eq('item_id',item));
      return json({ok:true});
    }
    if(input.action==='start'){
      const result=checked(await db.rpc('rescue_start',{p_student:profile.id,p_paper:id(input.paper),p_request:id(input.requestId)}));
      await logActivity(db,{
        userId:profile.id,
        feature:'rescue_kit',
        action:'rescue:mock_start',
        status:'completed',
        summary:'Started Rescue Kit mock exam',
        correlationId:`rescue:start:${profile.id}:${input.requestId}`,
      });
      return json({id:result});
    }
    const attemptId=id(input.attempt);
    const {paper}=await attempt(context,attemptId);
    if(input.action==='evaluate'){
      const row=await change(context,attemptId,'read');
      if(row.state!=='submitted')throw new LearningError(403,'Submit your exam before requesting feedback.');
      await studentContext(true);
      const report=await evaluate(context,row,paper,request.signal);
      await change(context,attemptId,'read');
      await logActivity(db,{
        userId:profile.id,
        feature:'rescue_kit',
        action:'rescue:evaluate',
        status:'completed',
        summary:`Evaluated ${paper.title}`,
        correlationId:`rescue:eval:${attemptId}`,
        metadata:{costEstimated:true},
      });
      return json({report});
    }
    if(!['save','pause','resume','submit'].includes(String(input.action)))throw new LearningError(400,'Invalid attempt action.');
    const action=String(input.action);
    const row=await change(context,attemptId,action,int(input.revision,0,1_000_000),action==='resume'?undefined:answersOf(input.answers,paper));
    if(action==='submit'){
      await logActivity(db,{
        userId:profile.id,
        feature:'rescue_kit',
        action:'rescue:mock_submit',
        status:'completed',
        summary:`Submitted ${paper.title}`,
        correlationId:`rescue:submit:${attemptId}`,
      });
    }
    return json({attempt:view(row)});
  }catch(error){return failure(error);}
}

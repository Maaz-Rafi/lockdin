import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { LearningError, type StudentContext } from '@/lib/learning/server';
import { id, invalid, str } from './validation';
import type { Content, Paper } from './types';

export function checked<T>(result:{data:T;error:{code?:string;message:string}|null}):T {
  if(result.error){
    const {code,message}=result.error;
    if(code==='42501' || code==='22023') throw new LearningError(code==='42501'?403:400,message);
    throw new LearningError(503,'Rescue Kit data is temporarily unavailable.');
  }
  return result.data;
}
export async function gate(context:StudentContext, subject:string|null, window:object={}) {
  return checked(await context.db.rpc('rescue_gate',{p_student:context.profile.id,p_subject:subject,p_window:window})) as
    {state:string;opensAt:string|null;history:boolean};
}
export function requireOpen(status:{state:string}) {
  if(status.state!=='open') throw new LearningError(403,'This Rescue Kit resource is currently unavailable.');
}
export async function versionFor(db:SupabaseClient,version:string) {
  const row=checked(await db.from('rescue_versions').select('id,paper_id,definition').eq('id',version).maybeSingle());
  if(!row) throw new LearningError(404,'Mock paper version unavailable.');
  return {...row,definition:row.definition as Paper};
}
export async function feedbackContext(context:StudentContext, attemptId:string) {
  const row=checked(await context.db.from('rescue_attempts')
    .select('version_id,evaluation,paper:rescue_papers!inner(subject_id)')
    .eq('id',id(attemptId)).eq('student_id',context.profile.id).eq('state','submitted').maybeSingle());
  if(!row?.evaluation) throw new LearningError(404,'This practice report is unavailable.');
  const {definition}=await versionFor(context.db,row.version_id);
  const subject=(row.paper as unknown as {subject_id:string}).subject_id;
  if(!(await gate(context,subject,definition)).history) throw new LearningError(403,'This practice report is currently unavailable.');
  const questions=definition.sections.flatMap(section=>section.questions);
  return JSON.stringify({paper:definition.title,feedback:(row.evaluation.questions??[]).slice(0,12).map(
    (item:{id:string;feedback:string;deductions:string;revision:string})=>({
      question:questions.find(q=>q.id===item.id)?.text.slice(0,160),
      feedback:item.feedback.slice(0,220),deductions:item.deductions.slice(0,220),revision:item.revision.slice(0,140),
    }))}).slice(0,8500);
}
export async function rescueFile(db:SupabaseClient,file:unknown) {
  const row=checked(await db.from('rescue_files').select('*').eq('id',id(file)).maybeSingle());
  if(!row) throw new LearningError(404,'Rescue Kit file unavailable.');
  return row;
}
export async function verifyFiles(db:SupabaseClient,subject:string, entries:[string|undefined,string][]) {
  const present=entries.filter(([file])=>file);
  if(!present.length) return;
  const rows=checked(await db.from('rescue_files').select('id,purpose').eq('subject_id',subject).eq('verified',true).in('id',present.map(([file])=>file)));
  if(present.some(([file,purpose])=>!rows?.some(row=>row.id===file&&row.purpose===purpose))) invalid('Choose verified files from this subject.');
}
export async function verifyContent(db:SupabaseClient,subject:string,content:Content) {
  await verifyFiles(db,subject,[[content.pack,'pack'],[content.audio,'audio'],...content.quizzes.map(q=>[q.file,'quiz'] as [string,string])]);
  const viewOnly=content.quizzes.filter(q=>!q.download).map(q=>q.file);
  if(viewOnly.length){
    const ready=checked(await db.from('rescue_files').select('id').in('id',viewOnly).eq('render_state','ready'))??[];
    if(viewOnly.some(file=>!ready.some(row=>row.id===file))) invalid('Run the staging document processor and wait for view-only quiz previews before publishing.');
  }
  if(content.notes.length){
    const notes=checked(await db.from('resources').select('id').eq('subject_id',subject).eq('category','short_written').eq('status','published').in('id',content.notes));
    if(notes?.length!==content.notes.length) invalid('Feature published Short Written Notes from this subject.');
  }
}
const mimeFor:Record<string,string>={pdf:'application/pdf',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
 mp3:'audio/mpeg',m4a:'audio/mp4',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg'};
export const rescueBucket='rescue-private';
export function fileDetails(input:Record<string,unknown>) {
  const name=str(input.name,160,true).replace(/[\\/\p{C}]/gu,'_').toWellFormed();
  const ext=name.split('.').pop()?.toLowerCase()??'';
  const purpose=str(input.purpose,20,true);
  const extensions:Record<string,string[]>={pack:['pdf'],quiz:['pdf'],key:['pdf','docx'],audio:['mp3','m4a'],illustration:['png','jpg','jpeg']};
  if(!Object.hasOwn(extensions,purpose)||!extensions[purpose].includes(ext)) invalid('Choose a supported file for this field.');
  return {name,mime:mimeFor[ext],purpose,ext};
}
export async function deliverFile(db:SupabaseClient,file:{id:string;name:string;mime:string;verified:boolean;path?:string},request:Request,download:boolean) {
  if(!file.verified) throw new LearningError(404,'This file is not available.');
  const headers = new Headers({'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"sandbox; default-src 'none'",
    'Content-Type':file.mime});
  if(download) headers.set('Content-Disposition',`attachment; filename*=UTF-8''${encodeURIComponent(file.name).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16))}`);
  const range=request.headers.get('range');
  const path=file.path??file.id;
  if(range&&/^bytes=(?:\d+-\d*|-\d+)$/.test(range)){
    const signed=checked(await db.storage.from(rescueBucket).createSignedUrl(path,30));
    if(!signed) throw new LearningError(503,'File delivery is unavailable.');
    const response=await fetch(signed.signedUrl,{headers:{Range:range},redirect:'error',cache:'no-store',signal:request.signal});
    if(!response.ok&&response.status!==416) throw new LearningError(503,'File delivery is unavailable.');
    for(const key of ['content-range','content-length','accept-ranges']){
      const value=response.headers.get(key);if(value)headers.set(key,value);
    }
    return new Response(response.body,{status:response.status,headers});
  }
  const data=checked(await db.storage.from(rescueBucket).download(path,{}, {signal:request.signal}).asStream());
  if(!data)throw new LearningError(503,'File delivery is unavailable.');
  return new Response(data,{headers});
}

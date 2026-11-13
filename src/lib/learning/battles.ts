import 'server-only';
import type {SupabaseClient} from '@supabase/supabase-js';
import {inviteToken,oneOf,plain,sha256,uuid,value} from '@/lib/hub/server';
import {evidence,generate} from './question-generation';
import {canPreview} from './policy.mjs';
import {LearningError,rateLimit,type StudentContext} from './server';
import type {Catalog,LearningResource} from './types';

export const battleFields='id,subject_id,chapter_id,topic_id,difficulty,question,options,correct,explanation,source,evidence_excerpt,status,reviewed_at,created_at';
function exact<T extends number>(input:unknown,allowed:readonly T[],label:string):T {
  const result=allowed.find(item=>item===input);
  if(result==null)throw new LearningError(400,'Choose a valid '+label+'.');
  return result;
}
export function criteria(input:Record<string,unknown>){
  return {subject:uuid(input.subject,'subject'),chapter:input.chapter?uuid(input.chapter,'chapter'):null,
    topic:input.topic?uuid(input.topic,'topic'):null,difficulty:oneOf(input.difficulty,['easy','medium','hard'],'difficulty'),
    count:exact(input.count,[5,10,15],'question count')};
}
type Criteria=ReturnType<typeof criteria>;
type Course=Pick<Catalog,'subjects'|'chapters'|'topics'|'resources'>;
async function battleCourse(db:SupabaseClient,subjectId:string):Promise<Course>{
  const [subjects,chapters,resources]=await Promise.all([
    db.from('subjects').select('*').eq('status','published').eq('id',subjectId),
    db.from('units').select('*').eq('status','published').eq('subject_id',subjectId).order('sort_order'),
    db.from('resources').select('*').eq('status','published').eq('subject_id',subjectId).eq('is_ai_enabled',true).order('created_at'),
  ]);
  const units=value(chapters)??[];
  const topics=units.length?value(await db.from('topics').select('*').eq('status','published').in('unit_id',units.map(chapter=>chapter.id)))??[]:[];
  return {subjects:value(subjects)??[],chapters:units,topics,resources:(value(resources)??[]).map(item=>({
    ...item,accessible:canPreview(item,true),
  })) as LearningResource[]};
}
async function scopedCourse(db:SupabaseClient,input:Criteria){
  const course=await battleCourse(db,input.subject);
  const subject=course.subjects[0];
  const chapters=course.chapters.filter(chapter=>!input.chapter||chapter.id===input.chapter);
  const topic=course.topics.find(item=>item.id===input.topic&&item.unit_id===input.chapter&&!item.chapter_coverage);
  if(!subject||!chapters.length||(input.topic&&!topic))throw new LearningError(404,'Choose a published subject, chapter, and topic.');
  return {course,subject,chapters,topic};
}
export async function proposeBattleQuestions(db:SupabaseClient,input:Criteria,actor:string,signal:AbortSignal){
  const {course,subject,chapters,topic}=await scopedCourse(db,input);
  const available=value(await db.rpc('battle_bank_available',{p_subject:input.subject,p_chapter:input.chapter,p_topic:input.topic,p_difficulty:input.difficulty}))??0;
  const bank=value(await db.from('battle_bank').select('question,status,chapter_id,topic_id,source,difficulty').eq('subject_id',input.subject)
    .order('created_at',{ascending:false}).limit(180))??[];
  const drafts=bank.filter(item=>item.difficulty===input.difficulty&&item.status==='draft'&&(!input.chapter||item.chapter_id===input.chapter)&&(!input.topic||item.topic_id===input.topic)&&
    course.chapters.some(chapter=>chapter.id===item.chapter_id)&&(item.source.version?
      course.resources.some(file=>file.id===item.source.id&&file.active_version_id===item.source.version&&file.accessible):
      course.topics.some(topic=>topic.id===item.source.id))).length;
  if(available>=input.count||available+drafts>=input.count)return {available,pending:drafts};
  const scope=[input.subject,input.chapter,input.topic,input.difficulty].join(':');
  await rateLimit(db,'battle-generation:'+actor,4,3600);
  const lease=value(await db.rpc('battle_claim_generation',{p_scope:scope}));
  if(!lease)return {available,pending:drafts,generating:true};
  try{
    const passages=await evidence(db,topic?{...course,topics:[topic]}:course,chapters);
    const usable=chapters.flatMap((chapter,index)=>passages[index].length?[{chapter,passages:passages[index]}]:[]);
    if(!usable.length)throw new LearningError(422,'This selection needs more published academic evidence.');
    const count=input.count-available-drafts;
    const distribution=usable.slice(0,count);
    const result=await generate(AbortSignal.any([signal,AbortSignal.timeout(140000)]),subject.name+(topic?' — '+topic.name:''),
      distribution.map(item=>item.chapter),distribution.map(item=>item.passages),input.difficulty,count,bank.map(item=>item.question),true);
    const current=value(await db.from('battle_generation').select('scope').eq('scope',scope).eq('lease',lease)
      .gt('expires_at',new Date().toISOString()).maybeSingle());
    if(!current)throw new LearningError(409,'Generation timed out. Retry after refreshing.');
    const candidates=result.questions.map((question,index)=>{
      const source=result.sources[question.citation];
      return {subject_id:input.subject,chapter_id:source.chapter,topic_id:input.topic,difficulty:input.difficulty,
        question:question.question,options:question.options,correct:question.correctIndex,explanation:question.explanation,source,evidence_excerpt:result.evidenceQuotes?.[index]??'',
        fingerprint:sha256(question.question.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim())};
    });
    const saved=value(await db.from('battle_bank').upsert(candidates,{onConflict:'subject_id,difficulty,fingerprint',ignoreDuplicates:true}).select('id'));
    value(await db.from('battle_generation').update({status:'review',expires_at:new Date().toISOString()}).eq('scope',scope).eq('lease',lease));
    return {available,pending:drafts+(saved?.length??0)};
  }catch(error){
    await db.from('battle_generation').update({status:'failed',expires_at:new Date().toISOString()}).eq('scope',scope).eq('lease',lease);
    throw error;
  }
}
export async function battleChange(context:StudentContext,input:Record<string,unknown>,signal:AbortSignal){
  const {db,profile,paid}=context;
  const action=oneOf(input.action,['create','join','ready','answer','forfeit','report','invite'],'battle action');
  if(action!=='report'&&!paid)throw new LearningError(403,'An active subscription is required.','SUBSCRIPTION_REQUIRED');
  if(action==='create'){
    const settings=criteria(input);
    await scopedCourse(db,settings);
    const config={...settings,timer:exact(input.timer,[30,45,60],'timer'),visibility:oneOf(input.visibility,['public','private'],'visibility')};
    const request=uuid(input.requestId,'request');
    const invite=config.visibility==='private'?inviteToken():null;
    const result=value(await db.rpc('battle_create',{p_student:profile.id,p_request:request,p_config:config,p_invite_hash:invite?sha256(invite):null}));
    if(!result){
      const pending=await proposeBattleQuestions(db,settings,profile.id,signal);
      throw new LearningError(409,pending.generating?'A question set is already generating. Check again shortly.':
        pending.available+' of '+settings.count+' questions approved. '+pending.pending+' draft'+(pending.pending===1?' is':'s are')+' waiting for review.','BATTLE_REVIEW_REQUIRED');
    }
    const saved=invite?value(await db.from('ranked_battles').select('invite_hash').eq('id',result).eq('host',profile.id).maybeSingle()):null;
    return {id:result,invite:invite&&saved?.invite_hash===sha256(invite)?invite:null};
  }
  const room=input.room?uuid(input.room,'battle'):null;
  const details:Record<string,unknown>={};
  if(action==='join'&&!room){
    const token=plain(input.invite,64,'invite',true);
    if(!/^[A-Za-z0-9_-]{43}$/.test(token))throw new LearningError(404,'Battle invitation not found.');
    details.invite_hash=sha256(token);
  }else if(!room)throw new LearningError(400,'Choose a battle room.');
  if(action==='answer'||action==='report'){
    if(typeof input.round!=='number'||!Number.isInteger(input.round)||input.round<0||input.round>14)throw new LearningError(400,'Choose a valid round.');
    details.round=input.round;
  }
  if(action==='answer')details.choice=exact(input.choice,[0,1,2,3],'answer');
  if(action==='report')details.reason=plain(input.reason,500,'report reason',true);
  const invite=action==='invite'?inviteToken():null;
  if(invite)details.invite_hash=sha256(invite);
  const data=value(await db.rpc('battle_action',{p_student:profile.id,p_action:action,p_room:room,p_values:details}));
  if(data?.rejected)throw new LearningError(409,data.rejected);
  return invite?{...data,invite}:data;
}

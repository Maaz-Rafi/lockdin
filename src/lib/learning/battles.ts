import 'server-only';
import {createHmac,randomUUID} from 'node:crypto';
import type {SupabaseClient} from '@supabase/supabase-js';
import {oneOf,plain,sha256,uuid,value} from '@/lib/hub/server';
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

function battleInvite(host: string, request: string, nonce: string) {
  // Derive a recoverable invite without storing the bearer token in the database.
  return createHmac('sha256', process.env.SUPABASE_SERVICE_ROLE_KEY!)
    .update(`lockdin:ranked-invite:v1:${host}:${request}:${nonce}`)
    .digest('base64url');
}

async function createBattle(context: StudentContext, input: Record<string, unknown>, signal: AbortSignal) {
  const {db, profile} = context;
  const {subject, chapter, difficulty, count} = criteria({...input, topic: null});
  const config = {
    subject, chapter, difficulty, count,
    timer: exact(input.timer, [30, 45, 60], 'timer'),
    visibility: oneOf(input.visibility, ['public', 'private'], 'visibility'),
  };
  const request = uuid(input.requestId, 'request');
  const scope = `room:${profile.id}:${request}`;
  const resume = async () => {
    const room = value(await db.from('ranked_battles')
      .select('id,subject_id,chapter_id,topic_id,difficulty,question_count,timer,visibility,invite_hash,invite_nonce')
      .eq('host', profile.id).eq('request_id', request).maybeSingle());
    if (!room) return null;
    if (room.subject_id !== subject || room.chapter_id !== chapter || room.topic_id !== null ||
        room.difficulty !== difficulty || room.question_count !== count ||
        room.timer !== config.timer || room.visibility !== config.visibility) {
      throw new LearningError(400, 'Retry this battle with its original settings.');
    }
    const invite = room.invite_nonce ? battleInvite(profile.id, request, room.invite_nonce) : null;
    return {id: room.id, invite: invite && sha256(invite) === room.invite_hash ? invite : null};
  };

  const existing = await resume();
  if (existing) return existing;
  const lease = value(await db.rpc('battle_claim_generation', {p_scope: scope}));
  if (!lease) {
    const finished = await resume();
    if (finished) return finished;
    throw new LearningError(409, 'Your questions are already being prepared. Try again in a moment.', 'BATTLE_PREPARING');
  }

  try {
    const finished = await resume();
    if (finished) return finished;
    const {course, subject: courseSubject, chapters} = await scopedCourse(db, {...config, topic: null});
    const passages = await evidence(db, course, chapters);
    const usable = chapters.flatMap((item, index) => passages[index].length ? [{item, passages: passages[index]}] : []);
    if (!usable.length) {
      throw new LearningError(422, 'There isn’t enough published course material to prepare questions. Try another chapter or subject.');
    }
    // Spread a short set over the full subject, including chapters near the end.
    const selected = usable.length <= count ? usable : Array.from({length: count}, (_, index) =>
      usable[Math.round(index * (usable.length - 1) / (count - 1))]);
    await rateLimit(db, 'ranked-battle-create:' + profile.id, 12, 3600);
    const generationSignal = AbortSignal.any([signal, AbortSignal.timeout(137000)]);
    const prepare = (repair = false) => generate(generationSignal, courseSubject.name,
      selected.map(entry => entry.item), selected.map(entry => entry.passages), difficulty, count, [], true, repair);
    const result = await prepare().catch(error => {
      if (!generationSignal.aborted && error instanceof LearningError &&
          ['QUESTION_SET_INVALID', 'AI_RESPONSE_INVALID', 'AI_EMPTY_RESPONSE'].includes(error.code ?? '')) {
        return prepare(true);
      }
      throw error;
    }).catch(error => {
      if (error instanceof LearningError) {
        if (['AI_QUOTA_EXCEEDED', 'AI_OUTPUT_LIMIT'].includes(error.code ?? '')) {
          throw new LearningError(error.status, 'We couldn’t prepare the quiz because Gemini’s token or usage limit was reached. Please try again later.', error.code);
        }
        if (error.status >= 500 || error.code === 'QUESTION_SET_INVALID') {
          console.warn('Battle question generation failed', {code: error.code ?? 'UNAVAILABLE'});
          throw new LearningError(503, 'We couldn’t prepare your questions right now. Please try again shortly.', error.code);
        }
      }
      throw error;
    });
    generationSignal.throwIfAborted();

    const questions = result.questions.map(question => {
      const source = result.sources[question.citation];
      return {question: question.question, options: question.options, correct: question.correctIndex,
        explanation: question.explanation, chapter: source.chapter, source};
    });
    const nonce = config.visibility === 'private' ? randomUUID() : null;
    const invite = nonce ? battleInvite(profile.id, request, nonce) : null;
    const id = value(await db.rpc('battle_save_generated', {
      p_student: profile.id, p_request: request, p_lease: lease, p_config: config,
      p_questions: questions, p_invite_hash: invite ? sha256(invite) : null, p_invite_nonce: nonce,
    }));
    return {id, invite};
  } finally {
    // Only the lease owner can release it. The expiry also covers a killed function.
    await db.from('battle_generation').delete().eq('scope', scope).eq('lease', lease);
  }
}

export async function battleChange(context:StudentContext,input:Record<string,unknown>,signal:AbortSignal){
  const {db,profile,paid}=context;
  const action=oneOf(input.action,['create','join','ready','answer','forfeit','report','invite'],'battle action');
  if(action!=='report'&&!paid)throw new LearningError(403,'An active subscription is required.','SUBSCRIPTION_REQUIRED');
  if(action==='create')return createBattle(context,input,signal);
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
  const nonce=action==='invite'?randomUUID():null;
  const hostRequest=nonce?value(await db.from('ranked_battles').select('request_id').eq('id',room).eq('host',profile.id).maybeSingle()):null;
  const invite=nonce&&hostRequest?battleInvite(profile.id,hostRequest.request_id,nonce):null;
  if(invite)details.invite_hash=sha256(invite);
  if(invite)details.invite_nonce=nonce;
  const data=value(await db.rpc('battle_action',{p_student:profile.id,p_action:action,p_room:room,p_values:details}));
  if(data?.rejected)throw new LearningError(409,data.rejected);
  return invite?{...data,invite}:data;
}

import 'server-only';
import { keepWhole } from '@/lib/guide/draft-view.mjs';
import {createHmac,randomInt,randomUUID} from 'node:crypto';
import type {SupabaseClient} from '@supabase/supabase-js';
import {oneOf,plain,sha256,uuid,value} from '@/lib/hub/server';
import { aiOperation } from '@/lib/ai/gateway';
import {approvedQuiz,evidence,generate,mergeQuizResults,type Result} from './question-generation';
import {provider} from '@/lib/ai/provider';
import {numericalResult,verifyNumericalQuestion} from '@/lib/ai/numerical.mjs';
import {canPreview} from './policy.mjs';
import {LearningError,rateLimit,type StudentContext} from './server';
import { getEffectiveStudentSemester } from './semester-scope';
import { logActivity } from './activity-log';
import type {Catalog,LearningResource} from './types';
import type {BattleState,BattleSummary} from '@/lib/battle-types';
import {battleSlips,requireStake} from '@/lib/xp/server';

/** The bank's own table holds 1,200 characters, so a longer explanation ends at its last whole sentence there. */
const bankExplanation=(text:string)=>text.length<=1200?text:keepWhole(text.slice(0,1200),1)||text.slice(0,1200);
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
    const operation = aiOperation(db, null, 'admin', lease, actor);
    const result=await generate(null, operation, AbortSignal.any([signal,AbortSignal.timeout(140000)]),subject.name+(topic?' — '+topic.name:''),
      distribution.map(item=>item.chapter),distribution.map(item=>item.passages),input.difficulty,count,bank.map(item=>item.question),true);
    const current=value(await db.from('battle_generation').select('scope').eq('scope',scope).eq('lease',lease)
      .gt('expires_at',new Date().toISOString()).maybeSingle());
    if(!current)throw new LearningError(409,'Generation timed out. Retry after refreshing.');
    const candidates=result.questions.map((question,index)=>{
      const source=result.sources[question.citation];
      return {subject_id:input.subject,chapter_id:source.chapter,topic_id:input.topic,difficulty:input.difficulty,
        question:question.question,options:question.options,correct:question.correctIndex,explanation:bankExplanation(question.explanation),source,evidence_excerpt:result.evidenceQuotes?.[index]??'',
        fingerprint:sha256(question.question.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim())};
    });
    const saved=value(await db.from('battle_bank').upsert(candidates,{onConflict:'subject_id,difficulty,fingerprint',ignoreDuplicates:true}).select('id'));
    value(await db.from('battle_generation').update({status:'review',expires_at:new Date().toISOString()}).eq('scope',scope).eq('lease',lease));
    await operation.complete();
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

const roomCodeAlphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

async function createBattle(context: StudentContext, input: Record<string, unknown>) {
  const {db, profile} = context;
  await requireStake(db, profile.id);
  const {subject, chapter, difficulty, count} = criteria({...input, topic: null});
  const effective = await getEffectiveStudentSemester(db, profile);
  if (!effective.allowedSubjectIds.has(subject)) {
    throw new LearningError(400, 'Choose a subject from your current semester.');
  }
  const config = {
    subject, chapter, difficulty, count,
    timer: exact(input.timer, [30, 45, 60], 'timer'),
    visibility: oneOf(input.visibility, ['public', 'private'], 'visibility'),
  };
  const request = uuid(input.requestId, 'request');
  await rateLimit(db, 'battle-open:' + profile.id, 30, 3600);
  const nonce = config.visibility === 'private' ? randomUUID() : null;
  const invite = nonce ? battleInvite(profile.id, request, nonce) : null;
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = nonce ? Array.from({length: 5}, () => roomCodeAlphabet[randomInt(roomCodeAlphabet.length)]).join('') : null;
    const opened = await db.rpc('battle_open_room', {
      p_host: profile.id, p_request: request, p_config: config, p_code: code,
      p_hash: invite ? sha256(invite) : null, p_nonce: nonce,
    });
    if (opened.error?.code === '23505') continue;
    const roomId = value(opened);
    await logActivity(db, {
      userId: profile.id,
      feature: 'battle_arena',
      action: 'battle:create',
      status: 'pending',
      summary: `${config.difficulty} ${config.count}q ${config.visibility} room`,
      correlationId: `battle:create:${request}`,
      metadata: { roomId: String(roomId), subjectId: config.subject, difficulty: config.difficulty, questionCount: config.count },
    });
    return {id:roomId};
  }
  throw new LearningError(503, 'Could not allocate a room code. Please retry.');
}

const publicName = (row?: { nickname?: string | null; full_name?: string | null; email?: string | null }) => {
  const nickname = row?.nickname?.trim(), full = row?.full_name?.trim();
  if (nickname && !nickname.includes('@')) return nickname.slice(0, 80);
  if (full && !full.includes('@') && full.toLowerCase() !== row?.email?.split('@')[0].toLowerCase()) return full.slice(0, 80);
  return 'Classmate';
};

/** The lobby and your own fights, with the faces and the opponent's score the lists show. */
export async function battleListing({db, profile}: StudentContext) {
  const listing = value(await db.rpc('battle_list', {p_student: profile.id})) as {lobby: BattleSummary[]; history: BattleSummary[]};
  const ids = [...new Set([...listing.lobby, ...listing.history].map((item) => item.id))];
  if (!ids.length) return listing;
  // Extra dressing only: if either lookup fails the plain list still shows.
  const {data: rooms} = await db.from('ranked_battles').select('id,host,guest,host_score,guest_score').in('id', ids);
  const people = [...new Set((rooms ?? []).flatMap((room) => [room.host, room.guest]).filter(Boolean))];
  const room = new Map((rooms ?? []).map((row) => [String(row.id), row]));
  const done = listing.history.filter((item) => ['completed', 'forfeited'].includes(item.status)).map((item) => item.id);
  const [{data: profiles}, slips] = await Promise.all([
    people.length
      ? db.from('profiles').select('id,nickname,full_name,email,avatar_key,avatar_url,avatar_status').in('id', people) : {data: []},
    battleSlips(db, done, new Map()),
  ]);
  const person = new Map((profiles ?? []).map((row) => [String(row.id), row]));
  return {
    lobby: listing.lobby.map((item) => {
      const saved = room.get(item.id), host = saved && person.get(String(saved.host));
      return {...item, own: Boolean(saved && [saved.host, saved.guest].includes(profile.id)), creatorSeed: saved ? String(saved.host) : undefined,
        creatorAvatar: host ? {avatarKey: host.avatar_key, avatarUrl: host.avatar_status === 'approved' ? host.avatar_url : null, avatarStatus: host.avatar_status} : null};
    }),
    history: listing.history.map((item) => {
      const saved = room.get(item.id);
      if (!saved?.guest) return item;
      const hosting = saved.host === profile.id;
      return {...item, opponent: publicName(person.get(String(hosting ? saved.guest : saved.host))),
        opponentScore: hosting ? saved.guest_score : saved.host_score, xp: slips.get(`${item.id}:${profile.id}`)?.total ?? null};
    }),
  };
}

/** Shows both players what the pot did to their XP once it is over. */
async function withSlips(db: StudentContext['db'], state: BattleState | null) {
  if (!state || !state.guest || !['completed', 'forfeited'].includes(state.status)) return state;
  const slips = await battleSlips(db, [state.id], new Map([[state.id, state.stake ?? 0]]));
  const slip = (id: string) => slips.get(`${state.id}:${id}`) ?? null;
  return {...state, slip: slip(state.mine ? state.host : state.guest), rivalSlip: slip(state.mine ? state.guest : state.host)};
}

export async function battleState(context: StudentContext, room: string) {
  const {db, profile} = context;
  const state = value(await db.rpc('battle_action', {p_student: profile.id, p_action: 'state', p_room: room}));
  if (state?.rejected) throw new LearningError(state.statusCode ?? 409, state.rejected);
  const avatarIds = [state?.host, state?.guest].filter((v): v is string => typeof v === 'string' && v.length > 0);
  const avatarMap = new Map<string, { avatarKey: string | null; avatarUrl: string | null; avatarStatus: 'preset' | 'approved' | 'rejected' }>();
  if (avatarIds.length > 0) {
    const { data: avatarRows } = await db
      .from('profiles')
      .select('id, avatar_key, avatar_url, avatar_status')
      .in('id', avatarIds);
    for (const row of avatarRows ?? []) {
      avatarMap.set(String(row.id), {
        avatarKey: (row.avatar_key as string | null) ?? null,
        avatarUrl: row.avatar_status === 'approved' ? ((row.avatar_url as string | null) ?? null) : null,
        avatarStatus: (row.avatar_status as 'preset' | 'approved' | 'rejected') ?? 'preset',
      });
    }
  }
  const enrichedState = {
    ...await withSlips(db, state),
    hostAvatar: state?.host ? avatarMap.get(String(state.host)) ?? null : null,
    guestAvatar: state?.guest ? avatarMap.get(String(state.guest)) ?? null : null,
  };
  if (enrichedState?.mine && enrichedState.visibility === 'private' && enrichedState.status === 'waiting' && !enrichedState.guest) {
    const saved = value(await db.from('ranked_battles').select('request_id,invite_nonce,invite_hash')
      .eq('id',room).eq('host',profile.id).eq('status','waiting').is('guest',null).maybeSingle());
    if (saved?.invite_nonce) {
      const invite = battleInvite(profile.id,saved.request_id,saved.invite_nonce);
      if (sha256(invite) === saved.invite_hash) return {...enrichedState,invite};
    }
  }
  return enrichedState;
}

export async function buildBattleQuestionSet(
  db: SupabaseClient,
  hostId: string,
  config: Criteria,
  roomId: string,
  signal: AbortSignal,
) {
  const {count, difficulty} = config;
  const {course, subject: courseSubject, chapters} = await scopedCourse(db, {...config, topic: null});
  const chapterIds = chapters.map(chapter => chapter.id);
  const openAi = provider() === 'openai';
  const uploadedOnly = await approvedQuiz(db, hostId, config.subject, chapters, [], difficulty, count, true, true);
  let result: Result | null = uploadedOnly && uploadedOnly.questions.length >= count ? uploadedOnly : null;
  let operation: ReturnType<typeof aiOperation> | null = null;
  let usedAi = false;

  if (!result) {
    const remainingBeforeEvidence = count - (uploadedOnly?.questions.length ?? 0);
    const passages = await evidence(db, course, chapters);
    const usable = chapters.flatMap((item, index) => passages[index].length ? [{item, passages: passages[index]}] : []);
    if (!usable.length) {
      throw new LearningError(422, 'There isn’t enough published course material or uploaded questions for this chapter yet.');
    }
    const selected = usable.length <= remainingBeforeEvidence ? usable : Array.from({length: remainingBeforeEvidence}, (_, index) =>
      usable[Math.round(index * (usable.length - 1) / Math.max(remainingBeforeEvidence - 1, 1))]);
    const reviewedMore = await approvedQuiz(db, hostId, config.subject, selected.map(entry => entry.item),
      selected.map(entry => entry.passages), difficulty, remainingBeforeEvidence, true, true,
      uploadedOnly?.questions.map(q => q.question) ?? []);
    const combined = reviewedMore
      ? mergeQuizResults(uploadedOnly, reviewedMore, chapterIds)
      : uploadedOnly;

    if (combined && combined.questions.length >= count) {
      result = combined;
    } else {
      const rem = count - (combined?.questions.length ?? 0);
      const genSelected = selected.length <= rem ? selected : selected.slice(0, rem);
      const excluded = combined?.questions.map(q => q.question) ?? [];
      await rateLimit(db, 'ranked-battle-create:' + hostId, 12, 3600);
      const generationSignal = AbortSignal.any([signal, AbortSignal.timeout(137000)]);
      operation = aiOperation(db, hostId, 'battle', roomId);
      const prepare = (repair = false) => generate(hostId, operation!, generationSignal, courseSubject.name,
        genSelected.map(entry => entry.item), genSelected.map(entry => entry.passages), difficulty, rem, excluded, true, repair);
      const generated = await prepare().catch(error => {
        if (!generationSignal.aborted && error instanceof LearningError &&
            (['QUESTION_SET_INVALID', 'AI_RESPONSE_INVALID', 'AI_EMPTY_RESPONSE'].includes(error.code ?? '') || error.status >= 500)) {
          return prepare(true);
        }
        throw error;
      }).catch(error => {
        if (error instanceof LearningError) {
          if (['AI_QUOTA_EXCEEDED', 'AI_OUTPUT_LIMIT'].includes(error.code ?? '')) {
            throw new LearningError(error.status, 'The question preparation allowance or shared capacity was reached. Please try again later.', error.code);
          }
          const preservedCodes = ['AI_DISABLED', 'AI_NOT_CONFIGURED', 'AI_ADULT_ELIGIBILITY_UNAVAILABLE', 'AI_ADULT_VERIFICATION_REQUIRED'];
          if (preservedCodes.includes(error.code ?? '')) {
            console.warn('Battle question generation blocked', { code: error.code, status: error.status });
            throw error;
          }
          if (error.status >= 500 || error.code === 'QUESTION_SET_INVALID') {
            console.warn('Battle question generation failed', {code: error.code ?? 'UNAVAILABLE'});
            throw new LearningError(503, 'We couldn’t prepare your questions right now. Please try again shortly.', error.code);
          }
        }
        throw error;
      });
      generationSignal.throwIfAborted();
      if (!generated) throw new LearningError(503, 'We couldn’t prepare your questions right now. Please try again shortly.');
      if (openAi && generated.questions.some(question => verifyNumericalQuestion(question) === false)) {
        const drafts = generated.questions.map((question, index) => {
          const source = generated.sources[question.citation];
          return {subject_id: config.subject, chapter_id: source.chapter, topic_id: null, difficulty,
            question: question.question, options: question.options, correct: question.correctIndex, explanation: bankExplanation(question.explanation),
            source, evidence_excerpt: generated.evidenceQuotes?.[index] ?? '',
            fingerprint: sha256(question.question.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim())};
        });
        value(await db.from('battle_bank').upsert(drafts, {onConflict: 'subject_id,difficulty,fingerprint', ignoreDuplicates: true}));
        throw new LearningError(422, 'Not enough reviewed battle questions exist for this chapter yet. Fresh draft questions have been submitted for administrator review — choose another chapter or check back soon.');
      }
      usedAi = true;
      result = mergeQuizResults(combined, generated, chapterIds);
    }
  }

  if (!result) throw new LearningError(503, 'We couldn’t prepare your questions right now. Please try again shortly.');
  const questions = result.questions.map(question => {
    const source = result.sources[question.citation];
    const calc = openAi && usedAi ? numericalResult(question.question) : null;
    return {question: question.question, options: question.options, correct: question.correctIndex,
      explanation: calc !== null ? `The independently calculated result is ${Number(calc.toPrecision(12))}.` : question.explanation,
      chapter: source.chapter, source};
  });
  return { questions, courseSubject, operation, usedAi };
}

async function prepareBattle(context: StudentContext, roomId: string, signal: AbortSignal, retry: boolean) {
  const {db,profile} = context;
  const lease = value(await db.rpc('battle_prepare',{p_room:roomId,p_player:profile.id,p_retry:retry}));
  if (!lease) return battleState(context,roomId);
  const room = value(await db.from('ranked_battles').select('host,subject_id,chapter_id,difficulty,question_count')
    .eq('id',roomId).eq('arena_v2',true).maybeSingle());
  if (!room) throw new LearningError(404,'Battle not found.');
  const config = criteria({subject:room.subject_id,chapter:room.chapter_id,difficulty:room.difficulty,count:room.question_count});
  try {
    const { questions, courseSubject, operation, usedAi } = await buildBattleQuestionSet(db, room.host, config, roomId, signal);
    value(await db.rpc('battle_finish_preparation',{
      p_room:roomId,p_lease:lease,p_questions:questions,
    }));
    if (operation && usedAi) await operation.complete();
    await logActivity(db, {
      userId: profile.id,
      feature: 'battle_arena',
      action: 'battle:prepare',
      status: 'completed',
      summary: `Prepared ${courseSubject.name} (${config.difficulty}, ${questions.length}q)`,
      correlationId: `battle:prepare:${roomId}:${lease}`,
      metadata: { roomId, subjectId: config.subject, subjectName: courseSubject.name, difficulty: config.difficulty, questionCount: questions.length, costEstimated: usedAi },
    });
  } catch (error) {
    const preservedCodes = ['AI_DISABLED', 'AI_NOT_CONFIGURED', 'AI_ADULT_ELIGIBILITY_UNAVAILABLE', 'AI_ADULT_VERIFICATION_REQUIRED'];
    const code = error instanceof LearningError ? error.code : 'BATTLE_PREP_FAILED';
    const isLimit = ['AI_QUOTA_EXCEEDED', 'AI_OUTPUT_LIMIT', 'AI_DISABLED', 'RATE_LIMITED', 'SUBSCRIPTION_REQUIRED', 'AI_ADULT_VERIFICATION_REQUIRED'].includes(code);
    await logActivity(db, {
      userId: profile.id,
      feature: 'battle_arena',
      action: 'battle:prepare',
      status: isLimit ? 'blocked_limit' : 'failed',
      summary: `Battle prep ${config.difficulty} (${config.count}q)`,
      correlationId: `battle:prepare:${roomId}:${lease}`,
      metadata: { roomId, subjectId: config.subject, difficulty: config.difficulty, questionCount: config.count, errorCode: code },
    });
    const message = error instanceof LearningError && (error.status < 500 || preservedCodes.includes(error.code ?? ''))
      ? error.message : 'We couldn’t prepare your questions right now. Please try again shortly.';
    value(await db.rpc('battle_finish_preparation',{
      p_room:roomId,p_lease:lease,p_questions:null,p_error:message,
    }));
  }
  return battleState(context,roomId);
}

export async function battleChange(context:StudentContext,input:Record<string,unknown>,signal:AbortSignal){
  const {db,profile,paid}=context;
  const action=oneOf(input.action,['create','join','ready','answer','forfeit','report','invite','prepare','request-seat','seat-status','approve','decline'],'battle action');
  if(action!=='report'&&!paid)throw new LearningError(403,'An active subscription is required.','SUBSCRIPTION_REQUIRED');
  if(action==='create')return createBattle(context,input);
  const room=input.room?uuid(input.room,'battle'):null;
  if (action==='request-seat' || action==='seat-status') {
    const code = action==='request-seat' ? plain(input.code,5,'room code',true).toUpperCase() : null;
    if (code !== null) {
      await requireStake(db, profile.id);
      await rateLimit(db,'battle-code:'+profile.id,8,60);
      if (!/^[A-HJ-NP-Z2-9]{5}$/.test(code)) throw new LearningError(400,'Enter a five-character room code.');
    } else if (!room) throw new LearningError(400,'Choose a battle room.');
    return value(await db.rpc('battle_request_seat',{p_student:profile.id,p_code:code,p_existing_room:room}));
  }
  if (action==='prepare') {
    if (!room) throw new LearningError(400,'Choose a battle room.');
    return prepareBattle(context,room,signal,input.retry===true);
  }
  if (action==='join'||action==='ready') await requireStake(db,profile.id);
  const details:Record<string,unknown>={};
  if (action==='approve'||action==='decline') details.student=uuid(input.student,'student');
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
  if(data?.rejected)throw new LearningError(data.statusCode??409,data.rejected);
  if (['join', 'forfeit', 'approve', 'decline'].includes(action)) {
    await logActivity(db, {
      userId: profile.id,
      feature: 'battle_arena',
      action: `battle:${action}`,
      status: 'completed',
      summary: `Battle ${action}`,
      metadata: { roomId: room ?? data?.id },
    });
  }
  return invite?{...data,invite}:withSlips(db,data);
}

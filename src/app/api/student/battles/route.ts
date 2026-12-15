import { body,failure,json,mutationOrigin,rateLimit,studentContext } from '@/lib/learning/server';
import {uuid,value} from '@/lib/hub/server';
import { recordQuizOrBattleMasteryFeedback } from '@/lib/guide/content-server';
import {battleChange,battleState} from '@/lib/learning/battles';

async function syncBattleMastery(
  context: Awaited<ReturnType<typeof studentContext>>,
  state: Record<string, unknown> | null,
) {
  if (!state || state.status !== 'completed') return;
  const roomId = typeof state.id === 'string' ? state.id : '';
  const rounds = Array.isArray(state.rounds) ? state.rounds : [];
  const total = Number(state.questionCount ?? rounds.length ?? 0);
  const myScore = Number(state.myScore ?? state.score ?? 0);
  const chapterIds = Array.from(
    new Set(
      [
        ...(typeof state.chapterId === 'string' ? [state.chapterId] : []),
        ...rounds
          .map((r) => (r && typeof r === 'object' ? (r as { chapter?: string }).chapter : null))
          .filter((c): c is string => typeof c === 'string'),
      ],
    ),
  );
  if (!roomId || !total || !chapterIds.length) return;
  await recordQuizOrBattleMasteryFeedback(context.db, {
    userId: context.profile.id,
    sourceKind: 'battle_arena',
    sourceRef: roomId,
    subjectId: typeof state.subjectId === 'string' ? state.subjectId : null,
    chapterIds,
    score: myScore,
    total,
  }).catch(() => {});
}

export const maxDuration=165;
export async function GET(request:Request){
  try{
    const context=await studentContext();
    const {db,profile,paid}=context;
    const id=new URL(request.url).searchParams.get('room');
    if(id){
      const state=await battleState(context,uuid(id,'battle'));
      await syncBattleMastery(context,state as Record<string,unknown>);
      return json(state);
    }
    const listing=value(await db.rpc('battle_list',{p_student:profile.id}));
    return json({...listing,paid,studentId:profile.id});
  }catch(error){return failure(error);}
}
export async function POST(request:Request){
  try{
    mutationOrigin(request);
    const context=await studentContext();
    const input=await body(request,3500);
    if(input.action!=='create')await rateLimit(context.db,'battle:'+context.profile.id+':action',90,60);
    const result=await battleChange(context,input,request.signal);
    if(result&&typeof result==='object'&&(result as {status?:string}).status==='completed'){
      await syncBattleMastery(context,result as Record<string,unknown>);
    }
    return json(result);
  }catch(error){return failure(error);}
}

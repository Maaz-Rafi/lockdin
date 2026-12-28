import { body,failure,json,mutationOrigin,rateLimit,studentContext } from '@/lib/learning/server';
import {uuid} from '@/lib/hub/server';
import type {BattleState} from '@/lib/battle-types';
import {syncBattleMastery} from '@/lib/learning/battle-mastery';
import {battleChange,battleListing,battleState} from '@/lib/learning/battles';

export const maxDuration=165;
export async function GET(request:Request){
  try{
    const context=await studentContext();
    const {profile,paid}=context;
    const id=new URL(request.url).searchParams.get('room');
    if(id){
      const state=await battleState(context,uuid(id,'battle'));
      await syncBattleMastery(context,state as BattleState);
      return json(state);
    }
    const listing=await battleListing(context);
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
      await syncBattleMastery(context,result as BattleState);
    }
    return json(result);
  }catch(error){return failure(error);}
}

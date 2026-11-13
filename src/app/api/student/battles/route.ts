import { body,failure,json,mutationOrigin,rateLimit,studentContext } from '@/lib/learning/server';
import {uuid,value} from '@/lib/hub/server';
import {battleChange} from '@/lib/learning/battles';

export const maxDuration=165;
export async function GET(request:Request){
  try{
    const {db,profile,paid}=await studentContext();
    const id=new URL(request.url).searchParams.get('room');
    if(id)return json(value(await db.rpc('battle_action',{p_student:profile.id,p_action:'state',p_room:uuid(id,'battle')})));
    const listing=value(await db.rpc('battle_list',{p_student:profile.id}));
    return json({...listing,paid,studentId:profile.id});
  }catch(error){return failure(error);}
}
export async function POST(request:Request){
  try{
    mutationOrigin(request);
    const context=await studentContext();
    const input=await body(request,3500);
    await rateLimit(context.db,'battle:'+context.profile.id+':'+(input.action==='create'?'create':'action'),
      input.action==='create'?12:90,input.action==='create'?3600:60);
    return json(await battleChange(context,input,request.signal));
  }catch(error){return failure(error);}
}

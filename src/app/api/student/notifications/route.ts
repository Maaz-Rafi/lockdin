import { body,failure,json,LearningError,mutationOrigin,rateLimit,studentContext } from '@/lib/learning/server';
import { oneOf,value } from '@/lib/hub/server';

const itemKey=/^[acb]:[0-9a-f-]{36}$/i;
const date=(raw:unknown)=>typeof raw==='string'&&raw.length<50&&Number.isFinite(Date.parse(raw))?raw:null;
export async function GET(request:Request) {
  try {
    const {db,profile}=await studentContext();
    const query=new URL(request.url).searchParams;
    if(query.has('announcements'))return json({items:value(await db.rpc('student_announcements',{p_student:profile.id}))});
    const key=query.get('key'),at=date(query.get('before'));
    if((query.has('before')||key)&&(!at||!key||!itemKey.test(key)))throw new LearningError(400,'Invalid notification cursor.');
    return json(value(await db.rpc('app_inbox',{p_student:profile.id,p_before_at:at,p_before_key:key})));
  } catch(error){return failure(error);}
}
export async function POST(request:Request) {
  try {
    mutationOrigin(request);
    const {db,profile}=await studentContext();
    await rateLimit(db,'inbox:'+profile.id,80,60);
    const input=await body(request,1500);
    const action=oneOf(input.action,['read','all','dismiss'],'notification action');
    const key=typeof input.key==='string'&&itemKey.test(input.key)?input.key:null;
    if(action!=='all'&&!key)throw new LearningError(400,'Choose a valid notification.');
    value(await db.rpc('app_inbox_mark',{p_student:profile.id,p_action:action,p_key:key,p_cutoff:date(input.cutoff)}));
    return json({ok:true});
  } catch(error){return failure(error);}
}

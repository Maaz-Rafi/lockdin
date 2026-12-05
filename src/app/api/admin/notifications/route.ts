import { adminContext,body,failure,json,LearningError,rateLimit } from '@/lib/learning/server';
import { oneOf,plain,uuid,value } from '@/lib/hub/server';
import { announcementLinks } from '@/lib/student-updates';

function schedule(value:unknown) {
  if(value==null||value==='')return null;
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))
    throw new LearningError(400,'Choose a valid Kolkata date and time.');
  const at=new Date(value+':00+05:30');
  if(!Number.isFinite(at.getTime())||new Date(at.getTime()+19800000).toISOString().slice(0,16)!==value)
    throw new LearningError(400,'Choose a valid Kolkata date and time.');
  return at.toISOString();
}

export async function GET(request:Request) {
  try {
    const {db}=await adminContext(request);
    const query=plain(new URL(request.url).searchParams.get('students'),60,'student search').replace(/[%,_()]/g,'');
    if(query.length>=2){
      const students=value(await db.from('profiles').select('id,nickname,full_name,email').eq('status','approved')
        .ilike('email','%'+query+'%').order('email').limit(20));
      return json({students});
    }
    const [rows,stats]=await Promise.all([db.from('app_announcements').select('*').order('created_at',{ascending:false}).limit(100),db.rpc('announcement_stats')]);
    return json({announcements:value(rows),stats:value(stats)});
  }catch(error){return failure(error);}
}

export async function POST(request:Request) {
  try {
    const {db,actor}=await adminContext(request);
    await rateLimit(db,'announcements:'+actor,25,60);
    const input=await body(request,24000);
    const action=oneOf(input.action,['draft','schedule','send','cancel','archive','retry','delete'],'notification action');
    const id=input.id?uuid(input.id,'announcement'):null;
    if(action==='delete'){
      if(!id)throw new LearningError(400,'Choose an announcement.');
      const removed=value(await db.from('app_announcements').delete().eq('id',id).select('id').maybeSingle());
      if(!removed)throw new LearningError(404,'That announcement was not found.');
      return json({id});
    }
    if(action==='cancel'||action==='archive'||action==='retry'){
      if(!id)throw new LearningError(400,'Choose an announcement.');
      const states=action==='archive'?['draft','sent','failed','cancelled']:[action==='cancel'?'scheduled':'failed'];
      const patch=action==='retry'?{status:'scheduled',publish_at:new Date().toISOString(),retry_at:null,last_error:null,attempts:0,actor}:
        {status:action==='cancel'?'cancelled':'archived',actor};
      const updated=value(await db.from('app_announcements').update(patch).eq('id',id).in('status',states).select('id').maybeSingle());
      if(!updated)throw new LearningError(409,'That announcement changed. Reload and try again.');
      if(action==='retry')value(await db.rpc('dispatch_announcements',{p_id:id}));
      return json({id});
    }
    const audience=oneOf(input.audience,['all','paid','free','selected'],'audience');
    const selected=audience==='selected'&&Array.isArray(input.selected)?[...new Set(input.selected.map(item=>uuid(item,'student')))]:[];
    if(audience==='selected'&&((action!=='draft'&&!selected.length)||selected.length>250))
      throw new LearningError(400,'Select up to 250 approved students.');
    const destination=plain(input.destination,100,'destination');
    if(destination&&!announcementLinks.some(([path])=>path===destination))throw new LearningError(400,'Choose a destination page.');
    if(input.public_home===true&&audience!=='all')throw new LearningError(400,'Only all-student announcements can be shown publicly.');
    const publish=action==='schedule'?schedule(input.publish_at):action==='send'?new Date().toISOString():null;
    const expiry=schedule(input.expires_at);
    if(action==='schedule'&&(!publish||Date.parse(publish)<=Date.now()))throw new LearningError(400,'Choose a future delivery time.');
    if(expiry&&Date.parse(expiry)<=(publish?Date.parse(publish):Date.now()))throw new LearningError(400,'Expiry must come after delivery.');
    const data={title:plain(input.title,140,'title',true),body:plain(input.body,1000,'message',true),
      category:oneOf(input.category,['notice','academic','event'],'category'),destination:destination||null,audience,selected,
      public_home:input.public_home===true,dashboard:input.dashboard===true,status:action==='draft'?'draft':'scheduled',
      publish_at:publish,expires_at:expiry,retry_at:null,attempts:0,last_error:null,actor};
    const saved=value(await (id?db.from('app_announcements').update(data).eq('id',id).in('status',['draft','scheduled']):
      db.from('app_announcements').insert(data)).select('id').maybeSingle());
    if(!saved)throw new LearningError(409,'This announcement has already been delivered or cancelled.');
    if(action==='send')value(await db.rpc('dispatch_announcements',{p_id:saved.id}));
    return json({id:saved.id});
  }catch(error){return failure(error);}
}
